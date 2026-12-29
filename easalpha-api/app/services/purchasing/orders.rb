module Purchasing
  # Purchase orders: draft, sent, partially or fully received, cancelled.
  module Orders
    module_function

    def create!(attrs, lines:, actor:, branch:)
      PurchaseOrder.transaction do
        po = PurchaseOrder.new(attrs.merge(branch: branch, by_membership_id: actor&.id, status: "draft"))
        po.supplier = Supplier.active.find(attrs[:supplier_id])
        po.number = DocumentCounter.next!("purchase_order")
        po.save!
        replace_lines!(po, lines)
        po
      end
    end

    def replace_lines!(po, lines)
      raise Api::Errors::Conflict.new("purchase_order.status", "Only a draft can be edited") unless po.draft?
      po.lines.destroy_all
      Array(lines).each_with_index do |l, i|
        item = StockItem.active.find(l[:stock_item_id])
        unit = l[:unit_id].present? ? Unit.find(l[:unit_id]) : (item.purchase_unit || item.base_unit)
        cost = l[:unit_cost_minor].presence || last_price_for(po.supplier_id, item, unit) || 0
        po.lines.create!(stock_item: item, unit: unit, quantity: l[:quantity], unit_cost_minor: cost.to_i, sort_order: i)
      end
      po.lines.reload
      po.recompute_total!
    end

    def send!(po)
      raise Api::Errors::Conflict.new("purchase_order.status", "Order is #{po.status}") unless po.draft?
      raise Api::Errors::Conflict.new("purchase_order.no_lines", "Add at least one line") if po.lines.empty?
      po.update!(status: "sent", sent_at: Time.current)
      AuditLog.record(action: "po_send", record: po, after: { number: po.number, total_minor: po.total_minor })
      po
    end

    def cancel!(po, reason: nil)
      raise Api::Errors::Conflict.new("purchase_order.status", "A received order cannot be cancelled") if po.status == "received"
      raise Api::Errors::Conflict.new("purchase_order.partial", "Goods were already received on this order. Receive the rest, or close the order if the rest will not come.") if po.status == "partial"
      po.update!(status: "cancelled", cancelled_at: Time.current)
      AuditLog.record(action: "po_cancel", record: po, after: { reason: reason })
      po
    end

    # 29 Dec 2026 review: cancel! told the user to close a partly received order and nothing could. The order stayed
    # Partial for good, so what the supplier would never send counted as on order in Demand and the item was not
    # suggested again. Closing ends the order as it stands: what came stays in stock and is owed, the rest is no
    # longer expected. It reads Received, one of the five statuses the database allows; the lines keep what was
    # ordered and what came, and the audit log keeps who closed it short and why. Cancelling one of its receipts
    # opens it again (refresh_status!), so the goods can be received a second time.
    def close!(po, reason: nil)
      po.with_lock do
        raise Api::Errors::Conflict.new("purchase_order.status", "Only a partly received order can be closed. This order is #{po.status}.") unless po.status == "partial"
        po.update!(status: "received", received_at: Time.current)
        short = po.lines.select { |l| l.outstanding_base_qty.positive? }.map { |l| { item: l.stock_item.name, not_received: l.outstanding_base_qty.to_s("F"), unit: l.stock_item.base_unit.code } }
        AuditLog.record(action: "po_close", record: po, after: { reason: reason, number: po.number, not_received: short })
      end
      po
    end

    # Receives the outstanding quantities (or the given per-line quantities) as a goods receipt.
    def receive!(po, actor:, branch:, section:, lines: nil, invoice_ref: nil, received_on: nil, note: nil)
      received_on ||= branch.business_day_for(Time.current)
      raise Api::Errors::Conflict.new("purchase_order.status", "Order is #{po.status}") unless po.open? || po.draft?
      send!(po) if po.draft?
      by_id = po.lines.index_by(&:id)
      receipt_lines = if lines.present?
        Array(lines).map do |l|
          pl = by_id[l[:purchase_order_line_id]] or raise Api::Errors::NotFound.new("purchase_order.line", "Unknown order line")
          { purchase_order_line_id: pl.id, stock_item_id: pl.stock_item_id, unit_id: l[:unit_id].presence || pl.unit_id, quantity: l[:quantity], unit_cost_minor: l[:unit_cost_minor].presence || pl.unit_cost_minor,
            batch_no: l[:batch_no], expires_on: l[:expires_on] }
        end
      else
        po.lines.select { |l| l.outstanding_base_qty.positive? }.map do |pl|
          qty = pl.stock_item.base_unit.convert(pl.outstanding_base_qty, to: pl.unit)
          { purchase_order_line_id: pl.id, stock_item_id: pl.stock_item_id, unit_id: pl.unit_id, quantity: qty, unit_cost_minor: pl.unit_cost_minor }
        end
      end
      raise Api::Errors::Conflict.new("purchase_order.nothing_outstanding", "Everything on this order was already received") if receipt_lines.empty?
      Receipts.create!({ supplier_id: po.supplier_id, purchase_order_id: po.id, invoice_ref: invoice_ref, received_on: received_on, note: note }, lines: receipt_lines, actor: actor, branch: branch, section: section)
    end

    def last_price_for(supplier_id, item, unit)
      row = SupplierPriceHistory.where(supplier_id: supplier_id, stock_item_id: item.id).order(observed_on: :desc, created_at: :desc).first
      return nil unless row
      item.base_unit.convert_cost(row.base_unit_cost_minor, to: unit).round
    end
  end
end
