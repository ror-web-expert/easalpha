module InventoryReports
  # Valuation to the ARFAPOS spec: stock value at average cost as of a business day, by section, by category and per
  # item. "Short" is stock the ledger shows below zero, valued at the same average cost.
  module Valuation
    module_function

    def fmt(x) = BigDecimal(x.to_s).to_s("F")

    def build(branch:, as_of:, section_id: nil)
      sections = StockSection.active.where(branch_id: branch.id).order(:sort_order, :name)
      sections = sections.where(id: section_id) if section_id.present?
      sums = StockLedgerEntry.where(stock_section_id: sections.map(&:id)).where("business_day <= ?", as_of).group(:stock_section_id, :stock_item_id).sum(:quantity)
      items = StockItem.where(id: sums.keys.map(&:last).uniq).includes(:base_unit).index_by(&:id)
      by_section = sections.index_by(&:id)
      rows = sums.filter_map do |(sec_id, item_id), qty|
        i = items[item_id] or next
        next if qty.zero?
        { item: StockSerializers.item(i), section_id: sec_id, section_name: by_section[sec_id]&.name, category: i.category.presence || "Uncategorised", quantity: fmt(qty),
          value_minor: qty.positive? ? (qty * i.avg_cost_minor_per_base).round : 0, short_minor: qty.negative? ? (-qty * i.avg_cost_minor_per_base).round : 0, no_cost: qty.positive? && i.avg_cost_minor_per_base.zero? }
      end
      total = rows.sum { |r| r[:value_minor] }
      share = ->(v) { total.positive? ? (v * 100.0 / total).round(1) : 0.0 }
      group = lambda do |key_of, label_key|
        rows.group_by { |r| key_of.call(r) }.map do |key, rs|
          v = rs.sum { |r| r[:value_minor] }
          { label_key => key, items: rs.count { |r| BigDecimal(r[:quantity]).positive? }, value_minor: v, share: share.call(v), short_minor: rs.sum { |r| r[:short_minor] } }
        end.sort_by { |r| -r[:value_minor] }
      end
      sec_rows = sections.map do |s|
        rs = rows.select { |r| r[:section_id] == s.id }
        v = rs.sum { |r| r[:value_minor] }
        { section: StockSerializers.section(s), items: rs.count { |r| BigDecimal(r[:quantity]).positive? }, value_minor: v, share: share.call(v), short_minor: rs.sum { |r| r[:short_minor] } }
      end
      { as_of: as_of, section_id: section_id,
        cards: { stock_value_minor: total, items_in_stock: rows.map { |r| r[:item][:id] if BigDecimal(r[:quantity]).positive? }.compact.uniq.size,
                 short_value_minor: rows.sum { |r| r[:short_minor] }, no_cost_items: rows.select { |r| r[:no_cost] }.map { |r| r[:item][:id] }.uniq.size },
        by_section: sec_rows, by_category: group.call(->(r) { r[:category] }, :category), items: rows.sort_by { |r| -r[:value_minor] } }
    end
  end
end
