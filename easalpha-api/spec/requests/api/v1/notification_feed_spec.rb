require "rails_helper"

# ARFAPOS Notifications (24 Dec 2026): the feed's tabs and counts, the stock alert's item details, Clear All and Delete.
RSpec.describe "Notification feed", type: :request do
  let!(:owner) { signup_business(modules: false) }
  let(:headers) { auth_headers(owner) }

  it "pages the tabs with counts and names the stock item on a stock alert" do
    within(owner.business) do
      branch = owner.business.branches.first
      Unit.seed_defaults!
      kitchen = StockSection.default_for(branch)
      g = Unit.find_by!(code: "g")
      chicken = StockItem.create!(name: "Chicken", sku: "CHK", category: "Meat", base_unit: g, purchase_unit: g, minimum_qty: 2000)
      StockLevel.create!(stock_section: kitchen, stock_item: chicken, quantity: 500)
      Notification.create!(kind: "low_stock", title: "Chicken is at its minimum", body: "On hand 500 g", link: "/inventory/items/#{chicken.id}")
      Notification.create!(kind: "cash_short", title: "Cash short", body: "Rs 500", link: "/money/shifts/1", read_at: Time.current)
      Notification.create!(kind: "big_void", title: "Void", body: "x", link: "/orders/1", user_id: owner.user_id)
    end
    get "/api/v1/notifications/feed", headers: headers
    expect(response).to have_http_status(:ok)
    expect(json[:counts]).to eq(all: 3, unread: 2, stock: 1, expiry: 0)
    expect(json[:data].size).to eq(3)
    stock = json[:data].find { |r| r[:kind] == "low_stock" }
    expect(stock[:severity]).to eq("warning")
    expect(stock[:item]).to include(name: "Chicken", sku: "CHK", on_hand: "500.0", unit: "g")
    expect(json[:data].find { |r| r[:kind] == "big_void" }[:severity]).to eq("danger")

    get "/api/v1/notifications/feed", params: { tab: "stock" }, headers: headers
    expect(json[:data].map { |r| r[:kind] }).to eq([ "low_stock" ])
    get "/api/v1/notifications/feed", params: { tab: "unread" }, headers: headers
    expect(json[:data].size).to eq(2)
  end

  it "deletes one row and clears a tab" do
    ids = within(owner.business) do
      [ Notification.create!(kind: "low_stock", title: "A", link: "/inventory/items/x").id,
        Notification.create!(kind: "cash_short", title: "B", link: "/money/shifts/1").id ]
    end
    delete "/api/v1/notifications/#{ids.first}", headers: headers
    expect(response).to have_http_status(:no_content)
    api_post "/api/v1/notifications/clear_all", { tab: "all" }, headers: headers
    expect(response).to have_http_status(:ok)
    expect(json[:deleted]).to eq(1)
    expect(json[:counts][:all]).to eq(0)
  end

  it "searches the audit log by text" do
    within(owner.business) { AuditLog.record(action: "settings_change", table_name: "businesses", record_id: owner.business.id, before: {}, after: { "pos.kds.timeout_minutes" => 12 }) }
    get "/api/v1/audit_logs", params: { q: "kds.timeout" }, headers: headers
    expect(response).to have_http_status(:ok)
    expect(json[:data].map { |r| r[:action] }).to include("settings_change")
    get "/api/v1/audit_logs", params: { q: "nothing-like-this" }, headers: headers
    expect(json[:data]).to eq([])
  end
end
