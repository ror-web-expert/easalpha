require "rails_helper"

# Products put on a customer's khata from the admin (POST /customers/:id/charges): a completed takeaway order paid by the
# khata method, with no kitchen ticket, its stock deducted, and listed on the ledger as a charge with its items.
RSpec.describe "Customer khata charges", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:m) { build_menu!(biz) }
  let(:today) { today_for(biz) }
  let!(:ali) { within(biz) { Customer.create!(name: "Ali", phone: "+923001112233") } }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def charge!(body, customer: ali, h: headers)
    api_post "/api/v1/customers/#{customer.id}/charges", body, headers: h
  end

  def error_code = json.dig(:error, :code)
  def error_message = json.dig(:error, :message)

  it "creates a completed order paid by khata, with no kitchen ticket, and the ledger lists it as a charge with its items" do
    charge!({ lines: [ { product_id: m[:burger].id, quantity: 2 }, { product_id: m[:chai].id, quantity: 1 } ], note: "Office lunch" })
    expect(response).to have_http_status(:created), response.body
    order = json[:order]
    # 2 x Rs 450 + Rs 80, plus 16% tax
    expect(order[:total_minor]).to eq(113_680)
    expect(json[:customer][:balance_minor]).to eq(113_680)

    within(biz) do
      o = Order.find(order[:id])
      expect(o.status).to eq("closed")
      expect(o.payment_status).to eq("paid")
      expect(o.customer_id).to eq(ali.id)
      expect(o.notes).to eq("Office lunch")
      expect(o.business_day).to eq(today)
      expect(o.receipt_number).to be_present
      expect(Payment.where(order_id: o.id, status: "captured").pluck(:method_code, :amount_minor)).to eq([ [ "khata", 113_680 ] ])
      expect(KitchenTicket.where(order_id: o.id)).to be_empty
      expect(o.items.pluck(:status).uniq).to eq([ "served" ])
      expect(o.stock_deducted_at).to be_present
      expect(Order.where(branch_id: o.branch_id).in_kitchen.where(id: o.id)).to be_empty
      expect(AuditLog.where(action: "khata_charge", record_id: o.id)).to exist
    end

    get "/api/v1/customers/#{ali.id}/ledger", headers: headers
    entry = json[:entries].find { |e| e[:kind] == "charge" }
    expect(entry).to include(amount_minor: 113_680, order_id: order[:id], items: "2x Zinger Burger, 1x Chai")
    expect(json[:balance_minor]).to eq(113_680)
  end

  it "previews the priced lines, the total and the balance after without keeping anything, and says when the limit is passed" do
    within(biz) { ali.update!(credit_limit_minor: 100_000, balance_minor: 50_000) }
    api_post "/api/v1/customers/#{ali.id}/charges/preview", { lines: [ { product_id: m[:burger].id, quantity: 2 } ] }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:lines]).to eq([ { product_id: m[:burger].id, name: "Zinger Burger", quantity: "2.0", unit_price_minor: 45_000, line_total_minor: 104_400 } ])
    expect(json).to include(total_minor: 104_400, tax_minor: 14_400, balance_before_minor: 50_000, balance_after_minor: 154_400, credit_limit_minor: 100_000)
    expect(json[:limit_message]).to include("past the khata limit of Rs 1,000")
    within(biz) do
      expect(Order.count).to eq(0)
      expect(ali.reload.balance_minor).to eq(50_000)
    end

    api_post "/api/v1/customers/#{ali.id}/charges/preview", { lines: [] }, headers: headers
    expect(error_code).to eq("charge.empty")
  end

  it "dates a charge to a past business day" do
    charge!({ lines: [ { product_id: m[:chai].id, quantity: 1 } ], effective_on: (today - 10).to_s })
    expect(response).to have_http_status(:created), response.body
    within(biz) do
      o = Order.find(json[:order][:id])
      expect(o.business_day).to eq(today - 10)
      expect(Payment.find_by(order_id: o.id).business_day).to eq(today - 10)
    end
  end

  it "refuses an empty list, a bad quantity, a switched-off or deleted product, and a future date" do
    charge!({ lines: [] })
    expect(response).to have_http_status(:bad_request)
    expect(error_code).to eq("charge.empty")
    expect(error_message).to eq("Pick at least one product to charge.")

    charge!({ lines: [ { product_id: m[:chai].id, quantity: 0 } ] })
    expect(error_code).to eq("charge.quantity")
    expect(error_message).to include("Chai")

    within(biz) { m[:burger].update!(active: false) }
    charge!({ lines: [ { product_id: m[:burger].id, quantity: 1 } ] })
    expect(response).to have_http_status(:conflict)
    expect(error_code).to eq("product.inactive")
    expect(error_message).to eq("Zinger Burger is switched off. Turn it on in Products first, or remove it from the list.")

    within(biz) { m[:chai].update!(archived_at: Time.current) }
    charge!({ lines: [ { product_id: m[:chai].id, quantity: 1 } ] })
    expect(error_code).to eq("product.archived")

    within(biz) { m[:chai].update!(archived_at: nil) }
    charge!({ lines: [ { product_id: m[:chai].id, quantity: 1 } ], effective_on: (today + 1).to_s })
    expect(error_code).to eq("charge.date")
    expect(error_message).to include("is in the future")

    within(biz) { expect(Order.where(customer_id: ali.id)).to be_empty }
    expect(ali.reload.balance_minor).to eq(0)
  end

  it "refuses past the khata limit and leaves nothing behind" do
    within(biz) { ali.update!(credit_limit_minor: 100_000, balance_minor: 50_000) }
    charge!({ lines: [ { product_id: m[:burger].id, quantity: 1 }, { product_id: m[:chai].id, quantity: 1 } ] })
    expect(response).to have_http_status(:conflict)
    expect(error_code).to eq("khata.over_limit")
    expect(error_message).to eq("This would take Ali past the khata limit of Rs 1,000 (the balance would be Rs 1,114.8). Raise the limit on the customer or take a payment first.")
    within(biz) do
      expect(Order.where(customer_id: ali.id)).to be_empty
      expect(KitchenTicket.count).to eq(0)
      expect(ali.reload.balance_minor).to eq(50_000)
    end
  end

  it "refuses the walk-in customer, a locked day and a business with no khata method" do
    walk_in = within(biz) { Customer.find_by(is_walk_in: true) || Customer.create!(name: "Walk-in", is_walk_in: true) }
    charge!({ lines: [ { product_id: m[:chai].id, quantity: 1 } ] }, customer: walk_in)
    expect(response).to have_http_status(:conflict)
    expect(error_code).to eq("khata.walk_in")

    within(biz) { DayClose.create!(branch_id: Branch.first.id, business_day: today - 1, locked_at: Time.current) }
    charge!({ lines: [ { product_id: m[:chai].id, quantity: 1 } ], effective_on: (today - 1).to_s })
    expect(error_code).to eq("day.locked")
    expect(error_message).to eq("#{(today - 1).strftime('%-d %b %Y')} is locked. A manager must reopen it first.")

    within(biz) { PaymentMethod.where(kind: "khata").update_all(active: false) }
    charge!({ lines: [ { product_id: m[:chai].id, quantity: 1 } ] })
    expect(error_code).to eq("khata.no_method")
    expect(error_message).to eq("No khata payment method is set up. Add one in Settings > Payment methods.")
  end

  it "needs the customer accounts module" do
    set_modules!(biz, customer_accounts: false)
    charge!({ lines: [ { product_id: m[:chai].id, quantity: 1 } ] })
    expect(response).to have_http_status(:forbidden)
    expect(error_code).to eq("module.disabled")
  end

  it "needs khata.adjust or a manager PIN" do
    cashier = add_member!(biz, "cashier")
    add_member!(biz, "manager", pin: "4321")
    ch = auth_headers(cashier)
    charge!({ lines: [ { product_id: m[:chai].id, quantity: 1 } ] }, h: ch)
    expect(response).to have_http_status(:forbidden)
    expect(error_code).to eq("approval.required")
    charge!({ lines: [ { product_id: m[:chai].id, quantity: 1 } ], approver_pin: "4321" }, h: ch)
    expect(response).to have_http_status(:created), response.body
    within(biz) { expect(AuditLog.where(action: "khata_charge").last.approved_by_user_id).to be_present }
  end
end
