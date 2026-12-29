require "rails_helper"

# 29 Dec 2026 review (ledger-screens-0, ledger-server-6): a reversal of a khata adjustment is dated today, so a locked
# today must refuse it as it refuses a new adjustment and a payment (docs/FLOWS.md 8.3 and section 14, Locked day).
RSpec.describe "Khata adjustment reversal and the day lock", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:today) { today_for(biz) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def customer!
    api_post "/api/v1/customers", { name: "Rao Bilal", phone: "03491234567" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def adjust!(cust, amount, on: nil)
    api_post "/api/v1/customers/#{cust[:id]}/adjustments", { kind: "adjustment", amount_minor: amount, reason: "Mess fee", effective_on: on&.to_s }.compact, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:adjustment]
  end

  def lock!(day = today)
    api_post "/api/v1/day_close/lock", { business_day: day.to_s, force: true }, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end

  def reverse!(adj)
    api_post "/api/v1/customer_adjustments/#{adj[:id]}/reverse", { reason: "Entered on the wrong customer" }, headers: headers
  end

  def vouchers = within(biz) { JournalEntry.where(business_day: today).count }

  it "refuses a reversal while today is locked, leaves the account and the books alone, and takes it once the day is reopened" do
    cust = customer!
    adj = adjust!(cust, 100_000)
    lock!
    posted = vouchers

    reverse!(adj)
    expect(response).to have_http_status(:conflict), response.body
    expect(json[:error][:code]).to eq("day.locked")
    expect(json[:error][:message]).to include("is closed", "reopen")
    within(biz) do
      expect(Customer.find(cust[:id]).balance_minor).to eq(100_000)
      expect(CustomerAdjustment.where(customer_id: cust[:id]).pluck(:kind)).to eq([ "adjustment" ])
    end
    expect(vouchers).to eq(posted)

    api_post "/api/v1/day_close/reopen", { business_day: today.to_s, reason: "A wrong entry" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    reverse!(adj)
    expect(response).to have_http_status(:created), response.body
    expect(json[:customer][:balance_minor]).to eq(0)
  end

  it "refuses it as well when the entry being reversed was dated to an earlier, open day: the reversal itself lands on today" do
    cust = customer!
    adj = adjust!(cust, 100_000, on: today - 3)
    lock!
    reverse!(adj)
    expect(response).to have_http_status(:conflict), response.body
    expect(json[:error][:code]).to eq("day.locked")
    within(biz) { expect(Customer.find(cust[:id]).balance_minor).to eq(100_000) }
  end

  it "still reverses an entry dated to a locked earlier day while today is open: nothing is written on the locked day" do
    cust = customer!
    adj = adjust!(cust, 100_000, on: today - 3)
    lock!(today - 3)
    reverse!(adj)
    expect(response).to have_http_status(:created), response.body
    expect(Date.parse(json[:adjustment][:effective_on])).to eq(today)
    expect(json[:customer][:balance_minor]).to eq(0)
  end

  # The reversing voucher is filed under the branch of the voucher it reverses (Finance::Journal.reverse!), so the day
  # of the branch the entry was made at counts as well as the day of the branch the reversal is made from.
  describe "a business with two branches" do
    let(:main) { within(biz) { Branch.order(:created_at).first } }
    let!(:two) { within(biz) { Branch.create!(name: "Gulberg", code: "GUL") } }
    let(:at_two) { headers.merge("X-Branch-Id" => two.id) }

    def journal(day = today) = within(biz) { JournalEntry.where(business_day: day).order(:created_at).pluck(:kind, :branch_id) }

    it "refuses a reversal made from another branch while the entry's own branch has closed today, and names that branch" do
      cust = customer!
      adj = adjust!(cust, 100_000)
      lock!
      posted = journal

      api_post "/api/v1/customer_adjustments/#{adj[:id]}/reverse", { reason: "Entered on the wrong customer" }, headers: at_two
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:code]).to eq("day.locked")
      expect(json[:error][:message]).to include(main.name, "is closed", "reopen")
      within(biz) do
        expect(Customer.find(cust[:id]).balance_minor).to eq(100_000)
        expect(CustomerAdjustment.where(customer_id: cust[:id]).pluck(:kind)).to eq([ "adjustment" ])
      end
      expect(journal).to eq(posted)

      api_post "/api/v1/day_close/reopen", { business_day: today.to_s, reason: "A wrong entry" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      api_post "/api/v1/customer_adjustments/#{adj[:id]}/reverse", { reason: "Entered on the wrong customer" }, headers: at_two
      expect(response).to have_http_status(:created), response.body
      expect(json[:customer][:balance_minor]).to eq(0)
      expect(journal).to eq(posted + [ [ "reversal", main.id ] ])
    end

    it "refuses it as well when the branch the reversal is made from has closed today, and names that branch" do
      cust = customer!
      adj = adjust!(cust, 100_000)
      api_post "/api/v1/day_close/lock", { business_day: today.to_s, force: true }, headers: at_two
      expect(response).to have_http_status(:ok), response.body

      api_post "/api/v1/customer_adjustments/#{adj[:id]}/reverse", { reason: "Entered on the wrong customer" }, headers: at_two
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:code]).to eq("day.locked")
      expect(json[:error][:message]).to include(two.name)
      within(biz) { expect(Customer.find(cust[:id]).balance_minor).to eq(100_000) }
    end

    it "takes a reversal while both branches are open, and one from the entry's own branch while only the other branch is closed" do
      cust = customer!
      first = adjust!(cust, 100_000)
      second = adjust!(cust, 50_000)
      api_post "/api/v1/customer_adjustments/#{first[:id]}/reverse", { reason: "Entered on the wrong customer" }, headers: at_two
      expect(response).to have_http_status(:created), response.body

      api_post "/api/v1/day_close/lock", { business_day: today.to_s, force: true }, headers: at_two
      expect(response).to have_http_status(:ok), response.body
      reverse!(second)
      expect(response).to have_http_status(:created), response.body
      expect(json[:customer][:balance_minor]).to eq(0)
    end
  end
end
