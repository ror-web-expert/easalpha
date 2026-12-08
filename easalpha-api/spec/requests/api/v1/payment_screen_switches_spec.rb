require "rails_helper"

# Settings, Point of Sale, Payment Screen: the owner switches the till's discounts off, and the server refuses them too,
# so a till that has not synced the setting yet cannot give one. Loyalty points keep their own switch.
RSpec.describe "Payment screen switches", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }

  def order!
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:burger].id, quantity: 1 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  it "lists the three switches on the Point of Sale screen, all on by default" do
    get "/api/v1/settings", headers: headers
    keys = json[:groups][:point_of_sale][:screens][:"Payment Screen"].index_by { |k| k[:key] }
    expect(keys.keys).to contain_exactly("pos.payment.service_charge_editable", "pos.payment.discounts", "pos.payment.tip", "pos.payment.split_bill")
    expect(keys.values.map { |k| k[:value] }).to all(be(true))
  end

  it "refuses a discount by hand, a coupon and a voucher once discounts are off, and takes them again when on" do
    within(biz) { Promotion.create!(name: "Eid", kind: "coupon", value: 20, coupon_code: "EID20") }
    Setting.write!(biz, { "pos.payment.discounts" => false })
    o = order!
    [ { kind: "percent", value: 5, reason: "Friend" }, { kind: "promotion", coupon_code: "EID20" }, { voucher_code: "ANY123" } ].each do |body|
      api_post "/api/v1/orders/#{o[:id]}/discounts", body, headers: headers
      expect(response).to have_http_status(:conflict), body.inspect
      expect(json.dig(:error, :code)).to eq("discount.disabled")
    end

    Setting.write!(biz, { "pos.payment.discounts" => true })
    api_post "/api/v1/orders/#{o[:id]}/discounts", { kind: "percent", value: 5, reason: "Friend" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end
end
