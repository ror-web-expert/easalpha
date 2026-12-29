require "rails_helper"

# 29 Dec 2026 review (purchasing-server-3): a purchase order's Paid, Partial or Unpaid and its amount due are measured
# against what the supplier is to be paid for it (payable_minor): what its receipts billed once everything is in, not
# the ordered total, which a receipt at another quantity or price never changes.
RSpec.describe "Purchase order payable amount", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }

  def seed!
    within(biz) do
      Unit.seed_defaults!
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      StockSection.default_for(branch)
      g, kg = %w[g kg].map { |c| Unit.find_by!(code: c) }
      { kg: kg, chicken: StockItem.create!(name: "Chicken", sku: "CHK", base_unit: g, purchase_unit: kg) }
    end
  end

  def supplier!(name)
    api_post "/api/v1/suppliers", { name: name }, headers: headers
    json[:id]
  end

  # An order for 10 kg of chicken at Rs 520: Rs 5,200.
  def order!(s, supplier)
    api_post "/api/v1/purchase_orders", { supplier_id: supplier, lines: [ { stock_item_id: s[:chicken].id, unit_id: s[:kg].id, quantity: 10, unit_cost_minor: 52_000 } ], send: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def receive!(po, quantity, unit_cost_minor)
    api_post "/api/v1/purchase_orders/#{po[:id]}/receive", { lines: [ { purchase_order_line_id: po[:lines].first[:id], quantity: quantity, unit_cost_minor: unit_cost_minor } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def pay!(po, amount)
    api_post "/api/v1/purchase_orders/#{po[:id]}/pay", { amount_minor: amount, method_code: "cash" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:purchase_order]
  end

  def listed(payment)
    get "/api/v1/purchase_orders?payment=#{payment}", headers: headers
    json[:data].map { |x| x[:label] }
  end

  def balance(id) = within(biz) { Supplier.find(id).balance_minor }

  it "stays Partial while part of its own receipt is unpaid, when more arrived or at a higher price than ordered" do
    s = seed!
    sup = supplier!("Metro")
    po = order!(s, sup)
    expect(po).to include(total_minor: 520_000, payable_minor: 520_000, due_minor: 520_000, payment_status: "unpaid")
    got = receive!(po, 12, 60_000)
    expect(got[:receipt][:total_minor]).to eq(720_000)
    expect(got[:purchase_order]).to include(status: "received", total_minor: 520_000, payable_minor: 720_000, due_minor: 720_000, payment_status: "unpaid")

    expect(pay!(po, 520_000)).to include(paid_minor: 520_000, payable_minor: 720_000, due_minor: 200_000, payment_status: "partial")
    expect(balance(sup)).to eq(200_000)
    expect(listed("partial")).to eq([ "PO-1" ])
    expect(listed("paid")).to be_empty
    get "/api/v1/purchase_orders", headers: headers
    expect(json[:data].first).to include(payable_minor: 720_000, due_minor: 200_000, payment_status: "partial")

    expect(pay!(po, 200_000)).to include(due_minor: 0, payment_status: "paid")
    expect(balance(sup)).to eq(0)
    expect(listed("paid")).to eq([ "PO-1" ])
    expect(listed("partial")).to be_empty
  end

  it "is Paid once its receipt is paid, when less was billed than ordered" do
    s = seed!
    sup = supplier!("Chick Co")
    po = order!(s, sup)
    expect(receive!(po, 10, 50_000)[:purchase_order]).to include(status: "received", total_minor: 520_000, payable_minor: 500_000, due_minor: 500_000)
    expect(pay!(po, 500_000)).to include(paid_minor: 500_000, due_minor: 0, payment_status: "paid")
    expect(balance(sup)).to eq(0)
    expect(listed("paid")).to eq([ "PO-1" ])
    expect(listed("partial")).to be_empty
    get "/api/v1/purchase_orders/#{po[:id]}", headers: headers
    expect(json).to include(payable_minor: 500_000, due_minor: 0, payment_status: "paid")
  end

  it "keeps the ordered total while more is still to come, and takes more once the receipts pass it" do
    s = seed!
    sup = supplier!("Metro")
    po = order!(s, sup)
    expect(receive!(po, 6, 53_000)[:purchase_order]).to include(status: "partial", payable_minor: 520_000, due_minor: 520_000)
    expect(pay!(po, 318_000)).to include(payment_status: "partial", due_minor: 202_000)
    # The other 4 kg arrive at Rs 600: Rs 3,180 + Rs 2,400 billed on an order of Rs 5,200.
    expect(receive!(po, 4, 60_000)[:purchase_order]).to include(status: "received", payable_minor: 558_000, due_minor: 240_000, payment_status: "partial")

    advance = order!(s, sup)
    expect(pay!(advance, 520_000)).to include(status: "sent", payable_minor: 520_000, due_minor: 0, payment_status: "paid")
    expect(listed("paid")).to eq([ "PO-2" ])
    expect(listed("unpaid")).to be_empty
  end

  it "takes a credit note on the order's receipt off what is payable, and leaves a cancelled receipt out" do
    s = seed!
    sup = supplier!("Metro")
    po = order!(s, sup)
    grn = receive!(po, 10, 52_000)[:receipt]
    api_post "/api/v1/purchase_returns", { supplier_id: sup, goods_receipt_id: grn[:id], reason: "Spoilt", settlement: "credit_note", lines: [ { stock_item_id: s[:chicken].id, unit_id: s[:kg].id, quantity: 1 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    # A cash refund is money back for goods the supplier is still owed for: it leaves the amount payable alone.
    api_post "/api/v1/purchase_returns", { supplier_id: sup, goods_receipt_id: grn[:id], reason: "Spoilt", settlement: "cash_refund", method_code: "cash", lines: [ { stock_item_id: s[:chicken].id, unit_id: s[:kg].id, quantity: 1 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    get "/api/v1/purchase_orders/#{po[:id]}", headers: headers
    expect(json).to include(total_minor: 520_000, payable_minor: 468_000, due_minor: 468_000)
    expect(pay!(po, 468_000)).to include(payment_status: "paid", due_minor: 0)
    expect(balance(sup)).to eq(0)

    wrong = order!(s, sup)
    bad = receive!(wrong, 12, 60_000)[:receipt]
    api_post "/api/v1/goods_receipts/#{bad[:id]}/cancel", { reason: "Wrong price" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    get "/api/v1/purchase_orders/#{wrong[:id]}", headers: headers
    expect(json).to include(status: "sent", payable_minor: 520_000, due_minor: 520_000, payment_status: "unpaid")
  end

  it "reads the same figures as the live database role, which row security binds to the business" do
    s = seed!
    sup = supplier!("Metro")
    po = order!(s, sup)
    receive!(po, 12, 60_000)
    other = signup_business(name: "Other Grill").business
    mine, theirs, aging = as_app_role do
      [ Tenancy::Context.with(biz) { PurchaseOrder.find(po[:id]).payable_minor },
        Tenancy::Context.with(other) { PurchaseOrder.payable_by_id([ po[:id] ]) },
        Tenancy::Context.with(biz) { Suppliers::Ledger.aging_report(as_of: today_for(biz) - 1, today: today_for(biz))[:totals]["total"] } ]
    end
    expect(mine).to eq(720_000)
    expect(theirs).to eq({})
    expect(aging).to eq(0) # nothing was owed yesterday; the receipt is dated today
  end

  it "falls back to the ordered total for a received order that has no receipt on file" do
    s = seed!
    sup = supplier!("Old data")
    po = order!(s, sup)
    within(biz) { PurchaseOrder.find(po[:id]).update_columns(status: "received", paid_minor: 200_000) }
    get "/api/v1/purchase_orders/#{po[:id]}", headers: headers
    expect(json).to include(payable_minor: 520_000, due_minor: 320_000, payment_status: "partial")
    expect(listed("partial")).to eq([ "PO-1" ])
  end
end
