require "rails_helper"

# 29 Dec 2026 review (cash-finance-server-0): a float "spend" and an "adjust" moved the rider's float and never
# reached the books, so 1030 Petty Cash kept money no rider held and the spend was in no profit figure.
RSpec.describe "Rider float spends and adjustments in the books", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:today) { today_for(biz) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  # What the journal holds on an account, debits less credits.
  def books(code)
    within(biz) do
      account = GlAccount.find_by(code: code)
      account ? JournalLine.where(gl_account_id: account.id).sum("debit_minor - credit_minor").to_i : 0
    end
  end

  def cash_balance = within(biz) { PaymentAccount.find_by!(kind: "cash").reload.current_balance_minor }
  def float_of(rider) = within(biz) { Rider.find(rider[:id]).float_minor }

  def new_rider(name = "Bilal")
    api_post "/api/v1/riders", { name: name, phone: "03111111111", vehicle: "bike" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def move(rider, kind, amount, reason: "test", **extra)
    api_post "/api/v1/riders/#{rider[:id]}/float", { kind: kind, amount_minor: amount, reason: reason }.merge(extra), headers: headers
  end

  it "books a spend to its expense account out of Petty Cash, so the float settles to nothing and the profit carries it" do
    rider = new_rider
    move(rider, "issue", 100_000)
    expect(books("1030")).to eq(100_000)
    move(rider, "spend", 30_000, reason: "petrol")
    expect(response).to have_http_status(:created), response.body
    expect(books("1030")).to eq(70_000)
    expect(books("5160")).to eq(30_000) # Transport and Fuel
    within(biz) do
      expense = Expense.find_by!(source: "rider_float")
      voucher = JournalEntry.find_by!(ref_table: "expenses", ref_id: expense.id)
      expect(voucher.business_day).to eq(expense.business_day)
      expect(voucher.lines.sum(:debit_minor)).to eq(30_000)
    end

    api_post "/api/v1/riders/#{rider[:id]}/settle", { handed_in_minor: 70_000 }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json[:settlement][:difference_minor]).to eq(0)
    expect(books("1030")).to eq(0)
    expect(cash_balance).to eq(-30_000)

    get "/api/v1/finance/profit_loss?from=#{today}&to=#{today}", headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:operating][:expenses_minor]).to eq(30_000)
    expect(json[:operating][:other]).to eq([])
    expect(json[:net_profit_minor]).to eq(-30_000)
    expect(json[:books][:net_minor]).to eq(-30_000)
  end

  it "books a spend under the category the manager chose" do
    rider = new_rider
    get "/api/v1/expenses/categories", headers: headers
    rent = json[:data].find { |c| c[:name] == "Rent" }
    move(rider, "issue", 100_000)
    move(rider, "spend", 25_000, reason: "godown", category_id: rent[:id])
    expect(response).to have_http_status(:created), response.body
    expect(books("5120")).to eq(25_000)
    expect(books("1030")).to eq(75_000)
  end

  it "books an adjustment against Cash Over and Short, so a settled float leaves nothing in Petty Cash" do
    rider = new_rider
    move(rider, "adjust", 50_000, reason: "found in the bag")
    expect(response).to have_http_status(:created), response.body
    expect(float_of(rider)).to eq(50_000)
    expect(books("1030")).to eq(50_000)
    expect(books("5195")).to eq(-50_000)

    api_post "/api/v1/riders/#{rider[:id]}/settle", { handed_in_minor: 50_000 }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(books("1030")).to eq(0)
    expect(cash_balance).to eq(50_000)
  end

  it "takes a negative adjustment, as the Rider Vault screen says, down to a float of nothing and no further" do
    rider = new_rider
    move(rider, "issue", 50_000)
    move(rider, "adjust", -20_000, reason: "miscounted at issue")
    expect(response).to have_http_status(:created), response.body
    expect(json[:movement][:amount_minor]).to eq(-20_000)
    expect(float_of(rider)).to eq(30_000)
    expect(books("1030")).to eq(30_000)
    expect(books("5195")).to eq(20_000)
    get "/api/v1/riders/#{rider[:id]}/statement", headers: headers
    expect(json[:rows].map { |r| r[:balance_minor] }).to eq([ 50_000, 30_000 ])

    move(rider, "adjust", -40_000, reason: "too much")
    expect(response).to have_http_status(:conflict), response.body
    expect(json.dig(:error, :message)).to include("holds only Rs 300")
    expect(float_of(rider)).to eq(30_000)

    move(rider, "adjust", 0)
    expect(response).to have_http_status(:bad_request)
    %w[issue return spend].each do |kind|
      move(rider, kind, -10_000)
      expect(response).to have_http_status(:bad_request), "#{kind}: #{response.body}"
    end
    expect(float_of(rider)).to eq(30_000)
  end

  it "dates a spend to the business day, not the UTC calendar date" do
    travel_to(Time.find_zone("Asia/Karachi").local(2026, 12, 29, 3, 3)) do
      fresh = auth_headers(owner)
      api_post "/api/v1/riders", { name: "Bilal", phone: "03111111111", vehicle: "bike" }, headers: fresh
      rider = json
      api_post "/api/v1/riders/#{rider[:id]}/float", { kind: "issue", amount_minor: 100_000, reason: "x" }, headers: fresh
      api_post "/api/v1/riders/#{rider[:id]}/float", { kind: "spend", amount_minor: 30_000, reason: "petrol" }, headers: fresh
      expect(response).to have_http_status(:created), response.body
      within(biz) do
        expense = Expense.find_by!(source: "rider_float")
        day = Branch.first.business_day_for(Time.current)
        expect(Date.current).not_to eq(day) # the three hours a night when the two differ
        expect(expense.business_day).to eq(day)
        expect(expense.spent_on).to eq(day)
      end
    end
  end

  it "gives the money back to the rider's float when the spend's expense is voided" do
    rider = new_rider
    move(rider, "issue", 100_000)
    move(rider, "spend", 30_000, reason: "petrol")
    expense_id = json[:movement][:expense_id]
    expect(expense_id).to be_present

    api_post "/api/v1/expenses/#{expense_id}/void", { reason: "Entered twice" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:voided_at]).to be_present
    expect(float_of(rider)).to eq(100_000)
    expect(books("1030")).to eq(100_000)
    expect(books("5160")).to eq(0)
    get "/api/v1/riders/#{rider[:id]}/statement", headers: headers
    expect(json[:rows].map { |r| [ r[:kind], r[:amount_minor], r[:balance_minor] ] }).to eq([ [ "issue", 100_000, 100_000 ], [ "spend", -30_000, 70_000 ], [ "spend", 30_000, 100_000 ] ])
    expect(json[:rows].last[:reason]).to include("Entered twice")

    api_post "/api/v1/expenses/#{expense_id}/void", { reason: "Again" }, headers: headers
    expect(response).to have_http_status(:conflict)
    expect(float_of(rider)).to eq(100_000)
  end

  # 29 Dec 2026 check: the row a void writes is a spend with a positive amount (the money back on the float), and the
  # vault's Spent card added it as one more spend, on a day when nothing was spent.
  it "takes a voided spend off the vault's Spent card, on the day of the void" do
    rider = new_rider
    move(rider, "issue", 100_000)
    move(rider, "spend", 30_000, reason: "petrol")
    expense_id = json[:movement][:expense_id]
    spent_day = today
    get "/api/v1/riders/summary?from=#{spent_day}&to=#{spent_day}", headers: headers
    expect(json[:cards]).to include(issued_minor: 100_000, spent_minor: 30_000, out_with_riders_minor: 70_000)

    travel_to(Time.current + 2.days) do
      fresh = auth_headers(owner)
      api_post "/api/v1/expenses/#{expense_id}/void", { reason: "Never happened" }, headers: fresh
      expect(response).to have_http_status(:ok), response.body
      void_day = today_for(biz)
      expect(void_day).not_to eq(spent_day)
      get "/api/v1/riders/summary?from=#{void_day}&to=#{void_day}", headers: fresh
      expect(json[:cards]).to include(spent_minor: -30_000, out_with_riders_minor: 100_000) # Rs 300 of an earlier spend came back
      get "/api/v1/riders/summary?from=#{spent_day}&to=#{void_day}", headers: fresh
      expect(json[:cards]).to include(issued_minor: 100_000, spent_minor: 0)
    end
  end

  it "voids a spend recorded before spends were booked without touching vouchers that were never posted" do
    rider = new_rider
    move(rider, "issue", 100_000)
    move(rider, "spend", 30_000, reason: "petrol")
    expense_id = json[:movement][:expense_id]
    # As on the live server before this fix: the spend has no voucher, and Petty Cash still carries it.
    within(biz) do
      voucher = JournalEntry.find_by!(ref_table: "expenses", ref_id: expense_id)
      JournalLine.where(journal_entry_id: voucher.id).delete_all
      voucher.delete
    end
    expect(books("1030")).to eq(100_000)

    api_post "/api/v1/expenses/#{expense_id}/void", { reason: "Never happened" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(float_of(rider)).to eq(100_000)
    expect(books("1030")).to eq(100_000)
    expect(books("5160")).to eq(0)
  end

  # As the live server holds them from before this fix: a spend or an adjustment that moved the float with no voucher.
  def drop_vouchers!(ref_table)
    JournalEntry.where(ref_table: ref_table).find_each do |voucher|
      JournalLine.where(journal_entry_id: voucher.id).delete_all
      voucher.delete
    end
  end

  it "books what was recorded before the fix with the backfill, once, so Petty Cash is what the riders hold" do
    rider = new_rider
    move(rider, "issue", 100_000)
    move(rider, "spend", 30_000, reason: "petrol")
    expense_id = json[:movement][:expense_id]
    move(rider, "spend", 10_000, reason: "puncture")
    old_void_id = json[:movement][:expense_id]
    move(rider, "adjust", 5_000, reason: "found")
    within(biz) do
      drop_vouchers!("expenses")
      drop_vouchers!("rider_cash_movements")
      # Voided before the fix: the expense was marked and the float got nothing back.
      Expense.find(old_void_id).update_columns(voided_at: Time.current, void_reason: "old void")
    end
    expect(float_of(rider)).to eq(65_000)
    expect(books("1030")).to eq(100_000)

    within(biz) do
      expect(Finance::Backfill.rider_float!(dry_run: true).size).to eq(3)
      expect(JournalEntry.where(ref_table: %w[expenses rider_cash_movements]).count).to eq(0)
      rows = Finance::Backfill.rider_float!(dry_run: false)
      expect(rows.size).to eq(3)
      expect(rows.map { |r| r[:text] }.join("\n")).to include("Bilal float spend EXP-1", "voided, not given back", "Bilal float adjustment")
      voucher = JournalEntry.find_by!(ref_table: "expenses", ref_id: expense_id)
      expect(voucher.business_day).to eq(Expense.find(expense_id).business_day)
      expect(Finance::Backfill.rider_float!(dry_run: false)).to eq([])
    end
    expect(books("5160")).to eq(30_000)          # the live spend, under its category
    expect(books("5195")).to eq(10_000 - 5_000)  # the voided spend's money short, the adjustment over
    expect(books("1030")).to eq(65_000)
  end

  it "leaves a spend voided after the fix out of the backfill: its float came back" do
    rider = new_rider
    move(rider, "issue", 100_000)
    move(rider, "spend", 30_000, reason: "petrol")
    expense_id = json[:movement][:expense_id]
    within(biz) { drop_vouchers!("expenses") }
    api_post "/api/v1/expenses/#{expense_id}/void", { reason: "Never happened" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    within(biz) { expect(Finance::Backfill.rider_float!(dry_run: false)).to eq([]) }
    expect(books("1030")).to eq(100_000)
    expect(float_of(rider)).to eq(100_000)
  end

  it "refuses to void a spend of a rider who was removed, with the reason" do
    rider = new_rider
    move(rider, "issue", 30_000)
    move(rider, "spend", 30_000, reason: "petrol")
    expense_id = json[:movement][:expense_id]
    delete "/api/v1/riders/#{rider[:id]}", headers: headers
    expect(response).to have_http_status(:no_content), response.body
    api_post "/api/v1/expenses/#{expense_id}/void", { reason: "Entered twice" }, headers: headers
    expect(response).to have_http_status(:conflict), response.body
    expect(json.dig(:error, :message)).to include("no longer a rider")
    expect(within(biz) { Expense.find(expense_id).voided? }).to be(false)
    expect(books("1030")).to eq(0)
  end
end
