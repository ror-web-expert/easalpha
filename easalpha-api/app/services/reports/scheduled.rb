module Reports
  # Builds the text of a scheduled report and sends it to each recipient by WhatsApp or email.
  module Scheduled
    module_function

    def branch_for(schedule) = schedule.branch || Branch.active.order(is_main: :desc).first

    # The day a run reports from (its period ends the day before): the date of the run on the branch's own clock, not
    # the server's UTC date, so a run at 03:00 on 1 Dec in Pakistan reports 30 Nov, the day that just ended.
    # 29 Dec 2026 review: this was the branch's business day, which at 12, 1 and 2 am is still the day before (the day
    # ends at 02:01). A 1 am run on 1 Dec then reported 29 Nov, a day late, and the monthly report of that run covered
    # 1 to 29 Nov, so the sales of 30 Nov were in no monthly report. The date of the run is the same day from the day
    # end on, and before it the day the hour was picked for; text_for says when that last day is still open.
    # 29 Dec 2026 check: that holds for a day that ends in the small hours. The Business Hours form also takes an
    # evening end (23:30), and for such a branch the trade of a calendar date is filed under the date before it
    # (Branch#business_day_for), so the day before the run's date has only just begun at 9 am and the daily report read
    # "Orders 0". For an evening day end the run reports from the branch's business day: the days before it have closed.
    def as_of_for(schedule, now = Time.current)
      branch = branch_for(schedule)
      evening_day_end?(branch) ? branch.business_day_for(now) : run_date(branch, now)
    end

    def run_date(branch, now) = now.in_time_zone(branch.time_zone).to_date

    # A day end from noon on is an evening one: the day is named for the date it began on the evening before. One
    # before noon is in the small hours: the day is named for the date it traded on and ends the next morning.
    def evening_day_end?(branch) = branch.day_end_time.utc.hour >= 12

    # The days a run reports: yesterday, the last 7 days or the last month by the date of the run (ReportSchedule#period),
    # moved back by as many days as the day the run reports from is behind that date. That is one day for a run before
    # an evening day end and none otherwise, so the monthly report of 1 Dec at such a branch covers 31 Oct to 29 Nov,
    # the days the trade of 1 to 30 Nov is filed under, and the next one starts on 30 Nov: no day is left between them.
    def period_for(schedule, now = Time.current)
      date = run_date(branch_for(schedule), now)
      behind = (date - as_of_for(schedule, now)).to_i
      schedule.period(date).map { |day| day - behind }
    end

    # The reports of what happened in the period; payables and khata are what is owed at the moment of the run.
    PERIOD_KINDS = %w[daily_summary sales grand items cashiers stock_sheet expenses].freeze

    # as_of is for a caller that names the day itself; a run and the preview leave it out and get period_for.
    def text_for(schedule, as_of: nil, now: Time.current)
      branch = branch_for(schedule)
      from, to = as_of ? schedule.period(as_of) : period_for(schedule, now)
      business = branch.business
      range = from == to ? from.to_s : "#{from} to #{to}"
      lines = [ "#{business.name}, #{branch.name}: #{schedule.name} (#{range})" ]
      case schedule.kind
      when "daily_summary", "sales", "grand"
        o = Reports::Sales.new(branch: branch, from: from, to: to).overview
        # Revenue as the Sales report shows it: what the orders came to (tax, service charge and tips included), less refunds.
        lines << "Orders #{o[:orders]}, sales Rs #{fmt(o[:revenue_minor])} (incl. tax, service and tips, after refunds), discounts Rs #{fmt(o[:discount_minor])}, tax Rs #{fmt(o[:tax_minor])}"
        lines << "Average order Rs #{fmt(o[:average_order_minor])}" if o[:average_order_minor]
        if schedule.kind == "grand"
          o.each { |k, v| lines << "#{k.to_s.tr('_', ' ')}: #{v.is_a?(Hash) ? v.map { |a, b| "#{a} #{b.is_a?(Integer) ? fmt(b) : b}" }.join(', ') : v}" if k.to_s.start_with?("by_") }
        end
      when "items"
        Reports::Sales.new(branch: branch, from: from, to: to).items(limit: 15).each_with_index { |r, i| lines << "#{i + 1}. #{r[:name]} x #{r[:quantity]} Rs #{fmt(r[:revenue_minor])}" }
      when "cashiers"
        Reports::Sales.new(branch: branch, from: from, to: to).cashiers.each { |r| lines << "#{r[:name] || r[:cashier] || 'Cashier'}: #{r[:orders]} orders Rs #{fmt(r[:revenue_minor] || r[:total_minor] || 0)}" }
      when "stock_sheet"
        sheet = Reports::Stock.daily_sheet(section: StockSection.default_for(branch), day: to)
        sheet[:rows].first(30).each { |r| lines << "#{r[:item][:name]}: open #{r[:opening]} in #{r[:in]} out #{r[:out]} waste #{r[:waste]} sale #{r[:sale]} close #{r[:closing]} #{r[:item][:base_unit][:code]}" }
        lines << "Closing value Rs #{fmt(sheet[:closing_value_minor])}"
      when "expenses"
        e = Reports::Expenses.summary(branch: branch, from: from, to: to)
        lines << "Expenses Rs #{fmt(e[:total_minor])} in #{e[:count]} entries; overheads Rs #{fmt(e[:overheads_minor])}"
        e[:by_category].first(10).each { |r| lines << "#{r[:category]}: Rs #{fmt(r[:amount_minor])}" }
      when "payables"
        s = Suppliers::Ledger.summary
        lines << "Payables Rs #{fmt(s[:payables_minor])} across #{s[:suppliers_with_due]} suppliers; open POs #{s[:open_purchase_orders]} worth Rs #{fmt(s[:open_purchase_orders_minor])}"
        Suppliers::Ledger.aging_report[:rows].first(10).each { |r| lines << "#{r[:supplier][:name]}: Rs #{fmt(r[:aging]['total'])} (over 90 days Rs #{fmt(r[:aging]['over_90'])})" }
      when "khata"
        s = Customers::Ledger.summary
        lines << "Khata outstanding Rs #{fmt(s[:total_outstanding_minor])} from #{s[:customers_with_due]} customers"
        Customers::Ledger.aging_report[:rows].first(10).each { |r| lines << "#{r[:customer][:name]} (##{r[:customer][:khata_no]}): Rs #{fmt(r[:aging]['total'])}" }
      end
      lines << still_open_note(branch, to, now) if schedule.kind.in?(PERIOD_KINDS) && branch.business_day_for(now) == to
      lines.join("\n")
    end

    # A run between midnight and the day end reports a last day that is still trading: the report says so, with the
    # time it was made, so nobody takes that day's figures for the closed day's.
    def still_open_note(branch, day, now)
      "Note: #{day} is still open until #{branch.day_end_time.utc.strftime('%H:%M')}. This report counts it up to #{now.in_time_zone(branch.time_zone).strftime('%H:%M')}."
    end

    # Whole rupees with thousands commas; a negative amount (a day of more refunds than sales) keeps its minus sign.
    def fmt(minor)
      rupees = ((minor || 0) / 100.0).round
      digits = rupees.abs.to_s.reverse.scan(/\d{1,3}/).join(",").reverse
      rupees.negative? ? "-#{digits}" : digits
    end

    def deliver!(schedule, as_of: nil)
      text = text_for(schedule, as_of: as_of)
      as_of ||= as_of_for(schedule)
      sent = []
      schedule.recipients.each do |to|
        if to.include?("@")
          next unless schedule.channel.in?(%w[email both])
          ReportMailer.scheduled(to: to, subject: "#{schedule.name} #{as_of}", body: text).deliver_later
          sent << to
        else
          next unless schedule.channel.in?(%w[whatsapp both])
          Whatsapp::Sender.deliver(phone: User.normalize_phone(to), template: "scheduled_report", variables: { name: schedule.name, text: text }, counted: true)
          sent << to
        end
      end
      Notification.create!(kind: "scheduled_report", title: "#{schedule.name} sent to #{sent.size} recipient#{'s' unless sent.size == 1}", body: text.lines.first(3).join, link: "/reports")
      { text: text, sent_to: sent }
    end
  end
end
