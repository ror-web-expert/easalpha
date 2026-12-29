require "rails_helper"

# 29 Dec 2026 review: confirming an invoice activated the plan and billing cycle the subscription held at that moment
# (the owner's latest choice in the Choose plan dialog), not what the invoice was issued and paid for. A yearly
# invoice paid after a monthly one was issued gave one month; a Starter invoice paid after Business was chosen gave
# Business. Earlier invoices stayed open and later sent the business to grace, and a paid invoice could be confirmed
# a second time, which recorded the payment twice and restarted the period.
RSpec.describe "Billing: an invoice activates what it sold", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:admin) { create(:super_admin) }

  def super_headers
    api_post "/api/v1/super/login", { email: admin.email, password: "supersecret1" }
    { "Authorization" => "Bearer #{json[:access_token]}" }
  end

  def sub = within(biz) { Subscription.order(created_at: :desc).first }
  def status_of(id) = within(biz) { Invoice.find(id).status }
  def payments_for(id) = ActiveRecord::Base.connection.select_value("SELECT count(*) FROM payments_received WHERE invoice_id = #{ActiveRecord::Base.connection.quote(id)}").to_i

  def choose!(plan, cycle, tills: 1)
    api_post "/api/v1/billing/choose_plan", { plan_code: plan, cycle: cycle, tills: tills }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:invoice]
  end

  def report!(inv, reference)
    api_post "/api/v1/billing/invoices/#{inv[:id]}/report_payment", { method: "jazzcash", reference: reference }, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end

  def confirm(inv) = api_post("/api/v1/super/invoices/#{inv[:id]}/confirm", {}, headers: super_headers)

  it "gives a year for the yearly invoice that was paid, though a monthly one was issued after it" do
    yearly = choose!("pro", "yearly")
    report!(yearly, "TXN-YEAR")
    monthly = choose!("pro", "monthly")
    confirm(yearly)
    expect(response).to have_http_status(:ok), response.body
    expect(sub).to have_attributes(billing_cycle: "yearly", status: "active")
    expect(sub.plan.code).to eq("pro")
    expect(sub.current_period_end).to be > 12.months.from_now # a year, and the free month of a yearly plan paid in the trial
    # The monthly invoice was the other choice for the same period: left open it sent the business to grace later.
    expect(status_of(monthly[:id])).to eq("void")
    travel_to(sub.current_period_end - 2.months) do
      BillingLifecycleJob.perform_now(biz.id)
      expect(biz.reload.status).to eq("active")
    end
  end

  it "activates the plan on the invoice, not the plan chosen after it" do
    starter = choose!("starter", "monthly")
    report!(starter, "TXN-STARTER")
    choose!("business", "monthly")
    confirm(starter)
    expect(response).to have_http_status(:ok), response.body
    expect(sub.plan.code).to eq("starter")
    expect(biz.reload.plan.code).to eq("starter")
    expect(biz.status).to eq("active")
  end

  it "keeps the tills the invoice charged for" do
    inv = choose!("pro", "monthly", tills: 12)
    expect(inv[:amount_minor]).to eq(3_649_00 + 2 * 1_000_00)
    report!(inv, "TXN-TILLS")
    choose!("pro", "monthly", tills: 1)
    confirm(inv)
    expect(sub.tills).to eq(12)
  end

  it "voids the open invoice an owner's new choice replaces, and a void invoice can be neither reported nor confirmed" do
    first = choose!("pro", "yearly")
    second = choose!("pro", "monthly")
    expect(status_of(first[:id])).to eq("void")
    expect(status_of(second[:id])).to eq("open")
    get "/api/v1/billing", headers: headers
    expect(json[:invoices].map { |i| [ i[:period_label], i[:status] ] }).to contain_exactly([ "Pro yearly", "void" ], [ second[:period_label], "open" ])

    api_post "/api/v1/billing/invoices/#{first[:id]}/report_payment", { method: "jazzcash", reference: "TXN-OLD" }, headers: headers
    expect(response).to have_http_status(:not_found)
    confirm(first)
    expect(response).to have_http_status(:conflict)
    expect(json[:error][:code]).to eq("invoice.void")
    expect(biz.reload.status).to eq("trial")
    expect(payments_for(first[:id])).to eq(0)
  end

  it "leaves an invoice the owner reported as paid alone when another plan is chosen" do
    reported = choose!("pro", "yearly")
    report!(reported, "TXN-PAID")
    choose!("pro", "monthly")
    expect(status_of(reported[:id])).to eq("reported")
  end

  it "refuses to confirm a paid invoice a second time: one payment, one period" do
    inv = choose!("starter", "monthly")
    confirm(inv)
    expect(response).to have_http_status(:ok), response.body
    period_end = sub.current_period_end
    travel 10.days do
      confirm(inv)
      expect(response).to have_http_status(:conflict)
      expect(json[:error][:code]).to eq("invoice.already_paid")
    end
    expect(payments_for(inv[:id])).to eq(1)
    expect(sub.current_period_end).to be_within(1.second).of(period_end)
  end

  it "still confirms an invoice issued before this fix, which names no plan: the subscription's plan and cycle stand" do
    old = within(biz) do
      s = Subscription.order(created_at: :desc).first
      s.update!(plan: Plan.find_by!(code: "pro"), billing_cycle: "yearly", tills: 3)
      Invoice.create!(business: biz, subscription: s, amount_minor: 36_490_00, currency: "PKR", due_on: Date.current + 7, status: "reported", period_label: "Pro yearly",
                      lines: [ { description: "Pro yearly", amount_minor: 36_490_00 } ])
    end
    confirm({ id: old.id })
    expect(response).to have_http_status(:ok), response.body
    expect(sub).to have_attributes(billing_cycle: "yearly", status: "active", tills: 3)
    expect(sub.plan.code).to eq("pro")
  end

  it "shows the person confirming what each invoice is for" do
    inv = choose!("pro", "yearly")
    get "/api/v1/super/invoices", headers: super_headers
    expect(json[:data].find { |i| i[:id] == inv[:id] }).to include(period_label: "Pro yearly")
  end
end
