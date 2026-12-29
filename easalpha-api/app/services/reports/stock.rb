module Reports
  # Stock levels, valuation, the daily stock sheet, waste and adjustments, low stock.
  module Stock
    module_function

    def fmt(x) = BigDecimal(x.to_s).to_s

    # Every valuation is quantity times the item's average cost; the cached StockLevel#value_minor only mirrors it.
    def value_of(levels) = levels.joins(:stock_item).sum(Arel.sql("round(stock_levels.quantity * stock_items.avg_cost_minor_per_base)")).to_i

    SHEET_COLUMNS = { "in" => %w[receive transfer_in production_in opening], "out" => %w[transfer_out production_out supplier_return], "waste" => %w[waste],
                      "sale" => %w[sale sale_return packaging], "adjusted" => %w[adjustment count] }.freeze

    # SPEC Stock in Hand: quantity per item and section. With as_of the quantities are rebuilt from the ledger up to
    # that business day (at today's average cost); last_change is the newest ledger entry per item, one grouped query.
    #
    # branch: the branch being viewed. A stock item is shared by every branch, its stock is not. 29 Dec 2026 review
    # (inventory-screens-3, stock-server-8): every branch's levels of an item were added up, so with 10 buns here and
    # 90 at another branch the page said 100, worth ten times its own section cards, listed a section it could not
    # name, and did not flag the bun as below its minimum of 20. Without a branch the whole business is read.
    def levels(branch: nil, section_id: nil, q: nil, low_only: false, as_of: nil)
      items = StockItem.active.includes(:base_unit).order(:name)
      items = items.where("stock_items.name ILIKE :q OR stock_items.sku ILIKE :q OR stock_items.category ILIKE :q", q: ApplicationRecord.contains_pattern(q)) if q.present?
      ids = items.map(&:id)
      by_item = levels_by_item(ids, branch: branch, section_id: section_id, as_of: as_of)
      changes = StockLedgerEntry.where(stock_item_id: ids)
      changes = changes.where(stock_section_id: branch_sections(branch)) if branch
      last_change = changes.group(:stock_item_id).maximum(:occurred_at)
      rows = items.map do |i|
        ls = by_item[i.id] || []
        qty = ls.sum { |l| l[:quantity] }
        { item: StockSerializers.item(i), quantity: fmt(qty), value_minor: (qty * i.avg_cost_minor_per_base).round, below_minimum: i.minimum_qty.positive? && qty < i.minimum_qty,
          negative: qty.negative?, last_change_at: last_change[i.id],
          sections: ls.map { |l| { section_id: l[:section_id], quantity: l[:quantity].to_s, value_minor: (l[:quantity] * i.avg_cost_minor_per_base).round } } }
      end
      rows = rows.select { |r| r[:below_minimum] || r[:negative] } if low_only
      { rows: rows, total_value_minor: rows.sum { |r| r[:value_minor] }, negative_count: rows.count { |r| r[:negative] }, below_minimum_count: rows.count { |r| r[:below_minimum] },
        negative_value_minor: rows.select { |r| r[:negative] }.sum { |r| r[:value_minor] }, items_count: rows.size, archived_count: StockItem.where.not(archived_at: nil).count, as_of: as_of }
    end

    # { item_id => [{ section_id:, quantity: }] } from the cached levels, or from the ledger up to a business day.
    # With a branch, only what stands in that branch's sections.
    def levels_by_item(ids, branch: nil, section_id: nil, as_of: nil)
      if as_of
        entries = StockLedgerEntry.where(stock_item_id: ids).where("business_day <= ?", as_of)
        entries = entries.where(stock_section_id: branch_sections(branch)) if branch
        entries = entries.where(stock_section_id: section_id) if section_id.present?
        entries.group(:stock_item_id, :stock_section_id).sum(:quantity).each_with_object(Hash.new { |h, k| h[k] = [] }) { |((item_id, sec_id), qty), h| h[item_id] << { section_id: sec_id, quantity: qty } }
      else
        levels = (branch ? branch_levels(branch) : StockLevel).where(stock_item_id: ids)
        levels = levels.where(stock_section_id: section_id) if section_id.present?
        levels.group_by(&:stock_item_id).transform_values { |ls| ls.map { |l| { section_id: l.stock_section_id, quantity: l.quantity } } }
      end
    end

    # One branch's levels (its sections), for the branch views.
    def branch_levels(branch) = StockLevel.joins(:stock_section).where(stock_sections: { branch_id: branch.id })

    # The ids of a branch's sections, archived ones too (their rows are history of that branch), as a subquery.
    def branch_sections(branch) = StockSection.where(branch_id: branch.id).select(:id)

    # Items below their minimum in one branch's own stock (its sections), by the one rule of the stock lists and
    # StockItem#below_minimum?: strictly less than the minimum. The dashboard's stock card and the low-stock pill.
    def below_minimum_count(branch)
      held = branch_levels(branch).group(:stock_item_id).sum(:quantity)
      StockItem.active.where("minimum_qty > 0").pluck(:id, :minimum_qty).count { |id, min| (held[id] || 0) < min }
    end

    # Every section of every branch, or only one branch's.
    def valuation(branch: nil)
      sections = StockSection.active.includes(:branch)
      sections = sections.where(branch_id: branch.id) if branch
      sections.map do |s|
        { section: StockSerializers.section(s), value_minor: value_of(StockLevel.where(stock_section_id: s.id)), items: StockLevel.where(stock_section_id: s.id).where.not(quantity: 0).count }
      end
    end

    # SPEC Actual vs Theoretical: counts post the difference between what recipes say should remain and what was found,
    # so over a period the count entries are the variance; waste is shown beside it.
    def actual_vs_theoretical(branch:, from:, to:, section_id: nil)
      entries = StockLedgerEntry.where(branch_id: branch.id, business_day: from..to)
      entries = entries.where(stock_section_id: section_id) if section_id
      counts = entries.where(kind: "count").group(:stock_item_id).sum(:quantity)
      waste = entries.where(kind: "waste").group(:stock_item_id).sum(:quantity)
      sales = entries.where(kind: %w[sale packaging sale_return]).group(:stock_item_id).sum(:quantity)
      closing = StockLedgerEntry.where(branch_id: branch.id).where("business_day <= ?", to)
      closing = closing.where(stock_section_id: section_id) if section_id
      actual = closing.group(:stock_item_id).sum(:quantity)
      ids = (counts.keys + sales.keys).uniq
      items = StockItem.where(id: ids).includes(:base_unit).index_by(&:id)
      rows = ids.filter_map do |id|
        i = items[id] or next
        a = (actual[id] || 0).to_d
        variance = (counts[id] || 0).to_d
        { item: StockSerializers.item(i), unit_code: i.base_unit.code, theoretical: (a - variance).to_s("F"), actual: a.to_s("F"), variance: variance.to_s("F"),
          variance_value_minor: (variance * i.avg_cost_minor_per_base).round, used_by_sales: (-(sales[id] || 0).to_d).to_s("F"), waste: (-(waste[id] || 0).to_d).to_s("F"), counted: counts.key?(id) }
      end.sort_by { |r| -r[:variance_value_minor].abs }
      { from: from, to: to, section_id: section_id, rows: rows, variance_value_minor: rows.sum { |r| r[:variance_value_minor] } }
    end

    # SPEC Valuation & COGS: stock value by section and item plus cost of goods sold for the period from sale movements.
    def valuation_cogs(branch:, from:, to:)
      sold = StockLedgerEntry.where(branch_id: branch.id, kind: %w[sale packaging sale_return], business_day: from..to)
      cogs_by_item = sold.group(:stock_item_id).sum(:value_minor).transform_values { |v| -v }
      items = StockItem.where(id: cogs_by_item.keys).includes(:base_unit).index_by(&:id)
      by_item = cogs_by_item.map { |id, v| items[id] && { item: StockSerializers.item(items[id]), cogs_minor: v } }.compact.sort_by { |r| -r[:cogs_minor] }
      by_category = by_item.group_by { |r| r[:item][:category].presence || "Uncategorised" }.map { |c, rs| { category: c, cogs_minor: rs.sum { |r| r[:cogs_minor] } } }.sort_by { |r| -r[:cogs_minor] }
      # Revenue by the one rule (Reports::Revenue), net of the tax and tips collected, which are not the restaurant's
      # money: the profit and loss's net sales. The stock is this branch's own.
      revenue = Revenue.period(branch: branch, from: from, to: to).income_minor
      cogs = by_item.sum { |r| r[:cogs_minor] }
      { from: from, to: to, valuation: valuation(branch: branch), stock_value_minor: value_of(branch_levels(branch)), cogs_minor: cogs, revenue_minor: revenue,
        gross_margin_percent: revenue.positive? ? ((revenue - cogs) * 100.0 / revenue).round(1) : nil, cogs_by_category: by_category, cogs_by_item: by_item.first(50) }
    end

    # Opening, in, out, waste, sale, adjusted, closing per item for one section and business day.
    def daily_sheet(section:, day:)
      entries = StockLedgerEntry.where(stock_section_id: section.id)
      opening = entries.where("business_day < ?", day).group(:stock_item_id).sum(:quantity)
      today = entries.where(business_day: day).group(:stock_item_id, :kind).sum(:quantity)
      item_ids = (opening.keys + today.keys.map(&:first)).uniq
      items = StockItem.where(id: item_ids).includes(:base_unit).index_by(&:id)
      rows = item_ids.filter_map do |id|
        item = items[id] or next
        cols = SHEET_COLUMNS.transform_values { |kinds| kinds.sum { |k| today[[ id, k ]] || 0 } }
        open = opening[id] || 0
        close = open + cols.values.sum
        { item: StockSerializers.item(item), opening: fmt(open), in: fmt(cols["in"]), out: fmt(cols["out"]), waste: fmt(cols["waste"]), sale: fmt(cols["sale"]), adjusted: fmt(cols["adjusted"]),
          closing: fmt(close), closing_value_minor: (close * item.avg_cost_minor_per_base).round }
      end.sort_by { |r| r[:item][:name] }
      { section: StockSerializers.section(section), business_day: day, rows: rows, closing_value_minor: rows.sum { |r| r[:closing_value_minor] } }
    end

    # One branch's waste and adjustments, as the Financial report's waste is the branch's own.
    def waste(branch:, from:, to:, group_by: "reason")
      scope = StockLedgerEntry.where(branch_id: branch.id, kind: %w[waste adjustment count], business_day: from..to, reverses_entry_id: nil, reversed_by_entry_id: nil).includes(:stock_item, :stock_section)
      groups = scope.group_by { |e| group_by == "item" ? e.stock_item.name : (e.reason.presence || e.kind) }
      rows = groups.map do |key, es|
        { key: key, entries: es.size, quantity: fmt(es.sum(&:quantity)), value_minor: es.sum(&:value_minor), waste_value_minor: es.select { |e| e.kind == "waste" }.sum(&:value_minor) }
      end.sort_by { |r| r[:value_minor] }
      { from: from, to: to, group_by: group_by, rows: rows, total_value_minor: rows.sum { |r| r[:value_minor] },
        entries: scope.order(occurred_at: :desc).limit(200).map { |e| StockSerializers.ledger_entry(e) } }
    end
  end
end
