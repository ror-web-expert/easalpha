module Payroll
  # SPEC attendance rules engine. A master switch decides whether rules apply at all; with it off every scan is Present.
  # Thresholds (late, half day, absent after N minutes from shift start) are judged on the first scan and the status is
  # decided at check-in only. Overtime counts only on a real clock-out; a missing punch is flagged, never guessed.
  # Weekly offs, holidays and approved leave are never absent. Allowances, penalties and the fine cap are priced by
  # charges(), which the payroll run snapshots. Rule changes never rewrite saved rows.
  module Attendance
    module_function

    # Statuses only a scan or a manager writes; fill_absences! never does.
    WORKED = %w[present late half_day].freeze

    # How long after the shift's end, or the business day's end when that is later, a scan is still yesterday's
    # check-out (leaving_late?).
    LATE_CHECK_OUT = 4.hours

    def branch_for(employee, branch = nil) = branch || employee.branch || Branch.first

    # Shift start for the day: the employee's rule, else the business hours from Store settings (SPEC fallback).
    def shift_start_for(rule, branch, local)
      if rule.persisted? && rule.shift_start
        local.change(hour: rule.shift_start.hour, min: rule.shift_start.min)
      else
        local.change(hour: branch.business_day_start.hour, min: branch.business_day_start.min)
      end
    end

    # When the shift of a business day starts: the start time on that date, or on the next date when that time comes
    # before the business day itself begins. A business day begins where the one before it ends (02:01 by default),
    # so a shift from 00:00 to 08:00 on the 11th is the shift of the 10th.
    def shift_start_on(rule, branch, day)
      begins = branch.business_day_end_at(day - 1) # on the calendar date `day`, in the branch's zone
      start = shift_start_for(rule, branch, begins)
      start < begins ? start + 1.day : start
    end

    # Status from the minutes after shift start on the first scan.
    def status_for(rule, minutes_late)
      return "present" unless rule.rules_enabled
      return "absent" if rule.absent_after_minutes && minutes_late >= rule.absent_after_minutes
      return "half_day" if rule.half_day_after_minutes && minutes_late >= rule.half_day_after_minutes
      # A blank "Late after" skips the late rule, as the form says. Until 29 Dec 2026 a hidden 15 minutes
      # (grace_minutes) stood in for it; saved rules were given that figure by a migration, so the form shows it.
      threshold = rule.late_after_minutes
      return "late" if threshold && minutes_late > threshold
      "present"
    end

    def check_in!(employee, at: Time.current, source: "manual", by: nil, branch: nil, selfie_key: nil, device: nil)
      rule = employee.rule
      b = branch_for(employee, branch)
      local = at.in_time_zone(b.time_zone)
      day = b.business_day_for(at)
      start = shift_start_for(rule, b, local)
      # A shift that starts after midnight but before the business day ends (00:00, the day ending at 02:01) is this
      # business day's shift on the next date. Someone arriving for it before midnight was measured from the start
      # of the night before and read most of a day late (29 Dec 2026 review); the nearer of the two starts counts.
      own = shift_start_on(rule, b, day)
      start = own if own > start && own - local < local - start
      minutes_late = [ ((local - start) / 60).floor, 0 ].max
      status = status_for(rule, minutes_late)
      late = status == "present" ? 0 : minutes_late
      # The row records the day's own fine for the screens; payroll re-prices the month so allowances and the cap apply once.
      fine = rule.rules_enabled && rule.penalty_for(status).in?(%w[fine_only both]) ? rule.fine_for(status) : 0
      a = ::Attendance.find_or_initialize_by(employee_id: employee.id, business_day: day)
      raise Api::Errors::Conflict.new("attendance.checked_in", "#{employee.name} already checked in today") if a.persisted? && a.checked_in_at
      a.assign_attributes(branch_id: b.id, checked_in_at: at, source: source, late_minutes: late, fine_minor: fine, status: status, marked_by_membership_id: by&.id, selfie_key: selfie_key,
                          lost_day: false, missing_punch: false, auto_closed: false)
      a.save!
      log!(employee, a, "check_in", at: at, device: device, note: status)
      a
    end

    # attendance: a row to check out that is no longer open, which is yesterday's when the job closed it as a missing
    # punch minutes before the employee left (scan!).
    def check_out!(employee, at: Time.current, by: nil, device: nil, manual: false, attendance: nil)
      a = attendance || ::Attendance.where(employee_id: employee.id).where.not(checked_in_at: nil).where(checked_out_at: nil).order(business_day: :desc).first
      raise Api::Errors::Conflict.new("attendance.not_in", "#{employee.name} is not checked in") unless a
      rule = employee.rule
      b = branch_for(employee, a.branch)
      overtime = 0
      if rule.overtime_enabled
        shift_end = a.checked_in_at.in_time_zone(b.time_zone).change(hour: rule.shift_end.hour, min: rule.shift_end.min)
        shift_end += 1.day if shift_end < a.checked_in_at
        overtime = [ ((at - shift_end) / 60).floor, 0 ].max
      end
      a.update!(checked_out_at: at, worked_minutes: ((at - a.checked_in_at) / 60).floor, overtime_minutes: overtime, missing_punch: false, auto_closed: false, marked_by_membership_id: by&.id || a.marked_by_membership_id)
      log!(employee, a, manual ? "manual_out" : "check_out", at: at, device: device)
      a
    end

    # SPEC kiosk intake: one tap checks in or out. A second tap inside the checkout gap shows "Already Marked".
    def scan!(fingerprint_id: nil, employee: nil, at: Time.current, branch: nil, device: nil, source: "fingerprint")
      employee ||= Employee.active.find_by(fingerprint_id: fingerprint_id.to_s, fingerprint_revoked_at: nil)
      unless employee
        AttendanceScan.create!(branch_id: branch&.id, device_id: device&.id, fingerprint_id: fingerprint_id, scanned_at: at, result: "unknown", note: "no enrolled employee")
        raise Api::Errors::NotFound.new("attendance.unknown_fingerprint", "No enrolled employee matches that fingerprint")
      end
      open = ::Attendance.where(employee_id: employee.id).where.not(checked_in_at: nil).where(checked_out_at: nil).order(business_day: :desc).first
      b = branch_for(employee, branch)
      day = b.business_day_for(at)
      rule = employee.rule
      if open && open.business_day < day && !leaving_late?(rule, b, open, at, day)
        # An earlier day's record never got its check-out: close it at the end of that business day as a missing punch.
        close_missing!(open, b, device: device)
        open = nil
      end
      if open
        gap = rule.checkout_gap_minutes
        if at < open.checked_in_at + gap.minutes
          log!(employee, open, "already_marked", at: at, device: device, note: "inside the #{gap} minute checkout gap")
          return { result: "already_marked", attendance: open, employee: employee }
        end
        { result: "check_out", attendance: check_out!(employee, at: at, device: device), employee: employee }
      else
        if (done = ::Attendance.find_by(employee_id: employee.id, business_day: day)) && done.checked_out_at
          log!(employee, done, "already_marked", at: at, device: device, note: "already checked out today")
          return { result: "already_marked", attendance: done, employee: employee }
        end
        # Still yesterday's shift, and yesterday's record is closed. When the 30-minute job closed it as a missing
        # punch before the employee left, this scan is the check-out it was missing. When it holds a real check-out,
        # this is a second tap, which must not start the new day.
        if (last = ::Attendance.find_by(employee_id: employee.id, business_day: day - 1)) && last.checked_out_at && leaving_late?(rule, b, last, at, day)
          if last.auto_closed && last.missing_punch
            return { result: "check_out", attendance: check_out!(employee, at: at, device: device, attendance: last), employee: employee }
          end
          log!(employee, last, "already_marked", at: at, device: device, note: "already checked out")
          return { result: "already_marked", attendance: last, employee: employee }
        end
        { result: "check_in", attendance: check_in!(employee, at: at, source: source, branch: b, device: device), employee: employee }
      end
    end

    # Whether a scan made after the business day ended (02:01 by default) still belongs to yesterday's shift: someone
    # leaving late, not arriving for the new day. It does when the record is yesterday's and the scan comes before
    # today's shift starts and is no further from the end of yesterday's shift than from that start. 29 Dec 2026
    # review: such a scan closed yesterday as a missing punch, lost its overtime and became today's check-in, so the
    # real arrival answered check_out and the day could not be late.
    # Two corrections from the second review of that day. The shifts are placed by business day (shift_start_on): a
    # shift from 00:00 to 08:00 was looked for on the wrong date and its check-out was still lost. And the scan must
    # come within LATE_CHECK_OUT of the shift's end (or the day's end when that is later): someone who forgot to
    # check out and came in at 08:00 for a 16:00 shift was nearer to yesterday's 01:00 end than to that start, so the
    # arrival checked yesterday out with seven hours of overtime.
    def leaving_late?(rule, branch, row, at, day)
      return false unless row.business_day == day - 1 && row.checked_in_at && at > row.checked_in_at
      next_start = shift_start_on(rule, branch, day)
      ended = shift_end_for(rule, branch, row.business_day)
      return false if at > [ ended, branch.business_day_end_at(row.business_day) ].max + LATE_CHECK_OUT
      at < next_start && at - ended <= next_start - at
    end

    # When the shift of a business day ends: the first time the rule's end comes after that day's shift start (the
    # next date for a shift that runs past midnight); without saved rules the end of the business day (the business
    # hours are the shift, as for the shift start). Taken from the day, not from the check-in: someone who first
    # scanned after the shift's end would otherwise have a shift that ends tomorrow evening.
    def shift_end_for(rule, branch, day)
      return branch.business_day_end_at(day) unless rule.persisted? && rule.shift_end
      start = shift_start_on(rule, branch, day)
      ends = start.change(hour: rule.shift_end.hour, min: rule.shift_end.min)
      ends <= start ? ends + 1.day : ends
    end

    # Closes a record nobody checked out at the end of its own business day, as a missing punch.
    def close_missing!(row, branch, device: nil)
      end_at = branch.business_day_end_at(row.business_day)
      row.update!(checked_out_at: end_at, worked_minutes: [ ((end_at - row.checked_in_at) / 60).floor, 0 ].max, overtime_minutes: 0, missing_punch: true, auto_closed: true)
      log!(row.employee, row, "auto_close", at: end_at, device: device, note: "no check-out; closed at the end of the business day")
    end

    def log!(employee, attendance, result, at:, device: nil, note: nil)
      AttendanceScan.create!(branch_id: attendance&.branch_id || employee.branch_id, employee_id: employee.id, attendance_id: attendance&.id, device_id: device&.id, fingerprint_id: employee.fingerprint_id,
                             scanned_at: at, result: result, note: note)
    end

    def mark!(employee, day:, status:, by:, note: nil)
      a = ::Attendance.find_or_initialize_by(employee_id: employee.id, business_day: day)
      a.assign_attributes(status: status, note: note, marked_by_membership_id: by&.id, source: "manual", branch_id: employee.branch_id)
      a.save!
      a
    end

    # SPEC: anyone who never checks out is auto-closed at the end of the business day, flagged as a missing punch,
    # earning no overtime. Each record closes at the end of its own day: one left open for several days (the job
    # worker was down) was closed at the end of yesterday and showed days of worked time (29 Dec 2026 review).
    def auto_close!(branch:, day:)
      count = 0
      ::Attendance.where(branch_id: branch.id, business_day: ..day).where.not(checked_in_at: nil).where(checked_out_at: nil).includes(:employee).find_each do |a|
        close_missing!(a, branch)
        count += 1
      end
      count
    end

    # Fills the days without a record: weekly offs, holidays and approved leave by name, the rest absent when the
    # rule says a no-scan day counts as absent. 29 Dec 2026 review, three rules it did not keep:
    # - only a day that has ended is filled (the run counted today absent before the shift had started);
    # - nobody is absent who keeps no attendance (kept?), as Pay Wages already held;
    # - an absence this method wrote itself is read again, so leave approved or a holiday added afterwards replaces
    #   it. A day a scan or a manager recorded is never touched, and a changed rule still rewrites nothing.
    # Returns how many days it filled.
    def fill_absences!(from:, to:)
      count = 0
      Employee.active.find_each do |e|
        last = [ to, branch_for(e).business_day_for(Time.current) - 1 ].min
        next if last < from
        cal = calendar(e, from: from, to: last)
        kept = kept?(e, from: from, to: last)
        rows = ::Attendance.where(employee_id: e.id, business_day: from..last).index_by(&:business_day)
        (from..last).each do |d|
          next unless e.active_on?(d)
          status = status_without_row(d, **cal)
          if (row = rows[d])
            row.update!(status: status) if filled_absent?(row) && status.in?(%w[holiday leave])
            next
          end
          next if status.nil? || (status == "absent" && !kept)
          ::Attendance.create!(employee: e, branch_id: e.branch_id, business_day: d, status: status, source: "manual")
          count += 1
        end
      end
      count
    end

    # An absence fill_absences! wrote: no scan and nobody's mark.
    def filled_absent?(row) = row.status == "absent" && row.checked_in_at.nil? && row.marked_by_membership_id.nil?

    # What a day with no attendance row counts as, the one rule for fill_absences! and daily and weekly wages: a
    # holiday, approved leave or weekly off by name, otherwise absent, or nil when the rules say a no-scan day is not absent.
    def status_without_row(day, rule:, holidays:, leaves:)
      return "holiday" if holidays.include?(day)
      return "leave" if leaves.any? { |l| l.covers?(day) }
      return "weekly_off" if rule.weekly_off?(day)
      return nil if rule.rules_enabled && !rule.no_scan_counts_absent
      "absent"
    end

    # The rule, holidays and approved leave that status_without_row needs for one employee and period.
    def calendar(employee, from:, to:)
      { rule: employee.rule,
        holidays: Holiday.where("branch_id IS NULL OR branch_id = ?", employee.branch_id).where(on_date: from..to).pluck(:on_date).to_set,
        leaves: LeaveRequest.where(employee_id: employee.id, status: "approved").where("from_date <= ? AND to_date >= ?", to, from).to_a }
    end

    # Holidays saved as Unpaid that cost this employee a day's pay: on a day they work (the weekly off is paid as
    # ever) while they are employed. A day that also has a paid holiday for them keeps its pay.
    def unpaid_holidays(employee, from:, to:, rule: employee.rule)
      mine = Holiday.where("branch_id IS NULL OR branch_id = ?", employee.branch_id).where(on_date: from..to).pluck(:on_date, :paid).group_by(&:first)
      mine.select { |d, on_day| on_day.none?(&:last) && rule.working_day?(d) && employee.active_on?(d) }.keys.to_set
    end

    # Whether an employee keeps attendance: a day scanned or marked by hand in the period or the 30 days before it;
    # or, in a business where somebody has such a day, enrolled on the reader or ever scanned or marked up to the
    # period's end. Rows fill_absences! wrote on its own do not count, so a payroll run never makes someone who does
    # not scan look absent. Enrolment alone is not attendance: the canteen enrols a worker's finger for meals, and
    # where nobody at all scans or is marked, nobody keeps attendance (29 Dec 2026 review). Having been marked once
    # does count while the business goes on marking: read from the last 30 days alone, an employee marked by hand
    # who stopped coming, and whose Left on nobody set, was absent for one month and paid in full from the next.
    def kept?(employee, from:, to:)
      taken = ::Attendance.where("checked_in_at IS NOT NULL OR marked_by_membership_id IS NOT NULL OR status IN (?)", WORKED)
      lately = taken.where(business_day: (from - 30)..to)
      return true if lately.where(employee_id: employee.id).exists?
      (employee.fingerprint_enrolled || taken.where(employee_id: employee.id, business_day: ..to).exists?) && lately.exists?
    end

    # The month as payroll prices it. For someone who keeps no attendance (kept?) nothing is charged and no day is
    # absent, whatever rows an earlier run filled in. unpaid_days is what unpaid leave and unpaid holidays take
    # beyond the lost days: an unpaid leave day a manager also marked absent is one day's pay, not two.
    def month_summary(employee, month)
      from, to = month.beginning_of_month, month.end_of_month
      rows = ::Attendance.where(employee_id: employee.id, business_day: from..to)
      kept = kept?(employee, from: from, to: to)
      status_on = rows.pluck(:business_day, :status).to_h
      unpaid_leave = LeaveRequest.where(employee_id: employee.id, status: "approved", kind: "unpaid").flat_map { |l| ([ l.from_date, from ].max..[ l.to_date, to ].min).to_a }.uniq
      # An unpaid holiday is a day off without pay unless the employee worked it, took it as unpaid leave (counted
      # there) or was recorded absent (priced by the absence rule).
      unpaid_holiday = unpaid_holidays(employee, from: from, to: to).count { |d| status_on.fetch(d, "holiday") == "holiday" && unpaid_leave.exclude?(d) }
      c = charges(employee, month, rows: kept ? rows : rows.none)
      absent = kept ? status_on.count { |_, s| s == "absent" } : 0
      twice = kept ? [ unpaid_leave.count { |d| status_on[d] == "absent" }, c[:detail]["absent"][:lost_days].to_i ].min : 0
      { present: rows.where(status: %w[present late half_day]).count, late: rows.where(status: "late").count, half_days: rows.where(status: "half_day").count, absent: absent,
        leave: rows.where(status: "leave").count, unpaid_leave: unpaid_leave.size, holiday: rows.where(status: "holiday").count, unpaid_holiday: unpaid_holiday, weekly_off: rows.where(status: "weekly_off").count,
        late_minutes: rows.sum(:late_minutes), late_days: rows.where("late_minutes > 0").count, overtime_minutes: rows.sum(:overtime_minutes), missing_punches: rows.where(missing_punch: true).count,
        fines_minor: c[:fines_minor], lost_days: c[:lost_days], unpaid_days: unpaid_leave.size + unpaid_holiday - twice, attendance_kept: kept, worked_minutes: rows.sum(:worked_minutes), charges: c }
    end

    # Payroll Settings keep "Require fingerprint to close shift" on the business's Defaults rule, and the Employee
    # Rules form never sends it, so a cashier with their own rules row was let through (29 Dec 2026 review). The
    # business-wide switch covers everyone; a row of the employee's own that asks for it (set through the API) still does.
    def fingerprint_to_close_shift?(employee)
      AttendanceRule.where(employee_id: [ nil, employee.id ], require_fingerprint_to_close_shift: true).exists?
    end

    # SPEC allowances, penalties and the fine cap. Free allowances forgive the first N of each status; a penalty is
    # Fine only, Lose the day's pay, Both or Not charged; the cap limits fines only, never lost days.
    def charges(employee, month, rows: nil)
      rule = employee.rule
      from, to = month.beginning_of_month, month.end_of_month
      rows ||= ::Attendance.where(employee_id: employee.id, business_day: from..to)
      fines = 0
      lost = 0.to_d
      detail = {}
      ::Attendance::CHARGEABLE.each do |status|
        n = rows.where(status: status).count
        charged = [ n - rule.free_for(status), 0 ].max
        penalty = rule.rules_enabled ? rule.penalty_for(status) : "none"
        penalty = "lose_day" if status == "absent" && !rule.rules_enabled # an absence is always a lost day
        fine = penalty.in?(%w[fine_only both]) ? rule.fine_for(status) * charged : 0
        day_value = status == "half_day" ? 0.5 : 1
        lost_here = penalty.in?(%w[lose_day both]) ? charged * day_value : 0
        fines += fine
        lost += lost_here
        detail[status] = { count: n, free: rule.free_for(status), charged: charged, penalty: penalty, fine_minor: fine, lost_days: lost_here.to_f }
      end
      capped = rule.fine_cap_minor && fines > rule.fine_cap_minor ? rule.fine_cap_minor : fines
      { fines_minor: capped, fines_before_cap_minor: fines, fine_cap_minor: rule.fine_cap_minor, lost_days: lost.to_f, detail: detail, rules_enabled: rule.rules_enabled }
    end
  end
end
