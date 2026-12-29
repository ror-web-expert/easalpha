require "rails_helper"

# 29 Dec 2026 check: the rule "a run reports the days before its own date" is right only for a branch whose day ends
# in the small hours. The Business Hours form also takes an evening end ("Business day runs 10:00 to 23:30"), and for
# such a branch Branch#business_day_for files the trade of a calendar date under the date before it, so at 9 am the
# business day of yesterday's date has only just begun. The daily report of that run was then almost empty ("Daily
# (2026-11-30), Orders 0" with a note that the day is still open until 23:30) instead of the day that had closed.
RSpec.describe "Scheduled reports for a branch whose day ends in the evening", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:branch) { within(biz) { Branch.first } }
  let!(:m) { build_menu!(biz) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def h = auth_headers(owner)

  def day_end!(time)
    api_patch "/api/v1/branches/#{branch.id}", { day_end_time: time }, headers: h
    expect(response).to have_http_status(:ok), response.body
    expect(json[:day_end_time]).to eq(time)
  end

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
  def days_of(id) = within(biz) { Reports::Scheduled.period_for(ReportSchedule.find(id)) }
  def sold = within(biz) { Order.where(status: "paid").order(:placed_at).pluck(:business_day, :total_minor) }

  # Karachi is UTC+5: 14:00 there is 09:00 UTC, 20:00 is 15:00 UTC, 09:00 is 04:00 UTC.
  let(:nine_am_1_dec) { Time.utc(2026, 12, 1, 4, 0) }
  let(:nine_am_1_jan) { Time.utc(2027, 1, 1, 4, 0) }

  context "with a day that ends at 23:30" do
    before do
      day_end!("23:30")
      travel_to(Time.utc(2026, 11, 1, 9, 0)) { sale!(m[:chai]) }     # 14:00 on 1 Nov
      travel_to(Time.utc(2026, 11, 30, 9, 0)) { sale!(m[:burger]) }  # 14:00 on 30 Nov
      travel_to(Time.utc(2026, 11, 30, 15, 0)) { sale!(m[:chai]) }   # 20:00 on 30 Nov
      travel_to(Time.utc(2026, 12, 1, 9, 0)) { sale!(m[:burger]) }   # 14:00 on 1 Dec
      # The trade of a date before 23:30 carries the date before it: this is how every report names these days.
      expect(sold).to eq([ [ Date.new(2026, 10, 31), 9_280 ], [ Date.new(2026, 11, 29), 52_200 ], [ Date.new(2026, 11, 29), 9_280 ], [ Date.new(2026, 11, 30), 52_200 ] ])
    end

    it "sends the day that has closed in the 9 am daily report, not the one that began last night" do
      daily = travel_to(Time.utc(2026, 11, 28, 9, 0)) { schedule!("daily", hour: 9) }
      text = travel_to(nine_am_1_dec) do
        # Read again: the branch held above was loaded before the day end changed.
        expect(within(biz) { Branch.find(branch.id).business_day_for(Time.current) }).to eq(Date.new(2026, 11, 30)) # open since 23:30 last night
        sent(daily[:id])
      end
      expect(text.lines.first).to include("(2026-11-29)")
      expect(text).to include("Orders 2, sales Rs 615")
      expect(text).not_to include("still open")
    end

    it "shows the same in the preview" do
      daily = travel_to(Time.utc(2026, 11, 28, 9, 0)) { schedule!("daily", hour: 9) }
      travel_to(nine_am_1_dec) do
        get "/api/v1/report_schedules/#{daily[:id]}/preview", headers: h
        expect(response).to have_http_status(:ok), response.body
        expect(json[:text].lines.first).to include("(2026-11-29)")
        expect(json[:text]).to include("Orders 2, sales Rs 615")
      end
    end

    it "sends seven closed days in the weekly report" do
      weekly = travel_to(Time.utc(2026, 11, 28, 9, 0)) { schedule!("weekly", hour: 9, weekday: 2) } # Tuesday 1 Dec
      text = travel_to(nine_am_1_dec) { sent(weekly[:id]) }
      expect(text.lines.first).to include("(2026-11-23 to 2026-11-29)")
      expect(text).to include("Orders 2, sales Rs 615")
    end

    it "sends the trade of the whole calendar month in the monthly report, in closed days, and leaves no day between two of them" do
      monthly = travel_to(Time.utc(2026, 11, 28, 9, 0)) { schedule!("monthly", hour: 9, day_of_month: 1) }
      november, text = travel_to(nine_am_1_dec) { [ days_of(monthly[:id]), sent(monthly[:id]) ] }
      december, later = travel_to(nine_am_1_jan) { [ days_of(monthly[:id]), sent(monthly[:id]) ] }
      # The trade of 1 to 30 Nov is filed under 31 Oct to 29 Nov at this branch, and that of December under 30 Nov to 30 Dec.
      expect(november).to eq([ Date.new(2026, 10, 31), Date.new(2026, 11, 29) ])
      expect(december).to eq([ Date.new(2026, 11, 30), Date.new(2026, 12, 30) ])
      expect(december.first).to eq(november.last + 1)
      expect(text.lines.first).to include("(2026-10-31 to 2026-11-29)")
      expect(text).to include("Orders 3, sales Rs 708") # 1 Nov and both of 30 Nov
      expect(text).not_to include("still open")
      expect(later).to include("Orders 1, sales Rs 522") # 1 Dec, which the November report did not count
    end
  end

  it "reports the days before the run's date again once the evening day end has passed" do
    day_end!("18:00")
    travel_to(Time.utc(2026, 11, 30, 9, 0)) { sale!(m[:burger]) }  # 14:00 on 30 Nov: the day of 29 Nov
    travel_to(Time.utc(2026, 11, 30, 15, 0)) { sale!(m[:chai]) }   # 20:00 on 30 Nov: the day of 30 Nov
    travel_to(Time.utc(2026, 12, 1, 9, 0)) { sale!(m[:chai]) }     # 14:00 on 1 Dec: still the day of 30 Nov
    daily = travel_to(Time.utc(2026, 11, 28, 9, 0)) { schedule!("daily", hour: 20) }
    text = travel_to(Time.utc(2026, 12, 1, 15, 0)) { sent(daily[:id]) } # 20:00 on 1 Dec, two hours after the day ended
    expect(text.lines.first).to include("(2026-11-30)")
    expect(text).to include("Orders 2, sales Rs 186")
    expect(text).not_to include("still open")
  end

  it "takes a day end before noon as one in the small hours, and one from noon on as an evening one" do
    s = within(biz) { ReportSchedule.create!(name: "Daily", kind: "daily_summary", cadence: "daily", channel: "email", hour: 9, recipients: [ "owner@example.com" ]) }
    as_of = ->(at) { within(biz) { Reports::Scheduled.as_of_for(ReportSchedule.find(s.id), at) } }
    day_end!("11:59")
    expect(as_of.call(nine_am_1_dec)).to eq(Date.new(2026, 12, 1))  # reports 30 Nov, in its last hours, with the note
    expect(travel_to(nine_am_1_dec) { sent(s.id) }).to include("2026-11-30 is still open until 11:59")
    day_end!("12:00")
    expect(as_of.call(nine_am_1_dec)).to eq(Date.new(2026, 11, 30)) # reports 29 Nov, which closed at noon on 30 Nov
    expect(travel_to(nine_am_1_dec) { sent(s.id) }).not_to include("still open")
  end
end
