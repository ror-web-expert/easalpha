module Reports
  # ARFAPOS Reports > Business Overview: today against yesterday, this week and month against the last, a four-point
  # health score, and the four lists an owner checks first. Every figure is by business day and follows
  # Reports::Revenue (sales on their day, refunds on theirs). Gross margin comes from sale stock movements, as the
  # Valuation & COGS report does, so it reads "-" until recipes deduct stock.
  module BusinessOverview
    module_function

    def build(branch, day = nil)
      day ||= branch.business_day_for(Time.current)
      today = Sales.new(branch: branch, from: day, to: day)
      t = today.overview
      y = Sales.new(branch: branch, from: day - 1, to: day - 1).overview
      week_from = day.beginning_of_week
      this_week = Sales.new(branch: branch, from: week_from, to: day).overview
      last_week = Sales.new(branch: branch, from: week_from - 7, to: day - 7).overview
      this_month = Sales.new(branch: branch, from: day.beginning_of_month, to: day).overview
      last_month_day = [ day - 1.month, (day - 1.month).end_of_month ].min
      last_month = Sales.new(branch: branch, from: last_month_day.beginning_of_month, to: last_month_day).overview
      cogs = Stock.valuation_cogs(branch: branch, from: day, to: day)
      # No cost movements yet means no margin figure, not a 100% one.
      margin = cogs[:cogs_minor].positive? ? cogs[:gross_margin_percent] : nil
      # The same income the margin is a share of: sales before tax and tips. 29 Dec 2026 review (reports-server-2):
      # the profit was taken from sales including tax, so "Gross Margin 55.6%" stood over a gross profit of 61.7%.
      gross_profit = cogs[:cogs_minor].positive? ? cogs[:revenue_minor] - cogs[:cogs_minor] : nil
      statuses = today.all.where.not(status: %w[draft held]).group(:status).count
      completed = Orders::SpecStatus::STATUS_MAP["completed"].sum { |s| statuses[s].to_i }
      cancelled = Orders::SpecStatus::REPORT_MAP["cancelled"].sum { |s| statuses[s].to_i }
      pending = Orders::SpecStatus::OPEN.sum { |name| Orders::SpecStatus::STATUS_MAP[name].sum { |s| statuses[s].to_i } }
      low_stock = low_stock_items(branch)
      active_staff = Attendance.where(business_day: day).where.not(checked_in_at: nil).distinct.count(:employee_id)
      active_staff = Shift.open.where(branch_id: branch.id).distinct.count(:cashier_membership_id) if active_staff.zero?
      revenue_growth = Dashboard.pct(t[:revenue_minor], y[:revenue_minor])
      health = {
        revenue_growth: revenue_growth.present? && revenue_growth >= 0,
        gross_margin: margin.present? && margin >= 0,
        low_stock: low_stock.empty?,
        order_volume: t[:orders] >= y[:orders] && t[:orders].positive?
      }
      {
        business_day: day,
        today: { revenue_minor: t[:revenue_minor], orders: t[:orders], average_order_minor: t[:average_order_minor],
                 gross_margin_percent: margin, gross_profit_minor: gross_profit,
                 active_customers: t[:customers], total_customers: Customer.active.where(is_walk_in: false).count,
                 active_staff: active_staff, completed: completed, pending: pending, cancelled: cancelled },
        yesterday: { revenue_minor: y[:revenue_minor], orders: y[:orders] },
        change_vs_yesterday_percent: revenue_growth,
        week: { this_minor: this_week[:revenue_minor], last_minor: last_week[:revenue_minor], change_percent: Dashboard.pct(this_week[:revenue_minor], last_week[:revenue_minor]) },
        month: { this_minor: this_month[:revenue_minor], last_minor: last_month[:revenue_minor], change_percent: Dashboard.pct(this_month[:revenue_minor], last_month[:revenue_minor]) },
        health: health.merge(positive: health.values.count(true), of: health.size),
        top_products: Sales.new(branch: branch, from: day - 6, to: day).items(limit: 5),
        recent_orders: Order.where(branch_id: branch.id).where.not(status: %w[draft held]).order(created_at: :desc).limit(6).map { |o| OrderSerializers.summary(o) },
        low_stock: low_stock.first(6),
        # Pending payments: orders still owed money, newest first.
        pending_payments: Order.where(branch_id: branch.id).where.not(status: %w[draft held voided refunded]).where(payment_status: %w[unpaid partial]).order(created_at: :desc).limit(6).map { |o| OrderSerializers.summary(o) }
      }
    end

    def low_stock_items(branch)
      held = Stock.branch_levels(branch).group(:stock_item_id).sum(:quantity)
      StockItem.active.where("minimum_qty > 0").includes(:base_unit).filter_map do |i|
        qty = held[i.id] || 0
        next unless qty < i.minimum_qty
        { id: i.id, name: i.name, quantity: qty.to_d.to_s("F").sub(/\.0\z/, ""), minimum_qty: i.minimum_qty.to_d.to_s("F").sub(/\.0\z/, ""), unit: i.base_unit&.code }
      end.sort_by { |r| r[:quantity].to_d / [ r[:minimum_qty].to_d, 1 ].max }
    end
  end
end
