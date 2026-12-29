require "rails_helper"

# 29 Dec 2026 review of the Meal Plans page. (1) A dish whose only meals were cancelled showed the remove icon (its
# count was back to 0), but the cancelled meal still points at the dish: removing it, or deleting the plan, broke a
# foreign key and answered 500. (2) Saving a plan looked every dish up among the active products, so one dish switched
# off in the menu made "Copy from the day before" fail with "Not found" half way through the sessions, and made a
# plan that already held the dish impossible to save.
RSpec.describe "Canteen meal plans: editing", type: :request do
  let!(:owner) { signup_business(name: "Steel Works Mess") }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:kiosk) { within(biz) { Device.create!(branch: Branch.first, name: "Kiosk 1", kind: "kiosk", paired_at: Time.current, code: "Q1") } }
  let!(:worker) { within(biz) { Employee.create!(name: "Akbar Ali", phone: "+923001112233", base_salary_minor: 3_000_000, pay_frequency: "monthly", fingerprint_id: "FP-001", fingerprint_enrolled: true, fingerprint_enrolled_at: Time.current) } }
  # Open the whole business day, so a meal at any hour is on today_for(biz).
  let!(:lunch) { within(biz) { MealSession.create!(branch: Branch.first, name: "Lunch", starts_at: "02:01", ends_at: "02:00", sort_order: 1) } }
  let(:today) { today_for(biz) }
  let(:both) { [ { product_id: m[:burger].id, planned_qty: 100, worker_price_minor: 20_000 }, { product_id: m[:chai].id, planned_qty: 50 } ] }

  before do
    within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? }
    api_patch "/api/v1/settings", { values: { "modules.canteen" => true } }, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end

  def save_plan(items, date: today, publish: true)
    api_post "/api/v1/canteen/plans", { meal_session_id: lunch.id, plan_date: date.to_s, items: items, publish: publish }, headers: headers
  end

  def plan_today
    get "/api/v1/canteen/plans?from=#{today}&to=#{today}", headers: headers
    json[:data].find { |p| p[:meal_session_id] == lunch.id }
  end

  def item_of(plan, product) = plan[:items].find { |i| i[:product_id] == product.id }

  def take!(product)
    api_post "/api/v1/canteen/claims", { id: SecureRandom.uuid, fingerprint_id: "FP-001", meal_plan_item_id: item_of(plan_today, product)[:id], token_label: "Q1-#{SecureRandom.hex(2)}" }, headers: device_headers(kiosk)
    expect(response).to have_http_status(:created), response.body
    json[:id]
  end

  def cancel!(claim_id)
    api_post "/api/v1/canteen/claims/#{claim_id}/cancel", { reason: "wrong dish" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end

  def switch_off!(product)
    api_patch "/api/v1/products/#{product.id}", { active: false }, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end

  describe "a dish whose only meal was cancelled" do
    before do
      save_plan(both)
      cancel!(take!(m[:chai]))
      expect(item_of(plan_today, m[:chai])[:claims_count]).to eq(0)
    end

    it "is refused removal in plain words instead of a server error, and the rest of the save is not kept" do
      save_plan([ { product_id: m[:burger].id, planned_qty: 150, worker_price_minor: 20_000 } ])
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error]).to include(code: "canteen.item_has_record", message: "Chai cannot be removed from this plan: a meal of it was taken and then cancelled, and that record is kept.")
      expect(plan_today[:items].map { |i| [ i[:name], i[:planned_qty] ] }).to eq([ [ "Zinger Burger", 100 ], [ "Chai", 50 ] ])
    end

    it "keeps the plan with its record when Delete is pressed" do
      delete "/api/v1/canteen/plans/#{plan_today[:id]}", headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error]).to include(code: "canteen.plan_has_record")
      expect(json[:error][:message]).to include("Unpublish")
      expect(plan_today).to be_present
      # what the message says to do works
      api_post "/api/v1/canteen/plans/#{plan_today[:id]}/unpublish", {}, headers: headers
      expect(response).to have_http_status(:ok), response.body
    end

    it "still removes a dish nobody ever took" do
      save_plan([ { product_id: m[:chai].id, planned_qty: 50 } ])
      expect(response).to have_http_status(:ok), response.body
      expect(json[:items].map { |i| i[:name] }).to eq([ "Chai" ])
    end
  end

  describe "a dish switched off in the menu" do
    it "stays on a plan that already holds it, so the plan can still be changed" do
      save_plan(both)
      take!(m[:chai])
      switch_off!(m[:chai])
      save_plan([ { product_id: m[:burger].id, planned_qty: 150, worker_price_minor: 20_000 }, { product_id: m[:chai].id, planned_qty: 50 } ])
      expect(response).to have_http_status(:ok), response.body
      expect(json[:items].map { |i| [ i[:name], i[:planned_qty], i[:claims_count] ] }).to eq([ [ "Zinger Burger", 150, 0 ], [ "Chai", 50, 1 ] ])
    end

    it "is still refused as a new dish on a plan" do
      switch_off!(m[:chai])
      save_plan(both)
      expect(response).to have_http_status(:not_found)
      expect(plan_today).to be_nil
    end

    it "is left out by Copy from the day before, which copies the rest and says so" do
      dinner = within(biz) { MealSession.create!(branch: Branch.first, name: "Dinner", starts_at: "02:01", ends_at: "02:00", sort_order: 2) }
      save_plan(both, date: today - 1)
      api_post "/api/v1/canteen/plans", { meal_session_id: dinner.id, plan_date: (today - 1).to_s, items: [ { product_id: m[:chai].id, planned_qty: 30 } ], publish: true }, headers: headers
      switch_off!(m[:chai])

      api_post "/api/v1/canteen/plans/copy", { from: (today - 1).to_s, to: today.to_s }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      # Lunch is copied without the chai; Dinner held nothing else, so there is nothing to copy for it
      expect(json).to include(copied: 1, left_out: [ "Chai" ])
      get "/api/v1/canteen/plans?from=#{today}&to=#{today}", headers: headers
      expect(json[:data].map { |p| [ p[:session][:name], p[:status], p[:items].map { |i| [ i[:name], i[:planned_qty], i[:worker_price_minor] ] } ] }).to eq([ [ "Lunch", "draft", [ [ "Zinger Burger", 100, 20_000 ] ] ] ])
    end

    it "copies every session or none when one of them cannot be saved" do
      dinner = within(biz) { MealSession.create!(branch: Branch.first, name: "Dinner", starts_at: "02:01", ends_at: "02:00", sort_order: 2) }
      save_plan(both, date: today - 1)
      api_post "/api/v1/canteen/plans", { meal_session_id: dinner.id, plan_date: (today - 1).to_s, items: [ { product_id: m[:chai].id, planned_qty: 30 } ], publish: true }, headers: headers
      within(biz) { MealPlanItem.joins(:meal_plan).where(meal_plans: { meal_session_id: dinner.id }).update_all(planned_qty: 0) } # a row no save accepts
      api_post "/api/v1/canteen/plans/copy", { from: (today - 1).to_s, to: today.to_s }, headers: headers
      expect(response).to have_http_status(:unprocessable_content), response.body
      get "/api/v1/canteen/plans?from=#{today}&to=#{today}", headers: headers
      expect(json[:data]).to be_empty
    end
  end
end
