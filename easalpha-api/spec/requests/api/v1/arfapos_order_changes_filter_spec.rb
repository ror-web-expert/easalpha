require "rails_helper"

# 29 Dec 2026 review (reports-server-7): in Cancelled & Modified Orders the filters Items added, Items removed or
# reduced and No Change were applied to the latest 200 events of every kind, after the list was cut. Every completed
# order records an event, so on a busy day an edit made in the morning fell out of the 200 and the filter answered
# "No events match" although the Modified filter listed that same edit. The list size is lowered here so a handful
# of later orders stands for a busy day.
RSpec.describe "Cancelled & Modified Orders: the item filters look at every edit of the period", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let!(:m) { build_menu!(biz) }
  let(:day) { today_for(biz) }

  before { stub_const("Reports::Arfapos::LIST", 3) }

  def order!(lines)
    api_post "/api/v1/orders", { order_type: "walk_in", lines: lines, place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def edit!(order, lines)
    api_patch "/api/v1/orders/#{order[:id]}", { lines: lines }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  def pay!(order)
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: order[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  def changes(event)
    get "/api/v1/reports/arfapos/order_changes?from=#{day}&to=#{day}&event=#{event}", headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  def keep(line) = { id: line[:id], product_id: line[:product_id], quantity: line[:quantity] }

  it "lists an early edit under Items added and Items removed or reduced, however many orders came after it" do
    added = order!([ { product_id: m[:burger].id } ])
    edit!(added, [ keep(added[:items].first), { product_id: m[:chai].id } ]) # a chai added
    removed = order!([ { product_id: m[:burger].id }, { product_id: m[:chai].id } ])
    edit!(removed, [ keep(removed[:items].first) ]) # the chai taken off
    lowered = order!([ { product_id: m[:burger].id, quantity: 3 } ])
    edit!(lowered, [ keep(lowered[:items].first).merge(quantity: 2) ]) # three burgers lowered to two
    6.times { pay!(order!([ { product_id: m[:chai].id } ])) } # six completed events after the edits: more than the list holds

    r = changes("items_added")
    expect(r[:events].map { |e| [ e[:order], e[:kind] ] }).to eq([ [ added[:label] || "##{added[:serial]}", "items_added" ] ])
    expect(r[:events].first[:detail]).to include("Added:", "Chai")
    expect(r[:cards][:modified]).to eq(1) # the cards follow the filter, as they do for Cancelled or Modified

    r = changes("items_removed")
    expect(r[:events].map { |e| e[:kind] }).to eq(%w[items_removed items_removed])
    expect(r[:events].map { |e| e[:order_id] }).to contain_exactly(removed[:id], lowered[:id])
    # A lowered quantity is a reduction: it is listed here and its row says what went down.
    expect(r[:events].find { |e| e[:order_id] == lowered[:id] }[:detail]).to include("Reduced:", "Zinger Burger")
    expect(r[:events].find { |e| e[:order_id] == removed[:id] }[:detail]).to include("Removed:", "Chai")

    # The Modified filter lists the same three edits under the same kinds.
    expect(changes("modified")[:events].map { |e| e[:kind] }.tally).to eq("items_added" => 1, "items_removed" => 2)
    # With no filter the list is the latest events, cut to the list size.
    expect(changes("")[:events].size).to eq(3)
    expect(changes("no_change")[:events]).to eq([])
  end

  # 29 Dec 2026 check: No Change could never list anything. The story writes every edit's diff with its three lists
  # (added, removed, changed), empty or not, and only a diff with no keys at all was read as "no change to the
  # items", so an edit that left the items alone was classed Modified and the filter always said no events match.
  it "lists an edit that left the items alone under No Change" do
    within(biz) { biz.update!(settings: biz.settings.merge("service_charge_percent" => 10)) }
    order = order!([ { product_id: m[:burger].id } ]) # a walk-in burger, Rs 522
    api_patch "/api/v1/orders/#{order[:id]}", { order_type: "dine_in" }, headers: headers # now with the service charge
    expect(response).to have_http_status(:ok), response.body
    expect(json[:total_minor]).to be > order[:total_minor]
    expect(within(biz) { OrderEvent.where(event_type: "edited").pluck(:diff) }).to eq([ { "added" => [], "removed" => [], "changed" => [] } ])
    added = order!([ { product_id: m[:burger].id } ])
    edit!(added, [ keep(added[:items].first), { product_id: m[:chai].id } ]) # an edit that did change the items

    r = changes("no_change")
    expect(r[:events].map { |e| [ e[:order_id], e[:event], e[:kind] ] }).to eq([ [ order[:id], "edited", "no_change" ] ])
    expect(r[:events].first[:impact_minor]).to eq(json_total_rise(order))
    expect(r[:cards][:modified]).to eq(1)
    # Modified lists both edits, each under what it did; the item filters leave this one out.
    expect(changes("modified")[:events].map { |e| e[:kind] }).to contain_exactly("no_change", "items_added")
    expect(changes("items_added")[:events].map { |e| e[:order_id] }).to eq([ added[:id] ])
    expect(changes("items_removed")[:events]).to eq([])
  end

  it "reads an edit stored with no diff, or with an empty one, as No Change too" do
    kind = ->(diff) { Reports::Arfapos.change_kind("edited", diff) }
    expect([ kind.(nil), kind.({}), kind.({ "added" => [], "removed" => [], "changed" => [] }) ]).to eq(%w[no_change no_change no_change])
    expect(kind.({ "added" => [ { "name" => "Chai", "quantity" => "1.0" } ], "removed" => [], "changed" => [] })).to eq("items_added")
    expect(kind.({ "added" => [], "removed" => [], "changed" => [ { "name" => "Burger", "from" => "3.0", "to" => "2.0" } ] })).to eq("items_removed")
  end

  # What the service charge added to the order's total when it became dine-in.
  def json_total_rise(order) = within(biz) { Order.find(order[:id]).total_minor } - order[:total_minor]
end
