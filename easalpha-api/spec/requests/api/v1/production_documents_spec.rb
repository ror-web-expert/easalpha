require "rails_helper"

# 29 Dec 2026 review of prep batches. A batch numbered its PRD document from the counter "stock_document" while a
# Production document written in Stock Actions used "stock_production": the two met on the unique (business, kind,
# number) index and whichever came second answered 409 for good, because the refused insert rolled its counter back.
# And a batch whose document was voided still counted in the Prep Batches report and on the Production screen.
# The checker of those fixes added: a batch took any section by its id, so a member limited to one branch moved another
# branch's stock, on a document filed at their own branch.
RSpec.describe "Production documents and prep batches", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:today) { today_for(biz) }

  # 20 kg of chicken at Rs 500 a kg; Marinade is made 1 kg at a time from 1 kg of chicken.
  def seed!
    within(biz) do
      Unit.seed_defaults!
      kitchen = StockSection.default_for(branch)
      g, kg = Unit.find_by!(code: "g"), Unit.find_by!(code: "kg")
      chicken = StockItem.create!(name: "Chicken", sku: "CHK", base_unit: g, purchase_unit: kg)
      marinade = StockItem.create!(name: "Marinade", sku: "MAR", base_unit: g)
      Stock::Posting.post!(Stock::Posting.create!({ kind: "receive", to_section_id: kitchen.id }, lines: [ { stock_item_id: chicken.id, unit_id: kg.id, quantity: 20, unit_cost_minor: 50_000 } ], actor: owner, branch: branch), actor: owner)
      recipe = Recipe.create!(name: "Marinade", output_stock_item: marinade, yield_qty: 1, yield_unit: kg)
      recipe.lines.create!(stock_item: chicken, unit: kg, quantity: 1)
      { kitchen: kitchen, chicken: chicken, marinade: marinade, recipe: recipe }
    end
  end

  def produce!(s, quantity = 1)
    api_post "/api/v1/production_batches", { recipe_id: s[:recipe].id, quantity: quantity }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def level(item, section = nil) = within(biz) { (section ? StockLevel.where(stock_section_id: section.id) : StockLevel).where(stock_item_id: item.id).sum(:quantity).to_i }

  describe "numbering" do
    it "carries on after a Production document that Stock Actions wrote before the fix" do
      s = seed!
      within(biz) do
        doc = Stock::Posting.create!({ kind: "production", to_section_id: s[:kitchen].id }, lines: [ { stock_item_id: s[:marinade].id, quantity: 1_000, unit_cost_minor: 50 } ], actor: owner, branch: branch)
        expect(doc.label).to eq("PRD-000001")
      end
      expect(produce!(s)[:document_label]).to eq("PRD-000002")
      expect(produce!(s)[:document_label]).to eq("PRD-000003")
    end

    it "carries on after batches numbered from the old counter" do
      s = seed!
      # What a business holds from before the fix: two batches numbered by "stock_document", no "stock_production" counter.
      within(biz) do
        2.times { |i| StockDocument.create!(branch: branch, number: DocumentCounter.next!("stock_document"), kind: "production", status: "posted", to_section_id: s[:kitchen].id, business_day: today, note: "old batch #{i + 1}") }
        expect(DocumentCounter.where(kind: "stock_production")).to be_empty
      end
      expect(produce!(s)[:document_label]).to eq("PRD-000003")
      within(biz) do
        doc = Stock::Posting.create!({ kind: "production", to_section_id: s[:kitchen].id }, lines: [ { stock_item_id: s[:marinade].id, quantity: 1_000, unit_cost_minor: 50 } ], actor: owner, branch: branch)
        expect(doc.label).to eq("PRD-000004")
      end
      expect(produce!(s)[:document_label]).to eq("PRD-000005")
    end
  end

  describe "a voided batch" do
    it "is left out of the Prep Batches report and marked on the Production list" do
      s = seed!
      kept = produce!(s, 2)
      mistake = produce!(s, 5)
      expect([ level(s[:chicken]), level(s[:marinade]) ]).to eq([ 13_000, 7_000 ])
      api_post "/api/v1/stock_documents/#{mistake[:stock_document_id]}/cancel", { reason: "Made by mistake" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect([ level(s[:chicken]), level(s[:marinade]) ]).to eq([ 18_000, 2_000 ])

      get "/api/v1/inventory_reports/prep_batches?from=#{today}&to=#{today}", headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(json[:cards]).to include(batches: 1, recipes: 1, cost_minor: 100_000, over: 1, under: 0)
      expect(json[:by_recipe].map { |r| r.slice(:recipe, :batches, :made_qty, :cost_minor) }).to eq([ { recipe: "Marinade", batches: 1, made_qty: "2.0", cost_minor: 100_000 } ])
      expect(json[:batches].map { |b| b[:document] }).to eq([ kept[:document_label] ])

      get "/api/v1/production_batches", headers: headers
      expect(json[:data].map { |b| [ b[:document_label], b[:voided] ] }).to contain_exactly([ kept[:document_label], false ], [ mistake[:document_label], true ])
    end
  end

  describe "the branch a batch is made at" do
    let(:other) { within(biz) { Branch.create!(name: "Second") } }

    # The other branch's Kitchen, holding 20 kg of chicken of its own.
    def far_kitchen!(s)
      within(biz) do
        kitchen, = StockSection.ensure_system!(other)
        Stock::Posting.post!(Stock::Posting.create!({ kind: "receive", to_section_id: kitchen.id }, lines: [ { stock_item_id: s[:chicken].id, unit_id: Unit.find_by!(code: "kg").id, quantity: 20, unit_cost_minor: 50_000 } ], actor: owner, branch: other), actor: owner)
        kitchen
      end
    end

    it "refuses a section of another branch, for a member limited to one branch and for everyone else" do
      s = seed!
      far = far_kitchen!(s)
      m = add_member!(biz, "accountant")
      within(biz) { m.set_permissions!(%w[app.admin stock.view stock.actions]); m.update!(all_branches: false, branch_ids: [ branch.id ]) }
      [ auth_headers(m.reload), headers ].each do |h|
        api_post "/api/v1/production_batches", { recipe_id: s[:recipe].id, quantity: 5, section_id: far.id }, headers: h
        expect(response).to have_http_status(:unprocessable_content), response.body
        expect(json[:error][:code]).to eq("stock_section.other_branch")
        expect(json[:error][:message]).to include("Kitchen is a section of another branch")
      end
      expect([ level(s[:chicken], far), level(s[:marinade], far), level(s[:chicken], s[:kitchen]) ]).to eq([ 20_000, 0, 20_000 ])
      within(biz) do
        expect(StockDocument.where(kind: "production")).to be_empty
        expect(ProductionBatch.count).to eq(0)
        expect(DocumentCounter.where(kind: "stock_production")).to be_empty
      end

      # Working at the other branch, the batch is made there, and its document is that branch's.
      api_post "/api/v1/production_batches", { recipe_id: s[:recipe].id, quantity: 5, section_id: far.id }, headers: headers.merge("X-Branch-Id" => other.id)
      expect(response).to have_http_status(:created), response.body
      expect([ level(s[:chicken], far), level(s[:marinade], far), level(s[:chicken], s[:kitchen]) ]).to eq([ 15_000, 5_000, 20_000 ])
      within(biz) { expect(StockDocument.find(json[:stock_document_id]).then { |d| [ d.branch_id, d.from_section_id, d.to_section_id ] }).to eq([ other.id, far.id, far.id ]) }
    end

    it "refuses a recipe whose source section is another branch's, and says how to produce it here" do
      s = seed!
      far = far_kitchen!(s)
      within(biz) { s[:recipe].update!(source_section: far) }
      api_post "/api/v1/production_batches", { recipe_id: s[:recipe].id, quantity: 5 }, headers: headers
      expect(response).to have_http_status(:unprocessable_content), response.body
      expect(json[:error][:code]).to eq("stock_section.other_branch")
      expect(json[:error][:message]).to include("Marinade takes its ingredients from Kitchen of Second", "Source section", "Default section")
      expect([ level(s[:chicken], far), level(s[:marinade]) ]).to eq([ 20_000, 0 ])
      # At the branch the source section belongs to it is produced as before, and with no source section each branch
      # uses its own stock.
      api_post "/api/v1/production_batches", { recipe_id: s[:recipe].id, quantity: 2 }, headers: headers.merge("X-Branch-Id" => other.id)
      expect(response).to have_http_status(:created), response.body
      within(biz) { s[:recipe].update!(source_section: nil) }
      produce!(s, 3)
      expect([ level(s[:chicken], far), level(s[:marinade], far), level(s[:chicken], s[:kitchen]), level(s[:marinade], s[:kitchen]) ]).to eq([ 18_000, 2_000, 17_000, 3_000 ])
    end
  end
end
