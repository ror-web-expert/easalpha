module Stock
  # The stock of an order voided after it was cooked (docs/FLOWS.md 2.10 and 6.6): the food was made and thrown away,
  # so what its recipes use leaves stock as waste and shows in Waste & Adjustments.
  #
  # 29 Dec 2026 review (recipes-costing-server-3, stock-server-3): the void row said "waste", but stock is taken only
  # when an order is completed and the void acted only on an order that had been. An order placed, cooked, served and
  # then voided took nothing out of stock and recorded no waste.
  #
  # Only for an order that has taken no stock yet. One that has (a completed order reopened, its money given back,
  # then voided) keeps its deduction, as before (Stock::Deduction.waste!).
  module VoidWaste
    module_function

    # lines: the order's lines as they stood before the void cancelled them. A line that never reached the kitchen
    # (still pending) was not cooked. Written today, the day the food is thrown away; nothing while taking stock on
    # sales is switched off, as a sale takes nothing then either.
    def record!(order, lines, actor:, reason:)
      return unless Deduction.enabled?
      section_default = StockSection.default_for(order.branch)
      day = order.branch.business_day_for(Time.current)
      note = "Void after cooking: #{reason}"
      entries, missing = [], []
      StockLedgerEntry.transaction do
        lines.reject { |i| i.status == "pending" }.each do |item|
          moves = Deduction.moves_for_item(item)
          next missing << item.name_snapshot if moves.nil?
          Deduction.merge_moves(moves, section_default).each do |m|
            next if m[:quantity].zero?
            entries << Ledger.apply!(section: m[:section], item: m[:stock_item], kind: "waste", quantity: -m[:quantity], actor: actor, ref: order, ref_line_id: item.id,
                                     business_day: day, allow_negative: true, reason: note).entry
          end
        end
        Finance::Journal.stock_entries!(entries, ref: order, description: "Waste #{order.label}: void after cooking", business_day: day) if entries.any?
      end
      Deduction.record!(order, "waste", entries: entries, detail: { reason: note, entries: entries.size, missing: missing.uniq })
    rescue StandardError => e
      # The void itself stands: the order is cancelled whatever happens here. Nothing of a failed run stays (one
      # transaction), and the audit row tells a manager to record the waste by hand.
      Rails.logger.error("[stock] waste for voided order #{order.id} failed: #{e.class} #{e.message}")
      Deduction.record!(order, "error", detail: { error: e.message, reason: note })
    end
  end
end
