module Purchasing
  # Goods received: posts a receive document into stock, raises the supplier balance, records the price history and updates the purchase order.
  module Receipts
    module_function

    def create!(attrs, lines:, actor:, branch:, section:)
      supplier = Supplier.active.find(attrs[:supplier_id])
      po = attrs[:purchase_order_id].present? ? PurchaseOrder.find(attrs[:purchase_order_id]) : nil
      check_order!(po, supplier, lines)
      received_on = attrs[:received_on].present? ? Date.parse(attrs[:received_on].to_s) : branch.business_day_for(Time.current)
      # 29 Dec 2026 review: a mistyped year (2028) was accepted. The Purchases report for today left the receipt out,
      # and its price stayed the supplier's "last price" on new orders over every later real one. Like any stock
      # document, a receipt cannot be dated ahead. The latest true date is the calendar date at the branch: between
      # midnight and the end of the business day it is one day ahead of the business day, and the form offers it.
      latest = Time.current.in_time_zone(branch.time_zone).to_date
      if received_on > latest
        raise Api::Errors::Conflict.new("goods_receipt.future_date", "Received on #{received_on.strftime('%-d %b %Y')} is in the future (today is #{latest.strftime('%-d %b %Y')}). Choose today or an earlier date.")
      end
      # The receipt posts today and is dated received_on (the supplier ledger and aging read it): a locked day takes
      # neither (QA B9).
      [ received_on, branch.business_day_for(Time.current) ].uniq.each { |day| raise Api::Errors::Conflict.new("day.locked", "#{day} is locked. A manager must reopen it first.") if DayClose.locked?(branch.id, day) }
      GoodsReceipt.transaction do
        grn = GoodsReceipt.create!(branch: branch, supplier: supplier, purchase_order: po, stock_section: section, number: DocumentCounter.next!("goods_receipt"), invoice_ref: attrs[:invoice_ref],
                                   invoice_key: attrs[:invoice_key], received_on: received_on, note: attrs[:note], by_membership_id: actor&.id)
        Array(lines).each do |l|
          item = StockItem.active.find(l[:stock_item_id])
          unit = l[:unit_id].present? ? Unit.find(l[:unit_id]) : (item.purchase_unit || item.base_unit)
          grn.lines.create!(stock_item: item, unit: unit, quantity: l[:quantity], unit_cost_minor: l[:unit_cost_minor].to_i, batch_no: l[:batch_no], expires_on: l[:expires_on], purchase_order_line_id: l[:purchase_order_line_id])
        end
        raise Api::Errors::Conflict.new("goods_receipt.no_lines", "Add at least one line") if grn.lines.empty?
        total = grn.lines.sum(&:line_total_minor)
        # SPEC: a receipt against a purchase order is a PO Receipt; one without is a Goods Receipt.
        doc = Stock::Posting.create!({ kind: po ? "po_receipt" : "receive", to_section_id: section.id, supplier_id: supplier.id, goods_receipt_id: grn.id, purchase_order_id: po&.id, invoice_ref: attrs[:invoice_ref], note: "#{grn.label} from #{supplier.name}" },
                                     lines: grn.lines.map { |l| { stock_item_id: l.stock_item_id, unit_id: l.unit_id, quantity: l.quantity, unit_cost_minor: l.unit_cost_minor, batch_no: l.batch_no, expires_on: l.expires_on } },
                                     actor: actor, branch: branch)
        # Posting the document also costs the recipes again at the new averages (Stock::Posting.post!, as for every
        # priced stock document). 29 Dec 2026 check: a second pass ran here at the end, over every recipe, and found
        # nothing to write, since a receipt moves an item's average only through this document.
        Stock::Posting.post!(doc, actor: actor)
        grn.update!(stock_document: doc, total_minor: total, business_day: doc.business_day)
        Finance::Journal.inventory_receipt!(grn)
        supplier.move_balance!(total)
        grn.lines.each do |l|
          SupplierPriceHistory.create!(supplier: supplier, stock_item: l.stock_item, goods_receipt: grn, unit: l.unit, unit_cost_minor: l.unit_cost_minor, base_unit_cost_minor: l.base_unit_cost, observed_on: received_on)
          if l.purchase_order_line_id && (pl = PurchaseOrderLine.find_by(id: l.purchase_order_line_id))
            pl.update!(received_base_qty: pl.received_base_qty + l.base_quantity)
          end
        end
        po&.refresh_status!
        AuditLog.record(action: "goods_receipt", record: grn, after: { supplier: supplier.name, total_minor: total, lines: grn.lines.size, document: doc.label })
        grn
      end
    end

    # 29 Dec 2026 review: POST /goods_receipts took any purchase order's id and any order line's id (the order's own
    # receive route checks the status before it comes here). A receipt of 1 kg opened a closed order again, and a
    # receipt from Bakery B at Rs 9,000 that named Bakery A's order made that order read Rs 9,000 due while Bakery A
    # was owed nothing. What an order is payable for, and whether it is still open, are read from its receipts: a
    # receipt goes on an open order of its own supplier, and a line counts toward a line of that order only, for that
    # line's own item (the quantity received is kept in the item's base unit).
    def check_order!(po, supplier, lines)
      if po
        unless po.supplier_id == supplier.id
          raise Api::Errors::Unprocessable.new("goods_receipt.order_supplier", "#{po.label} was placed with #{po.supplier.name}, not with #{supplier.name}. Choose #{po.supplier.name}, or post this receipt without an order.")
        end
        unless po.open?
          why = { "draft" => "is still a draft. Send it first", "received" => "was already received in full or closed, so nothing more can be received on it. Open a new order", "cancelled" => "was cancelled. Open a new order" }.fetch(po.status, "is #{po.status}. Open a new order")
          raise Api::Errors::Conflict.new("purchase_order.status", "#{po.label} #{why}, or post this receipt without an order.")
        end
      end
      named = Array(lines).select { |l| l[:purchase_order_line_id].present? }
      return if named.empty?
      # Read with pluck: loading po.lines here would keep them in memory as they were before this receipt, and
      # refresh_status! would then judge the order by quantities from before it.
      on_order = po ? PurchaseOrderLine.where(purchase_order_id: po.id).pluck(:id, :stock_item_id).to_h : {}
      return if named.all? { |l| on_order[l[:purchase_order_line_id].to_s] == l[:stock_item_id].to_s }
      raise Api::Errors::Unprocessable.new("goods_receipt.order_line", po ? "A line of this receipt names an order line that is not on #{po.label}, or names it with another item. Receive it from the order itself." : "A line of this receipt names an order line, but the receipt names no order. Receive it from the order itself.")
    end

    def cancel!(grn, actor:, reason: nil)
      raise Api::Errors::Conflict.new("goods_receipt.status", "Already cancelled") unless grn.posted?
      raise Api::Errors::Conflict.new("goods_receipt.returned", "Cancel the purchase return first") if grn.purchase_returns.where(status: "posted").exists?
      branch = grn.branch
      day = branch.business_day_for(Time.current) # the reversal is posted today
      raise Api::Errors::Conflict.new("day.locked", "#{day} is locked. A manager must reopen it first.") if DayClose.locked?(branch.id, day)
      GoodsReceipt.transaction do
        # A purchase return locks the receipt it names (Returns.create!): under the same lock a return and a cancel of
        # one receipt take turns, and the one that comes second sees what the first did.
        grn.lock!
        raise Api::Errors::Conflict.new("goods_receipt.status", "Already cancelled") unless grn.posted?
        raise Api::Errors::Conflict.new("goods_receipt.returned", "Cancel the purchase return first") if grn.purchase_returns.where(status: "posted").exists?
        Stock::Posting.cancel!(grn.stock_document, actor: actor, reason: reason || "cancelled #{grn.label}") if grn.stock_document&.posted?
        grn.supplier.move_balance!(-grn.total_minor)
        Finance::Journal.reverse_for!(grn, actor: actor)
        grn.lines.each do |l|
          if l.purchase_order_line_id && (pl = PurchaseOrderLine.find_by(id: l.purchase_order_line_id))
            pl.update!(received_base_qty: [ pl.received_base_qty - l.base_quantity, 0 ].max)
          end
        end
        SupplierPriceHistory.where(goods_receipt_id: grn.id).delete_all
        grn.update!(status: "cancelled", cancelled_at: Time.current)
        grn.purchase_order&.refresh_status!
        # 29 Dec 2026 review: the average cost went back but the recipes kept the cancelled receipt's price, so Food
        # cost showed 224% for a burger until some other receipt or a manual recost. Stock::Posting.cancel! above
        # costs the recipes again once the averages are replayed, as it does for any voided stock document. 29 Dec
        # 2026 check: a second pass over every recipe ran here and found nothing to write; it was taken out.
        AuditLog.record(action: "goods_receipt_cancel", record: grn, after: { reason: reason })
      end
      grn
    end
  end
end
