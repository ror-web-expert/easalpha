require "rails_helper"

# The birthday coupon, year after year. 29 Dec 2026 review: its code was BDAY + day + month + khata number, the same
# every year, and the job skips a customer whose code already exists, so a customer got one birthday offer for life.
RSpec.describe "Loyalty birthday offers", type: :request do
  let!(:owner) { signup_business(name: "Karachi Grill") }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }

  def all = Tenancy::Context.unscoped { yield }
  def coupons = all { Promotion.unscoped.where("coupon_code LIKE 'BDAY%'").order(:created_at).to_a }
  def offers = all { WhatsappMessage.unscoped.where(template_name: "birthday_offer").order(:created_at).to_a }

  # The daily job as the worker runs it: the fan-out, then one job per business, as the live database role.
  def run_job!
    as_app_role do
      BirthdayOffersJob.perform_now
      perform_enqueued_jobs(only: BirthdayOffersJob)
    end
  end

  before do
    travel_to Time.utc(2026, 12, 29, 6)
    api_patch "/api/v1/loyalty/settings", { loyalty_enabled: true }, headers: headers
    api_post "/api/v1/customers", { name: "Sara", phone: "03001230000", birthday: "1990-12-29", whatsapp_opt_in: true }, headers: headers
    expect(response).to have_http_status(:created)
    @khata_no = json[:khata_no]
  end

  it "gives a new one-use coupon on every birthday, and only one on the day" do
    run_job!
    run_job! # a second run on the same day
    expect(coupons.size).to eq(1)
    expect(offers.size).to eq(1)
    expect(offers.first.variables["code"]).to eq(coupons.first.coupon_code)

    travel_to Time.utc(2027, 12, 28, 6)
    run_job! # the day before: nothing
    expect(coupons.size).to eq(1)

    travel_to Time.utc(2027, 12, 29, 6)
    run_job!
    expect(offers.size).to eq(2)
    expect(coupons.map(&:coupon_code)).to eq([ "BDAY20262912#{@khata_no}", "BDAY20272912#{@khata_no}" ])
    expect(coupons.last).to have_attributes(unit_limit: 1, valid_from: be_within(1.minute).of(Time.current), valid_to: be > Time.current)
    expect(offers.last.variables["code"]).to eq("BDAY20272912#{@khata_no}")
  end

  it "is not stopped by a coupon made under the old code, the same every year" do
    within(biz) { Promotion.create!(name: "Birthday offer for Sara", kind: "coupon", value: 10, coupon_code: "BDAY2912#{@khata_no}", valid_from: 1.year.ago, valid_to: 358.days.ago, unit_limit: 1) }
    run_job!
    expect(offers.size).to eq(1)
    expect(coupons.map(&:coupon_code)).to eq([ "BDAY2912#{@khata_no}", "BDAY20262912#{@khata_no}" ])
  end
end
