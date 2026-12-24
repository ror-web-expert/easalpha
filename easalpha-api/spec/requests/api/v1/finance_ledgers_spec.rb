require "rails_helper"

# ARFAPOS Combined Ledger, Verify, Journal Voucher cards, Equity transactions, Cash Flow and the Payroll Ledger (24 Dec 2026).
RSpec.describe "Finance and payroll ledgers", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:m) { build_menu!(biz) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def sell!(product, qty: 1, method: "cash")
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: product.id, quantity: qty } ], place: true }, headers: headers
    o = json
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: method, amount_minor: o[:total_minor] } ] }, headers: headers
    o
  end

  it "lists the combined ledger with server totals and running balances, verifies an account, summarises vouchers and builds the cash flow" do
    o1 = sell!(m[:burger], qty: 2)
    o2 = sell!(m[:chai])
    get "/api/v1/expenses/categories", headers: headers
    api_post "/api/v1/expenses", { category_id: json[:data].first[:id], amount_minor: 10_000, method_code: "cash" }, headers: headers
    day = branch.business_day_for(Time.current)
    sales = o1[:total_minor] + o2[:total_minor]

    get "/api/v1/finance/account_ledger?from=#{day}&to=#{day}", headers: headers
    expect(response).to have_http_status(:ok)
    t = json[:totals]
    expect(t[:total_in_minor]).to eq(sales)
    expect(t[:total_out_minor]).to eq(10_000)
    expect(t[:net_change_minor]).to eq(sales - 10_000)
    expect(t[:order_payments_minor]).to eq(sales)
    expect(t[:paid_orders_minor]).to eq(sales)
    expect(t[:ledger_minus_orders_minor]).to eq(0)
    expect(t[:entries]).to eq(3)
    expect(json[:data].size).to eq(3)
    cash_rows = json[:data].select { |r| r[:account_kind] != "bank" }.sort_by { |r| r[:occurred_at] }
    expect(cash_rows.last[:balance_after_minor]).to eq(cash_rows.sum { |r| r[:amount_minor] })
    expect(json[:data].first).to include(:account, :cashier, :in_minor, :out_minor)

    get "/api/v1/finance/account_ledger?from=#{day}&to=#{day}&kind=expense", headers: headers
    expect(json[:data].size).to eq(1)
    expect(json[:totals][:total_out_minor]).to eq(10_000)
    expect(json[:totals][:total_in_minor]).to eq(0)

    cash = within(biz) { PaymentAccount.find_by!(kind: "cash") }
    get "/api/v1/payment_accounts/#{cash.id}/verify", headers: headers
    expect(json[:ok]).to be true
    expect(json[:ledger_sum_minor]).to eq(json[:current_balance_minor])
    within(biz) { PaymentAccount.where(id: cash.id).update_all(current_balance_minor: cash.current_balance_minor + 500) }
    get "/api/v1/payment_accounts/#{cash.id}/verify", headers: headers
    expect(json[:ok]).to be false
    expect(json[:difference_minor]).to eq(500)

    get "/api/v1/finance/journal_summary?from=#{day}&to=#{day}", headers: headers
    expect(json[:vouchers]).to be >= 3
    expect(json[:total_posted_minor]).to be > 0
    expect(json[:reversed]).to eq(0)
    get "/api/v1/finance/journal_summary?from=#{day}&to=#{day}&reversed=1", headers: headers
    expect(json[:vouchers]).to eq(0)

    get "/api/v1/finance/cash_flow?from=#{day}&to=#{day}", headers: headers
    cf = json
    expect(cf[:operating][:sales_minor]).to eq(sales)
    expect(cf[:operating][:expenses_minor]).to eq(-10_000)
    expect(cf[:net_change_minor]).to eq(sales - 10_000)
    expect(cf[:closing_cash_minor]).to eq(cf[:opening_cash_minor] + cf[:net_change_minor])
    expect(cf[:operating][:sales_by_account].map { |r| r[:amount_minor] }.sum).to eq(sales)

    get "/api/v1/finance/equity_transactions", headers: headers
    expect(response).to have_http_status(:ok)
    expect(json[:totals]).to include(:transactions, :contributions_minor, :withdrawals_minor, :net_equity_minor)
  end

  it "builds the payroll ledger entries with advances given and the advance balance" do
    api_post "/api/v1/employees", { name: "Ali Raza", base_salary_minor: 3_000_000, pay_frequency: "monthly" }, headers: headers
    emp = json
    api_post "/api/v1/payroll/advances", { employee_id: emp[:id], amount_minor: 500_000, reason: "Eid" }, headers: headers
    adv = json
    api_post "/api/v1/payroll/advances/#{adv[:id]}/decide", { approve: true }, headers: headers
    api_post "/api/v1/payroll/advances/#{adv[:id]}/pay", { method_code: "cash" }, headers: headers
    expect(response).to have_http_status(:ok)
    day = branch.business_day_for(Time.current)

    get "/api/v1/payroll/ledger_entries?from=#{day}&to=#{day}", headers: headers
    expect(response).to have_http_status(:ok)
    expect(json[:data].size).to eq(1)
    expect(json[:data].first).to include(type: "advance_given", debit_minor: 500_000, employee_name: "Ali Raza")
    expect(json[:totals][:advances_given_minor]).to eq(500_000)
    expect(json[:totals][:advances_repaid_minor]).to eq(0)
    expect(json[:advance_balance_minor]).to eq(500_000)
    get "/api/v1/payroll/ledger_entries?from=#{day}&to=#{day}&type=salary_paid", headers: headers
    expect(json[:data]).to be_empty
    get "/api/v1/payroll/ledger_entries?from=#{day}&to=#{day}&type=bogus", headers: headers
    expect(response).to have_http_status(:bad_request)
  end
end
