require "rails_helper"

# The tax rate form's Authority "None". 29 Dec 2026 review: the page sent it as an empty string and the server answered
# "Authority is not included in the list", so a rate with no authority could not be saved. The page now sends "none";
# a blank still arrives from a page loaded before the fix, and means the same.
RSpec.describe "Tax rate authority", type: :request do
  let!(:owner) { signup_business }
  let(:headers) { auth_headers(owner) }

  it "saves a rate with no authority, sent as none, as a blank or not at all" do
    { "none" => "Service A", "" => "Service B", nil => "Service C" }.each do |authority, name|
      api_post "/api/v1/tax_rates", { name: name, rate: 5, authority: authority }, headers: headers
      expect(response).to have_http_status(:created), response.body
      expect(json[:authority]).to eq("none")
    end
    api_post "/api/v1/tax_rates", { name: "Service D", rate: 5 }, headers: headers
    expect(json[:authority]).to eq("none")

    api_post "/api/v1/tax_rates", { name: "PRA 16", rate: 16, authority: "pra" }, headers: headers
    id = json[:id]
    api_patch "/api/v1/tax_rates/#{id}", { authority: "" }, headers: headers # None chosen on a rate that had one
    expect(response).to have_http_status(:ok), response.body
    expect(json[:authority]).to eq("none")
  end

  it "still refuses an authority that is not one of the list" do
    api_post "/api/v1/tax_rates", { name: "Odd", rate: 5, authority: "xyz" }, headers: headers
    expect(response).to have_http_status(:unprocessable_content)
    api_post "/api/v1/tax_rates", { name: "VAT 5", rate: 5, authority: "vat" }, headers: headers
    expect(response).to have_http_status(:created)
  end
end
