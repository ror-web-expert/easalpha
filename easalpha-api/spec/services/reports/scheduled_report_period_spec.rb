require "rails_helper"

# 29 Dec 2026 review: a scheduled report set for 12, 1 or 2 am ran while the previous business day was still open (the
# day ends at 02:01), and took that open day as "today". The daily report was then of two days ago, and the monthly
# report sent on the 1st covered the month up to its last day but one: the sales of the last day were in no monthly
# report. The hour was also read on the business's clock while the form says "Branch time zone".
RSpec.describe "Scheduled report periods by the hour of the run", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:branch) { within(biz) { Branch.first } }
  let!(:m) { build_menu!(biz) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def h = auth_headers(owner)

  def sale!(product)
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: product.id } ], place: true }, headers: h
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/orders/#{json[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: json[:total_minor] } ] }, headers: h
    expect(response).to have_http_status(:created), response.body
  end

  def schedule!(cadence, hour:, **extra)
    api_post "/api/v1/report_schedules", { name: cadence.capitalize, kind: "daily_summary", cadence: cadence, channel: "email", hour: hour, recipients: [ "owner@example.com" ] }.merge(extra), headers: h
    expect(response).to have_http_status(:created), response.body
    json
  end

  def sent(id) = within(biz) { Reports::Scheduled.deliver!(ReportSchedule.find(id))[:text] }

  # Karachi is UTC+5: 01:00 on 1 Dec there is 20:00 UTC on 30 Nov, 03:00 is 22:00 UTC.
  let(:one_am_1_dec) { Time.utc(2026, 11, 30, 20, 0) }
  let(:three_am_1_dec) { Time.utc(2026, 11, 30, 22, 0) }

  context "with a sale on 29 Nov and one on 30 Nov" do
    let!(:daily) { travel_to(Time.utc(2026, 11, 28, 9, 0)) { schedule!("daily", hour: 1) } }
    let!(:monthly) { travel_to(Time.utc(2026, 11, 28, 9, 0)) { schedule!("monthly", hour: 1, day_of_month: 1) } }

    before do
      travel_to(Time.utc(2026, 11, 29, 9, 0)) { sale!(m[:chai]) }   # 14:00 on 29 Nov
      travel_to(Time.utc(2026, 11, 30, 9, 0)) { sale!(m[:burger]) } # 14:00 on 30 Nov
      expect(within(biz) { Order.where(status: "paid").order(:business_day).pluck(:business_day, :total_minor) }).to eq([ [ Date.new(2026, 11, 29), 9_280 ], [ Date.new(2026, 11, 30), 52_200 ] ])
    end

    it "runs the monthly schedule at 01:00 on the 1st, when 30 Nov is still the open business day" do
      expect(Time.zone.parse(monthly[:next_run_at])).to eq(one_am_1_dec)
      expect(within(biz) { branch.business_day_for(one_am_1_dec) }).to eq(Date.new(2026, 11, 30))
    end

    it "sends the whole of November at 1 am on 1 Dec, the same month the 3 am run sends" do
      early = travel_to(one_am_1_dec) { sent(monthly[:id]) }
      late = travel_to(three_am_1_dec) { sent(monthly[:id]) }
      expect(early.lines.first).to include("(2026-11-01 to 2026-11-30)")
      expect(early).to include("Orders 2, sales Rs 615")
      expect(late.lines.first(2)).to eq(early.lines.first(2))
    end

    it "leaves no day between two monthly reports: the next one starts where this one ended" do
      this_run = travel_to(one_am_1_dec) { within(biz) { s = ReportSchedule.find(monthly[:id]); s.period(Reports::Scheduled.as_of_for(s)) } }
      next_run = travel_to(Time.utc(2026, 12, 31, 20, 0)) { within(biz) { s = ReportSchedule.find(monthly[:id]); s.period(Reports::Scheduled.as_of_for(s)) } }
      expect(this_run).to eq([ Date.new(2026, 11, 1), Date.new(2026, 11, 30) ])
      expect(next_run).to eq([ Date.new(2026, 12, 1), Date.new(2026, 12, 31) ])
    end

    it "sends the day that is ending in the 1 am daily report, not the day before it, and says that the day is still open" do
      early = travel_to(one_am_1_dec) { sent(daily[:id]) }
      expect(early.lines.first).to include("(2026-11-30)")
      expect(early).to include("Orders 1, sales Rs 522")
      expect(early).to include("2026-11-30 is still open until 02:01")
      expect(early).to include("up to 01:00")
      late = travel_to(three_am_1_dec) { sent(daily[:id]) }
      expect(late.lines.first).to include("(2026-11-30)")
      expect(late).to include("Orders 1, sales Rs 522")
      expect(late).not_to include("still open")
    end

    it "sends the same seven days in a weekly report at 1 am as at 3 am" do
      weekly = travel_to(Time.utc(2026, 11, 28, 9, 0)) { schedule!("weekly", hour: 1, weekday: 2) } # Tuesday 1 Dec
      early = travel_to(one_am_1_dec) { sent(weekly[:id]) }
      expect(early.lines.first).to include("(2026-11-24 to 2026-11-30)")
      expect(early).to include("Orders 2, sales Rs 615")
    end

    it "shows in the preview what a run at that moment sends" do
      travel_to(one_am_1_dec) do
        get "/api/v1/report_schedules/#{daily[:id]}/preview", headers: h
        expect(response).to have_http_status(:ok), response.body
        expect(json[:text]).to eq(sent(daily[:id]))
      end
    end
  end

  it "keeps reporting yesterday for a run during the day or late in the evening" do
    s = within(biz) { ReportSchedule.create!(name: "Daily", kind: "daily_summary", cadence: "daily", channel: "email", hour: 9, recipients: [ "owner@example.com" ]) }
    {
      Time.utc(2026, 11, 30, 4, 0) => Date.new(2026, 11, 30),   # 09:00 on 30 Nov
      Time.utc(2026, 11, 30, 18, 0) => Date.new(2026, 11, 30),  # 23:00 on 30 Nov
      Time.utc(2026, 11, 30, 19, 0) => Date.new(2026, 12, 1),   # 00:00 on 1 Dec
      Time.utc(2026, 11, 30, 21, 0) => Date.new(2026, 12, 1),   # 02:00 on 1 Dec, a minute before the day ends
      Time.utc(2026, 11, 30, 21, 1) => Date.new(2026, 12, 1)    # 02:01 on 1 Dec, the day has ended
    }.each do |at, as_of|
      expect(within(biz) { Reports::Scheduled.as_of_for(s, at) }).to eq(as_of), "at #{at}"
      expect(within(biz) { s.period(Reports::Scheduled.as_of_for(s, at)) }).to eq([ as_of - 1, as_of - 1 ])
    end
  end

  describe "the hour of the run" do
    it "is read on the branch's clock, as the form says, when the branch is in another zone than the business" do
      expect(biz.time_zone).to eq("Asia/Karachi")
      api_post "/api/v1/branches", { name: "Dubai Marina", code: "DXB", time_zone: "Asia/Dubai" }, headers: h
      expect(response).to have_http_status(:created), response.body
      dubai = json[:id]
      there, here = travel_to(Time.utc(2026, 11, 28, 9, 0)) { [ schedule!("daily", hour: 9, branch_id: dubai), schedule!("daily", hour: 9) ] }
      expect(Time.zone.parse(there[:next_run_at])).to eq(Time.utc(2026, 11, 29, 5, 0)) # 09:00 in Dubai (UTC+4)
      expect(Time.zone.parse(here[:next_run_at])).to eq(Time.utc(2026, 11, 29, 4, 0))  # 09:00 in Karachi (UTC+5)
      # The run after that is worked out on the same clock, and its days on the branch's calendar.
      travel_to(Time.utc(2026, 11, 29, 5, 0)) do
        within(biz) do
          s = ReportSchedule.find(there[:id])
          s.mark_run!
          expect(s.reload.next_run_at).to eq(Time.utc(2026, 11, 30, 5, 0))
          expect(Reports::Scheduled.as_of_for(s)).to eq(Date.new(2026, 11, 29))
        end
      end
    end
  end
end
