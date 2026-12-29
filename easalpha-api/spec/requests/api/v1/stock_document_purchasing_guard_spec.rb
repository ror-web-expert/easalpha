require "rails_helper"

# 29 Dec 2026 review: Stock Actions could void the stock document of a goods receipt or a purchase return (the stock
# moved, the receipt or return stayed posted, the supplier balance and the Inventory account did not move), and could
# write a PO Receipt, a Supplier Return or a Production document by hand, which move stock value with no voucher, no
# supplier and no goods receipt. Those documents belong to Purchasing and to the Production screen.
RSpec.describe "Stock documents that belong to Purchasing and Production", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:today) { today_for(biz) }

  def seed!
    within(biz) do
      Unit.seed_defaults!
      kitchen = StockSection.default_for(branch)
      bun = StockItem.create!(name: "Bun", sku: "BUN", base_unit: Unit.find_by!(code: "pcs"))
      { kitchen: kitchen, bun: bun, supplier: Supplier.create!(name: "Metro") }
    end
  end

  def level(item) = within(biz) { StockLevel.where(stock_item_id: item.id).sum(:quantity).to_d }
  def balance(supplier) = within(biz) { supplier.reload.balance_minor }
  def gl(code) = within(biz) { Finance::Statements.balances(as_of: today)[GlAccount.find_by!(code: code).id].to_i }
  def valuation = within(biz) { Reports::Stock.value_of(StockLevel.all) }

  def receive!(s, quantity: 100, cost: 2_000)
    api_post "/api/v1/goods_receipts", { supplier_id: s[:supplier].id, section_id: s[:kitchen].id, lines: [ { stock_item_id: s[:bun].id, quantity: quantity, unit_cost_minor: cost } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  describe "void" do
    it "refuses to void a goods receipt's document and says where to cancel it; cancelling the receipt still works" do
      s = seed!
      grn = receive!(s)
      api_post "/api/v1/stock_documents/#{grn[:stock_document_id]}/cancel", { reason: "wrong" }, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:code]).to eq("stock.belongs_to_receipt")
      expect(json[:error][:message]).to include(grn[:label], "Goods received")
      expect(level(s[:bun])).to eq(100)
      expect(balance(s[:supplier])).to eq(200_000)
      expect([ gl("1200"), valuation ]).to eq([ 200_000, 200_000 ])
      within(biz) { expect(StockDocument.find(grn[:stock_document_id]).status).to eq("posted") }

      # The document page reads who owns it, so it can leave Void out and point to the receipt.
      get "/api/v1/stock_documents/#{grn[:stock_document_id]}", headers: headers
      expect(json[:owner]).to eq(type: "goods_receipt", id: grn[:id], label: grn[:label])

      api_post "/api/v1/goods_receipts/#{grn[:id]}/cancel", { reason: "wrong" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(level(s[:bun])).to eq(0)
      expect(balance(s[:supplier])).to eq(0)
      expect([ gl("1200"), valuation ]).to eq([ 0, 0 ])
    end

    it "refuses to void a purchase order receipt's document" do
      s = seed!
      api_post "/api/v1/purchase_orders", { supplier_id: s[:supplier].id, lines: [ { stock_item_id: s[:bun].id, quantity: 100, unit_cost_minor: 2_000 } ], send: true }, headers: headers
      expect(response).to have_http_status(:created), response.body
      api_post "/api/v1/purchase_orders/#{json[:id]}/receive", {}, headers: headers
      expect(response).to have_http_status(:created), response.body
      doc_id = json[:receipt][:stock_document_id]
      api_post "/api/v1/stock_documents/#{doc_id}/cancel", { reason: "wrong" }, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:code]).to eq("stock.belongs_to_receipt")
      expect(level(s[:bun])).to eq(100)
    end

    it "refuses to void a purchase return's document: the return and its credit stay as they are" do
      s = seed!
      grn = receive!(s)
      api_post "/api/v1/purchase_returns", { supplier_id: s[:supplier].id, goods_receipt_id: grn[:id], reason: "Stale", settlement: "credit_note", lines: [ { stock_item_id: s[:bun].id, quantity: 10 } ] }, headers: headers
      expect(response).to have_http_status(:created), response.body
      ret = json
      expect([ level(s[:bun]), balance(s[:supplier]) ]).to eq([ 90, 180_000 ])
      api_post "/api/v1/stock_documents/#{ret[:stock_document_id]}/cancel", { reason: "mistake" }, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:code]).to eq("stock.belongs_to_return")
      expect(json[:error][:message]).to include(ret[:label])
      expect([ level(s[:bun]), balance(s[:supplier]), gl("1200"), valuation ]).to eq([ 90, 180_000, 180_000, 180_000 ])
      get "/api/v1/stock_documents/#{ret[:stock_document_id]}", headers: headers
      expect(json[:owner]).to eq(type: "purchase_return", id: ret[:id], label: ret[:label])
    end

    it "still voids a document written in Stock Actions, and one whose receipt was already cancelled" do
      s = seed!
      api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: s[:kitchen].id, post: true, lines: [ { stock_item_id: s[:bun].id, quantity: 5, unit_cost_minor: 2_000 } ] }, headers: headers
      expect(json[:owner]).to be_nil
      api_post "/api/v1/stock_documents/#{json[:id]}/cancel", { reason: "typo" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(json[:status]).to eq("voided")

      # Data from before this fix: the document was voided in Stock Actions while the receipt stayed posted. Cancelling
      # the receipt in Purchasing must go on repairing that.
      grn = receive!(s)
      within(biz) { Stock::Posting.cancel!(StockDocument.find(grn[:stock_document_id]), actor: owner, reason: "voided before the fix") }
      expect([ level(s[:bun]), balance(s[:supplier]) ]).to eq([ 0, 200_000 ])
      # The voided document still names its receipt while that is posted, so its page can say the receipt must be
      # cancelled too (the supplier is still owed); once the receipt is cancelled it names nothing.
      get "/api/v1/stock_documents/#{grn[:stock_document_id]}", headers: headers
      expect(json.slice(:status, :owner)).to eq(status: "voided", owner: { type: "goods_receipt", id: grn[:id], label: grn[:label] })
      api_post "/api/v1/goods_receipts/#{grn[:id]}/cancel", { reason: "repair" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect([ level(s[:bun]), balance(s[:supplier]), gl("1200"), valuation ]).to eq([ 0, 0, 0, 0 ])
      get "/api/v1/stock_documents/#{grn[:stock_document_id]}", headers: headers
      expect(json[:owner]).to be_nil
    end
  end

  describe "written by hand" do
    it "refuses a PO Receipt, a Supplier Return and a Production document, and takes no number for them" do
      s = seed!
      api_post "/api/v1/stock_documents", { kind: "po_receipt", to_section_id: s[:kitchen].id, post: true, lines: [ { stock_item_id: s[:bun].id, quantity: 100, unit_cost_minor: 2_000 } ] }, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:code]).to eq("stock.kind_not_manual")
      expect(json[:error][:message]).to include("purchase order")
      api_post "/api/v1/stock_documents", { kind: "supplier_return", from_section_id: s[:kitchen].id, reason: "stale", lines: [ { stock_item_id: s[:bun].id, quantity: 50 } ] }, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:message]).to include("Purchase Returns")
      api_post "/api/v1/stock_documents", { kind: "production", to_section_id: s[:kitchen].id, submit: true, lines: [ { stock_item_id: s[:bun].id, quantity: 10, unit_cost_minor: 50 } ] }, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:message]).to include("Production")
      within(biz) do
        expect(StockDocument.count).to eq(0)
        expect(DocumentCounter.where(kind: %w[stock_po_receipt stock_supplier_return stock_production]).count).to eq(0)
      end
      expect([ level(s[:bun]), valuation, gl("1200") ]).to eq([ 0, 0, 0 ])
      # A plain goods receipt is still written here, with its voucher.
      api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: s[:kitchen].id, post: true, lines: [ { stock_item_id: s[:bun].id, quantity: 100, unit_cost_minor: 2_000 } ] }, headers: headers
      expect(response).to have_http_status(:created), response.body
      expect([ level(s[:bun]), valuation, gl("1200") ]).to eq([ 100, 200_000, 200_000 ])
    end

    # The checker of this fix: the type was read from the document that params[:id] names, and on a create that is
    # any id the request sends along, so naming a waste draft had a PO Receipt judged as a waste and posted.
    it "refuses them whatever other document's id the request sends along" do
      s = seed!
      api_post "/api/v1/stock_documents", { kind: "waste", from_section_id: s[:kitchen].id, reason: "Dropped", lines: [ { stock_item_id: s[:bun].id, quantity: 1 } ] }, headers: headers
      expect(response).to have_http_status(:created), response.body
      waste = json[:id]
      api_post "/api/v1/stock_documents", { id: waste, kind: "po_receipt", to_section_id: s[:kitchen].id, post: true, lines: [ { stock_item_id: s[:bun].id, quantity: 100, unit_cost_minor: 2_000 } ] }, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:code]).to eq("stock.kind_not_manual")
      api_post "/api/v1/stock_documents?id=#{waste}", { kind: "production", to_section_id: s[:kitchen].id, post: true, lines: [ { stock_item_id: s[:bun].id, quantity: 10, unit_cost_minor: 50 } ] }, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:code]).to eq("stock.kind_not_manual")
      api_post "/api/v1/stock_documents?id=#{waste}", { kind: "supplier_return", from_section_id: s[:kitchen].id, reason: "stale", lines: [ { stock_item_id: s[:bun].id, quantity: 5 } ] }, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      # A cook, who may post waste: the same request is not judged as a waste either.
      api_post "/api/v1/stock_documents?id=#{waste}", { kind: "po_receipt", to_section_id: s[:kitchen].id, post: true, lines: [ { stock_item_id: s[:bun].id, quantity: 100, unit_cost_minor: 2_000 } ] },
               headers: auth_headers(add_member!(biz, "kitchen"), app: "kitchen")
      expect(response).to have_http_status(:forbidden), response.body
      within(biz) { expect(StockDocument.pluck(:kind, :status)).to eq([ %w[waste draft] ]) }
      expect([ level(s[:bun]), valuation, gl("1200") ]).to eq([ 0, 0, 0 ])
    end

    it "does not post or approve a draft of those types left from before: it can only be deleted or voided" do
      s = seed!
      draft, waiting = within(biz) do
        d = Stock::Posting.create!({ kind: "po_receipt", to_section_id: s[:kitchen].id }, lines: [ { stock_item_id: s[:bun].id, quantity: 100, unit_cost_minor: 2_000 } ], actor: owner, branch: branch)
        w = Stock::Posting.create!({ kind: "supplier_return", from_section_id: s[:kitchen].id, reason: "stale" }, lines: [ { stock_item_id: s[:bun].id, quantity: 5 } ], actor: owner, branch: branch)
        [ d, Stock::Posting.submit!(w, actor: owner) ]
      end
      api_post "/api/v1/stock_documents/#{draft.id}/post", {}, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:code]).to eq("stock.kind_not_manual")
      api_post "/api/v1/stock_documents/#{draft.id}/submit", {}, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      api_post "/api/v1/stock_documents/#{waiting.id}/approve", {}, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect([ level(s[:bun]), valuation ]).to eq([ 0, 0 ])
      api_post "/api/v1/stock_documents/#{waiting.id}/cancel", { reason: "not a real return" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      delete "/api/v1/stock_documents/#{draft.id}", headers: headers
      expect(response).to have_http_status(:no_content)
    end
  end
end
