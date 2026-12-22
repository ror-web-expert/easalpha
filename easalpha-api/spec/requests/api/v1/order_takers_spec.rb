require "rails_helper"

# Owner's ask of 8 Dec 2026 (docs/WAITER-ORDERS-PLAN-2026-12.md): one till, many waiters. The till picks the waiter
# (SPEC Order Taker) on each order; the order carries them to the kitchen ticket, the Orders screen, the receipt and
# the Order Takers report, and a type the owner marked refuses to go without one.
RSpec.describe "Waiter (Order Taker) on every order", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let!(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let!(:usman) { add_member!(biz, "waiter", pin: "4444") }
  let!(:zeeshan) { add_member!(biz, "waiter", pin: "5555") }
  let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current, code: "T3") } }
  let(:pos) { auth_headers(cashier, app: "pos", device: device) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def require_waiter!(*types)
    api_patch "/api/v1/settings", { values: types.to_h { |t| [ "pos.order_taker.required.#{t}", true ] } }, headers: headers
    expect(response).to have_http_status(:ok)
  end

  def create_order(h: pos, **extra)
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:chai].id } ], place: true }.merge(extra), headers: h
    json
  end

  def pay!(order, h: pos)
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: order[:total_minor], tendered_minor: order[:total_minor] } ] }, headers: h
    expect(response).to have_http_status(:created), response.body
    json
  end

  def name_of(member) = member.user.name

  it "lists the four required switches under the Order Taker card, off by default" do
    get "/api/v1/settings", headers: headers
    card = json[:groups][:point_of_sale][:screens][:"Order Taker"].index_by { |k| k[:key] }
    %w[dine_in takeaway walk_in delivery].each do |t|
      expect(card["pos.order_taker.required.#{t}"]).to include(type: "boolean")
      expect(card["pos.order_taker.required.#{t}"][:value]).to be(false)
    end
    # The till learns who the order takers are from the staff list the pull sends.
    get "/api/v1/sync/changes", headers: pos
    expect(response).to have_http_status(:ok)
    waiters = json[:staff].select { |s| s[:staff_type] == "order_taker" }.map { |s| s[:name] }
    expect(waiters).to contain_exactly(name_of(usman), name_of(zeeshan))
  end

  it "carries the waiter to the order, the kitchen ticket, the search, the story and the receipt" do
    o = create_order(waiter_membership_id: usman.id)
    expect(response).to have_http_status(:created), response.body
    expect(o).to include(waiter_membership_id: usman.id, waiter_name: name_of(usman), taken_by_membership_id: cashier.id, cashier_name: name_of(cashier))
    expect(o[:story][:waiter]).to eq(name_of(usman))
    expect(within(biz) { KitchenTicket.where(order_id: o[:id]).pluck(:waiter_name) }).to eq([ name_of(usman) ])

    get "/api/v1/orders", headers: pos, params: { q: name_of(usman).split.first }
    expect(json[:data].map { |x| x[:id] }).to include(o[:id])
    get "/api/v1/orders", headers: pos, params: { waiter_membership_id: usman.id }
    expect(json[:data].map { |x| x[:id] }).to eq([ o[:id] ])
    get "/api/v1/orders", headers: pos, params: { waiter_membership_id: zeeshan.id }
    expect(json[:data]).to be_empty

    paid = pay!(o)
    expect(paid[:receipt][:order]).to include(waiter: name_of(usman), cashier: name_of(cashier))
  end

  it "refuses a till order of a marked type without a waiter, and nothing else" do
    require_waiter!("walk_in")
    create_order
    expect(response).to have_http_status(:unprocessable_content)
    expect(json[:error][:code]).to eq("order_taker.required")
    create_order(waiter_membership_id: usman.id)
    expect(response).to have_http_status(:created)
    create_order(order_type: "takeaway") # not marked
    expect(response).to have_http_status(:created)
    create_order(source: "phone") # a phoned-in order has no waiter to pick
    expect(response).to have_http_status(:created)
    # Held, then sent from the Orders screen: the same rule at place.
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:chai].id } ] }, headers: pos
    held = json
    api_post "/api/v1/orders/#{held[:id]}/place", {}, headers: pos
    expect(response).to have_http_status(:unprocessable_content)
    expect(json[:error][:code]).to eq("order_taker.required")
  end

  it "refuses someone who is not active staff at the branch" do
    create_order(waiter_membership_id: SecureRandom.uuid)
    expect(response).to have_http_status(:unprocessable_content)
    expect(json[:error][:code]).to eq("order_taker.unknown")
    within(biz) { zeeshan.update!(status: "deactivated") }
    create_order(waiter_membership_id: zeeshan.id)
    expect(json[:error][:code]).to eq("order_taker.unknown")
    within(biz) { zeeshan.update!(status: "active", all_branches: false, branch_ids: []) }
    create_order(waiter_membership_id: zeeshan.id)
    expect(json[:error][:code]).to eq("order_taker.unknown")
  end

  it "moves a sent order to another waiter, writes it in the story and takes the table along" do
    table = within(biz) { DiningTable.create!(branch: Branch.first, code: "T1", seats: 4) }
    o = create_order(order_type: "dine_in", table_id: table.id, waiter_membership_id: usman.id)
    expect(response).to have_http_status(:created), response.body
    expect(within(biz) { table.reload.waiter_membership_id }).to eq(usman.id)

    api_patch "/api/v1/orders/#{o[:id]}", { waiter_membership_id: zeeshan.id }, headers: pos
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(waiter_membership_id: zeeshan.id, waiter_name: name_of(zeeshan))
    change = json[:story][:events].find { |e| e[:type] == "order_taker_changed" }
    expect(change[:note]).to eq("Waiter #{name_of(usman)} → #{name_of(zeeshan)}")
    expect(change[:user]).to eq(name_of(cashier))
    expect(within(biz) { table.reload.waiter_membership_id }).to eq(zeeshan.id)
    expect(within(biz) { KitchenTicket.where(order_id: o[:id]).count }).to eq(1) # a waiter change is not a kitchen change

    # Once the type needs a waiter, a sent order cannot lose it.
    require_waiter!("dine_in")
    api_patch "/api/v1/orders/#{o[:id]}", { waiter_membership_id: nil }, headers: pos
    expect(response).to have_http_status(:unprocessable_content)
    expect(json[:error][:code]).to eq("order_taker.required")
  end

  it "credits the Order Takers report to the waiter, else to who punched, with open bills, daily rows and My Till" do
    a = create_order(waiter_membership_id: usman.id)
    pay!(a)
    b = create_order # no waiter: the cashier who punched it
    pay!(b)
    c = create_order(waiter_membership_id: zeeshan.id, lines: [ { product_id: m[:chai].id, quantity: 2 } ]) # still out with the waiter
    expect(response).to have_http_status(:created)

    get "/api/v1/reports/order_takers", headers: headers
    expect(response).to have_http_status(:ok)
    rows = json[:data].index_by { |r| r[:membership_id] }
    expect(rows[usman.id]).to include(name: name_of(usman), role: "Waiter", orders: 1, items: 1, revenue_minor: a[:total_minor], open_orders: 0, open_minor: 0, voids: 0)
    expect(rows[cashier.id]).to include(orders: 1, revenue_minor: b[:total_minor])
    expect(rows[zeeshan.id]).to include(orders: 0, revenue_minor: 0, open_orders: 1, open_minor: c[:total_minor])

    get "/api/v1/reports/order_takers/daily", headers: headers
    expect(response).to have_http_status(:ok)
    today = within(biz) { Branch.first.business_day_for(Time.current) }.iso8601
    daily = json[:data].select { |r| r[:business_day] == today }.index_by { |r| r[:membership_id] }
    expect(daily[usman.id]).to include(orders: 1, revenue_minor: a[:total_minor])
    expect(daily[cashier.id]).to include(orders: 1, revenue_minor: b[:total_minor])
    expect(daily).not_to have_key(zeeshan.id)

    get "/api/v1/shifts/my_till", headers: pos
    expect(response).to have_http_status(:ok)
    expect(json[:order_takers_today].map { |r| r[:name] }).to include(name_of(usman), name_of(zeeshan))

    # A commission rule for order takers pays the waiter for the sale the cashier punched under their name.
    within(biz) { CommissionRule.create!(name: "Takers 10%", applies_to: "order_taker", basis: "percent_of_sales", value: 10) }
    get "/api/v1/reports/commissions", headers: headers
    expect(response).to have_http_status(:ok)
    # One row per person and role: the order-taker rows (a waiter rule would list the waiters again, unpaid).
    paid_to = json[:rows].select { |r| r[:applies_to] == "order_taker" }.to_h { |r| [ r[:membership_id], r[:commission_minor] ] }
    expect(paid_to[usman.id]).to eq(a[:total_minor] / 10)
    expect(paid_to[cashier.id]).to eq(b[:total_minor] / 10)
    expect(paid_to).not_to have_key(zeeshan.id)
  end

  it "takes the waiter from an offline till, and refuses a queued order without one when the type is marked" do
    id = SecureRandom.uuid
    api_post "/api/v1/sync/push", { records: [ { type: "order", id: id, membership_id: cashier.id, payload: { order_type: "takeaway", status: "placed", waiter_membership_id: usman.id, lines: [ { product_id: m[:chai].id, quantity: 1 } ] } } ] }, headers: pos
    expect(json[:results].first[:status]).to eq("accepted"), response.body
    expect(within(biz) { Order.find(id).waiter_membership_id }).to eq(usman.id)
    expect(within(biz) { KitchenTicket.where(order_id: id).pluck(:waiter_name) }).to eq([ name_of(usman) ])

    # The next round, queued offline, moves it to Zeeshan.
    api_post "/api/v1/sync/push", { records: [ { type: "order_update", id: id, membership_id: cashier.id, payload: { waiter_membership_id: zeeshan.id, client_seq: 1 } } ] }, headers: pos
    expect(json[:results].first[:status]).to eq("accepted"), response.body
    expect(within(biz) { Order.find(id).waiter_membership_id }).to eq(zeeshan.id)

    require_waiter!("takeaway")
    api_post "/api/v1/sync/push", { records: [ { type: "order", id: SecureRandom.uuid, membership_id: cashier.id, payload: { order_type: "takeaway", status: "placed", lines: [ { product_id: m[:chai].id, quantity: 1 } ] } } ] }, headers: pos
    expect(json[:results].first).to include(status: "rejected", code: "order_taker.required")
  end
end
