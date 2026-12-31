require "rails_helper"

# The approved till design (31 Dec 2026) is a business's choice: existing businesses keep the till they have, a new one
# starts on the simple till, and the tiles in a row stay between 3 and 8.
RSpec.describe "The simple till's settings" do
  it "starts a new business on the simple till and leaves an existing one on its own" do
    result = Auth::Signup.call(name: "Owner", email: "new-owner@example.com", password: "password123", business_name: "New Cafe")
    Tenancy::Context.with(result.business) { expect(Setting.effective(result.business)["pos.simple_mode"]).to be(true) }
    expect(Settings::Registry.key("pos.simple_mode").default).to be(false)
  end

  it "refuses a tiles-per-row outside 3 to 8" do
    expect(Settings::Registry.cast("pos.simple_mode.columns", 7)).to eq(7)
    expect { Settings::Registry.cast("pos.simple_mode.columns", 12) }.to raise_error(ArgumentError)
  end
end
