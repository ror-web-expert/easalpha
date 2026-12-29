require "rails_helper"

# 29 Dec 2026 review: every business-wide notification was shown to every signed-in member, so a kitchen or rider
# session, refused the sales reports, read the day's net sales in the daily summary by asking for the feed. The owner's
# alerts (day totals, a scheduled report's lines, cash over or short, a big void, a rider's shortfall) are now for the
# members who are also sent them as a push (Push::Notifier::MANAGER_CODES); stock and order alerts stay for everyone.
RSpec.describe "Who reads the owner's alerts in the notification feed", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:kitchen_display) { within(biz) { Device.create!(branch: Branch.first, name: "KDS", kind: "kitchen", paired_at: Time.current) } }
  let(:phone) { within(biz) { Device.create!(branch: Branch.first, name: "Rider phone", kind: "rider", paired_at: Time.current) } }
  let(:kitchen) { auth_headers(add_member!(biz, "kitchen"), app: "kitchen", device: kitchen_display) }
  let(:rider) { auth_headers(add_member!(biz, "rider"), app: "rider", device: phone) }
  let(:cashier_member) { add_member!(biz, "cashier") }
  let(:cashier) { auth_headers(cashier_member, app: "pos") }
  let(:accountant) { auth_headers(add_member!(biz, "accountant")) }
  let(:manager) { auth_headers(add_member!(biz, "manager")) }

  before do
    within(biz) do
      Notification.create!(kind: "daily_summary", title: "Daily summary for 2026-12-28", body: "Main 2026-12-28: 1 orders, net Rs 900, discounts Rs 0, refunds Rs 0, voids 0", link: "/reports?day=2026-12-28")
      Notification.create!(kind: "scheduled_report", title: "Morning report sent to 1 recipient", body: "Sales Rs 45,000", link: "/reports")
      Notification.create!(kind: "cash_short", title: "Cash short on shift close", body: "Bilal: -700 on 2026-12-28", link: "/money/shifts/x")
      Notification.create!(kind: "big_void", title: "Void of Rs 5000 on T-12", body: "Mistake, approved by Sana", link: "/orders/x")
      Notification.create!(kind: "rider_short", title: "Imran short by Rs 300 at settlement", body: "", link: "/riders/x")
      Notification.create!(kind: "low_stock", title: "Chicken is at its minimum", body: "On hand 2 kg, minimum 5.", link: "/inventory/items/#{SecureRandom.uuid}")
      Notification.create!(kind: "qr_order", title: "QR order from table T1", body: "Waiting for a cashier to accept", link: "/orders/y")
      Notification.create!(kind: "note", title: "For the cashier only", user_id: cashier_member.user_id)
    end
  end

  OWNERS_ALERTS = %w[daily_summary scheduled_report cash_short big_void rider_short].freeze

  def kinds(headers, path = "/api/v1/notifications")
    get path, headers: headers
    expect(response).to have_http_status(:ok), response.body
    json[:data].map { |n| n[:kind] }
  end

  it "keeps them from a kitchen, a rider and a cashier session, which are refused the sales reports" do
    [ kitchen, rider, cashier ].each do |headers|
      get "/api/v1/reports/sales", headers: headers
      expect(response).to have_http_status(:forbidden)
      expect(kinds(headers)).to include("low_stock", "qr_order")
      expect(kinds(headers) & OWNERS_ALERTS).to eq([])
      expect(kinds(headers, "/api/v1/notifications/feed") & OWNERS_ALERTS).to eq([])
      expect(response.body).not_to include("net Rs 900")
    end
    expect(kinds(kitchen)).to contain_exactly("low_stock", "qr_order")
    expect(kinds(cashier)).to contain_exactly("low_stock", "qr_order", "note") # a member's own rows are always theirs
  end

  it "counts and clears only what the session can see" do
    get "/api/v1/notifications/feed", headers: kitchen
    expect(json[:counts]).to include(all: 2, unread: 2, stock: 1)
    get "/api/v1/me", headers: kitchen
    expect(json[:unread_notifications]).to eq(2)
    summary = within(biz) { Notification.find_by!(kind: "daily_summary") }
    api_post "/api/v1/notifications/#{summary.id}/read", {}, headers: kitchen
    expect(response).to have_http_status(:not_found)
    delete "/api/v1/notifications/#{summary.id}", headers: kitchen
    expect(response).to have_http_status(:not_found)
    expect(within(biz) { summary.reload.read_at }).to be_nil
  end

  it "shows them to the owner, a manager and an accountant, who are sent them as a push too" do
    [ auth_headers(owner), manager, accountant ].each do |headers|
      expect(kinds(headers)).to include("daily_summary", "scheduled_report", "cash_short", "big_void", "rider_short", "low_stock", "qr_order")
      expect(kinds(headers, "/api/v1/notifications/feed")).to include("daily_summary", "cash_short", "big_void")
    end
    get "/api/v1/me", headers: auth_headers(owner)
    expect(json[:unread_notifications]).to eq(7)
  end
end
