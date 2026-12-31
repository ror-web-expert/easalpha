require "rails_helper"

# The kitchen timer (owner's rule, 31 Dec 2026): 10 minutes in Placed tells the till, an hour moves the order to
# Preparing, an hour of preparing moves it to Ready.
RSpec.describe Kitchen::Timer, type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:branch) { within(biz) { Branch.first } }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:kitchen_used) { true }

  before { allow(OrderSerializers).to receive(:read_kitchen).and_wrap_original { |real, *a| real.call(*a).merge(in_use: kitchen_used, every_line: true) } }

  def order!(minutes_ago, **attrs)
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:chai].id, quantity: 1 } ], place: true }.merge(attrs), headers: headers
    expect(response).to have_http_status(:created), response.body
    within(biz) do
      o = Order.find(json[:id])
      o.update_columns(placed_at: minutes_ago.minutes.ago)
      o.items.update_all(sent_at: minutes_ago.minutes.ago)
      o
    end
  end

  def tick(at: Time.current)
    Current.kitchen_facts = nil
    within(biz) { described_class.run!(branch, now: at) }
  end

  it "leaves an order alone for the first ten minutes, then marks it late once" do
    o = order!(9)
    expect(tick).to eq(0)
    expect(tick(at: 2.minutes.from_now)).to eq(1)
    late = within(biz) { o.reload.kitchen_late_at }
    expect(late).to be_present
    expect(tick(at: 15.minutes.from_now)).to eq(0)
    expect(within(biz) { o.reload.status }).to eq("placed")
  end

  it "moves an order nobody started to Preparing after an hour, and to Ready an hour after that" do
    o = order!(61)
    tick
    within(biz) { o.reload }
    expect([ o.status, o.kitchen_auto, o.ready_at ]).to eq([ "preparing", "started", nil ])
    expect(tick(at: 59.minutes.from_now)).to eq(0)
    tick(at: 61.minutes.from_now)
    within(biz) { o.reload }
    expect([ o.status, o.kitchen_auto ]).to eq([ "ready", "ready" ])
    expect(within(biz) { OrderStatusEvent.where(order_id: o.id).order(:occurred_at).last(2).map(&:reason).uniq }).to eq([ "moved automatically" ])
  end

  it "counts the hour of preparing from the cook's Start, not from the order" do
    o = order!(55)
    api_post "/api/v1/kitchen/orders/#{o.id}/start", {}, headers: headers
    expect(tick(at: 50.minutes.from_now)).to eq(0)
    expect(within(biz) { o.reload.status }).to eq("preparing")
  end

  it "moves the lines of an order paid at once and leaves it paid" do
    o = order!(130)
    within(biz) { o.update_columns(status: "paid", paid_at: Time.current, payment_status: "paid") }
    tick
    tick(at: 61.minutes.from_now)
    within(biz) { o.reload }
    expect([ o.status, o.kitchen_auto, o.items.map(&:status).uniq ]).to eq([ "paid", "ready", [ "ready" ] ])
  end

  it "follows the settings: 0 switches a step off" do
    within(biz) { %w[reminder_minutes auto_prepare_minutes auto_ready_minutes].each { |k| biz.update!(settings: biz.settings.merge("pos.kds.#{k}" => 0)) } }
    order!(300)
    expect(tick).to eq(0)
  end

  it "keeps an order it made ready out of the average preparation time" do
    slow = order!(200)
    quick = order!(20)
    day = within(biz) { branch.business_day_for(Time.current) }
    within(biz) do
      slow.update_columns(ready_at: Time.current, kitchen_auto: "ready", status: "paid", paid_at: Time.current, payment_status: "paid", business_day: day)
      quick.update_columns(ready_at: Time.current, status: "paid", paid_at: Time.current, payment_status: "paid", business_day: day)
      expect(Reports::Catalogue.operations(branch: branch, from: day - 1, to: day)[:avg_prep_minutes].round).to eq(20)
    end
  end

  it "runs for every business with an order waiting" do
    o = order!(61)
    KitchenTimerJob.perform_now
    expect(within(biz) { o.reload.status }).to eq("preparing")
  end

  context "where no kitchen screen is used" do
    let(:kitchen_used) { false }

    it "touches nothing" do
      o = order!(300)
      expect(tick).to eq(0)
      expect(within(biz) { o.reload.kitchen_late_at }).to be_nil
    end
  end
end
