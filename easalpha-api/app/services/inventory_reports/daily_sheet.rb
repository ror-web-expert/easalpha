module InventoryReports
  # Daily Stock Sheet to the ARFAPOS spec: per item for one section and business day, with transfers split from other
  # receipts, the quantity on hand right now and what the day's sales cost. Closing = opening + transfer in + received
  # - transfer out - other out - waste - sale +/- adjusted.
  module DailySheet
    module_function

    COLUMNS = { "transfer_in" => %w[transfer_in], "received" => %w[receive production_in opening], "transfer_out" => %w[transfer_out], "other_out" => %w[production_out supplier_return],
                "waste" => %w[waste], "sale" => %w[sale sale_return packaging], "adjusted" => %w[adjustment count] }.freeze
    MOVING = %w[transfer_in received transfer_out other_out waste sale adjusted].freeze

    def fmt(x) = BigDecimal(x.to_s).to_s("F")

    def build(section:, day:)
      entries = StockLedgerEntry.where(stock_section_id: section.id)
      opening = entries.where("business_day < ?", day).group(:stock_item_id).sum(:quantity)
      today = entries.where(business_day: day).group(:stock_item_id, :kind).sum(:quantity)
      sale_cost = entries.where(business_day: day, kind: %w[sale sale_return packaging]).group(:stock_item_id).sum(:value_minor)
      waste_cost = entries.where(business_day: day, kind: "waste").group(:stock_item_id).sum(:value_minor)
      now = StockLevel.where(stock_section_id: section.id).pluck(:stock_item_id, :quantity).to_h
      item_ids = (opening.keys + today.keys.map(&:first)).uniq
      items = StockItem.where(id: item_ids).includes(:base_unit).index_by(&:id)
      rows = item_ids.filter_map do |id|
        item = items[id] or next
        cols = COLUMNS.transform_values { |kinds| kinds.sum { |k| today[[ id, k ]] || 0 } }
        open = opening[id] || 0
        close = open + cols.values.sum
        { item: StockSerializers.item(item), opening: fmt(open), transfer_in: fmt(cols["transfer_in"]), transfer_out: fmt(cols["transfer_out"]), received: fmt(cols["received"]), other_out: fmt(cols["other_out"]),
          waste: fmt(cols["waste"]), sale: fmt(cols["sale"]), adjusted: fmt(cols["adjusted"]), closing: fmt(close), now: fmt(now[id] || 0),
          sale_cost_minor: -(sale_cost[id] || 0).to_i, waste_value_minor: -(waste_cost[id] || 0).to_i, closing_value_minor: (close * item.avg_cost_minor_per_base).round,
          moved: MOVING.any? { |c| cols[c] != 0 } }
      end.sort_by { |r| r[:item][:name] }
      { section: StockSerializers.section(section), business_day: day, rows: rows,
        cards: { items: rows.size, moved: rows.count { |r| r[:moved] }, sale_cost_minor: rows.sum { |r| r[:sale_cost_minor] }, waste_value_minor: rows.sum { |r| r[:waste_value_minor] },
                 closing_value_minor: rows.sum { |r| r[:closing_value_minor] }, below_zero: rows.count { |r| BigDecimal(r[:closing]).negative? } } }
    end
  end
end
