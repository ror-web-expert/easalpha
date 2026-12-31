module Api
  module V1
    class ReportsController < BaseController
      include CashBranchGuard

      before_action -> { require_permission!("reports.view_all", "reports.view_branch", "reports.view_own") }
      before_action :set_range, except: :dashboard

      def dashboard
        require_permission!("reports.view_all", "reports.view_branch")
        day = params[:business_day].present? ? Date.parse(params[:business_day]) : nil
        render json: Reports::Dashboard.build(current_branch, day)
      end

      # GET /reports/till_day?from=YYYY-MM-DD  the till's Daily sales popup: one business day. The money accounts (the Cash
      # and Day book tabs) only for a member who may see finance.
      def till_day
        money = current_membership.can?("finance.view") || current_membership.can?("reports.view_all")
        render json: Reports::TillDay.build(branch: current_branch, day: @from, accounts: money ? own_branch_accounts(PaymentAccount.active) : nil)
      end

      # GET /reports/dashboard/spec?period=today|yesterday|7d|30d|month|custom&from&to  SPEC KPI cards, charts and pills
      def dashboard_spec
        require_permission!("reports.view_all", "reports.view_branch", "DASHBOARD", "VIEW_DAILY_SALES")
        render json: Reports::Dashboard.spec(current_branch, period: params[:period].presence || "today", from: params[:from], to: params[:to])
      end

      # GET /reports/dashboard/all?period&from&to[&fresh=1]  Review 6: the dashboard's KPI cards (spec) and its extras
      # in one response instead of two round trips, cached per business, branch, business day and period. The key also
      # carries the branch's latest order change, so a new or edited order shows at once; anything else (expenses,
      # khata, shifts) is at most a minute old, and the page's Refresh button asks for a fresh copy.
      def dashboard_all
        require_permission!("reports.view_all", "reports.view_branch", "DASHBOARD", "VIEW_DAILY_SALES")
        period = params[:period].presence || "today"
        extras_ok = current_membership.can?("reports.view_all") || current_membership.can?("reports.view_branch")
        build = lambda do
          extras = extras_ok ? Reports::Dashboard.build(current_branch) : nil
          { spec: Reports::Dashboard.spec(current_branch, period: period, from: params[:from], to: params[:to]), extras: extras }
        end
        return render(json: build.call) if ActiveModel::Type::Boolean.new.cast(params[:fresh])
        stamp = Order.where(branch_id: current_branch.id).maximum(:updated_at)&.to_f
        key = [ "dashboard/all/v1", current_business.id, current_branch.id, extras_ok, current_branch.business_day_for(Time.current).iso8601, period, params[:from], params[:to], stamp ]
        render json: Rails.cache.fetch(key, expires_in: 60.seconds) { build.call }
      end

      def overview = render(json: report.overview)
      # GET /reports/business_overview  ARFAPOS Reports home: today against yesterday, week and month, health score, four lists.
      def business_overview = render(json: Reports::BusinessOverview.build(current_branch))
      def by_day = render(json: { from: @from, to: @to, data: report.by_day })
      def by_hour = render(json: { from: @from, to: @to, data: report.by_hour })
      def items = render(json: { from: @from, to: @to, data: report.items(limit: (params[:limit].presence || 50).to_i) })
      def categories = render(json: { from: @from, to: @to, data: report.categories })
      def cashiers = render(json: { from: @from, to: @to, data: report.cashiers })
      def order_takers = render(json: { from: @from, to: @to, data: report.order_takers })
      # GET /reports/order_takers/daily  one row per waiter and business day (docs/FLOWS.md)
      def order_takers_daily = render(json: { from: @from, to: @to, data: report.order_takers_daily })
      def voids = render(json: report.voids.merge(from: @from, to: @to))
      def discounts = render(json: report.discounts.merge(from: @from, to: @to))
      def modified = render(json: { from: @from, to: @to, data: report.modified })
      def customers = render(json: { from: @from, to: @to, data: report.customers })
      # Without a branch or all-reports permission a cashier sees their own shifts only.
      def shifts = render(json: { from: @from, to: @to, data: report.shifts(only_membership_id: (current_membership.can?("reports.view_all") || current_membership.can?("reports.view_branch")) ? nil : current_membership.id) })
      # SPEC Cashier Till and Delivery Riders reports
      def cashier_till = render(json: Reports::CashierTill.run(branch: current_branch, from: @from, to: @to))
      # SPEC report catalogue (Phase 7)
      def grand_spec = render(json: Reports::Catalogue.grand(branch: current_branch, from: @from, to: @to))
      def sales = render(json: Reports::Catalogue.sales_detail(branch: current_branch, from: @from, to: @to, cursor: params[:cursor], limit: params[:limit], order_type: params[:order_type], source: params[:source]).merge(from: @from, to: @to))
      def sales_calendar = render(json: Reports::Catalogue.calendar(branch: current_branch, month: params[:month].present? ? Date.parse("#{params[:month]}-01") : today.beginning_of_month))
      def operations = render(json: Reports::Catalogue.operations(branch: current_branch, from: @from, to: @to))
      def vouchers = render(json: Marketing::Vouchers.report(branch: current_branch, from: @from, to: @to))
      def loyalty_points = render(json: Reports::Catalogue.loyalty_points(branch: current_branch, from: @from, to: @to))
      def regular_discounts = render(json: Marketing::RegularDiscounts.report(branch: current_branch, from: @from, to: @to))
      def membership_cards = render(json: Marketing::MembershipCards.report(branch: current_branch, from: @from, to: @to, card_type_id: params[:card_type_id]))
      def ai_pricing
        i = Ai::Insights.latest("pricing", branch: current_branch)
        i = Ai::Insights.pricing!(branch: current_branch) if i.nil? || params[:refresh] == "true"
        render json: MarketingSerializers.insight(i)
      end
      def ai_stock_forecast
        i = Ai::Insights.latest("stock_forecast", branch: current_branch)
        i = Ai::Insights.stock_forecast!(branch: current_branch) if i.nil? || params[:refresh] == "true"
        render json: MarketingSerializers.insight(i)
      end
      def riders = render(json: Reports::Riders.run(branch: current_branch, from: @from, to: @to))

      # ARFAPOS report catalogue (docs/FLOWS.md): GET /reports/arfapos/:report
      ARFAPOS = %w[sales grand_detail financial products categories order_takers cashiers cashier_till_extras customer_ledger operations order_changes riders vouchers loyalty regular_discounts].freeze
      # Fixed name -> method table so the URL never picks a method by reflection (brakeman: Dangerous Send).
      ARFAPOS_CALLS = (ARFAPOS + %w[calendar_extras calendar_day order_taker_daily]).to_h { |n| [ n, Reports::Arfapos.method(n) ] }.freeze
      def arfapos
        name = params[:report].to_s
        call = ARFAPOS_CALLS[name] or raise Api::Errors::NotFound.new("report.unknown", "No such report")
        args = { branch: current_branch }
        args.merge!(from: @from, to: @to) unless %w[customer_ledger calendar_extras calendar_day order_taker_daily].include?(name)
        args[:month] = params[:month].present? ? Date.parse("#{params[:month]}-01") : current_branch.business_day_for(Time.current).beginning_of_month if name == "calendar_extras"
        args[:day] = params[:day].present? ? Date.parse(params[:day].to_s) : current_branch.business_day_for(Time.current) if %w[calendar_day order_taker_daily].include?(name)
        p = params.permit(:order_taker, :cashier, :category, :q, :staff, :order_type, :event, :rider_id, :status, :kind, :batch_id, :movement, :tier_id).to_h.symbolize_keys
        allowed = call.parameters.filter_map { |kind, key| key if kind == :key }
        render json: call.call(**args, **p.slice(*allowed))
      end

      # One payload for the printed daily or monthly report.
      def grand
        r = report
        render json: { from: @from, to: @to, spec: Reports::Catalogue.grand(branch: current_branch, from: @from, to: @to), overview: r.overview, by_day: r.by_day, items: r.items(limit: 20), categories: r.categories, cashiers: r.cashiers, voids: r.voids.except(:rows), discounts: r.discounts.except(:rows), shifts: r.shifts }
      end

      private

      def set_range
        today = current_branch.business_day_for(Time.current)
        @from = params[:from].present? ? Date.parse(params[:from]) : today
        @to = params[:to].present? ? Date.parse(params[:to]) : @from
        raise Api::Errors::BadRequest.new("report.range", "Range cannot exceed 366 days") if (@to - @from).to_i > 366
        raise Api::Errors::Forbidden.new("permission.denied", "Only your own shift is visible") if !current_membership.can?("reports.view_all") && !current_membership.can?("reports.view_branch") && action_name != "shifts"
      rescue Date::Error
        raise Api::Errors::BadRequest.new("report.range", "Dates must be YYYY-MM-DD")
      end

      def report = Reports::Sales.new(branch: current_branch, from: @from, to: @to)
    end
  end
end
