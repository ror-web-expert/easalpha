require "rails_helper"

# The owner is told about a pre-order two hours before it is due, when the kitchen screen starts to show it. 29 Dec
# 2026 review: a pre-order paid in full has status paid, the job looked only at open orders, and the one order that was
# already paid for was the one nobody was told about.
RSpec.describe PreorderDueJob, type: :request do
  let!(:owner) { signup_business(name: "Karachi Grill") }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:m) { build_menu!(biz) }
  let(:when_due) { 3.days.from_now.change(hour: 13, min: 0) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def preorder!(guest)
    api_post "/api/v1/orders", { order_type: "takeaway", guest_name: guest, scheduled_for: when_due.iso8601, lines: [ { product_id: m[:burger].id, quantity: 20 } ], place: true }, headers: headers
    expect(response).to have_http_status(:created)
    json
  end

  def pay!(order, amount)
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: amount } ] }, headers: headers
    expect(response).to have_http_status(:created)
    json[:order]
  end

  def stored(order) = Tenancy::Context.unscoped { Order.unscoped.find(order[:id]) }
  def alerts = Tenancy::Context.unscoped { Notification.unscoped.where(kind: "preorder_due").order(:created_at).pluck(:body) }

  it "tells the owner about a pre-order paid in full as well as one with an advance, each once" do
    advance = preorder!("Advance lunch")
    full = preorder!("Paid lunch")
    pay!(advance, 300_000)
    expect(pay!(full, full[:total_minor])).to include(status: "paid", payment_status: "paid")

    as_app_role { described_class.perform_now } # three days ahead: too early for either
    expect(alerts).to be_empty

    travel_to(when_due - 90.minutes) do
      get "/api/v1/kitchen/orders", headers: auth_headers(owner)
      expect(json[:data].map { |x| x[:id] }).to include(advance[:id], full[:id]) # both are on the kitchen screen now
      as_app_role { described_class.perform_now }
      expect(alerts).to contain_exactly("Advance lunch", "Paid lunch")
      expect(stored(full).preorder_notified_at).to be_present
      as_app_role { described_class.perform_now }
      expect(alerts.size).to eq(2)
    end
  end

  it "says nothing about a paid pre-order the kitchen has finished, or one that was voided" do
    collected = preorder!("Collected early")
    pay!(collected, collected[:total_minor])
    api_post "/api/v1/kitchen/orders/#{collected[:id]}/bump", {}, headers: headers # every line is made and handed over
    expect(response).to have_http_status(:ok), response.body
    expect(within(biz) { OrderItem.where(order_id: collected[:id], status: %w[sent preparing]).count }).to eq(0)
    voided = preorder!("Called off")
    api_post "/api/v1/orders/#{voided[:id]}/void", { reason: "Customer cancelled" }, headers: headers
    expect(stored(voided).status).to eq("voided")

    travel_to(when_due - 90.minutes) do
      as_app_role { described_class.perform_now }
      expect(alerts).to be_empty
      expect(stored(collected).preorder_notified_at).to be_nil
    end
  end

  # 29 Dec 2026 check: the job had never told anyone about a paid pre-order, so on its first run after that fix every
  # old pre-order paid in full whose lines the kitchen never bumped (a restaurant with no kitchen screen never bumps)
  # would have been announced as "due". A pre-order due more than twelve hours ago is not due: it is past.
  it "says nothing about a pre-order that was due long ago, paid or open" do
    paid = preorder!("Paid long ago")
    pay!(paid, paid[:total_minor])
    open = preorder!("Open long ago")

    travel_to(when_due + 19.days) do
      as_app_role { described_class.perform_now }
      expect(alerts).to be_empty
      expect(stored(paid).preorder_notified_at).to be_nil
      expect(stored(open).preorder_notified_at).to be_nil
    end
  end

  it "still tells the owner about a pre-order that came due while the worker was down for a few hours" do
    late = preorder!("Worker was down")
    travel_to(when_due + 3.hours) do
      as_app_role { described_class.perform_now }
      expect(alerts).to eq([ "Worker was down" ])
    end
  end
end
