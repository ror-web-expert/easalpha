# A report sent on a schedule by WhatsApp or email: daily summary, sales, items, cashiers, grand, stock sheet, expenses, payables, khata.
class ReportSchedule < ApplicationRecord
  include Tenanted
  KINDS = %w[daily_summary sales items cashiers grand stock_sheet expenses payables khata].freeze
  CADENCES = %w[daily weekly monthly].freeze
  CHANNELS = %w[whatsapp email both].freeze
  belongs_to :branch, optional: true
  validates :name, presence: true
  validates :kind, inclusion: { in: KINDS }
  validates :cadence, inclusion: { in: CADENCES }
  validates :channel, inclusion: { in: CHANNELS }
  validates :hour, inclusion: { in: 0..23 }
  validates :weekday, inclusion: { in: 0..6 }
  validates :day_of_month, inclusion: { in: 1..28 }
  validate { errors.add(:recipients, "add at least one phone or email") if recipients.blank? }
  before_save { self.next_run_at ||= compute_next_run(Time.current) }
  scope :due, -> { where(active: true).where("next_run_at <= ?", Time.current) }

  # The hour is read on the branch's clock (the main branch for a schedule of all branches): the form says "Branch time
  # zone" and the days the report covers are that branch's (Reports::Scheduled.as_of_for). 29 Dec 2026 review: it was
  # read on the business's clock, so a branch in another zone got its report at another hour than the one picked.
  def run_zone
    at = branch || (business ? business.branches.active.order(is_main: :desc).first : nil)
    at&.time_zone.presence || business&.time_zone.presence || "Asia/Karachi"
  end

  def compute_next_run(from)
    now = from.in_time_zone(run_zone)
    candidate = now.change(hour: hour, min: 0, sec: 0)
    case cadence
    when "daily"
      candidate += 1.day if candidate <= now
    when "weekly"
      candidate += 1.day until candidate.wday == weekday && candidate > now
    when "monthly"
      candidate = candidate.change(day: day_of_month)
      candidate = (candidate + 1.month).change(day: day_of_month) if candidate <= now
    end
    candidate.utc
  end

  def mark_run!(error: nil)
    update_columns(last_run_at: Time.current, last_error: error, next_run_at: compute_next_run(Time.current))
  end

  # The period the report covers at run time: yesterday, last 7 days, or last month. as_of is the date of the run on
  # the branch's own clock, not the server's UTC date. A run asks through Reports::Scheduled.period_for, which moves
  # these days back by one for a run before an evening day end.
  def period(as_of)
    case cadence
    when "weekly" then [ as_of - 7, as_of - 1 ]
    when "monthly" then [ (as_of - 1).beginning_of_month, as_of - 1 ]
    else [ as_of - 1, as_of - 1 ]
    end
  end
end
