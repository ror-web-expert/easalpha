module Api
  module V1
    # Inventory Reports to the ARFAPOS spec (docs/FLOWS.md, "Inventory Reports"). Every report
    # answers on the branch's business day with the same permissions as the stock reports in StockController.
    class InventoryReportsController < BaseController
      include StockBranchGuard # a section_id is taken only from a branch the member works at
      before_action :authenticate!
      before_action -> { require_permission!("stock.view", "stock.actions", "stock.count", "reports.view_all") }
      before_action :section_branch_guard!

      # GET /inventory_reports/daily_sheet?section_id&business_day
      def daily_sheet
        section = params[:section_id].present? ? StockSection.find(params[:section_id]) : StockSection.default_for(current_branch)
        day = params[:business_day].present? ? Date.parse(params[:business_day]) : today
        render json: InventoryReports::DailySheet.build(section: section, day: day)
      end

      # GET /inventory_reports/ledger?from&to&section_id&item_id&who&document_no&q&group&kind&transfers_once&cursor&limit
      def ledger
        rows, cursor = paginate(ledger_scope.includes(:stock_section, stock_item: :base_unit).order(occurred_at: :desc, created_at: :desc))
        render json: { data: InventoryReports::Ledger.serialize(rows), next_cursor: cursor }
      end

      # GET /inventory_reports/ledger_totals  the spec's Movements and Sales value cards for the same filters
      def ledger_totals = render(json: InventoryReports::Ledger.totals(ledger_scope))

      # GET /inventory_reports/consumption?from&to&section_id
      def consumption = render(json: InventoryReports::Consumption.build(branch: current_branch, from: from_day, to: to_day, section_id: params[:section_id].presence))

      # GET /inventory_reports/waste?from&to&section_id&kind=all|waste|adjustments&q
      def waste = render(json: InventoryReports::Waste.build(branch: current_branch, from: from_day, to: to_day, section_id: params[:section_id].presence, kind: params[:kind].presence || "all", q: params[:q].presence))

      # GET /inventory_reports/valuation?as_of&section_id
      def valuation
        as_of = params[:as_of].present? ? Date.parse(params[:as_of]) : today
        render json: InventoryReports::Valuation.build(branch: current_branch, as_of: as_of, section_id: params[:section_id].presence)
      end

      # GET /inventory_reports/prep_batches?from&to&recipe_id
      def prep_batches = render(json: InventoryReports::PrepBatches.build(branch: current_branch, from: from_day, to: to_day, recipe_id: params[:recipe_id].presence))

      # GET /inventory_reports/deduction_summary?from&to  the spec's Orders, Completed and Orders needing a look cards
      def deduction_summary
        orders = Order.where(branch_id: current_branch.id, business_day: from_day..to_day).where.not(status: "draft")
        completed = orders.where(status: %w[paid closed])
        never = completed.where(stock_deducted_at: nil).count
        latest = DeductionAudit.joins(:order).where(orders: { branch_id: current_branch.id, business_day: from_day..to_day }).select("DISTINCT ON (deduction_audits.order_id) deduction_audits.*").order("deduction_audits.order_id, deduction_audits.checked_at DESC")
        flagged = DeductionAudit.unscoped.from(latest, :deduction_audits).where(deduction_audits: { status: %w[missing partial error] }).count
        render json: { from: from_day, to: to_day, orders: orders.count, completed: completed.count, needing_look: never + flagged, never_deducted: never, flagged_audits: flagged }
      end

      # POST /inventory_reports/ai_stock_forecast { lookback_days, forecast_days, budget_minor, branch_id }  the spec's Run Forecast
      def ai_stock_forecast
        branch = params[:branch_id].present? ? Branch.find(params[:branch_id]) : current_branch
        insight = InventoryReports::StockForecast.run!(branch: branch, lookback_days: params[:lookback_days].presence || 30, forecast_days: params[:forecast_days].presence || 7, budget_minor: params[:budget_minor].presence)
        render json: MarketingSerializers.insight(insight)
      end

      private

      def from_day = params[:from].present? ? Date.parse(params[:from]) : today
      def to_day = params[:to].present? ? Date.parse(params[:to]) : today

      def ledger_scope
        InventoryReports::Ledger.scope(branch: current_branch, from: from_day, to: to_day, section_id: params[:section_id].presence, item_id: params[:item_id].presence, who: params[:who].presence,
                                       document_no: params[:document_no].presence, q: params[:q].presence, group: params[:group].presence, kind: params[:kind].presence, transfers_once: params[:transfers_once] == "true")
      end
    end
  end
end
