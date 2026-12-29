module Purchasing
  # Returns to a supplier: stock leaves through a supplier_return document; settled as a credit note (balance) or a cash refund (account entry).
  module Returns
    module_function

    def create!(attrs, lines:, actor:, branch:, section:, shift: nil)
      supplier = Supplier.active.find(attrs[:supplier_id])
      grn = attrs[:goods_receipt_id].present? ? GoodsReceipt.find(attrs[:goods_receipt_id]) : nil
      check_receipt_branch!(grn, branch) if grn
      settlement = attrs[:settlement].presence_in(PurchaseReturn::SETTLEMENTS) || "credit_note"
      day = branch.business_day_for(Time.current)
      raise Api::Errors::Conflict.new("day.locked", "#{day} is locked. A manager must reopen it first.") if DayClose.locked?(branch.id, day) # QA B9
      PurchaseReturn.transaction do
        # The receipt's row is locked first, so two returns of one receipt take turns and the second counts what the
        # first took.
        grn&.lock!
        check_receipt!(grn, supplier) if grn
        ret = PurchaseReturn.create!(branch: branch, supplier: supplier, goods_receipt: grn, stock_section: section, number: DocumentCounter.next!("purchase_return"), reason: attrs[:reason],
                                     settlement: settlement, returned_on: branch.business_day_for(Time.current), by_membership_id: actor&.id)
        grn_cost = grn ? grn.lines.index_by(&:stock_item_id) : {}
        Array(lines).each do |l|
          item = StockItem.active.find(l[:stock_item_id])
          unit = l[:unit_id].present? ? Unit.find(l[:unit_id]) : (grn_cost[item.id]&.unit || item.purchase_unit || item.base_unit)
          # Priced per the return's own unit: the receipt's price per base unit (it may have been received in kg and
          # returned in g), else the average cost.
          per_base = grn_cost[item.id]&.base_unit_cost || item.avg_cost_minor_per_base
          cost = l[:unit_cost_minor].presence || item.base_unit.convert_cost(per_base, to: unit).round
          ret.lines.create!(stock_item: item, unit: unit, quantity: l[:quantity], unit_cost_minor: cost.to_i)
        end
        raise Api::Errors::Conflict.new("purchase_return.no_lines", "Add at least one line") if ret.lines.empty?
        check_quantities!(ret, grn) if grn
        amount = ret.lines.sum(&:line_total_minor)
        doc = Stock::Posting.create!({ kind: "supplier_return", from_section_id: section.id, supplier_id: supplier.id, reason: attrs[:reason].presence || "Returned to supplier", note: "#{ret.label} to #{supplier.name}" },
                                     lines: ret.lines.map { |l| { stock_item_id: l.stock_item_id, unit_id: l.unit_id, quantity: l.quantity, unit_cost_minor: l.unit_cost_minor } }, actor: actor, branch: branch)
        Stock::Posting.post!(doc, actor: actor)
        ret.update!(stock_document: doc, amount_minor: amount, business_day: doc.business_day)
        Finance::Journal.inventory_return!(ret)
        supplier.move_balance!(-amount)
        if settlement == "cash_refund"
          method = attrs[:method_code].present? ? PaymentMethod.active.find_by!(code: attrs[:method_code]) : PaymentMethod.active.find_by!(kind: "cash")
          raise Api::Errors::BadRequest.new("purchase_return.method", "Choose a cash, card, wallet or bank method for the refund") if method.khata? || method.internal?
          account = method.cash? && shift&.drawer_account ? shift.drawer_account : method.payment_account
          ret.update!(payment_method: method, payment_account: account)
          account&.post!(kind: "supplier_payment", amount_minor: amount, business_day: doc.business_day, ref: ret, description: "Refund from #{supplier.name} for #{ret.label}", by: actor, shift_id: shift&.id, branch_id: branch.id)
          # A cash refund settles the credit immediately: the supplier no longer owes it.
          supplier.move_balance!(amount)
        end
        AuditLog.record(action: "purchase_return", record: ret, after: { supplier: supplier.name, amount_minor: amount, settlement: settlement, document: doc.label })
        ret
      end
    end

    # 29 Dec 2026 review: a return is filed, and takes its stock, at the branch the request works in. Against a receipt
    # of another branch it took this branch's stock for goods the other branch had received: 40 buns went back on
    # Gulberg's receipt out of the main branch's shelf, and with no buns here the answer was "would go below zero",
    # which did not name the branch as the reason. Goods go back from the branch that received them. (A cash refund
    # goes into the drawer of the shift at this branch, so the return is refused, not moved to the other branch.)
    def check_receipt_branch!(grn, branch)
      return if grn.branch_id == branch.id
      there = grn.branch.name
      raise Api::Errors::Unprocessable.new("purchase_return.receipt_branch", "#{grn.label} was received at #{there}, so its goods go back from #{there}. Switch to #{there} to make this return, or return goods from #{branch.name} without choosing a receipt.")
    end

    # 29 Dec 2026 review: a return that names a receipt was never checked against it. It took its prices from another
    # supplier's receipt, or from a cancelled one, and credited this supplier with them.
    def check_receipt!(grn, supplier)
      unless grn.posted?
        raise Api::Errors::Conflict.new("purchase_return.receipt_cancelled", "#{grn.label} was cancelled, so nothing can be returned against it. Choose another receipt, or none.")
      end
      return if grn.supplier_id == supplier.id
      raise Api::Errors::Unprocessable.new("purchase_return.receipt_supplier", "#{grn.label} came from #{grn.supplier.name}, not from #{supplier.name}. Choose a receipt of this supplier, or none.")
    end

    # 29 Dec 2026 review: 150 buns went back on a 100-bun receipt, and the same 100 went back twice, each time
    # credited or refunded in full, because only the shelf was checked and it also held other suppliers' buns. Per
    # item, a return takes no more than the receipt brought in, less what posted returns of that receipt already took.
    # Everything is compared in the item's base unit, so 1 kg and 1,000 g of one receipt add up.
    def check_quantities!(ret, grn)
      on_receipt = returnable(grn, except: ret)
      ret.lines.group_by(&:stock_item_id).each do |item_id, ls|
        item = ls.first.stock_item
        unit = item.base_unit.code
        row = on_receipt[item_id]
        if row.nil?
          raise Api::Errors::Unprocessable.new("purchase_return.not_on_receipt", "#{item.name} was not on #{grn.label}. Take that line out, or return it without choosing a receipt.")
        end
        got, before = row[:received], row[:returned]
        left = got - before
        next if ls.sum(&:base_quantity) <= left
        history = "#{plain(got)} #{unit} received, #{plain(before)} #{unit} already returned"
        if left.positive?
          raise Api::Errors::Unprocessable.new("purchase_return.over_receipt", "Only #{plain(left)} #{unit} of #{item.name} can still go back on #{grn.label} (#{history}). Lower the quantity.")
        end
        raise Api::Errors::Unprocessable.new("purchase_return.over_receipt", "#{item.name} on #{grn.label} was already returned in full (#{history}). Take that line out.")
      end
    end

    # Per item of a receipt, in the item's base unit: what the receipt brought in and what its posted returns took
    # back (except leaves out the return being checked, whose lines are already written). The receipt page shows the
    # same figures, so the return form says what can still go back before the user types.
    def returnable(grn, except: nil)
      taken = PurchaseReturnLine.joins(:purchase_return).where(purchase_returns: { goods_receipt_id: grn.id, status: "posted" })
      taken = taken.where.not(purchase_return_id: except.id) if except
      taken = taken.group(:stock_item_id).sum(:base_quantity)
      grn.lines.group_by(&:stock_item_id).to_h { |item_id, ls| [ item_id, { item: ls.first.stock_item, received: ls.sum(&:base_quantity), returned: taken[item_id] || 0 } ] }
    end

    # 40.0 reads 40, 1.5 stays 1.5.
    def plain(qty) = qty.to_d.round(3).to_s("F").sub(/\.0+\z/, "")
  end
end
