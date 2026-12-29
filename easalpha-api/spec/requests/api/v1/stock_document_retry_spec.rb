require "rails_helper"

# 29 Dec 2026 review: the New stock action form keeps one client_id for its whole life. A post the server refused left
# its draft saved, and the corrected retry from the same form was answered with that draft, so the first figures were
# posted (or refused again) instead of what the screen showed.
RSpec.describe "Stock document: retry from the same form", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:day) { today_for(biz) }

  # 40 buns in the warehouse, none in the kitchen.
  def seed!
    within(biz) do
      Unit.seed_defaults!
      kitchen, warehouse = StockSection.ensure_system!(branch)
      bun = StockItem.create!(name: "Bun", sku: "BUN", base_unit: Unit.find_by!(code: "pcs"))
      Stock::Posting.post!(Stock::Posting.create!({ kind: "receive", to_section_id: warehouse.id }, lines: [ { stock_item_id: bun.id, quantity: 40, unit_cost_minor: 1_000 } ], actor: owner, branch: branch), actor: owner)
      { kitchen: kitchen, warehouse: warehouse, bun: bun }
    end
  end

  def level(section, item) = within(biz) { StockLevel.find_by(stock_section_id: section.id, stock_item_id: item.id)&.quantity.to_d }
  def documents(kind) = within(biz) { StockDocument.where(kind: kind).order(:number).map { |d| [ d.label, d.status, d.lines.map { |l| l.quantity.to_i } ] } }

  it "a refused post leaves no draft, and the corrected retry posts what the form now says" do
    s = seed!
    cid = SecureRandom.uuid
    waste = ->(qty, date) { { kind: "waste", from_section_id: s[:warehouse].id, reason: "Spoiled", client_id: cid, post: true, posting_date: date.to_s, lines: [ { stock_item_id: s[:bun].id, quantity: qty.to_s } ] } }
    api_post "/api/v1/stock_documents", waste.call(30, day + 1), headers: headers
    expect(response).to have_http_status(:conflict), response.body
    expect(json[:error][:code]).to eq("stock.future_date")
    expect(documents("waste")).to eq([])

    api_post "/api/v1/stock_documents", waste.call(3, day), headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json[:status]).to eq("posted")
    expect(json[:lines].map { |l| l[:quantity].to_d }).to eq([ 3 ])
    expect(level(s[:warehouse], s[:bun])).to eq(37)
    # The refused try took no number with it.
    expect(documents("waste")).to eq([ [ "WST-000001", "posted", [ 3 ] ] ])
  end

  it "a transfer refused for going below zero posts once the quantity is corrected" do
    s = seed!
    cid = SecureRandom.uuid
    transfer = ->(qty) { { kind: "transfer", from_section_id: s[:warehouse].id, to_section_id: s[:kitchen].id, client_id: cid, post: true, lines: [ { stock_item_id: s[:bun].id, quantity: qty.to_s } ] } }
    api_post "/api/v1/stock_documents", transfer.call(50), headers: headers
    expect(response).to have_http_status(:conflict), response.body
    expect(json[:error][:code]).to eq("stock.below_zero")
    api_post "/api/v1/stock_documents", transfer.call(40), headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json[:status]).to eq("posted")
    expect(level(s[:warehouse], s[:bun])).to eq(0)
    expect(level(s[:kitchen], s[:bun])).to eq(40)
    expect(documents("transfer")).to eq([ [ "TRF-000001", "posted", [ 40 ] ] ])
  end

  it "a draft saved by the form follows the form: the same client_id with new lines, section and reason rewrites the draft and posts that" do
    s = seed!
    cid = SecureRandom.uuid
    api_post "/api/v1/stock_documents", { kind: "waste", from_section_id: s[:kitchen].id, reason: "Burnt", note: "first try", client_id: cid, lines: [ { stock_item_id: s[:bun].id, quantity: "8" } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    draft = json
    expect(draft[:status]).to eq("draft")

    # The answer was lost on the way, the form is still open: the user corrects it and presses Post.
    api_post "/api/v1/stock_documents", { kind: "waste", from_section_id: s[:warehouse].id, reason: "Spoiled", client_id: cid, post: true, lines: [ { stock_item_id: s[:bun].id, quantity: "3" } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json).to include(id: draft[:id], label: "WST-000001", status: "posted", from_section_id: s[:warehouse].id, reason: "Spoiled", note: nil)
    expect(json[:lines].map { |l| l[:quantity].to_d }).to eq([ 3 ])
    expect(level(s[:warehouse], s[:bun])).to eq(37)
    expect(level(s[:kitchen], s[:bun])).to eq(0)
  end

  it "a repeat of a request that went through answers with the same document and moves nothing twice" do
    s = seed!
    body = { kind: "waste", from_section_id: s[:warehouse].id, reason: "Spoiled", client_id: SecureRandom.uuid, post: true, lines: [ { stock_item_id: s[:bun].id, quantity: "3" } ] }
    api_post "/api/v1/stock_documents", body, headers: headers
    first = json
    # Even with other figures: a posted document is never rewritten.
    api_post "/api/v1/stock_documents", body.merge(lines: [ { stock_item_id: s[:bun].id, quantity: "9" } ]), headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json).to include(id: first[:id], status: "posted")
    expect(json[:lines].map { |l| l[:quantity].to_d }).to eq([ 3 ])
    expect(level(s[:warehouse], s[:bun])).to eq(37)
    expect(documents("waste").size).to eq(1)
  end

  it "does not turn a saved draft into another type: the number belongs to the type" do
    s = seed!
    cid = SecureRandom.uuid
    api_post "/api/v1/stock_documents", { kind: "waste", from_section_id: s[:kitchen].id, reason: "Burnt", client_id: cid, lines: [ { stock_item_id: s[:bun].id, quantity: "8" } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/stock_documents", { kind: "adjustment", from_section_id: s[:warehouse].id, reason: "Recount", client_id: cid, post: true, lines: [ { stock_item_id: s[:bun].id, quantity: "5" } ] }, headers: headers
    expect(response).to have_http_status(:conflict), response.body
    expect(json[:error][:code]).to eq("stock.document_saved")
    expect(json[:error][:message]).to include("WST-000001")
    expect(documents("waste")).to eq([ [ "WST-000001", "draft", [ 8 ] ] ])
    expect(level(s[:warehouse], s[:bun])).to eq(40)
  end
end
