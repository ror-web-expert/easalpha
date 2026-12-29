require "rails_helper"

# 29 Dec 2026 review: the Stock Actions register filtered its dates on business_day, which a document only gets when
# it posts or is dispatched. The page always sends a range (today to today when it opens), so a draft and a document
# awaiting approval were never listed, and a manager had no place to find what waited for approval.
RSpec.describe "Stock Actions register: dates of documents that have not posted", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:day) { today_for(biz) }

  def seed!
    within(biz) do
      Unit.seed_defaults!
      kitchen = StockSection.default_for(branch)
      { kitchen: kitchen, bun: StockItem.create!(name: "Bun", sku: "BUN", base_unit: Unit.find_by!(code: "pcs")) }
    end
  end

  def listed(query) = (get("/api/v1/stock_documents?#{query}", headers: headers) && json[:data].map { |d| [ d[:label], d[:status] ] })

  it "lists a draft and a document awaiting approval under the day they were written, as the page asks" do
    s = seed!
    api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: s[:kitchen].id, posting_date: day.to_s, lines: [ { stock_item_id: s[:bun].id, quantity: 10, unit_cost_minor: 2_000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/stock_documents", { kind: "waste", from_section_id: s[:kitchen].id, reason: "Spoiled", posting_date: day.to_s, submit: true, lines: [ { stock_item_id: s[:bun].id, quantity: 2 } ] }, headers: headers
    expect(json).to include(status: "awaiting_approval", business_day: nil)

    expect(listed("from=#{day}&to=#{day}")).to contain_exactly([ "GRN-000001", "draft" ], [ "WST-000001", "awaiting_approval" ])
    expect(listed("status=awaiting_approval&from=#{day}&to=#{day}")).to eq([ [ "WST-000001", "awaiting_approval" ] ])
    expect(listed("status=draft&from=#{day - 30}&to=#{day}")).to eq([ [ "GRN-000001", "draft" ] ])
    expect(listed("from=#{day}")).to contain_exactly([ "GRN-000001", "draft" ], [ "WST-000001", "awaiting_approval" ])
    expect(listed("to=#{day}")).to contain_exactly([ "GRN-000001", "draft" ], [ "WST-000001", "awaiting_approval" ])
    # Another day's list does not show them.
    expect(listed("from=#{day - 30}&to=#{day - 1}")).to eq([])
    expect(listed("from=#{day + 1}&to=#{day + 30}")).to eq([])
  end

  it "lists an unposted document under the posting date it is written for as well as the day it was written" do
    s = seed!
    api_post "/api/v1/stock_documents", { kind: "waste", from_section_id: s[:kitchen].id, reason: "Forgot yesterday", posting_date: (day - 3).to_s, submit: true, lines: [ { stock_item_id: s[:bun].id, quantity: 2 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(listed("from=#{day}&to=#{day}")).to eq([ [ "WST-000001", "awaiting_approval" ] ])
    expect(listed("from=#{day - 3}&to=#{day - 3}")).to eq([ [ "WST-000001", "awaiting_approval" ] ])
    expect(listed("from=#{day - 2}&to=#{day - 1}")).to eq([])
    # Written with no date at all (the API allows it): the day it was written.
    within(biz) { StockDocument.update_all(posting_date: nil) }
    expect(listed("from=#{day}&to=#{day}")).to eq([ [ "WST-000001", "awaiting_approval" ] ])
    expect(listed("from=#{day - 3}&to=#{day - 1}")).to eq([])
  end

  it "keeps a posted document under its posting day only, and counts the day a draft was written as the business day" do
    s = seed!
    api_post "/api/v1/stock_documents", { kind: "opening_balance", to_section_id: s[:kitchen].id, posting_date: (day - 2).to_s, post: true, lines: [ { stock_item_id: s[:bun].id, quantity: 10, unit_cost_minor: 2_000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(listed("from=#{day}&to=#{day}")).to eq([])
    expect(listed("from=#{day - 2}&to=#{day - 2}")).to eq([ [ "OPB-000001", "posted" ] ])

    # A draft written at 01:00, before the day ends at 02:01, belongs to the business day that is still open.
    api_post "/api/v1/stock_documents", { kind: "waste", from_section_id: s[:kitchen].id, reason: "Late", lines: [ { stock_item_id: s[:bun].id, quantity: 1 } ] }, headers: headers
    late = Time.use_zone(branch.time_zone) { Time.zone.parse("#{day - 9} 01:00") }
    within(biz) { StockDocument.where(kind: "waste").update_all(created_at: late, posting_date: nil) }
    expect(listed("from=#{day - 10}&to=#{day - 10}")).to eq([ [ "WST-000001", "draft" ] ])
    expect(listed("from=#{day - 9}&to=#{day - 9}")).to eq([])
  end
end
