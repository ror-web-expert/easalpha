class Notification < ApplicationRecord
  include Tenanted

  # The alerts that carry the business's money: the day's sales, a scheduled report's lines, a shift's cash over or
  # short, a big void, a rider's shortfall and an offline sale kept below the menu price.
  MONEY_KINDS = %w[daily_summary scheduled_report cash_short big_void rider_short offline_price_lower].freeze

  scope :unread, -> { where(read_at: nil) }

  # What a member reads in the feed, the bell and the unread count: their own rows and the business-wide ones.
  # 29 Dec 2026 review: every business-wide row was shown to every signed-in member, so a kitchen or rider session,
  # refused the sales reports, read the day's net sales in the daily summary. The money alerts are for the members who
  # are also sent them as a push (Push::Notifier::MANAGER_CODES); stock and order alerts stay for everyone.
  def self.visible_to(membership)
    rows = where(user_id: [ nil, membership.user_id ])
    return rows if Push::Notifier::MANAGER_CODES.any? { |code| membership.can?(code) }
    rows.where.not(kind: MONEY_KINDS).or(rows.where(user_id: membership.user_id))
  end

  after_create_commit { Push::Notifier.from_notification(self) } # browser push to the people who should see it
end
