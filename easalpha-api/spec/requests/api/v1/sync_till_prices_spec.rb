require "rails_helper"

# 29 Dec 2026 review (sync-offline-till-3): docs/ARCHITECTURE.md 11 says an order rung up offline keeps the price the
# till had. The till sent no prices, so the replay priced it from the menu as it was when the record arrived: a chai
# paid at Rs 93 was stored at Rs 116 and stayed part paid for ever, or at Rs 58 with Rs 35 of change nobody gave, and
# nothing recorded the difference. A till now sends what it charged with each line of a queued record; the replay
# keeps it and writes each difference to the audit log. Online requests never take a price from a line.
RSpec.describe "Sync push: an order rung up offline keeps the till's prices", type: :request do
  let!(:owner) { signup_business(whole_rupees: true) }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current, code: "T5") } }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let!(:manager) { add_member!(biz, "manager", pin: "9999") }
  let(:pos) { auth_headers(cashier, app: "pos", device: device) }
  let(:order_id) { SecureRandom.uuid }
  let(:at) { 5.minutes.ago.iso8601 }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def push(record)
    api_post("/api/v1/sync/push", { records: [ record ] }, headers: pos)
    expect(response).to have_http_status(:ok), response.body
    json[:results].first
  end

  # A chai as the till charged it: Rs 80 and 16% tax on top, Rs 93 to the whole rupee.
  def chai_line(**extra) = { id: SecureRandom.uuid, product_id: m[:chai].id, quantity: 1, notes: nil, unit_price_minor: 8_000, tax_rate: 16, tax_inclusive: false }.merge(extra)
  def cash(amount) = { id: SecureRandom.uuid, method_code: "cash", amount_minor: amount, tendered_minor: amount, client_created_at: at }

  def sale(lines:, paid:, **payload)
    { type: "order", id: order_id, membership_id: cashier.id,
      payload: { order_type: "takeaway", source: "till", till_serial: "T5-001", client_created_at: at, status: "placed", lines: lines, payments: [ cash(paid) ], tip_minor: 0 }.merge(payload) }
  end

  def order = within(biz) { Order.includes(items: :modifiers).find(order_id) }
  def payments = within(biz) { Payment.where(order_id: order_id).pluck(:amount_minor, :change_minor) }
  def audits(action) = within(biz) { AuditLog.where(action: action, record_id: order_id).order(:occurred_at).to_a }
  def set_price!(product, minor) = within(biz) { product.update!(base_price_minor: minor) }

  it "stores the sale at the Rs 93 the customer paid when the owner raised the price meanwhile, and writes it down" do
    set_price!(m[:chai], 10_000)
    expect(push(sale(lines: [ chai_line ], paid: 9_300, till_total_minor: 9_300))).to include(status: "accepted")

    expect(order.items.first.unit_price_minor).to eq(8_000)
    expect(order.total_minor).to eq(9_300)
    expect(order.payment_status).to eq("paid")
    expect(order.status).to eq("paid")
    expect(order.receipt_number).to be_present
    expect(payments).to eq([ [ 9_300, 0 ] ])

    kept = audits("offline_price_kept")
    expect(kept.size).to eq(1)
    expect(kept.first.before["menu"]).to eq([ { "line" => "Chai", "what" => "price", "value" => 10_000 } ])
    expect(kept.first.after["till"]).to eq([ { "line" => "Chai", "what" => "price", "value" => 8_000 } ])
    expect(kept.first.user_id).to eq(cashier.user_id)
    expect(audits("offline_total_differs")).to be_empty
    # Sold below today's menu price: the owner is told, not only the audit log (a kept price cannot be told from a typed one).
    notice = within(biz) { Notification.where(kind: "offline_price_lower").to_a }
    expect(notice.size).to eq(1)
    expect(notice.first.title).to include("sold offline below the menu price")
    expect(notice.first.body).to include("Chai price: Rs 80.00 on the till, Rs 100.00 on the menu")
    expect(notice.first.link).to eq("/orders/#{order_id}")
  end

  it "stores the sale at Rs 93 when the price was lowered: no change that nobody was given" do
    set_price!(m[:chai], 5_000)
    expect(push(sale(lines: [ chai_line ], paid: 9_300, till_total_minor: 9_300))).to include(status: "accepted")
    expect(order.total_minor).to eq(9_300)
    expect(payments).to eq([ [ 9_300, 0 ] ])
    expect(audits("offline_price_kept").size).to eq(1)
    expect(within(biz) { Notification.where(kind: "offline_price_lower").count }).to eq(0) # sold above the menu: nothing to warn of
  end

  it "keeps the till's price of an extra and the tax the till charged" do
    within(biz) do
      m[:hot].update!(price_minor: 6_000)
      m[:tax].update!(rate: 18)
    end
    burger = { id: SecureRandom.uuid, product_id: m[:burger].id, quantity: 1, notes: nil, unit_price_minor: 45_000, tax_rate: 16, tax_inclusive: false,
               modifiers: [ { modifier_id: m[:hot].id, quantity: 1, price_minor: 2_000 } ] }
    expect(push(sale(lines: [ burger ], paid: 54_500, till_total_minor: 54_500))).to include(status: "accepted")

    item = order.items.first
    expect(item.modifiers.map { |x| [ x.name_snapshot, x.price_minor_snapshot ] }).to eq([ [ "Extra hot", 2_000 ] ])
    expect(item.tax_rate_snapshot.to_d).to eq(16)
    expect(order.total_minor).to eq(54_500) # Rs 470 and 16%, to the whole rupee
    expect(order.payment_status).to eq("paid")
    what = audits("offline_price_kept").first.after["till"].map { |k| [ k["what"], k["value"] ] }
    expect(what).to contain_exactly([ "Extra hot price", 2_000 ], [ "tax", "16% exclusive" ])
  end

  it "writes nothing when the till's figures are the menu's" do
    expect(push(sale(lines: [ chai_line ], paid: 9_300, till_total_minor: 9_300))).to include(status: "accepted")
    expect(order.total_minor).to eq(9_300)
    expect(audits("offline_price_kept")).to be_empty
    expect(audits("offline_total_differs")).to be_empty
  end

  it "prices a record that carries no prices (a till from before the fix) from the menu, as before" do
    set_price!(m[:chai], 10_000)
    plain = chai_line.except(:unit_price_minor, :tax_rate, :tax_inclusive)
    expect(push(sale(lines: [ plain ], paid: 9_300))).to include(status: "accepted")
    expect(order.total_minor).to eq(11_600)
    expect(order.payment_status).to eq("partial")
    expect(audits("offline_price_kept")).to be_empty
    expect(audits("offline_total_differs")).to be_empty # such a till does not say what it charged in all
  end

  it "says so in the audit log when the total the till charged is still not the one stored" do
    # A discount the owner took off the product while the till had no connection is read live: no snapshot covers it.
    set_price!(m[:chai], 10_000)
    plain = chai_line.except(:unit_price_minor, :tax_rate, :tax_inclusive)
    expect(push(sale(lines: [ plain ], paid: 9_300, till_total_minor: 9_300))).to include(status: "accepted")
    differs = audits("offline_total_differs")
    expect(differs.size).to eq(1)
    expect(differs.first.before).to eq({ "till_total_minor" => 9_300 })
    expect(differs.first.after).to include("total_minor" => 11_600, "paid_minor" => 9_300, "payment_status" => "partial")
  end

  it "does the same for a payment queued on its own and for a line added by an offline update" do
    api_post "/api/v1/orders", { id: order_id, order_type: "takeaway", source: "till", place: true, lines: [ chai_line.slice(:id, :product_id, :quantity) ] }, headers: pos
    expect(json[:total_minor]).to eq(9_300)
    chai_id = json[:items].first[:id]
    set_price!(m[:burger], 60_000)

    update = { type: "order_update", id: order_id, membership_id: cashier.id,
               payload: { order_type: "takeaway", client_seq: 1_767_000_000_100, removed_line_ids: [],
                          lines: [ { id: chai_id, product_id: m[:chai].id, quantity: 1 }, { id: SecureRandom.uuid, product_id: m[:burger].id, quantity: 1, unit_price_minor: 45_000, tax_rate: 16, tax_inclusive: false } ] } }
    expect(push(update)).to include(status: "accepted")
    expect(order.items.find { |i| i.name_snapshot == "Zinger Burger" }.unit_price_minor).to eq(45_000)
    expect(order.total_minor).to eq(61_500)
    expect(audits("offline_price_kept").size).to eq(1)

    payment = { type: "payment", id: SecureRandom.uuid, membership_id: cashier.id,
                payload: { order_id: order_id, method_code: "cash", amount_minor: 61_500, tendered_minor: 61_500, client_created_at: at, tip_minor: 0, till_total_minor: 50_000 } }
    expect(push(payment)).to include(status: "accepted")
    expect(order.payment_status).to eq("paid")
    expect(audits("offline_total_differs").map { |a| [ a.before["till_total_minor"], a.after["total_minor"] ] }).to eq([ [ 50_000, 61_500 ] ])
  end

  it "never takes a price from a line online, and never lets the till's price stand in for a manager's override" do
    api_post "/api/v1/orders", { id: order_id, order_type: "takeaway", source: "till", place: true, lines: [ chai_line(unit_price_minor: 100, tax_rate: 0) ] }, headers: pos
    expect(response).to have_http_status(:created).or(have_http_status(:ok)), response.body
    expect(json[:total_minor]).to eq(9_300)
    expect(json[:items].first[:unit_price_minor]).to eq(8_000)

    other = SecureRandom.uuid
    record = { type: "order", id: other, membership_id: cashier.id,
               payload: { order_type: "takeaway", source: "till", client_created_at: at, status: "placed", lines: [ chai_line(unit_price_minor: 100, price_override_minor: 100) ] } }
    expect(push(record)).to include(status: "rejected", code: "approval.required")
    expect(within(biz) { Order.exists?(id: other) }).to be(false)

    # Rubbish in the price fields is not a price: the line is priced from the menu.
    junk = { type: "order", id: other, membership_id: cashier.id,
             payload: { order_type: "takeaway", source: "till", client_created_at: at, status: "placed", lines: [ chai_line(unit_price_minor: -5, tax_rate: "lots", tax_inclusive: nil) ] } }
    expect(push(junk)).to include(status: "accepted")
    expect(within(biz) { Order.find(other).total_minor }).to eq(9_300)
  end

  # 29 Dec 2026 check (sync-offline-till-3): the replay took whatever price, tax and extra price a queued record
  # carried, so a cashier without prices.override sold a Rs 522 burger for Rs 1 through the queue (the cart is kept in
  # the browser, where the price can be edited). The till's figure now stands only where the server can see that the
  # menu row it comes from changed around the sale; otherwise the line is priced from the menu.
  describe "a figure the menu cannot explain" do
    # The menu as it is in a restaurant: made long before the sale.
    def age_menu!(by = 5.days)
      within(biz) { [ Product, ProductVariant, ProductPrice, Modifier, ModifierGroup, Deal, TaxRate ].each { |k| k.update_all(updated_at: by.ago, created_at: by.ago) } }
    end

    def burger_line(**extra) = { id: SecureRandom.uuid, product_id: m[:burger].id, quantity: 1, notes: nil, unit_price_minor: 45_000, tax_rate: 16, tax_inclusive: false }.merge(extra)

    it "prices a cashier's own price and tax on an untouched product from the menu, and writes the gap down" do
      age_menu!
      expect(within(biz) { cashier.can?("prices.override") }).to be(false)
      expect(push(sale(lines: [ burger_line(unit_price_minor: 100, tax_rate: 0) ], paid: 100, till_total_minor: 100))).to include(status: "accepted")

      item = order.items.first
      expect(item.unit_price_minor).to eq(45_000)
      expect(item.price_overridden).to be(false)
      expect(item.tax_rate_snapshot.to_d).to eq(16)
      expect(order.total_minor).to eq(52_200)
      expect(order.paid_minor).to eq(100)
      expect(order.payment_status).to eq("partial")
      expect(audits("offline_price_kept")).to be_empty
      differs = audits("offline_total_differs")
      expect(differs.map { |a| [ a.before["till_total_minor"], a.after["total_minor"], a.after["payment_status"] ] }).to eq([ [ 100, 52_200, "partial" ] ])
      expect(differs.first.user_id).to eq(cashier.user_id)
    end

    it "prices an extra on an untouched menu from the menu" do
      age_menu!
      expect(push(sale(lines: [ burger_line(modifiers: [ { modifier_id: m[:hot].id, quantity: 1, price_minor: 0 } ]) ], paid: 52_200))).to include(status: "accepted")
      expect(order.items.first.modifiers.map(&:price_minor_snapshot)).to eq([ 2_000 ])
      expect(order.total_minor).to eq(54_500)
      expect(audits("offline_price_kept")).to be_empty
    end

    it "never takes a negative price for an extra the menu charges for, even when the extra was changed today" do
      within(biz) { m[:hot].update!(price_minor: 3_000) } # changed around the sale: a till price of Rs 20 would stand
      expect(push(sale(lines: [ burger_line(modifiers: [ { modifier_id: m[:hot].id, quantity: 1, price_minor: -44_900 } ]) ], paid: 100))).to include(status: "accepted")
      expect(order.items.first.modifiers.map(&:price_minor_snapshot)).to eq([ 3_000 ])
      expect(order.total_minor).to eq(55_700) # Rs 480 and 16%, to the whole rupee
      expect(audits("offline_price_kept")).to be_empty
    end

    it "keeps the till's negative price for an extra the menu itself takes money off for, when that extra changed" do
      plain = within(biz) { Modifier.create!(modifier_group: m[:spice], name: "No sauce", price_minor: -2_000) }
      age_menu!
      within(biz) { plain.update!(price_minor: -3_000) }
      expect(push(sale(lines: [ burger_line(modifiers: [ { modifier_id: plain.id, quantity: 1, price_minor: -2_000 } ]) ], paid: 49_900))).to include(status: "accepted")
      expect(order.items.first.modifiers.map(&:price_minor_snapshot)).to eq([ -2_000 ])
      expect(order.total_minor).to eq(49_900) # Rs 430 and 16%, to the whole rupee
      expect(audits("offline_price_kept").size).to eq(1)
    end

    it "keeps the till's price when the size, the order-type price or the extra's group is what changed" do
      age_menu!
      within(biz) do
        m[:double].update!(price_minor: 70_000)
        m[:spice].touch # the admin's save of a group's extras touches the group (sync-offline-till-5)
      end
      double = burger_line(variant_id: m[:double].id, unit_price_minor: 65_000, modifiers: [ { modifier_id: m[:hot].id, quantity: 1, price_minor: 1_500 } ])
      expect(push(sale(lines: [ double ], paid: 77_100, till_total_minor: 77_100))).to include(status: "accepted")
      item = order.items.first
      expect(item.unit_price_minor).to eq(65_000)
      expect(item.modifiers.map(&:price_minor_snapshot)).to eq([ 1_500 ])
      expect(order.total_minor).to eq(77_100) # Rs 665 and 16%, to the whole rupee
      expect(order.payment_status).to eq("paid")
    end

    it "judges the change by the record's own time: a day before the sale counts, an older change does not" do
      age_menu!(10.days)
      within(biz) { m[:chai].update_columns(base_price_minor: 10_000, updated_at: 80.hours.ago) }

      # Rung up three days ago (72 hours), eight hours after the owner raised the price: the till could not know.
      old = sale(lines: [ chai_line ], paid: 9_300, till_total_minor: 9_300, client_created_at: 3.days.ago.iso8601)
      expect(push(old)).to include(status: "accepted")
      expect(order.total_minor).to eq(9_300)
      expect(audits("offline_price_kept").size).to eq(1)

      # Rung up five minutes ago, three days after the change: every till has had the new price for days.
      other = SecureRandom.uuid
      late = { type: "order", id: other, membership_id: cashier.id,
               payload: { order_type: "takeaway", source: "till", client_created_at: at, status: "placed", lines: [ chai_line ], payments: [ cash(9_300) ], tip_minor: 0, till_total_minor: 9_300 } }
      expect(push(late)).to include(status: "accepted")
      expect(within(biz) { Order.find(other).total_minor }).to eq(11_600)
      expect(within(biz) { AuditLog.where(action: "offline_price_kept", record_id: other).count }).to eq(0)
      expect(within(biz) { AuditLog.where(action: "offline_total_differs", record_id: other).count }).to eq(1)
    end

    it "keeps the till's tax only when a tax rate, the product or the tax switch changed" do
      age_menu!
      expect(push(sale(lines: [ chai_line(tax_rate: 5) ], paid: 8_400, till_total_minor: 8_400))).to include(status: "accepted")
      expect(order.items.first.tax_rate_snapshot.to_d).to eq(16)
      expect(order.total_minor).to eq(9_300)

      within(biz) { m[:tax].update!(rate: 18) }
      other = SecureRandom.uuid
      record = { type: "order", id: other, membership_id: cashier.id,
                 payload: { order_type: "takeaway", source: "till", client_created_at: at, status: "placed", lines: [ chai_line ], payments: [ cash(9_300) ], tip_minor: 0, till_total_minor: 9_300 } }
      expect(push(record)).to include(status: "accepted")
      stored = within(biz) { Order.includes(:items).find(other) }
      expect(stored.items.first.tax_rate_snapshot.to_d).to eq(16)
      expect(stored.total_minor).to eq(9_300)
      expect(stored.payment_status).to eq("paid")
    end

    it "does the same for a line an offline update adds" do
      api_post "/api/v1/orders", { id: order_id, order_type: "takeaway", source: "till", place: true, lines: [ chai_line.slice(:id, :product_id, :quantity) ] }, headers: pos
      chai_id = json[:items].first[:id]
      age_menu!
      update = { type: "order_update", id: order_id, membership_id: cashier.id,
                 payload: { order_type: "takeaway", client_seq: 1_767_000_000_900, client_created_at: at, removed_line_ids: [],
                            lines: [ { id: chai_id, product_id: m[:chai].id, quantity: 1 }, burger_line(unit_price_minor: 100, tax_rate: 0) ] } }
      expect(push(update)).to include(status: "accepted")
      expect(order.items.find { |i| i.name_snapshot == "Zinger Burger" }.unit_price_minor).to eq(45_000)
      expect(order.total_minor).to eq(61_500)
      expect(audits("offline_price_kept")).to be_empty
    end
  end
end
