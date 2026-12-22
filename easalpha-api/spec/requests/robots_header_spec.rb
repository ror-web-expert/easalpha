require "rails_helper"

# Google crawled an uploaded image's URL on api.easalpha.com (Search Console, 22 Dec 2026). The API is never a page to
# index, so every response says so.
RSpec.describe "X-Robots-Tag", type: :request do
  it "marks every API response noindex" do
    get "/api/v1/health"
    expect(response.headers["X-Robots-Tag"]).to eq("noindex")
  end
end
