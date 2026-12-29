require "rails_helper"

# 29 Dec 2026 review: two ways a default Cashier (discount limit 10%, anything above needs a manager's PIN) gave any
# discount with no PIN at all. customers.manage, which the Cashier holds to add customers, also made and changed
# membership card types: a 99% card, given to a customer, sold Rs 900 of food for Rs 9. And POST
# /customers/:id/loyalty/adjust asked for approval of customers.manage itself, which the caller had just been checked
# for, so the manager's PIN the admin page asks for was never needed: 100,000 points, then half the bill paid in points.
RSpec.describe "A cashier's discount limit holds on membership cards and loyalty points", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let!(:menu) { build_menu!(biz, with_tax: false) }
  let!(:till) { within(biz) { Device.create!(branch: menu[:branch], name: "Till 1", kind: "till", paired_at: Time.current) } }
  let!(:cashier) { add_member!(biz, "cashier", pin: "2468") }
  let!(:manager) { add_member!(biz, "manager", pin: "1357") }
  let(:ch) { auth_headers(cashier, app: "pos", device: till) }
  let(:customer) { within(biz) { Customer.create!(name: "Friend", phone: "+923001110001") } }

  def order_for(customer_id, as: ch)
    api_post "/api/v1/orders", { order_type: "takeaway", customer_id: customer_id, lines: [ { product_id: menu[:burger].id, quantity: 2 } ] }, headers: as
    expect(response).to have_http_status(:created), response.body
    json
  end

  it "starts from the Cashier the docs describe" do
    expect(cashier.can?("customers.manage")).to be true
    expect(%w[settings.manage MARKETING discounts.above_limit].map { |c| cashier.can?(c) }).to eq([ false, false, false ])
    order = order_for(customer.id)
    api_post "/api/v1/orders/#{order[:id]}/discounts", { kind: "percent", value: 99, reason: "friend" }, headers: ch
    expect(response).to have_http_status(:forbidden)
    expect(json[:error][:code]).to eq("approval.required")
  end

  describe "membership card types" do
    let(:gold) do
      api_post "/api/v1/membership_card_types", { name: "Gold", kind: "percent", value: 5 }, headers: headers
      expect(response).to have_http_status(:created), response.body
      json
    end

    it "are not a cashier's to make: no 99% card, and the next order keeps its price" do
      expect do
        api_post "/api/v1/membership_card_types", { name: "Friends", kind: "percent", value: 99 }, headers: ch
      end.not_to(change { within(biz) { MembershipCardType.count } })
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("permission.denied")
      expect(order_for(customer.id)).to include(subtotal_minor: 90_000, discount_minor: 0, total_minor: 90_000)
    end

    it "are not a cashier's to raise, switch or remove" do
      api_patch "/api/v1/membership_card_types/#{gold[:id]}", { value: 99 }, headers: ch
      expect(response).to have_http_status(:forbidden), response.body
      delete "/api/v1/membership_card_types/#{gold[:id]}", headers: ch
      expect(response).to have_http_status(:forbidden), response.body
      expect(within(biz) { MembershipCardType.find(gold[:id]) }).to have_attributes(value: 5, archived_at: nil, active: true)
    end

    it "leave the cashier the desk work: reading the types, giving a customer a card the owner made, suspending it" do
      get "/api/v1/membership_card_types", headers: ch
      expect(response).to have_http_status(:ok), response.body
      api_post "/api/v1/membership_cards", { customer_id: customer.id, card_type_id: gold[:id] }, headers: ch
      expect(response).to have_http_status(:created), response.body
      card = json[:id]
      expect(order_for(customer.id)).to include(subtotal_minor: 90_000, discount_minor: 4_500, total_minor: 85_500)
      api_patch "/api/v1/membership_cards/#{card}", { status: "suspended" }, headers: ch
      expect(response).to have_http_status(:ok), response.body
    end

    it "stay with Settings and Marketing, as regular discounts and vouchers are" do
      expect(manager.can?("MARKETING")).to be true
      api_post "/api/v1/membership_card_types", { name: "Student", kind: "percent", value: 10 }, headers: auth_headers(manager)
      expect(response).to have_http_status(:created), response.body
      api_patch "/api/v1/membership_card_types/#{gold[:id]}", { value: 7 }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      delete "/api/v1/membership_card_types/#{gold[:id]}", headers: auth_headers(manager)
      expect(response).to have_http_status(:no_content)
    end
  end

  describe "POST /customers/:id/loyalty/adjust" do
    before do
      api_patch "/api/v1/loyalty/settings", { loyalty_enabled: true }, headers: headers
      expect(response).to have_http_status(:ok), response.body
    end

    def adjust(body, as: ch)
      api_post "/api/v1/customers/#{customer.id}/loyalty/adjust", { points: 100_000, note: "x" }.merge(body), headers: as
      response.status
    end

    def points = within(biz) { customer.reload.loyalty_points }

    it "asks a cashier for a manager's PIN, naming the step, and credits nothing without it" do
      expect(adjust({})).to eq(403), response.body
      expect(json[:error][:code]).to eq("approval.required")
      expect(json[:error][:details][:permissions]).to eq([ "discounts.above_limit" ])
      expect(points).to eq(0)
      # Another cashier's PIN approves nothing, and neither does the cashier's own.
      add_member!(biz, "cashier", pin: "9753")
      expect(adjust({ approver_pin: "9753", approval_codes: [ "discounts.above_limit" ] })).to eq(403)
      expect(adjust({ approver_pin: "2468", approval_codes: [ "discounts.above_limit" ] })).to eq(403)
      expect(points).to eq(0)
    end

    it "credits the points with the manager's PIN, and the audit log names both" do
      expect(adjust({ approver_pin: "1357", approval_codes: [ "discounts.above_limit" ] })).to eq(201), response.body
      expect(json[:points]).to eq(100_000)
      log = within(biz) { AuditLog.where(action: "loyalty_adjust").order(:created_at).last }
      expect(log).to have_attributes(user_id: cashier.user_id, approved_by_user_id: manager.user_id)
    end

    it "does not ask a manager or the owner for a PIN" do
      expect(adjust({ points: 50 }, as: auth_headers(manager))).to eq(201), response.body
      expect(adjust({ points: 50 }, as: headers)).to eq(201), response.body
      expect(points).to eq(100)
    end
  end
end
