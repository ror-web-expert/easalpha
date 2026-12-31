require "rails_helper"

# The approved till design (31 Dec 2026) is a business's choice: it is on by default for every business, one that
# switched it off keeps the classic till, and the tiles in a row stay between 3 and 8.
RSpec.describe "The simple till's settings" do
  it "is on by default and stays off for a business that switched it off" do
    result = Auth::Signup.call(name: "Owner", email: "new-owner@example.com", password: "password123", business_name: "New Cafe")
    Tenancy::Context.with(result.business) { expect(Setting.effective(result.business)["pos.simple_mode"]).to be(true) }
    expect(Settings::Registry.key("pos.simple_mode").default).to be(true)
    Tenancy::Context.with(result.business) do
      Setting.write!(result.business, { "pos.simple_mode" => false })
      expect(Setting.effective(result.business)["pos.simple_mode"]).to be(false)
    end
  end

  it "refuses a tiles-per-row outside 3 to 8" do
    expect(Settings::Registry.cast("pos.simple_mode.columns", 7)).to eq(7)
    expect { Settings::Registry.cast("pos.simple_mode.columns", 12) }.to raise_error(ArgumentError)
  end
end
