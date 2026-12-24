module InventoryReports
  # Waste & Adjustments to the ARFAPOS spec: stock thrown away, corrected or found by counts, as entries, by reason
  # and by item, with waste, adjusted down and adjusted up told apart.
  module Waste
    module_function

    KINDS = { "all" => %w[waste adjustment count], "waste" => %w[waste], "adjustments" => %w[adjustment count] }.freeze

    def fmt(x) = BigDecimal(x.to_s).to_s("F")

    def build(branch:, from:, to:, section_id: nil, kind: "all", q: nil)
      scope = StockLedgerEntry.where(branch_id: branch.id, kind: KINDS[kind] || KINDS["all"], business_day: from..to, reverses_entry_id: nil, reversed_by_entry_id: nil)
      scope = scope.where(stock_section_id: section_id) if section_id.present?
      scope = scope.joins(:stock_item).where("stock_items.name ILIKE :q OR stock_ledger_entries.reason ILIKE :q", q: ApplicationRecord.contains_pattern(q)) if q.present?
      entries = scope.includes(:stock_section, stock_item: :base_unit).order(occurred_at: :desc).to_a
      waste = entries.select { |e| e.kind == "waste" }
      adjustments = entries - waste
      cards = { waste_value_minor: -waste.sum(&:value_minor), adjusted_down_minor: -adjustments.select { |e| e.value_minor.negative? }.sum(&:value_minor),
                adjusted_up_minor: adjustments.select { |e| e.value_minor.positive? }.sum(&:value_minor), entries: entries.size }
      group = lambda do |by|
        entries.group_by { |e| by.call(e) }.map do |key, es|
          { key: key, entries: es.size, quantity: fmt(es.sum(&:quantity)), value_minor: es.sum(&:value_minor), waste_value_minor: es.select { |e| e.kind == "waste" }.sum(&:value_minor) }
        end.sort_by { |r| r[:value_minor] }
      end
      { from: from, to: to, kind: kind, cards: cards, entries: InventoryReports::Ledger.serialize(entries.first(500)),
        by_reason: group.call(->(e) { e.reason.presence || e.kind.humanize }), by_item: group.call(->(e) { e.stock_item.name }) }
    end
  end
end
