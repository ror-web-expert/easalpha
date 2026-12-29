require "rails_helper"

# 29 Dec 2026 review (cash-finance-server-4): voiding a drawer-paid expense after its shift was settled put the money
# back on the drawer under the settled shift, where no settlement could ever move it.
RSpec.describe "Voiding a till payout after its shift is settled", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let(:till) { within(biz) { Device.create!(branch: Branch.first, name: "Till 1", kind: "till", paired_at: Time.current, code: "DT1") } }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def pos = auth_headers(cashier, app: "pos", device: till)
  def balance(kind) = within(biz) { PaymentAccount.where(kind: kind).sum(:current_balance_minor) }

  # What the journal holds on an account, debits less credits.
  def books(code)
    within(biz) do
      account = GlAccount.find_by(code: code)
      account ? JournalLine.where(gl_account_id: account.id).sum("debit_minor - credit_minor").to_i : 0
    end
  end

  def shift_with_payout
    api_post "/api/v1/shifts", { opening_cash_minor: 100_000 }, headers: pos
    expect(response).to have_http_status(:created), response.body
    shift = json
    api_post "/api/v1/shifts/#{shift[:id]}/cash_movements", { kind: "payout", amount_minor: 30_000, reason: "gas" }, headers: pos
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/shifts/#{shift[:id]}/close", { counted_cash_minor: 70_000 }, headers: pos
    expect(response).to have_http_status(:ok), response.body
    [ shift, within(biz) { Expense.find_by!(source: "till") } ]
  end

  it "leaves nothing on the drawer: the cash the count did not find is short on that shift" do
    shift, expense = shift_with_payout
    api_post "/api/v1/shifts/#{shift[:id]}/settle", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(balance("drawer")).to eq(0)
    expect(balance("safe")).to eq(70_000)

    api_post "/api/v1/expenses/#{expense.id}/void", { reason: "entered twice" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:voided_at]).to be_present
    expect(balance("drawer")).to eq(0)
    expect(balance("safe")).to eq(70_000)
    within(biz) do
      expect(Shift.find(shift[:id]).drawer_balance).to eq(0)
      short = AccountEntry.where(shift_id: shift[:id], kind: "adjustment").order(:occurred_at).last
      expect(short.amount_minor).to eq(-30_000)
      expect(short.description).to eq("Short at the count")
    end
    # The expense is out of its category and the shortage is in Cash Over and Short: what the settlement does for
    # a void made before it.
    expect(books("5190")).to eq(0)
    expect(books("5195")).to eq(30_000)

    # The cashier's next shift starts from an empty drawer and settles to one.
    api_post "/api/v1/shifts", { opening_cash_minor: 100_000 }, headers: pos
    expect(response).to have_http_status(:created), response.body
    second = json
    api_post "/api/v1/shifts/#{second[:id]}/close", { counted_cash_minor: 100_000 }, headers: pos
    expect(json[:over_short_minor]).to eq(0)
    api_post "/api/v1/shifts/#{second[:id]}/settle", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(balance("drawer")).to eq(0)
    expect(balance("safe")).to eq(100_000)
  end

  it "still leaves a void made before the settlement to the settlement" do
    shift, expense = shift_with_payout
    api_post "/api/v1/expenses/#{expense.id}/void", { reason: "entered twice" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(balance("drawer")).to eq(30_000)
    expect(within(biz) { AccountEntry.where(shift_id: shift[:id], kind: "adjustment").count }).to eq(0)

    api_post "/api/v1/shifts/#{shift[:id]}/settle", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(balance("drawer")).to eq(0)
    expect(books("5195")).to eq(30_000)
  end

  it "posts nothing more for an expense paid from the bank during a shift that is settled" do
    api_post "/api/v1/shifts", { opening_cash_minor: 100_000 }, headers: pos
    shift = json
    get "/api/v1/expenses/categories", headers: headers
    rent = json[:data].find { |c| c[:name] == "Rent" }
    api_post "/api/v1/expenses", { category_id: rent[:id], amount_minor: 200_000, method_code: "bank" }, headers: pos
    expect(response).to have_http_status(:created), response.body
    expense = json
    api_post "/api/v1/shifts/#{shift[:id]}/close", { counted_cash_minor: 100_000 }, headers: pos
    api_post "/api/v1/shifts/#{shift[:id]}/settle", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body

    api_post "/api/v1/expenses/#{expense[:id]}/void", { reason: "wrong month" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(balance("bank")).to eq(0)
    expect(balance("drawer")).to eq(0)
    expect(within(biz) { AccountEntry.where(kind: "adjustment").count }).to eq(0)
  end
end
