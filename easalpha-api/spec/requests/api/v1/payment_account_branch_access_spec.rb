require "rails_helper"

# 29 Dec 2026 review (cash-finance-server-1): payment accounts and single expenses were opened by id with no check of
# the member's branches, so a manager limited to one branch read and moved another branch's drawer and safe money
# and voided its expenses, while the shift endpoints refused him.
RSpec.describe "Payment accounts and expenses of a branch the member does not work at", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:main) { within(biz) { Branch.order(:created_at).first } }
  let!(:gulberg) { within(biz) { Branch.create!(name: "Gulberg", code: "GLB") } }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let(:till) { within(biz) { Device.create!(branch: main, name: "Till 1", kind: "till", paired_at: Time.current, code: "DT1") } }
  let(:manager) { within(biz) { add_member!(biz, "manager", pin: "9999").tap { |x| x.update!(all_branches: false, branch_ids: [ gulberg.id ]) } } }
  let(:limited) { auth_headers(manager, branch: gulberg) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def pos = auth_headers(cashier, app: "pos", device: till)
  # 29 Dec 2026 check: the seeded accounts hold two of kind bank (Bank, and Card settlements for the card method), so
  # a kind alone read whichever row the database gave first, and the Rs 2,000 rent was looked for on the wrong one.
  # Cash and bank are the accounts their payment method pays from; of a drawer and a safe Main has one each.
  def account(kind) = within(biz) { kind.in?(%w[cash bank]) ? PaymentMethod.find_by!(code: kind).payment_account : PaymentAccount.find_by!(kind: kind) }
  def balance(kind) = account(kind).current_balance_minor

  def refused!(what)
    expect(response).to have_http_status(:forbidden), "#{what}: #{response.status} #{response.body}"
    expect(json.dig(:error, :code)).to eq("branch.record_not_allowed")
    expect(json.dig(:error, :message)).to include("a branch you do not work at")
  end

  # Main: a shift with a Rs 5,000 float, a cash sale, Rs 4,000 dropped to the safe, and a Rs 2,000 rent expense by bank.
  def trade_at_main!
    api_post "/api/v1/shifts", { opening_cash_minor: 500_000 }, headers: pos
    expect(response).to have_http_status(:created), response.body
    shift = json
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:burger].id, quantity: 10 } ], place: true }, headers: pos
    order = json
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: order[:total_minor], tendered_minor: order[:total_minor] } ] }, headers: pos
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/shifts/#{shift[:id]}/cash_movements", { kind: "drop", amount_minor: 400_000, reason: "safe" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    get "/api/v1/expenses/categories", headers: headers
    rent = json[:data].find { |c| c[:name] == "Rent" }
    api_post "/api/v1/expenses", { category_id: rent[:id], amount_minor: 200_000, method_code: "bank" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  it "hides another branch's drawer and safe from the list and its total, and keeps the business's own accounts" do
    trade_at_main!
    get "/api/v1/payment_accounts", headers: limited
    expect(response).to have_http_status(:ok), response.body
    expect(json[:data].map { |a| a[:kind] }).not_to include("drawer", "safe")
    expect(json[:data].map { |a| a[:kind] }).to include("cash", "bank")
    expect(json[:total_balance_minor]).to eq(-200_000) # the bank's rent; not Main's Rs 4,000 in the safe

    get "/api/v1/payment_accounts", headers: headers
    expect(json[:data].map { |a| a[:kind] }).to include("drawer", "safe", "cash", "bank")
    expect(json[:total_balance_minor]).to eq(400_000 - 200_000)
  end

  it "refuses to read or move another branch's drawer and safe" do
    trade_at_main!
    safe, drawer, cash = account("safe"), account("drawer"), account("cash")

    get "/api/v1/payment_accounts/#{safe.id}", headers: limited
    refused!("show")
    get "/api/v1/payment_accounts/#{safe.id}/entries", headers: limited
    refused!("entries")
    get "/api/v1/payment_accounts/#{drawer.id}/verify", headers: limited
    refused!("verify")
    api_post "/api/v1/payment_accounts/#{safe.id}/adjust", { kind: "withdrawal", amount_minor: 400_000, note: "taken" }, headers: limited
    refused!("adjust")
    api_post "/api/v1/payment_accounts/#{safe.id}/transfer", { to_account_id: cash.id, amount_minor: 400_000 }, headers: limited
    refused!("transfer out of it")
    api_post "/api/v1/payment_accounts/#{cash.id}/transfer", { to_account_id: drawer.id, amount_minor: 1_000 }, headers: limited
    refused!("transfer into it")
    api_patch "/api/v1/payment_accounts/#{safe.id}", { name: "Mine now" }, headers: limited
    refused!("update")
    expect(balance("safe")).to eq(400_000)
    expect(within(biz) { safe.reload.name }).to eq("Safe: Main")
    expect(balance("cash")).to eq(0)
  end

  it "refuses a new account for a branch the member does not work at" do
    api_post "/api/v1/payment_accounts", { name: "Main petty", kind: "cash", branch_id: main.id }, headers: limited
    refused!("create")
    expect(within(biz) { PaymentAccount.exists?(name: "Main petty") }).to be(false)
    api_post "/api/v1/payment_accounts", { name: "Gulberg petty", kind: "cash", branch_id: gulberg.id }, headers: limited
    expect(response).to have_http_status(:created), response.body
  end

  it "still lets the member work with the business's own accounts and the accounts of their branch" do
    trade_at_main!
    cash, bank = account("cash"), account("bank")
    api_post "/api/v1/payment_accounts/#{cash.id}/adjust", { kind: "deposit", amount_minor: 50_000, note: "change" }, headers: limited
    expect(response).to have_http_status(:ok), response.body
    api_post "/api/v1/payment_accounts/#{cash.id}/transfer", { to_account_id: bank.id, amount_minor: 10_000 }, headers: limited
    expect(response).to have_http_status(:ok), response.body
    own_safe = within(biz) { PaymentAccount.create!(name: "Safe: Gulberg", kind: "safe", branch_id: gulberg.id) }
    get "/api/v1/payment_accounts/#{own_safe.id}/entries", headers: limited
    expect(response).to have_http_status(:ok), response.body
    get "/api/v1/payment_accounts", headers: limited
    expect(json[:data].map { |a| a[:name] }).to include("Safe: Gulberg")
    expect(json[:data].map { |a| a[:name] }).not_to include("Safe: Main")
  end

  it "refuses to read, change or void another branch's expense, and lets someone who works there do it" do
    expense = trade_at_main!
    get "/api/v1/expenses/#{expense[:id]}", headers: limited
    refused!("show")
    api_patch "/api/v1/expenses/#{expense[:id]}", { note: "changed" }, headers: limited
    refused!("update")
    api_post "/api/v1/expenses/#{expense[:id]}/void", { reason: "x" }, headers: limited
    refused!("void")
    expect(balance("bank")).to eq(-200_000)
    expect(within(biz) { Expense.find(expense[:id]).voided? }).to be(false)

    # The owner works at every branch, whichever one the top bar shows.
    at_gulberg = auth_headers(owner, branch: gulberg)
    get "/api/v1/expenses/#{expense[:id]}", headers: at_gulberg
    expect(response).to have_http_status(:ok), response.body
    api_post "/api/v1/expenses/#{expense[:id]}/void", { reason: "wrong month" }, headers: at_gulberg
    expect(response).to have_http_status(:ok), response.body
    expect(balance("bank")).to eq(0)
  end

  # 29 Dec 2026 check: the Combined Ledger still handed the same member the entries and the balance that the
  # account's own page refused.
  it "keeps another branch's drawer and safe out of the Combined Ledger and its totals, and refuses them by id" do
    trade_at_main!
    # A card sale at Main: its money goes to Card settlements, an account of the whole business, which stays in view.
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:chai].id, quantity: 1 } ], place: true }, headers: pos
    by_card = json
    api_post "/api/v1/orders/#{by_card[:id]}/payments", { payments: [ { method_code: "card", amount_minor: by_card[:total_minor], reference: "T-1" } ] }, headers: pos
    expect(response).to have_http_status(:created), response.body
    day = today_for(biz)
    safe, drawer, bank = account("safe"), account("drawer"), account("bank")

    get "/api/v1/finance/account_ledger?from=#{day}&to=#{day}&account_id=#{safe.id}", headers: limited
    refused!("the ledger of Main's safe")
    get "/api/v1/finance/account_ledger?from=#{day}&to=#{day}&account_id=#{drawer.id}", headers: limited
    refused!("the ledger of Main's drawer")

    get "/api/v1/finance/account_ledger?from=#{day}&to=#{day}", headers: limited
    expect(response).to have_http_status(:ok), response.body
    expect(json[:data].map { |r| r[:account] }).to contain_exactly("Bank", "Card settlements")
    t = json[:totals]
    expect(t[:entries]).to eq(2)
    expect(t[:total_balance_minor]).to eq(by_card[:total_minor] - 200_000) # not Main's safe and drawer
    expect(t[:total_in_minor]).to eq(by_card[:total_minor])
    expect(t[:total_out_minor]).to eq(200_000)
    expect(t[:by_account].map { |a| a[:account] }).to contain_exactly("Bank", "Card settlements")
    # Order payments against the POS: the cash that went into Main's drawer is on neither side, so nothing reads as missing.
    expect(t).to include(order_payments_minor: by_card[:total_minor], paid_orders_minor: by_card[:total_minor], ledger_minus_orders_minor: 0)

    get "/api/v1/finance/account_ledger?from=#{day}&to=#{day}&account_id=#{bank.id}", headers: limited
    expect(response).to have_http_status(:ok), response.body
    expect(json[:data].map { |r| r[:amount_minor] }).to eq([ -200_000 ])

    # Someone who works at every branch sees it all, as before.
    get "/api/v1/finance/account_ledger?from=#{day}&to=#{day}", headers: headers
    expect(json[:data].map { |r| r[:account] }).to include("Safe: Main", drawer.name, "Bank", "Card settlements")
    expect(json[:totals][:total_balance_minor]).to eq(within(biz) { PaymentAccount.active.sum(:current_balance_minor) })
    expect(json[:totals][:ledger_minus_orders_minor]).to eq(0)
    expect(json[:totals][:paid_orders_minor]).to be > by_card[:total_minor]
    get "/api/v1/finance/account_ledger?from=#{day}&to=#{day}&account_id=#{safe.id}", headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:data].map { |r| r[:account] }.uniq).to eq([ "Safe: Main" ])

    # And a member limited to Main sees Main's accounts.
    within(biz) { manager.update!(branch_ids: [ main.id ]) }
    get "/api/v1/finance/account_ledger?from=#{day}&to=#{day}&account_id=#{safe.id}", headers: auth_headers(manager, branch: main)
    expect(response).to have_http_status(:ok), response.body
    expect(json[:data].map { |r| r[:account] }.uniq).to eq([ "Safe: Main" ])
  end
end
