require "rails_helper"

# A group order (five students, one bill) is paid as one part per person: each part names who paid it, a khata part
# goes on that person's own account with their own limit and hold, each ledger lists only that person's share, and a
# refund of a share goes back to the account it came from (user's request, 8 Dec 2026).
RSpec.describe "Split bill on several accounts", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current, code: "T5") } }
  let(:pos) { auth_headers(cashier, app: "pos", device: device) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def person!(name, phone, limit: 1_000_000, **attrs)
    within(biz) { Customer.create!({ name: name, phone: phone, credit_limit_minor: limit }.merge(attrs)) }
  end
  let(:ali) { person!("Ali Raza", "+923001000001") }
  let(:bilal) { person!("Bilal Ahmed", "+923001000002") }
  let(:hamza) { person!("Hamza Khan", "+923001000003") }
  let(:usman) { person!("Usman Tariq", "+923001000004", limit: 20_000) }

  # Five chai: Rs 92.80 each with tax, Rs 464 in all.
  let(:share) { 9_280 }
  def group_order!(customer_id: ali.id, quantity: 5)
    api_post "/api/v1/orders", { order_type: "dine_in", customer_id: customer_id, lines: [ { product_id: m[:chai].id, quantity: quantity } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def pay!(order, lines, as: headers)
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: lines }, headers: as
  end

  def ledger(customer)
    get "/api/v1/customers/#{customer.id}/ledger", headers: headers
    expect(response).to have_http_status(:ok), response.body
    json[:entries]
  end

  def balances = within(biz) { [ ali, bilal, hamza, usman ].map { |c| c.reload.balance_minor } }

  it "puts each person's share on their own account, lists it in each ledger and prints the split on the receipt" do
    o = group_order!
    pay!(o, [ { method_code: "cash", amount_minor: share * 2, tendered_minor: share * 2 },
              { method_code: "khata", amount_minor: share, customer_id: bilal.id },
              { method_code: "khata", amount_minor: share, customer_id: hamza.id },
              { method_code: "khata", amount_minor: share, customer_id: usman.id } ])
    expect(response).to have_http_status(:created), response.body
    expect(json[:order]).to include(status: "paid", payment_status: "paid", paid_minor: share * 5)
    expect(json[:payments].map { |p| p[:customer_id] }).to eq([ ali.id, bilal.id, hamza.id, usman.id ])
    expect(balances).to eq([ 0, share, share, share ])
    within(biz) do
      expect(ali.reload).to have_attributes(orders_count: 1, net_spent_minor: share * 2) # what the host paid; each sharer has their own part (audit of 30 Dec 2026, finding 09)
      expect(bilal.reload).to have_attributes(orders_count: 1, net_spent_minor: share)
    end

    entries = ledger(bilal)
    expect(entries.size).to eq(1)
    expect(entries.first).to include(kind: "charge", amount_minor: share, order_label: o[:label], order_total_minor: share * 5, payers: 4, balance_minor: share)
    expect(entries.first[:items]).to include("5x Chai")
    expect(ledger(ali)).to eq([]) # cash leaves nothing on the host's account

    receipt = json[:receipt]
    get "/api/v1/orders/#{o[:id]}/receipt", headers: headers
    receipt = json
    expect(receipt[:payments].map { |p| p[:payer]&.dig(:name) }).to eq([ "Ali Raza", "Bilal Ahmed", "Hamza Khan", "Usman Tariq" ])
    expect(receipt[:khata][:accounts].map { |a| a.slice(:name, :amount_minor, :balance_minor) }).to eq([
      { name: "Bilal Ahmed", amount_minor: share, balance_minor: share }, { name: "Hamza Khan", amount_minor: share, balance_minor: share }, { name: "Usman Tariq", amount_minor: share, balance_minor: share }
    ])
    expect(receipt[:khata][:balance_minor]).to eq(share) # no part on the host's account: the first payer's

    # Each person finds the order among their own.
    [ ali, hamza ].each do |c|
      get "/api/v1/orders", params: { customer_id: c.id, business_day: o[:business_day] }, headers: headers
      expect(json[:data].map { |x| x[:id] }).to eq([ o[:id] ])
      get "/api/v1/customers/#{c.id}/orders", headers: headers # the admin customer page's Orders tab
      expect(json[:data].map { |x| x[:id] }).to eq([ o[:id] ])
    end
    # The derived balances match the ledger: the nightly rebuild changes nothing.
    expect(within(biz) { Balances::Rebuild.customers! }).to eq(0)
  end

  it "refuses the whole payment when one person passes their limit, and charges nobody" do
    o = group_order!
    pay!(o, [ { method_code: "khata", amount_minor: share * 2, customer_id: bilal.id }, { method_code: "khata", amount_minor: share * 3, customer_id: usman.id } ])
    expect(response).to have_http_status(:conflict)
    expect(json[:error][:code]).to eq("khata.over_limit")
    expect(json[:error][:message]).to include("Usman Tariq")
    expect(balances).to eq([ 0, 0, 0, 0 ])
    within(biz) { expect(Payment.where(order_id: o[:id]).count).to eq(0) }
    get "/api/v1/orders/#{o[:id]}", headers: headers
    expect(json[:payment_status]).to eq("unpaid")
  end

  it "refuses a share for a walk-in or for someone who is not a customer" do
    o = group_order!(customer_id: nil)
    walk_in = within(biz) { Customer.walk_in }
    pay!(o, [ { method_code: "khata", amount_minor: share, customer_id: walk_in.id } ])
    expect(response).to have_http_status(:conflict)
    expect(json[:error][:code]).to eq("khata.walk_in")
    pay!(o, [ { method_code: "khata", amount_minor: share, customer_id: SecureRandom.uuid } ])
    expect(response).to have_http_status(:unprocessable_content)
    expect(json[:error][:code]).to eq("payment.customer")
    pay!(o, [ { method_code: "khata", amount_minor: share } ])
    expect(json[:error][:code]).to eq("khata.no_customer")
  end

  it "refunds one person's share back to that person's account only" do
    o = group_order!
    pay!(o, [ { method_code: "cash", amount_minor: share * 2, tendered_minor: share * 2 },
              { method_code: "khata", amount_minor: share, customer_id: bilal.id },
              { method_code: "khata", amount_minor: share * 2, customer_id: hamza.id } ])
    expect(response).to have_http_status(:created), response.body

    refund = ->(body) { api_post "/api/v1/orders/#{o[:id]}/refunds", { method_code: "khata", reason: "cold chai" }.merge(body), headers: headers }
    refund.(amount_minor: share, customer_id: hamza.id)
    expect(response).to have_http_status(:created), response.body
    expect(json[:refund]).to include(customer_id: hamza.id, amount_minor: share)
    expect(balances).to eq([ 0, share, share, 0 ])
    expect(ledger(hamza).map { |e| [ e[:kind], e[:amount_minor], e[:balance_minor] ] }).to eq([ [ "charge", share * 2, share * 2 ], [ "refund", -share, share ] ])
    expect(ledger(bilal).size).to eq(1)

    refund.(amount_minor: share * 2, customer_id: hamza.id) # only one share is left on Hamza's account
    expect(response).to have_http_status(:conflict)
    expect(json[:error][:code]).to eq("refund.too_much")
    expect(json[:error][:details][:refundable_minor]).to eq(share)
    refund.(amount_minor: 1_000, customer_id: usman.id) # paid nothing on account
    expect(json[:error][:code]).to eq("refund.customer")
    # With nobody named the server asks: two accounts still carry the order, and the refund must not land on the host
    # for a share that is on someone else's account (29 Dec 2026 review, ledger-server-0).
    refund.(amount_minor: 1_000)
    expect(response).to have_http_status(:conflict)
    expect(json[:error][:code]).to eq("refund.customer")
    # The host paid cash: a refund to their account is store credit, allowed when the host is named.
    refund.(amount_minor: 1_000, customer_id: ali.id)
    expect(response).to have_http_status(:created), response.body
    expect(json[:refund][:customer_id]).to eq(ali.id)
    expect(balances).to eq([ -1_000, share, share, 0 ])
    get "/api/v1/orders/#{o[:id]}/receipt", headers: headers
    expect(json[:refunds].map { |r| r[:payer] }).to eq([ "Hamza Khan", nil ])
    expect(within(biz) { Balances::Rebuild.customers! }).to eq(0)
  end

  it "asks whose account a refund goes to when the order itself has no customer and several accounts carry it" do
    o = group_order!(customer_id: nil)
    pay!(o, [ { method_code: "khata", amount_minor: share * 3, customer_id: bilal.id }, { method_code: "khata", amount_minor: share * 2, customer_id: hamza.id } ])
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/orders/#{o[:id]}/refunds", { method_code: "khata", reason: "wrong order", amount_minor: share }, headers: headers
    expect(response).to have_http_status(:conflict)
    expect(json[:error][:code]).to eq("refund.customer")
    expect(json[:error][:message]).to include("Bilal Ahmed", "Hamza Khan")
    # One account alone: it is the one.
    o2 = group_order!(customer_id: nil, quantity: 1)
    pay!(o2, [ { method_code: "khata", amount_minor: share, customer_id: bilal.id } ])
    api_post "/api/v1/orders/#{o2[:id]}/refunds", { method_code: "khata", reason: "wrong order", amount_minor: share }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json[:refund][:customer_id]).to eq(bilal.id)
    expect(within(biz) { bilal.reload.balance_minor }).to eq(share * 3)
  end

  it "takes a split paid offline from the sync queue, each share on its own account" do
    order_id = SecureRandom.uuid
    payments = [ { id: SecureRandom.uuid, method_code: "cash", amount_minor: share * 2, tendered_minor: share * 2, customer_id: ali.id },
                 { id: SecureRandom.uuid, method_code: "khata", amount_minor: share * 2, customer_id: bilal.id },
                 { id: SecureRandom.uuid, method_code: "khata", amount_minor: share, customer_id: hamza.id } ]
    record = { type: "order", id: order_id, membership_id: cashier.id,
               payload: { order_type: "dine_in", till_serial: "T5-021", client_created_at: 5.minutes.ago.iso8601, status: "placed", customer_id: ali.id,
                          lines: [ { product_id: m[:chai].id, quantity: 5 } ], payments: payments } }
    api_post "/api/v1/sync/push", { records: [ record ] }, headers: pos
    expect(json[:results].first).to include(status: "accepted"), response.body
    expect(balances).to eq([ 0, share * 2, share, 0 ])
    within(biz) do
      expect(Order.find(order_id)).to have_attributes(status: "paid", paid_minor: share * 5)
      expect(Payment.where(order_id: order_id).order(:amount_minor).pluck(:customer_id)).to contain_exactly(ali.id, bilal.id, hamza.id)
    end
    # A queued refund of a share names the account too.
    api_post "/api/v1/sync/push", { records: [ { type: "refund", id: SecureRandom.uuid, membership_id: owner.id, payload: { order_id: order_id, method_code: "khata", amount_minor: share, reason: "spilt", customer_id: hamza.id } } ] }, headers: auth_headers(owner, app: "pos", device: device)
    expect(json[:results].first).to include(status: "accepted"), response.body
    expect(balances).to eq([ 0, share * 2, 0, 0 ])
  end

  it "keeps the order's customer free to change while only other people's accounts carry a share" do
    o = group_order!
    pay!(o, [ { method_code: "khata", amount_minor: share, customer_id: bilal.id } ])
    expect(response).to have_http_status(:created), response.body
    api_patch "/api/v1/orders/#{o[:id]}", { customer_id: hamza.id }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    pay!(o, [ { method_code: "khata", amount_minor: share } ]) # on the order's customer, Hamza now
    expect(response).to have_http_status(:created), response.body
    api_patch "/api/v1/orders/#{o[:id]}", { customer_id: ali.id }, headers: headers
    expect(response).to have_http_status(:conflict)
    expect(json[:error][:code]).to eq("order.customer_locked")
    expect(balances).to eq([ 0, share, share, 0 ])
  end

  # The user's worry (8 Dec 2026): one Coke on a bill split three ways must leave the shelf once, not three times.
  # Stock moves per order at completion, never per payment line, and a refund of one share returns nothing.
  it "deducts stock once for a bill split three ways, online and from the sync queue, and a share refund moves no stock" do
    cans = within(biz) do
      Unit.seed_defaults!
      branch = Branch.first
      pcs = Unit.find_by!(code: "pcs")
      item = StockItem.create!(name: "Coke can", sku: "COKE", base_unit: pcs)
      doc = Stock::Posting.create!({ kind: "receive", to_section_id: StockSection.default_for(branch).id }, lines: [ { stock_item_id: item.id, quantity: 100, unit_cost_minor: 6_000 } ], actor: owner, branch: branch)
      Stock::Posting.post!(doc, actor: owner)
      item
    end
    api_post "/api/v1/recipes", { product_id: m[:chai].id, name: "Chai", lines: [ { stock_item_id: cans.id, quantity: 1 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    level = -> { within(biz) { StockLevel.where(stock_item_id: cans.id).sum(:quantity) } }
    sale_rows = ->(order_id) { within(biz) { StockLedgerEntry.where(ref_table: "orders", ref_id: order_id, kind: "sale").pluck(:quantity) } }

    o = group_order!(quantity: 1) # one chai, Rs 92.80, three ways: 31 + 31 + 30.80
    pay!(o, [ { method_code: "cash", amount_minor: 3_100, tendered_minor: 3_100 },
              { method_code: "khata", amount_minor: 3_100, customer_id: bilal.id },
              { method_code: "khata", amount_minor: 3_080, customer_id: hamza.id } ])
    expect(response).to have_http_status(:created), response.body
    expect(json[:order]).to include(status: "paid", paid_minor: 9_280)
    expect(level.call).to eq(99)
    expect(sale_rows.call(o[:id])).to eq([ -1 ])
    within(biz) { expect(Order.find(o[:id]).stock_deducted_at).to be_present }

    # Hamza's share back on his account: his balance clears, the can stays sold.
    api_post "/api/v1/orders/#{o[:id]}/refunds", { method_code: "khata", amount_minor: 3_080, reason: "left early", customer_id: hamza.id }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(balances).to eq([ 0, 3_100, 0, 0 ])
    expect(level.call).to eq(99)
    within(biz) { expect(StockLedgerEntry.where(ref_table: "orders", ref_id: o[:id], kind: "sale_return")).not_to exist }

    # The same bill rung up offline and pushed with its three parts: one more can, not three.
    order_id = SecureRandom.uuid
    payments = [ { id: SecureRandom.uuid, method_code: "cash", amount_minor: 3_100, tendered_minor: 3_100, customer_id: ali.id },
                 { id: SecureRandom.uuid, method_code: "khata", amount_minor: 3_100, customer_id: bilal.id },
                 { id: SecureRandom.uuid, method_code: "khata", amount_minor: 3_080, customer_id: hamza.id } ]
    record = { type: "order", id: order_id, membership_id: cashier.id,
               payload: { order_type: "dine_in", till_serial: "T5-031", client_created_at: 5.minutes.ago.iso8601, status: "placed", customer_id: ali.id,
                          lines: [ { product_id: m[:chai].id, quantity: 1 } ], payments: payments } }
    api_post "/api/v1/sync/push", { records: [ record ] }, headers: pos
    expect(json[:results].first).to include(status: "accepted"), response.body
    expect(level.call).to eq(98)
    expect(sale_rows.call(order_id)).to eq([ -1 ])
    # Pushing the same record again (a till retrying after a lost reply) changes nothing.
    api_post "/api/v1/sync/push", { records: [ record ] }, headers: pos
    expect(level.call).to eq(98)
    expect(balances).to eq([ 0, 6_200, 3_080, 0 ])
  end

  it "messages each person about their own share" do
    within(biz) { WhatsappMessage.delete_all }
    o = group_order!
    pay!(o, [ { method_code: "cash", amount_minor: share * 3, tendered_minor: share * 3 },
              { method_code: "khata", amount_minor: share, customer_id: bilal.id },
              { method_code: "khata", amount_minor: share, customer_id: hamza.id } ])
    expect(response).to have_http_status(:created), response.body
    msgs = within(biz) { WhatsappMessage.where(template_name: "account_receipt").to_a }
    expect(msgs.map(&:to_phone)).to contain_exactly("+923001000002", "+923001000003")
    msgs.each { |msg| expect(msg.variables["text"]).to include("92.8", o[:label]) }
  end
end
