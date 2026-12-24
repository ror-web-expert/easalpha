module InventoryReports
  # Consumption to the ARFAPOS spec: what sales used in the period, net of reversed and edited orders, by ingredient,
  # dish, section and day, with the number of orders each figure came from.
  module Consumption
    module_function

    KINDS = %w[sale packaging sale_return].freeze

    def fmt(x) = BigDecimal(x.to_s).to_s("F")

    def build(branch:, from:, to:, section_id: nil)
      scope = StockLedgerEntry.where(branch_id: branch.id, kind: KINDS, business_day: from..to)
      scope = scope.where(stock_section_id: section_id) if section_id.present?
      total = -scope.sum(:value_minor).to_i
      orders = scope.where(ref_table: "orders").distinct.count(:ref_id)
      share = ->(v) { total.positive? ? (v * 100.0 / total).round(1) : 0.0 }

      ing = scope.group(:stock_item_id, :stock_section_id).pluck(:stock_item_id, :stock_section_id, Arel.sql("SUM(quantity)"), Arel.sql("SUM(value_minor)"), Arel.sql("COUNT(DISTINCT ref_id)"))
      items = StockItem.where(id: ing.map(&:first)).includes(:base_unit).index_by(&:id)
      sections = StockSection.where(id: ing.map { |r| r[1] }).index_by(&:id)
      by_ingredient = ing.filter_map do |item_id, sec_id, qty, value, n|
        i = items[item_id] or next
        { item: StockSerializers.item(i), section_id: sec_id, section_name: sections[sec_id]&.name, used: fmt(-qty), orders: n, cost_minor: -value.to_i, share: share.call(-value.to_i) }
      end.sort_by { |r| -r[:cost_minor] }

      # Packaging is deducted per order, not per dish, so it is its own row.
      dish_rows = scope.group(:ref_line_id, :ref_id, :kind).pluck(:ref_line_id, Arel.sql("SUM(value_minor)"), :ref_id, :kind)
      names = OrderItem.where(id: dish_rows.map(&:first).compact).pluck(:id, :name_snapshot).to_h
      by_dish = dish_rows.group_by { |line_id, _, _, kind| line_id ? (names[line_id] || "Unknown dish") : (kind == "packaging" ? "Packaging" : "Order (no dish)") }.map do |dish, rs|
        v = -rs.sum { |r| r[1].to_i }
        { dish: dish, orders: rs.map { |r| r[2] }.uniq.size, lines: rs.size, cost_minor: v, share: share.call(v) }
      end.sort_by { |r| -r[:cost_minor] }

      by_section = scope.group(:stock_section_id).pluck(:stock_section_id, Arel.sql("SUM(value_minor)"), Arel.sql("COUNT(DISTINCT ref_id)")).map do |sec_id, value, n|
        { section_id: sec_id, section_name: sections[sec_id]&.name || StockSection.find_by(id: sec_id)&.name, orders: n, cost_minor: -value.to_i, share: share.call(-value.to_i) }
      end.sort_by { |r| -r[:cost_minor] }

      by_day = scope.group(:business_day).pluck(:business_day, Arel.sql("SUM(value_minor)"), Arel.sql("COUNT(DISTINCT ref_id)")).sort_by(&:first).map do |day, value, n|
        { day: day, orders: n, cost_minor: -value.to_i, per_order_minor: n.positive? ? (-value.to_i / n) : 0 }
      end

      { from: from, to: to, section_id: section_id, cards: { cost_minor: total, orders: orders, per_order_minor: orders.positive? ? total / orders : 0 },
        by_ingredient: by_ingredient, by_dish: by_dish, by_section: by_section, by_day: by_day }
    end
  end
end
