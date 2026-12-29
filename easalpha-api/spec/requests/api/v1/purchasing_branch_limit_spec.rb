require "rails_helper"

# 29 Dec 2026 review (purchasing-server-5): a manager limited to one branch was refused the other branch's lists (403
# branch.not_allowed), but read, received, paid and cancelled its purchase orders and goods receipts by id, and received
# goods into its stock sections, because only the branch in the header was checked, never the record's own. The ids come
# from the supplier ledger, which covers every branch. And a receipt against an order was filed under the branch of the
# session, not the order's.
RSpec.describe "Purchasing records of a branch the member does not work at", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:a) { within(biz) { Branch.order(:created_at).first } }
  let!(:b) { within(biz) { Branch.create!(name: "Gulberg", code: "GUL") } }
  let(:at_b) { headers.merge("X-Branch-Id" => b.id) }
  let(:limited) { within(biz) { add_member!(biz, "manager").tap { |x| x.update!(all_branches: false, branch_ids: [ a.id ]) } } }
  let(:mine) { auth_headers(limited) }
  let!(:buns) do
    within(biz) do
      Unit.seed_defaults!
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      StockItem.create!(name: "Bun", sku: "BUN", base_unit: Unit.find_by!(code: "pcs"))
    end
  end
  let(:section_a) { within(biz) { StockSection.default_for(a) } }
  let(:section_b) { within(biz) { StockSection.default_for(b) } }
  let(:supplier) do
    api_post "/api/v1/suppliers", { name: "Metro" }, headers: headers
    json[:id]
  end
  let(:line) { [ { stock_item_id: buns.id, quantity: 100, unit_cost_minor: 2_000 } ] }

  def order_at!(as)
    api_post "/api/v1/purchase_orders", { supplier_id: supplier, lines: line, send: true }, headers: as
    expect(response).to have_http_status(:created), response.body
    json
  end

  def receipt_at!(as)
    api_post "/api/v1/goods_receipts", { supplier_id: supplier, lines: line }, headers: as
    expect(response).to have_http_status(:created), response.body
    json
  end

  def refused!(what)
    expect(response).to have_http_status(:forbidden), "#{what}: #{response.status} #{response.body.first(300)}"
    expect(json[:error][:code]).to eq("branch.not_allowed"), what
  end

  def level(section) = within(biz) { StockLevel.where(stock_section_id: section.id, stock_item_id: buns.id).sum(:quantity) }
  def balance = within(biz) { Supplier.find(supplier).balance_minor }

  it "refuses the other branch's purchase order by id on every action" do
    far = order_at!(at_b)
    expect(far[:branch_id]).to eq(b.id)
    draft = within(biz) { Purchasing::Orders.create!({ supplier_id: supplier }, lines: line, actor: owner, branch: b) }

    get "/api/v1/purchase_orders/#{far[:id]}", headers: mine
    refused!("show")
    api_post "/api/v1/purchase_orders/#{far[:id]}/receive", { section_id: section_b.id }, headers: mine
    refused!("receive into the other branch's section")
    api_post "/api/v1/purchase_orders/#{far[:id]}/receive", {}, headers: mine
    refused!("receive")
    api_post "/api/v1/purchase_orders/#{far[:id]}/pay", { amount_minor: 1_000, method_code: "cash" }, headers: mine
    refused!("pay")
    api_post "/api/v1/suppliers/#{supplier}/payments", { amount_minor: 1_000, method_code: "cash", purchase_order_id: far[:id] }, headers: mine
    refused!("a supplier payment against the order")
    api_post "/api/v1/purchase_orders/#{far[:id]}/cancel", { reason: "x" }, headers: mine
    refused!("cancel")
    api_post "/api/v1/purchase_orders/#{far[:id]}/close", { reason: "x" }, headers: mine
    refused!("close")
    api_patch "/api/v1/purchase_orders/#{draft.id}", { note: "x" }, headers: mine
    refused!("update")
    api_post "/api/v1/purchase_orders/#{draft.id}/send", {}, headers: mine
    refused!("send")
    delete "/api/v1/purchase_orders/#{draft.id}", headers: mine
    refused!("delete")

    within(biz) do
      expect(PurchaseOrder.find(far[:id])).to have_attributes(status: "sent", paid_minor: 0)
      expect(PurchaseOrder.find(draft.id)).to have_attributes(status: "draft", note: nil)
      expect(GoodsReceipt.count).to eq(0)
      expect(SupplierPayment.count).to eq(0)
    end
    expect(level(section_b)).to eq(0)
    expect(balance).to eq(0)
  end

  it "refuses the other branch's goods receipt and stock section" do
    far = receipt_at!(at_b)
    expect(far[:branch_id]).to eq(b.id)

    get "/api/v1/goods_receipts/#{far[:id]}", headers: mine
    refused!("show a receipt")
    api_post "/api/v1/goods_receipts/#{far[:id]}/cancel", { reason: "x" }, headers: mine
    refused!("cancel a receipt")
    api_post "/api/v1/suppliers/#{supplier}/payments", { amount_minor: 1_000, method_code: "cash", goods_receipt_id: far[:id] }, headers: mine
    refused!("a supplier payment against the receipt")
    api_post "/api/v1/purchase_returns", { supplier_id: supplier, goods_receipt_id: far[:id], reason: "Stale", lines: [ { stock_item_id: buns.id, quantity: 5 } ] }, headers: mine
    refused!("a return against the receipt")

    # A section of the other branch is not one of this branch's: nothing goes in or comes out of it from here.
    api_post "/api/v1/goods_receipts", { supplier_id: supplier, section_id: section_b.id, lines: line }, headers: mine
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("stock_section.other_branch")
    api_post "/api/v1/purchase_returns", { supplier_id: supplier, section_id: section_b.id, reason: "Stale", lines: [ { stock_item_id: buns.id, quantity: 5 } ] }, headers: mine
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("stock_section.other_branch")

    ret = within(biz) { Purchasing::Returns.create!({ supplier_id: supplier, goods_receipt_id: far[:id], reason: "Stale" }, lines: [ { stock_item_id: buns.id, quantity: 5 } ], actor: owner, branch: b, section: section_b) }
    get "/api/v1/purchase_returns/#{ret.id}", headers: mine
    refused!("show a return")

    within(biz) do
      expect(GoodsReceipt.find(far[:id]).status).to eq("posted")
      expect(GoodsReceipt.count).to eq(1)
      expect(PurchaseReturn.count).to eq(1)
    end
    expect(level(section_b)).to eq(95)
  end

  it "keeps the member's own branch working, and the lists of the other branch refused" do
    own = order_at!(mine)
    expect(own[:branch_id]).to eq(a.id)
    get "/api/v1/purchase_orders/#{own[:id]}", headers: mine
    expect(response).to have_http_status(:ok)
    api_post "/api/v1/purchase_orders/#{own[:id]}/receive", { section_id: section_a.id }, headers: mine
    expect(response).to have_http_status(:created), response.body
    grn = json[:receipt]
    expect(grn).to include(branch_id: a.id, stock_section_id: section_a.id)
    api_post "/api/v1/purchase_orders/#{own[:id]}/pay", { amount_minor: 50_000, method_code: "cash" }, headers: mine
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/purchase_returns", { supplier_id: supplier, goods_receipt_id: grn[:id], section_id: section_a.id, reason: "Stale", lines: [ { stock_item_id: buns.id, quantity: 5 } ] }, headers: mine
    expect(response).to have_http_status(:created), response.body
    get "/api/v1/goods_receipts/#{grn[:id]}", headers: mine
    expect(response).to have_http_status(:ok)
    expect(level(section_a)).to eq(95)

    get "/api/v1/purchase_orders", headers: mine.merge("X-Branch-Id" => b.id)
    refused!("the other branch's list")
  end

  it "files a receipt under the order's own branch when someone with every branch receives it from another branch" do
    far = order_at!(at_b)
    # The owner is working in branch A and opens B's order from the supplier ledger.
    get "/api/v1/purchase_orders/#{far[:id]}", headers: headers
    expect(response).to have_http_status(:ok)
    api_post "/api/v1/purchase_orders/#{far[:id]}/receive", { section_id: section_a.id }, headers: headers
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("stock_section.other_branch")
    expect(json[:error][:message]).to include("Gulberg")

    api_post "/api/v1/purchase_orders/#{far[:id]}/receive", {}, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json[:receipt]).to include(branch_id: b.id, stock_section_id: section_b.id)
    expect(json[:purchase_order][:status]).to eq("received")
    expect(level(section_b)).to eq(100)
    expect(level(section_a)).to eq(0)
    expect(within(biz) { StockDocument.find(json[:receipt][:stock_document_id]).branch_id }).to eq(b.id)

    # A payment is filed where the money left: the branch the payer is working in.
    api_post "/api/v1/purchase_orders/#{far[:id]}/pay", { amount_minor: 200_000, method_code: "cash" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json[:purchase_order][:payment_status]).to eq("paid")
    expect(within(biz) { SupplierPayment.last.branch_id }).to eq(a.id)
  end

  # Receiving went to the order's own branch, but a return against another branch's receipt was still filed where the
  # session was and took that branch's stock: the owner, working in A, returned 40 buns against Gulberg's receipt, A's
  # shelf went from 100 to 60 and Gulberg's stayed at 100. With no buns in A the answer was 409 stock.below_zero,
  # which did not name the branch as the reason.
  it "refuses a return against another branch's receipt, and takes it at the receipt's own branch" do
    far = receipt_at!(at_b)
    ret = { supplier_id: supplier, goods_receipt_id: far[:id], reason: "Stale", settlement: "credit_note", lines: [ { stock_item_id: buns.id, quantity: 40 } ] }

    # Branch A holds none of the item: the answer names the branch, not the empty shelf.
    api_post "/api/v1/purchase_returns", ret, headers: headers
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("purchase_return.receipt_branch")
    expect(json[:error][:message]).to include(far[:label], "Gulberg")

    # Branch A holds 100 of its own: they are not taken for Gulberg's receipt.
    receipt_at!(headers)
    api_post "/api/v1/purchase_returns", ret, headers: headers
    expect(response).to have_http_status(:unprocessable_content), response.body
    expect(json[:error][:code]).to eq("purchase_return.receipt_branch")
    expect(level(section_a)).to eq(100)
    expect(level(section_b)).to eq(100)
    expect(balance).to eq(400_000)
    expect(within(biz) { PurchaseReturn.count }).to eq(0)

    api_post "/api/v1/purchase_returns", ret, headers: at_b
    expect(response).to have_http_status(:created), response.body
    expect(json[:amount_minor]).to eq(80_000)
    expect(within(biz) { PurchaseReturn.find(json[:id]).branch_id }).to eq(b.id)
    expect(level(section_b)).to eq(60)
    expect(level(section_a)).to eq(100)
    expect(balance).to eq(320_000)
  end
end
