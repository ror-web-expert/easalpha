require "rails_helper"
require "rake"

# 30 Dec 2026, a client working nights: order #6 punched at 2:38 am read 11:42 pm of the day before. Until 29 Dec 2026
# the till stamped an order with the moment the order before it finished. The repair sets the time such an order was
# punched (the time the server received it) and leaves its business day, number, reports and books as they are.
RSpec.describe Orders::ClientTimeRepair, type: :request do
  let!(:owner) { signup_business(name: "Night Grill") }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def order!(extra = {})
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:burger].id } ], place: true }.merge(extra), headers: headers
    expect(response).to have_http_status(:created), response.body
    within(biz) { Order.find(json[:id]) }
  end

  # The order as the old till left it: stamped `ago` before the server received it.
  def stamp!(order, ago, **more) = within(biz) { order.update_columns(client_created_at: order.created_at - ago, **more) }

  it "sets the time the order was punched, and leaves offline orders, guest orders and small gaps alone" do
    late = order!
    stamp!(late, 3.hours)
    quick = order!
    stamp!(quick, 4.minutes)                                   # a slow cashier, not the bug
    offline = order!
    stamp!(offline, 3.hours, till_serial: "T1-0007")           # queued offline: its own time is the truth
    guest = order!
    stamp!(guest, 3.hours, source: "qr")

    rows = within(biz) { described_class.run!(dry_run: true) }
    expect(rows.map { |r| r[:id] }).to eq([ late.id ])
    expect(within(biz) { Order.find(late.id).client_created_at }).to be < late.created_at - 2.hours # a dry run writes nothing

    within(biz) { described_class.run!(dry_run: false) }
    fixed = within(biz) { Order.find(late.id) }
    expect(fixed.client_created_at).to eq(fixed.created_at)
    expect(fixed.slice(:business_day, :serial, :status)).to eq(late.slice(:business_day, :serial, :status))
    [ quick, offline, guest ].each { |o| expect(within(biz) { Order.find(o.id).client_created_at }).to be < o.created_at }
    expect(within(biz) { described_class.run!(dry_run: false) }).to eq([]) # once
  end

  it "says which orders sit on the business day before their real time, and does not move them" do
    late = order!
    real_day = within(biz) { late.branch.business_day_for(late.created_at) }
    stamp!(late, 26.hours, business_day: real_day - 1)

    row = within(biz) { described_class.run!(dry_run: false) }.first
    expect(row).to include(business_day: real_day - 1, other_day: real_day)
    expect(within(biz) { Order.find(late.id).business_day }).to eq(real_day - 1)
  end

  it "runs from rake for every business: a dry run unless DRY_RUN=0" do
    late = order!
    stamp!(late, 3.hours)
    Rails.application.load_tasks unless Rake::Task.task_defined?("orders:repair_order_times")
    run = lambda do |dry|
      ENV["DRY_RUN"] = "0" unless dry
      Rake::Task["orders:repair_order_times"].reenable
      Rake::Task["orders:repair_order_times"].invoke
    ensure
      ENV.delete("DRY_RUN")
    end
    expect { run.(true) }.to output(/Night Grill .*1 order\(s\) \(dry run, nothing written\)/).to_stdout
    expect(within(biz) { Order.find(late.id).client_created_at }).to be < late.created_at
    expect { run.(false) }.to output(/1 order\(s\)\n/).to_stdout
    expect(within(biz) { Order.find(late.id).client_created_at }).to eq(within(biz) { Order.find(late.id).created_at })
    expect { run.(false) }.not_to output.to_stdout
  end
end
