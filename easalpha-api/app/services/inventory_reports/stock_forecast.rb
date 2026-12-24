module InventoryReports
  # AI Stock Forecast to the ARFAPOS spec: Run Forecast with the spec's Date Range (lookback), Location (branch),
  # Forecast For (days ahead) and Budget Rule. The result is saved as the latest stock_forecast insight, so the page's
  # next load and the dashboard show the same run.
  module StockForecast
    module_function

    def run!(branch:, lookback_days: 30, forecast_days: 7, budget_minor: nil)
      lookback_days = lookback_days.to_i.clamp(1, 365)
      forecast_days = forecast_days.to_i.clamp(1, 90)
      f = Purchasing::Demand.forecast(branch: branch, lookback_days: lookback_days, forecast_days: forecast_days, budget_minor: budget_minor&.to_i)
      rows = f[:rows].map do |r|
        urgency = r[:days_left].nil? ? "ok" : (r[:days_left] <= 2 ? "critical" : (r[:days_left] <= forecast_days ? "soon" : "ok"))
        note = urgency == "critical" ? "Runs out within 2 days at the current pace" : (urgency == "soon" ? "Order before the forecast window ends" : "Covered for the window")
        note = "#{note}; outside the budget" if r.key?(:within_budget) && !r[:within_budget]
        r.merge(urgency: urgency, note: note)
      end
      payload = f.merge(rows: rows, summary: { items: rows.size, critical: rows.count { |r| r[:urgency] == "critical" }, soon: rows.count { |r| r[:urgency] == "soon" }, est_cost_minor: f[:total_cost_minor] })
      today = branch.business_day_for(Time.current)
      AiInsight.create!(branch_id: branch.id, kind: "stock_forecast", from_date: today - lookback_days, to_date: today + forecast_days, payload: payload, engine: "rules", generated_at: Time.current)
    end
  end
end
