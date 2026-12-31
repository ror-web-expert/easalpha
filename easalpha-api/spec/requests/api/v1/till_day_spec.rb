require "rails_helper"

# The till's Daily sales popup and the PIN on Expenses and Reports (EASALPHA_POS_SPEC 1.7 and 1.8).
RSpec.describe "The till's day and PIN pages", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let!(:m) { build_menu!(biz) }
  let(:day) { today_for(biz) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def order!(product, extra = {})
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: product.id } ], place: true }.merge(extra), headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def pay!(order, method = "cash")
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: method, amount_minor: order[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    order
  end

  def till_day(as: headers)
    get "/api/v1/reports/till_day?from=#{day}", headers: as
    expect(response).to have_http_status(:ok), response.body
    json
  end

  describe "GET /reports/till_day" do
    before do
      api_post "/api/v1/customers", { name: "Ali Raza", phone: "+923001112233" }, headers: headers
      pay!(order!(m[:burger], customer_id: json[:id]), "khata") # Rs 522
      @cash = pay!(order!(m[:burger]))                          # Rs 522
      order!(m[:chai])                                          # Rs 92.80, still open
    end

    it "splits the bills into money, khata and unpaid, and they add up" do
      d = till_day
      expect(d[:sales]).to include(total_minor: 104_400, orders: 2, subtotal_minor: 90_000, discount_minor: 0, charges_minor: 14_400, refunds_minor: 0)
      expect(d[:collected]).to include(total_minor: 52_200, accounts_minor: 0)
      expect(d[:khata]).to eq({ orders: 1, amount_minor: 52_200 })
      expect(d[:open]).to eq({ orders: 1, amount_minor: 9_280 })
      s = d[:order_sales]
      expect(s[:charged_minor] + s[:khata][:amount_minor] + s[:unpaid][:amount_minor] - s[:over_minor]).to eq(s[:total_minor])
      expect(d[:items].sole).to include(name: "Zinger Burger", category: "Mains", quantity: 2.0, deal: false)
      expect(d[:order_types].sum { |r| r[:amount_minor] }).to eq(104_400)
      expect(d[:live]).to be(true)
    end

    it "takes a refund off the sales and the money, and the accounts open and close on it" do
      api_post "/api/v1/orders/#{@cash[:id]}/refunds", { amount_minor: 10_000, method_code: "cash", reason: "Cold" }, headers: headers
      expect(response).to have_http_status(:created), response.body
      d = till_day
      expect(d[:sales]).to include(total_minor: 94_400, refunds_minor: 10_000)
      expect(d[:collected][:total_minor]).to eq(42_200)
      c = d[:cash]
      expect(c).to include(sales: 42_200, expenses: 0, change_minor: 42_200)
      expect(c[:opening_minor] + c[:change_minor]).to eq(c[:closing_minor])
      expect(c[:accounts].sum { |a| a[:balance_minor] }).to eq(c[:closing_minor])
      expect(d[:day_book]).to include(in_minor: 52_200, out_minor: 10_000, count: 2)
    end

    it "is for those who see the branch's reports: a cashier is refused, and the accounts need finance" do
      get "/api/v1/reports/till_day", headers: auth_headers(add_member!(biz, "cashier"))
      expect(response).to have_http_status(:forbidden)
      supervisor = add_member!(biz, "cashier")
      within(biz) { RolePermission.create!(role_id: supervisor.role_id, permission_code: "reports.view_branch") }
      d = till_day(as: auth_headers(within(biz) { Membership.find(supervisor.id) }))
      expect(d[:sales][:orders]).to eq(2)
      expect(d.values_at(:cash, :day_book)).to eq([ nil, nil ])
    end
  end

  describe "POST /devices/pin_unlock" do
    let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Counter 1", kind: "till", paired_at: Time.current) } }
    let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
    let(:till) { auth_headers(cashier, app: "pos", device: device) }

    before { add_member!(biz, "manager", pin: "2222") }

    def unlock(pin, area) = api_post("/api/v1/devices/pin_unlock", { pin: pin, area: area }, headers: till)

    it "opens Reports on a manager's PIN, with a token that cannot be renewed" do
      unlock("2222", "reports")
      expect(response).to have_http_status(:ok), response.body
      expect(json[:refresh_token]).to be_nil
      expect(json[:permissions]).to include("reports.view_all")
      get "/api/v1/reports/overview", headers: { "Authorization" => "Bearer #{json[:access_token]}" }
      expect(response).to have_http_status(:ok)
      within(biz) { expect(AuditLog.where(action: "pin_unlock").count).to eq(1) }
    end

    it "opens Expenses on the cashier's own PIN but not Reports" do
      unlock("1111", "expenses")
      expect(response).to have_http_status(:ok)
      unlock("1111", "reports")
      expect(response).to have_http_status(:forbidden)
    end

    it "changes settings on the owner's PIN, not on a manager's" do
      within(biz) { Membership.find(owner.id).set_pin!("3333") }
      unlock("2222", "settings")
      expect(response).to have_http_status(:forbidden)
      expect(json[:error][:message]).to include("Ask the owner")
      unlock("3333", "settings")
      expect(response).to have_http_status(:ok), response.body
      bearer = { "Authorization" => "Bearer #{json[:access_token]}" }
      api_patch "/api/v1/settings", { values: { "pos.customer_required.dine_in" => true } }, headers: till
      expect(response).to have_http_status(:forbidden)
      api_patch "/api/v1/settings", { values: { "pos.customer_required.dine_in" => true } }, headers: bearer
      expect(response).to have_http_status(:ok), response.body
    end

    it "locks after five wrong PINs, and knows no other page" do
      allow(Rails).to receive(:cache).and_return(ActiveSupport::Cache::MemoryStore.new) # the test store keeps nothing
      unlock("2222", "payroll")
      expect(response).to have_http_status(:bad_request)
      5.times { unlock("9876", "reports"); expect(response).to have_http_status(:unauthorized) }
      unlock("2222", "reports")
      expect(json[:error][:code]).to eq("pin.locked")
    end

    it "needs a till with someone signed in" do
      api_post "/api/v1/devices/pin_unlock", { pin: "2222", area: "reports" }, headers: device_headers(device)
      expect(response).to have_http_status(:unauthorized)
      api_post "/api/v1/devices/pin_unlock", { pin: "2222", area: "reports" }, headers: headers
      expect(response).to have_http_status(:forbidden)
    end
  end
end
