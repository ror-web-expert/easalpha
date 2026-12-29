require "rails_helper"

# 29 Dec 2026 review (purchasing-server-1): a purchase return that names a goods receipt is checked against it. It
# cannot take back more than that receipt brought in, counting what earlier returns of it already took, and it cannot
# name a cancelled receipt or another supplier's.
RSpec.describe "Purchase return against a goods receipt", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }

  def seed!
    within(biz) do
      Unit.seed_defaults!
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      StockSection.default_for(branch)
      g, kg, pcs = %w[g kg pcs].map { |c| Unit.find_by!(code: c) }
      { g: g, kg: kg, pcs: pcs, buns: StockItem.create!(name: "Bun", sku: "BUN", base_unit: pcs), chicken: StockItem.create!(name: "Chicken", sku: "CHK", base_unit: g, purchase_unit: kg),
        cola: StockItem.create!(name: "Cola", sku: "COLA", base_unit: pcs) }
    end
  end

  def supplier!(name)
    api_post "/api/v1/suppliers", { name: name }, headers: headers
    json[:id]
  end

  def receive!(supplier, lines)
    api_post "/api/v1/goods_receipts", { supplier_id: supplier, lines: lines }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:id]
  end

  def return!(supplier, grn, lines, extra = {})
    api_post "/api/v1/purchase_returns", { supplier_id: supplier, goods_receipt_id: grn, reason: "Stale", settlement: "credit_note", lines: lines }.merge(extra), headers: headers
  end

  def level(item) = within(biz) { StockLevel.where(stock_item_id: item.id).sum(:quantity) }
  def balance(id) = within(biz) { Supplier.find(id).balance_minor }
  def cash = within(biz) { AccountEntry.where(payment_account_id: PaymentAccount.find_by!(kind: "cash").id, kind: "supplier_payment").sum(:amount_minor) }

  it "refuses more than the receipt brought in, also when another supplier's stock of the item is on the shelf" do
    s = seed!
    a = supplier!("Bakery A")
    b = supplier!("Bakery B")
    grn = receive!(a, [ { stock_item_id: s[:buns].id, quantity: 100, unit_cost_minor: 2_000 } ])
    receive!(b, [ { stock_item_id: s[:buns].id, quantity: 500, unit_cost_minor: 2_000 } ])

    return!(a, grn, [ { stock_item_id: s[:buns].id, quantity: 150 } ])
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("purchase_return.over_receipt")
    expect(json[:error][:message]).to include("100 pcs", "GRN-1", "Bun")
    expect(balance(a)).to eq(200_000)
    expect(level(s[:buns])).to eq(600)
    expect(within(biz) { PurchaseReturn.count }).to eq(0)
  end

  it "counts what earlier returns of the same receipt already took, whatever their settlement" do
    s = seed!
    a = supplier!("Bakery A")
    grn = receive!(a, [ { stock_item_id: s[:buns].id, quantity: 100, unit_cost_minor: 2_000 } ])
    receive!(a, [ { stock_item_id: s[:buns].id, quantity: 500, unit_cost_minor: 2_000 } ])

    return!(a, grn, [ { stock_item_id: s[:buns].id, quantity: 60 } ])
    expect(response).to have_http_status(:created), response.body
    return!(a, grn, [ { stock_item_id: s[:buns].id, quantity: 50 } ], settlement: "cash_refund", method_code: "cash")
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("purchase_return.over_receipt")
    expect(json[:error][:message]).to include("Only 40 pcs", "60 pcs already returned")
    expect(cash).to eq(0)

    return!(a, grn, [ { stock_item_id: s[:buns].id, quantity: 40 } ], settlement: "cash_refund", method_code: "cash")
    expect(response).to have_http_status(:created), response.body
    expect(cash).to eq(80_000)
    return!(a, grn, [ { stock_item_id: s[:buns].id, quantity: 1 } ])
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:message]).to include("already returned in full")
    # The receipt says the same, so the return form can show what is left before the user types.
    get "/api/v1/goods_receipts/#{grn}", headers: headers
    expect(json[:returnable]).to eq([ { stock_item_id: s[:buns].id, item_name: "Bun", base_unit_code: "pcs", received_base_qty: "100.0", returned_base_qty: "100.0", left_base_qty: "0.0" } ])
    expect(level(s[:buns])).to eq(500)
    expect(balance(a)).to eq(1_200_000 - 120_000)
  end

  it "adds up the lines of one item, on the receipt and on the return, in whatever unit each is written" do
    s = seed!
    a = supplier!("Farm")
    grn = receive!(a, [ { stock_item_id: s[:chicken].id, unit_id: s[:kg].id, quantity: 1, unit_cost_minor: 70_000 }, { stock_item_id: s[:chicken].id, unit_id: s[:g].id, quantity: 1_000, unit_cost_minor: 70 } ])
    receive!(a, [ { stock_item_id: s[:chicken].id, unit_id: s[:kg].id, quantity: 5, unit_cost_minor: 70_000 } ])

    return!(a, grn, [ { stock_item_id: s[:chicken].id, unit_id: s[:kg].id, quantity: 1 }, { stock_item_id: s[:chicken].id, unit_id: s[:g].id, quantity: 1_200 } ])
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:message]).to include("2000 g")
    return!(a, grn, [ { stock_item_id: s[:chicken].id, unit_id: s[:kg].id, quantity: 1 }, { stock_item_id: s[:chicken].id, unit_id: s[:g].id, quantity: 500 } ])
    expect(response).to have_http_status(:created), response.body
    return!(a, grn, [ { stock_item_id: s[:chicken].id, unit_id: s[:g].id, quantity: 600 } ])
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:message]).to include("500 g")
    return!(a, grn, [ { stock_item_id: s[:chicken].id, unit_id: s[:g].id, quantity: 500 } ])
    expect(response).to have_http_status(:created), response.body
    expect(level(s[:chicken])).to eq(5_000)
  end

  it "refuses an item that was not on the receipt, another supplier's receipt and a cancelled receipt" do
    s = seed!
    a = supplier!("Bakery A")
    b = supplier!("Bakery B")
    grn = receive!(a, [ { stock_item_id: s[:buns].id, quantity: 100, unit_cost_minor: 2_000 } ])
    receive!(b, [ { stock_item_id: s[:buns].id, quantity: 100, unit_cost_minor: 2_000 }, { stock_item_id: s[:cola].id, quantity: 24, unit_cost_minor: 10_000 } ])

    return!(a, grn, [ { stock_item_id: s[:cola].id, quantity: 2 } ])
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("purchase_return.not_on_receipt")
    expect(json[:error][:message]).to include("Cola", "GRN-1")

    return!(b, grn, [ { stock_item_id: s[:buns].id, quantity: 10 } ])
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("purchase_return.receipt_supplier")
    expect(json[:error][:message]).to include("Bakery A")
    expect(balance(b)).to eq(440_000)

    spare = receive!(a, [ { stock_item_id: s[:buns].id, quantity: 20, unit_cost_minor: 2_000 } ])
    api_post "/api/v1/goods_receipts/#{spare}/cancel", { reason: "Entered twice" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    return!(a, spare, [ { stock_item_id: s[:buns].id, quantity: 5 } ])
    expect(response).to have_http_status(:conflict), response.body
    expect(json[:error][:code]).to eq("purchase_return.receipt_cancelled")
    expect(within(biz) { PurchaseReturn.count }).to eq(0)
    expect(level(s[:buns])).to eq(200)
  end

  it "still takes a return that names no receipt, priced at the average cost" do
    s = seed!
    a = supplier!("Bakery A")
    receive!(a, [ { stock_item_id: s[:buns].id, quantity: 100, unit_cost_minor: 2_000 } ])
    return!(a, nil, [ { stock_item_id: s[:buns].id, quantity: 30 } ])
    expect(response).to have_http_status(:created), response.body
    expect(json[:amount_minor]).to eq(60_000)
    expect(level(s[:buns])).to eq(70)
  end
end
