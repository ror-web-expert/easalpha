module Suppliers
  # SPEC Supplier Ledger: Dr and Cr lines typed Purchase, Payment, Adjustment, Return or Opening with a running balance,
  # each linked to its PO; headline tiles; FIFO aging of unpaid receipts; insights and ranking; the payables summary.
  module Ledger
    module_function

    # Credit = we owe the supplier more (purchases, opening, positive adjustments); debit = we owe less (payments, returns).
    def entries(supplier)
      rows = []
      if supplier.opening_balance_minor != 0
        rows << row(at: supplier.created_at, type: "Opening", kind: "opening", amount: supplier.opening_balance_minor, description: "Opening balance", business_day: supplier.created_at.to_date)
      end
      GoodsReceipt.where(supplier_id: supplier.id, status: "posted").includes(:purchase_order).each do |g|
        rows << row(at: g.created_at, type: "Purchase", kind: "receipt", amount: g.total_minor, number: g.label, ref: g.id, business_day: g.business_day, description: g.invoice_ref,
                    po_id: g.purchase_order_id, po_label: g.purchase_order&.label)
      end
      PurchaseReturn.where(supplier_id: supplier.id, status: "posted").includes(goods_receipt: :purchase_order).each do |r|
        rows << row(at: r.created_at, type: "Return", kind: "return", amount: -r.amount_minor, number: r.label, ref: r.id, business_day: r.business_day, description: r.settlement,
                    po_id: r.goods_receipt&.purchase_order_id, po_label: r.goods_receipt&.purchase_order&.label)
        rows << row(at: r.created_at + 1.second, type: "Payment", kind: "refund_received", amount: r.amount_minor, number: r.label, ref: r.id, business_day: r.business_day, description: "cash refund") if r.settlement == "cash_refund"
      end
      SupplierPayment.where(supplier_id: supplier.id).includes(:payment_method, :purchase_order).each do |p|
        rows << row(at: p.created_at, type: "Payment", kind: p.direction == "paid" ? "payment" : "received", amount: p.direction == "paid" ? -p.amount_minor : p.amount_minor, number: p.label, ref: p.id,
                    business_day: p.business_day, description: [ p.payment_method&.code, p.reference ].compact.join(" "), method: p.payment_method&.code, po_id: p.purchase_order_id, po_label: p.purchase_order&.label)
      end
      SupplierAdjustment.where(supplier_id: supplier.id).each do |a|
        rows << row(at: a.created_at, type: "Adjustment", kind: "adjustment", amount: a.amount_minor, ref: a.id, business_day: a.business_day, description: a.reason)
      end
      rows.sort_by! { |e| e[:at] }
      balance = 0
      rows.each { |e| balance += e[:amount_minor]; e[:balance_minor] = balance }
      rows
    end

    def row(at:, type:, kind:, amount:, business_day:, description: nil, number: nil, ref: nil, method: nil, po_id: nil, po_label: nil)
      { at: at, type: type, kind: kind, amount_minor: amount, debit_minor: amount.negative? ? -amount : 0, credit_minor: amount.positive? ? amount : 0, number: number, ref: ref,
        business_day: business_day, description: description, method: method, purchase_order_id: po_id, purchase_order_label: po_label }
    end

    # SPEC headline tiles: opening balance, total purchases, total payments and net balance owed.
    def tiles(supplier, rows = entries(supplier))
      { opening_minor: supplier.opening_balance_minor, purchases_minor: rows.select { |r| r[:kind] == "receipt" }.sum { |r| r[:amount_minor] },
        payments_minor: rows.select { |r| r[:kind] == "payment" }.sum { |r| -r[:amount_minor] }, returns_minor: rows.select { |r| r[:kind] == "return" }.sum { |r| -r[:amount_minor] },
        received_minor: rows.select { |r| r[:kind].in?(%w[received refund_received]) }.sum { |r| r[:amount_minor] }, adjustments_minor: rows.select { |r| r[:kind] == "adjustment" }.sum { |r| r[:amount_minor] },
        balance_minor: rows.last&.dig(:balance_minor) || supplier.opening_balance_minor, cached_balance_minor: supplier.balance_minor, ties_out: (rows.last&.dig(:balance_minor) || supplier.opening_balance_minor) == supplier.balance_minor }
    end

    def adjust!(supplier, amount_minor:, reason:, actor:, branch:)
      raise Api::Errors::BadRequest.new("adjustment.amount", "Amount cannot be zero") if amount_minor.zero?
      raise Api::Errors::BadRequest.new("adjustment.reason", "A reason is required") if reason.blank?
      day = branch.business_day_for(Time.current)
      raise Api::Errors::Conflict.new("day.locked", "#{day} is locked. A manager must reopen it first.") if DayClose.locked?(branch.id, day) # QA B9
      SupplierAdjustment.transaction do
        adj = SupplierAdjustment.create!(supplier: supplier, branch_id: branch.id, amount_minor: amount_minor, reason: reason, business_day: day, by_membership_id: actor&.id)
        supplier.move_balance!(amount_minor)
        Finance::Journal.supplier_adjustment!(adj)
        AuditLog.record(action: "ledger_adjustment", record: adj, after: { supplier: supplier.name, amount_minor: amount_minor, reason: reason })
        adj
      end
    end

    # FIFO aging of what is owed: charges age from their date and credits settle the oldest first.
    #   charges: receipts (received_on), an opening balance owed, adjustments up, money received back from the supplier;
    #   credits: payments, credit notes, adjustments down, an advance the supplier was taken on with.
    # A cash refund is a return and its money in one step and changes nothing owed. 29 Dec 2026 review: the advance (a
    # negative opening balance) was left out and money received back was dropped once it passed what had been paid, so
    # the total disagreed with the balance on the same page; every entry of the ledger now has its side here, so for
    # today the total is the balance. today is the business day now (the caller's branch knows it).
    def aging(supplier, as_of: Date.current, today: Date.current)
      age(aging_books([ supplier ], upto: cutoff(as_of, today))[supplier.id], as_of)
    end

    # 29 Dec 2026 review: an "As of" day in the past only moved the ages. Receipts and payments dated after it were
    # still counted, and the suppliers were chosen by today's balance. A past day now takes only what is dated up to it,
    # for every supplier who owed then (one archived since included). Today, or a later day, counts everything on file
    # whatever its date, so the report keeps agreeing with the balances.
    def aging_report(as_of: Date.current, today: Date.current)
      upto = cutoff(as_of, today)
      suppliers = upto ? Supplier.all.to_a : Supplier.active.where("balance_minor > 0").order(balance_minor: :desc).to_a
      books = aging_books(suppliers, upto: upto)
      aged = suppliers.map { |s| [ s, age(books[s.id], as_of) ] }
      aged = aged.select { |_, a| a["total"].positive? }.sort_by { |s, a| [ -a["total"], s.name ] } if upto
      counts = SupplierSerializers.supplier_counts(aged.map { |s, _| s.id })
      rows = aged.map { |s, a| { supplier: SupplierSerializers.supplier(s, counts: counts), aging: a } }
      totals = %w[current 31_60 61_90 over_90 total].index_with { |k| rows.sum { |r| r[:aging][k] } }
      { as_of: as_of, rows: rows, totals: totals, suppliers_with_due: rows.size }
    end

    # The last day whose entries count, for a day in the past; nil for today or later.
    def cutoff(as_of, today) = as_of < today ? as_of : nil

    # Per supplier, the dated charges and the sum of the credits, read for all the suppliers at once.
    def aging_books(suppliers, upto: nil)
      ids = suppliers.map(&:id)
      books = ids.index_with { { charges: [], credits: 0 } }
      dated = ->(scope, column) { upto ? scope.where(column => ..upto) : scope }
      suppliers.each do |s|
        opening, day = s.opening_balance_minor, s.created_at.to_date
        next if opening.zero? || (upto && day > upto)
        opening.positive? ? books[s.id][:charges] << [ day, opening ] : books[s.id][:credits] -= opening
      end
      dated.call(GoodsReceipt.where(supplier_id: ids, status: "posted"), :received_on).pluck(:supplier_id, :received_on, :total_minor).each { |id, day, amount| books[id][:charges] << [ day, amount ] }
      dated.call(SupplierAdjustment.where(supplier_id: ids), :business_day).pluck(:supplier_id, :business_day, :amount_minor).each do |id, day, amount|
        amount.positive? ? books[id][:charges] << [ day, amount ] : books[id][:credits] -= amount
      end
      dated.call(SupplierPayment.where(supplier_id: ids), :paid_on).pluck(:supplier_id, :paid_on, :direction, :amount_minor).each do |id, day, direction, amount|
        direction == "paid" ? books[id][:credits] += amount : books[id][:charges] << [ day, amount ]
      end
      dated.call(PurchaseReturn.where(supplier_id: ids, status: "posted", settlement: "credit_note"), :returned_on).group(:supplier_id).sum(:amount_minor).each { |id, amount| books[id][:credits] += amount }
      books
    end

    def age(book, as_of)
      remaining = book[:credits]
      buckets = { "current" => 0, "31_60" => 0, "61_90" => 0, "over_90" => 0 }
      book[:charges].sort_by(&:first).each do |day, amount|
        if remaining >= amount
          remaining -= amount
          next
        end
        open_amount = amount - remaining
        remaining = 0
        age = (as_of - day).to_i
        key = age <= 30 ? "current" : age <= 60 ? "31_60" : age <= 90 ? "61_90" : "over_90"
        buckets[key] += open_amount
      end
      buckets.merge("total" => buckets.values.sum)
    end

    def insights(supplier, from: nil, to: nil)
      to ||= Finance::Journal.today
      from ||= to - 90
      receipts = GoodsReceipt.where(supplier_id: supplier.id, status: "posted", received_on: from..to)
      items = GoodsReceiptLine.joins(:goods_receipt).where(goods_receipts: { id: receipts.select(:id) }).includes(:stock_item, :unit).group_by(&:stock_item_id).map do |_, ls|
        { item: StockSerializers.item(ls.first.stock_item), receipts: ls.size, quantity: ls.sum(&:base_quantity).to_s, value_minor: ls.sum(&:line_total_minor),
          last_unit_cost_minor: ls.max_by { |l| l.goods_receipt.received_on }.unit_cost_minor, unit_code: ls.first.unit.code }
      end.sort_by { |r| -r[:value_minor] }
      pays = SupplierPayment.where(supplier_id: supplier.id, direction: "paid", paid_on: from..to)
      { from: from, to: to, purchases_minor: receipts.sum(:total_minor), receipts: receipts.count, returns_minor: PurchaseReturn.where(supplier_id: supplier.id, status: "posted", returned_on: from..to).sum(:amount_minor),
        paid_minor: pays.sum(:amount_minor), payments: pays.count, last_receipt_on: GoodsReceipt.where(supplier_id: supplier.id, status: "posted").maximum(:received_on),
        open_orders: PurchaseOrder.where(supplier_id: supplier.id, status: %w[sent partial]).count, balance_minor: supplier.balance_minor, top_items: items.first(10) }
    end

    # SPEC Supplier Insights: rank suppliers by purchased, paid, outstanding or name, with PO count and last purchase date.
    def ranking(sort: "purchased", from: nil, to: nil)
      suppliers = Supplier.active.to_a
      ids = suppliers.map(&:id)
      receipts = GoodsReceipt.where(supplier_id: ids, status: "posted")
      receipts = receipts.where(received_on: from..to) if from && to
      purchased = receipts.group(:supplier_id).sum(:total_minor)
      last = GoodsReceipt.where(supplier_id: ids, status: "posted").group(:supplier_id).maximum(:received_on)
      pays = SupplierPayment.where(supplier_id: ids, direction: "paid")
      pays = pays.where(paid_on: from..to) if from && to
      paid = pays.group(:supplier_id).sum(:amount_minor)
      pos = PurchaseOrder.where(supplier_id: ids).where.not(status: "cancelled").group(:supplier_id).count
      counts = SupplierSerializers.supplier_counts(ids)
      rows = suppliers.map do |s|
        { supplier: SupplierSerializers.supplier(s, counts: counts), purchased_minor: purchased[s.id] || 0, paid_minor: paid[s.id] || 0, outstanding_minor: s.balance_minor, po_count: pos[s.id] || 0, last_purchase_on: last[s.id] }
      end
      rows = case sort.to_s
      when "paid" then rows.sort_by { |r| -r[:paid_minor] }
      when "outstanding" then rows.sort_by { |r| -r[:outstanding_minor] }
      when "name" then rows.sort_by { |r| r[:supplier][:name].downcase }
      else rows.sort_by { |r| -r[:purchased_minor] }
      end
      { sort: sort, from: from, to: to, rows: rows, totals: { purchased_minor: rows.sum { |r| r[:purchased_minor] }, paid_minor: rows.sum { |r| r[:paid_minor] }, outstanding_minor: rows.sum { |r| r[:outstanding_minor] } } }
    end

    def summary
      { payables_minor: Supplier.active.where("balance_minor > 0").sum(:balance_minor), receivables_minor: -Supplier.active.where("balance_minor < 0").sum(:balance_minor),
        suppliers_with_due: Supplier.active.where("balance_minor > 0").count, suppliers: Supplier.active.count,
        active_suppliers: Supplier.active.where(active: true).count, purchases: GoodsReceipt.where(status: "posted").count,
        open_purchase_orders: PurchaseOrder.where(status: %w[sent partial]).count, open_purchase_orders_minor: PurchaseOrder.where(status: %w[sent partial]).sum(:total_minor),
        received_this_month_minor: GoodsReceipt.where(status: "posted").where("received_on >= ?", Date.current.beginning_of_month).sum(:total_minor),
        paid_this_month_minor: SupplierPayment.where(direction: "paid").where("paid_on >= ?", Date.current.beginning_of_month).sum(:amount_minor) }
    end
  end
end
