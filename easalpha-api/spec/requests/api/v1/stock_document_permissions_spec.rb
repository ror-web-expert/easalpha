require "rails_helper"

# 29 Dec 2026 review of who may write stock documents. FLOWS 6.3: someone who can view stock drafts and submits;
# posting and approving need stock.actions (kitchen staff post waste with stock.waste, anyone at the till counts while
# counting is open). Two holes: the check trusted a kind sent in the request, on documents of another kind, and a
# create with post: true was checked as a draft. And a member limited to some branches reached another branch's stock.
RSpec.describe "Stock documents: permissions and branches", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.order(:created_at).first } }

  def seed!
    within(biz) do
      Unit.seed_defaults!
      kitchen, warehouse = StockSection.ensure_system!(branch)
      { kitchen: kitchen, warehouse: warehouse, bun: StockItem.create!(name: "Bun", sku: "BUN", base_unit: Unit.find_by!(code: "pcs")) }
    end
  end

  def member_with(*codes, role: "accountant")
    m = add_member!(biz, role)
    within(biz) { m.set_permissions!(codes) }
    m.reload
  end

  def level(item, section = nil)
    within(biz) { (section ? StockLevel.where(stock_section_id: section.id) : StockLevel).where(stock_item_id: item.id).sum(:quantity).to_d }
  end

  describe "the right to post" do
    it "a member who may only view stock drafts and submits, and cannot post while creating" do
      s = seed!
      vh = auth_headers(member_with("app.admin", "stock.view"))
      adjustment = { kind: "adjustment", from_section_id: s[:kitchen].id, reason: "found", lines: [ { stock_item_id: s[:bun].id, quantity: 500 } ] }
      api_post "/api/v1/stock_documents", adjustment.merge(post: true), headers: vh
      expect(response).to have_http_status(:forbidden), response.body
      api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: s[:kitchen].id, post: "true", lines: [ { stock_item_id: s[:bun].id, quantity: 70, unit_cost_minor: 100 } ] }, headers: vh
      expect(response).to have_http_status(:forbidden), response.body
      expect(level(s[:bun])).to eq(0)
      within(biz) { expect(StockDocument.count).to eq(0) }

      api_post "/api/v1/stock_documents", adjustment, headers: vh
      expect(response).to have_http_status(:created), response.body
      expect(json[:status]).to eq("draft")
      api_post "/api/v1/stock_documents", adjustment.merge(submit: true), headers: vh
      expect(response).to have_http_status(:created), response.body
      expect(json[:status]).to eq("awaiting_approval")
      api_post "/api/v1/stock_documents/#{json[:id]}/post", {}, headers: vh
      expect(response).to have_http_status(:forbidden), response.body
      expect(level(s[:bun])).to eq(0)
    end

    it "kitchen staff post waste and a cashier posts a count while counting is open, as before" do
      s = seed!
      api_post "/api/v1/stock_documents", { kind: "waste", from_section_id: s[:kitchen].id, reason: "Dropped", post: true, lines: [ { stock_item_id: s[:bun].id, quantity: 1 } ] }, headers: auth_headers(add_member!(biz, "kitchen"), app: "kitchen")
      expect(response).to have_http_status(:created), response.body
      expect(json[:status]).to eq("posted")
      api_post "/api/v1/inventory_settings/counting", { open: true }, headers: headers
      api_post "/api/v1/stock_documents", { kind: "count", from_section_id: s[:kitchen].id, post: true, lines: [ { stock_item_id: s[:bun].id, counted_qty: 4 } ] }, headers: auth_headers(add_member!(biz, "cashier"), app: "pos")
      expect(response).to have_http_status(:created), response.body
      expect(json[:status]).to eq("posted")
      expect(level(s[:bun])).to eq(4)
    end

    it "judges a saved document by its own kind, whatever kind the request names" do
      s = seed!
      api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: s[:kitchen].id, lines: [ { stock_item_id: s[:bun].id, quantity: 100, unit_cost_minor: 2_000 } ] }, headers: headers
      receipt = json[:id]
      cook = auth_headers(add_member!(biz, "kitchen"), app: "kitchen")
      api_patch "/api/v1/stock_documents/#{receipt}", { kind: "waste", lines: [ { stock_item_id: s[:bun].id, quantity: 9999, unit_cost_minor: 1 } ] }, headers: cook
      expect(response).to have_http_status(:forbidden), response.body
      api_post "/api/v1/stock_documents/#{receipt}/post", { kind: "waste" }, headers: cook
      expect(response).to have_http_status(:forbidden), response.body
      delete "/api/v1/stock_documents/#{receipt}?kind=waste", headers: cook
      expect(response).to have_http_status(:forbidden), response.body
      within(biz) { expect(StockDocument.find(receipt).then { |d| [ d.status, d.lines.sum(:quantity).to_i ] }).to eq([ "draft", 100 ]) }

      # While counting is open a cashier may count, and nothing else.
      api_post "/api/v1/inventory_settings/counting", { open: true }, headers: headers
      api_post "/api/v1/stock_documents", { kind: "adjustment", from_section_id: s[:kitchen].id, reason: "x", lines: [ { stock_item_id: s[:bun].id, quantity: 50 } ] }, headers: headers
      api_post "/api/v1/stock_documents/#{json[:id]}/post", { kind: "count" }, headers: auth_headers(add_member!(biz, "cashier"), app: "pos")
      expect(response).to have_http_status(:forbidden), response.body
      expect(level(s[:bun])).to eq(0)
    end

    # The checker of this fix found the hole it had opened: the saved document's kind was looked up by params[:id],
    # which on a create is whatever the request sends beside the new document.
    it "judges a new document by the kind it sends, whatever id is sent beside it" do
      s = seed!
      cook = auth_headers(add_member!(biz, "kitchen"), app: "kitchen")
      api_post "/api/v1/stock_documents", { kind: "waste", from_section_id: s[:kitchen].id, reason: "Dropped", lines: [ { stock_item_id: s[:bun].id, quantity: 1 } ] }, headers: cook
      expect(response).to have_http_status(:created), response.body
      waste = json[:id]
      adjustment = { kind: "adjustment", from_section_id: s[:kitchen].id, reason: "found", post: true, lines: [ { stock_item_id: s[:bun].id, quantity: 9999 } ] }
      api_post "/api/v1/stock_documents", adjustment.merge(id: waste), headers: cook
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("permission.denied")
      api_post "/api/v1/stock_documents?id=#{waste}", adjustment, headers: cook
      expect(response).to have_http_status(:forbidden), response.body
      api_post "/api/v1/stock_documents?id=#{waste}", adjustment.except(:post), headers: cook
      expect(response).to have_http_status(:forbidden), response.body
      # Someone who may only view stock still drafts, and still cannot post by naming the cook's waste.
      api_post "/api/v1/stock_documents", adjustment.merge(id: waste), headers: auth_headers(member_with("app.admin", "stock.view"))
      expect(response).to have_http_status(:forbidden), response.body
      expect(level(s[:bun])).to eq(0)
      within(biz) { expect(StockDocument.pluck(:kind, :status)).to eq([ %w[waste draft] ]) }
      # The cook's own waste is still theirs to post, with or without an id in the body.
      api_post "/api/v1/stock_documents/#{waste}/post", { id: SecureRandom.uuid }, headers: cook
      expect(response).to have_http_status(:ok), response.body
      expect(json[:status]).to eq("posted")
    end
  end

  describe "a member limited to one branch" do
    let(:other) { within(biz) { Branch.create!(name: "Second") } }

    def far_sections = within(biz) { StockSection.ensure_system!(other) }

    def limited(*codes)
      m = member_with(*codes)
      within(biz) { m.update!(all_branches: false, branch_ids: [ branch.id ]) }
      m.reload
    end

    it "cannot write a document on another branch's section, or move a draft there" do
      s = seed!
      far_kitchen, = far_sections
      mh = auth_headers(limited("app.admin", "stock.view", "stock.actions"))
      api_post "/api/v1/stock_documents", { kind: "adjustment", from_section_id: far_kitchen.id, reason: "x", post: true, lines: [ { stock_item_id: s[:bun].id, quantity: 33 } ] }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      # Not branch.not_allowed: the admin answers that code by leaving the branch picked in the top bar (lib/api.ts).
      expect(json[:error][:code]).to eq("branch.record_not_allowed")
      api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: far_kitchen.id, lines: [ { stock_item_id: s[:bun].id, quantity: 5, unit_cost_minor: 100 } ] }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(level(s[:bun], far_kitchen)).to eq(0)
      within(biz) { expect(StockDocument.count).to eq(0) }

      api_post "/api/v1/stock_documents", { kind: "adjustment", from_section_id: s[:kitchen].id, reason: "x", lines: [ { stock_item_id: s[:bun].id, quantity: 33 } ] }, headers: mh
      expect(response).to have_http_status(:created), response.body
      api_patch "/api/v1/stock_documents/#{json[:id]}", { from_section_id: far_kitchen.id }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      within(biz) { expect(StockDocument.first.from_section_id).to eq(s[:kitchen].id) }
    end

    it "cannot read, post, change or void another branch's document" do
      s = seed!
      far_kitchen, = far_sections
      oh = headers.merge("X-Branch-Id" => other.id)
      api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: far_kitchen.id, lines: [ { stock_item_id: s[:bun].id, quantity: 20, unit_cost_minor: 100 } ] }, headers: oh
      draft = json[:id]
      api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: far_kitchen.id, post: true, lines: [ { stock_item_id: s[:bun].id, quantity: 7, unit_cost_minor: 100 } ] }, headers: oh
      posted = json[:id]
      mh = auth_headers(limited("app.admin", "stock.view", "stock.actions"))
      get "/api/v1/stock_documents/#{draft}", headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      api_post "/api/v1/stock_documents/#{draft}/post", {}, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      api_patch "/api/v1/stock_documents/#{draft}", { note: "mine now" }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      delete "/api/v1/stock_documents/#{draft}", headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      api_post "/api/v1/stock_documents/#{posted}/cancel", { reason: "x" }, headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(level(s[:bun], far_kitchen)).to eq(7)
      within(biz) { expect(StockDocument.where(id: [ draft, posted ]).order(:created_at).pluck(:status)).to eq(%w[draft posted]) }
    end

    it "still sends a transfer to another branch, and the member working there reads and receives it" do
      s = seed!
      far_kitchen, = far_sections
      within(biz) { Stock::Posting.post!(Stock::Posting.create!({ kind: "receive", to_section_id: s[:warehouse].id }, lines: [ { stock_item_id: s[:bun].id, quantity: 40, unit_cost_minor: 1_000 } ], actor: owner, branch: branch), actor: owner) }
      sender = auth_headers(limited("app.admin", "stock.view", "stock.actions"))
      api_post "/api/v1/stock_documents", { kind: "transfer", from_section_id: s[:warehouse].id, to_section_id: far_kitchen.id, lines: [ { stock_item_id: s[:bun].id, quantity: 10 } ] }, headers: sender
      expect(response).to have_http_status(:created), response.body
      doc = json[:id]
      api_post "/api/v1/stock_documents/#{doc}/dispatch", {}, headers: sender
      expect(response).to have_http_status(:ok), response.body

      receiver = member_with("app.admin", "stock.view", "stock.actions")
      within(biz) { receiver.update!(all_branches: false, branch_ids: [ other.id ]) }
      rh = auth_headers(receiver.reload, branch: other)
      get "/api/v1/stock_documents/#{doc}", headers: rh
      expect(response).to have_http_status(:ok), response.body
      # The stock is still the sending branch's until it arrives: only that branch takes it back.
      api_post "/api/v1/stock_documents/#{doc}/cancel", { reason: "no" }, headers: rh
      expect(response).to have_http_status(:forbidden), response.body
      api_post "/api/v1/stock_documents/#{doc}/receive", {}, headers: rh
      expect(response).to have_http_status(:ok), response.body
      expect(json[:status]).to eq("posted")
      expect([ level(s[:bun], s[:warehouse]), level(s[:bun], far_kitchen) ]).to eq([ 30, 10 ])
      # A transfer the other way: the member cannot take stock out of the other branch's section.
      api_post "/api/v1/stock_documents", { kind: "transfer", from_section_id: far_kitchen.id, to_section_id: s[:kitchen].id, post: true, lines: [ { stock_item_id: s[:bun].id, quantity: 5 } ] }, headers: sender
      expect(response).to have_http_status(:forbidden), response.body
      expect(level(s[:bun], far_kitchen)).to eq(10)
    end

    it "reads no other branch's sections, ledger, item ledger or daily sheet" do
      s = seed!
      far_kitchen, = far_sections
      api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: far_kitchen.id, post: true, lines: [ { stock_item_id: s[:bun].id, quantity: 7, unit_cost_minor: 100 } ] }, headers: headers.merge("X-Branch-Id" => other.id)
      expect(response).to have_http_status(:created), response.body
      mh = auth_headers(limited("app.admin", "stock.view", "stock.actions"))
      get "/api/v1/stock/ledger?all_branches=true", headers: mh
      expect(response).to have_http_status(:ok), response.body
      expect(json[:data]).to eq([])
      get "/api/v1/stock/ledger?all_branches=true&section_id=#{far_kitchen.id}", headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      get "/api/v1/stock/daily_sheet?section_id=#{far_kitchen.id}", headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("branch.record_not_allowed")
      get "/api/v1/stock/levels?section_id=#{far_kitchen.id}", headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      get "/api/v1/stock_sections?all_branches=true", headers: mh
      expect(json[:data].map { |x| x[:branch_id] }.uniq).to eq([ branch.id ])
      get "/api/v1/stock_sections?branch_id=#{other.id}", headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("branch.record_not_allowed")

      # The item page's own ledger (GET /stock_items/:id/ledger): an item is shared by every branch, its rows are not.
      api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: s[:kitchen].id, post: true, lines: [ { stock_item_id: s[:bun].id, quantity: 3, unit_cost_minor: 100 } ] }, headers: headers
      get "/api/v1/stock_items/#{s[:bun].id}/ledger", headers: mh
      expect(response).to have_http_status(:ok), response.body
      expect(json[:data].map { |r| [ r[:section_id], r[:quantity] ] }).to eq([ [ s[:kitchen].id, "3.0" ] ])
      get "/api/v1/stock_items/#{s[:bun].id}/ledger?section_id=#{far_kitchen.id}", headers: mh
      expect(response).to have_http_status(:forbidden), response.body
      expect(json[:error][:code]).to eq("branch.record_not_allowed")
      # 29 Dec 2026 check (inventory-screens-3): the item ledger reads the branch being viewed, like the page's On
      # hand; all_branches=true asks for every branch the member works at, which for this member is still one.
      get "/api/v1/stock_items/#{s[:bun].id}/ledger?all_branches=true", headers: mh
      expect(json[:data].map { |r| [ r[:section_id], r[:quantity] ] }).to eq([ [ s[:kitchen].id, "3.0" ] ])
      get "/api/v1/stock_items/#{s[:bun].id}/ledger", headers: headers
      expect(json[:data].map { |r| r[:quantity] }).to eq([ "3.0" ])
      get "/api/v1/stock_items/#{s[:bun].id}/ledger?all_branches=true", headers: headers
      expect(json[:data].map { |r| r[:quantity] }).to contain_exactly("3.0", "7.0")
      get "/api/v1/stock_items/#{s[:bun].id}/ledger?all_branches=true&section_id=#{far_kitchen.id}", headers: headers
      expect(json[:data].map { |r| r[:quantity] }).to eq([ "7.0" ])

      # Someone who works at every branch reads them all, as before.
      get "/api/v1/stock/ledger?all_branches=true", headers: headers
      expect(json[:data].size).to eq(2)
      get "/api/v1/stock/daily_sheet?section_id=#{far_kitchen.id}", headers: headers
      expect(response).to have_http_status(:ok), response.body
      get "/api/v1/stock_sections?all_branches=true", headers: headers
      expect(json[:data].map { |x| x[:branch_id] }.uniq).to contain_exactly(branch.id, other.id)
    end
  end
end
