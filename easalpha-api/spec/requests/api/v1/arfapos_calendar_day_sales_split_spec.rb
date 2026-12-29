require "rails_helper"

# 29 Dec 2026 review (reports-server-0, screens-money-2): the Sales Calendar day popup looked for a payment method
# coded "account". No such method exists (khata's code is "khata"), so On Account (Khata) was always Rs 0 and every
# khata sale was shown under Bank / Card / Other: money still owed by a customer read as money in the bank. The three
# lines were also payment lines before refunds, so on a day with a refund they did not add up to the Total Sales
# line under them.
RSpec.describe "Sales Calendar day popup: the sales split", type: :request do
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
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: method, amount_minor: order[:total_minor], reference: method == "card" ? "TID-1" : nil }.compact ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    order
  end

  def popup
    get "/api/v1/reports/arfapos/calendar_day?day=#{day}", headers: headers
    expect(response).to have_http_status(:ok), response.body
    json[:sales]
  end

  it "shows a sale put on a customer's account under On Account (Khata), not under Bank / Card / Other" do
    api_post "/api/v1/customers", { name: "Ali Raza", phone: "+923001112233" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    pay!(order!(m[:burger], customer_id: json[:id]), "khata") # Rs 522 on the account
    pay!(order!(m[:burger]))                                    # Rs 522 in cash
    pay!(order!(m[:chai]), "card")                              # Rs 92.80 by card

    expect(popup).to include(cash_minor: 52_200, on_account_minor: 52_200, bank_other_minor: 9_280, total_minor: 113_680)
    # The Grand Report for the same day says the same.
    get "/api/v1/reports/grand_spec?from=#{day}&to=#{day}", headers: headers
    expect(json[:on_account_minor]).to eq(52_200)
  end

  it "counts a second method of the cash kind as cash, as every other figure does" do
    within(biz) { PaymentMethod.create!(code: "cash_usd", name: "Cash (counter 2)", kind: "cash", sort_order: 9) }
    pay!(order!(m[:burger]), "cash_usd")
    expect(popup).to include(cash_minor: 52_200, bank_other_minor: 0, on_account_minor: 0)
  end

  it "takes a refund off the line it went back through, so the three lines add up to Total Sales" do
    a = pay!(order!(m[:burger]))
    pay!(order!(m[:chai]), "card")
    api_post "/api/v1/orders/#{a[:id]}/refunds", { amount_minor: 10_000, method_code: "cash", reason: "Cold" }, headers: headers
    expect(response).to have_http_status(:created), response.body

    s = popup
    expect(s).to include(cash_minor: 42_200, bank_other_minor: 9_280, on_account_minor: 0, total_minor: 51_480)
    expect(s[:cash_minor] + s[:bank_other_minor] + s[:on_account_minor]).to eq(s[:total_minor])
  end

  # 29 Dec 2026 check of that fix: only the part of a refund that lowered the sales came off its line. Money handed
  # back on an order while it was open is no refund of a sale (Reports::Revenue) and takes nothing off the sales, yet
  # it left the till all the same, so it stayed in Cash Sales and the three lines stood above Total Sales.
  describe "money handed back while an order was open" do
    def refund!(order, amount, method = "cash")
      api_post "/api/v1/orders/#{order[:id]}/refunds", { amount_minor: amount, method_code: method, reason: "Handed back", reference: method == "card" ? "TID-2" : nil }.compact, headers: headers
      expect(response).to have_http_status(:created), response.body
    end

    it "comes off Cash Sales when a paid order was reopened and lowered" do
      o = pay!(order!(m[:burger], lines: [ { product_id: m[:burger].id, quantity: 3 } ])) # Rs 1,566 in cash
      api_post "/api/v1/orders/#{o[:id]}/reopen", {}, headers: headers
      expect(response).to have_http_status(:ok), response.body
      api_patch "/api/v1/orders/#{o[:id]}", { lines: [ { id: json[:items].first[:id], product_id: m[:burger].id, quantity: 2 } ] }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      refund!(o, 52_200) # the third burger's money
      api_post "/api/v1/orders/#{o[:id]}/complete", {}, headers: headers
      expect(response).to have_http_status(:ok), response.body

      s = popup
      expect(s).to include(cash_minor: 104_400, bank_other_minor: 0, on_account_minor: 0, total_minor: 104_400)
      # The Order Takers Daily Report and the Sales overview for the same day say the same.
      get "/api/v1/reports/arfapos/order_taker_daily?day=#{day}", headers: headers
      expect(json[:rows].first).to include(revenue_minor: 104_400, methods: { cash: 104_400 })
      get "/api/v1/reports/overview?from=#{day}&to=#{day}", headers: headers
      expect(json[:revenue_minor]).to eq(104_400)
    end

    it "comes off Cash Sales when a part payment was returned on an order still open" do
      open = order!(m[:burger])
      api_post "/api/v1/orders/#{open[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: 20_000 } ] }, headers: headers
      expect(response).to have_http_status(:created), response.body
      refund!(open, 20_000)
      pay!(order!(m[:chai])) # Rs 92.80 in cash, the day's only sale

      s = popup
      expect(s).to include(cash_minor: 9_280, bank_other_minor: 0, on_account_minor: 0, total_minor: 9_280, open_orders: 1)
    end

    it "comes off the line of the method it went back through, whatever the method" do
      api_post "/api/v1/customers", { name: "Ali Raza", phone: "+923001112233" }, headers: headers
      expect(response).to have_http_status(:created), response.body
      a = pay!(order!(m[:burger], customer_id: json[:id]), "khata") # Rs 522 on the account
      b = pay!(order!(m[:burger]), "card")                          # Rs 522 by card
      pay!(order!(m[:chai]))                                        # Rs 92.80 in cash
      refund!(a, 10_000, "khata")
      refund!(b, 20_000, "card")

      s = popup
      expect(s).to include(cash_minor: 9_280, bank_other_minor: 32_200, on_account_minor: 42_200, total_minor: 83_680)
      expect(s[:cash_minor] + s[:bank_other_minor] + s[:on_account_minor]).to eq(s[:total_minor])
    end
  end
end
