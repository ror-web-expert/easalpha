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

  # Stored links that were written for a page the admin panel does not have, and the page that shows the thing.
  # An order waiting to be accepted opens on its own page and a call from a table on Online & QR orders; any other order opens in its
  # panel on Orders Management.
  ADMIN_PAGES = {
    %r{\A/settings/support\z} => "/admin/support",
    %r{\A/settings/billing\z} => "/admin/settings/plan",
    %r{\A/tables/[^/?]+\z} => "/admin/orders/qr",
    %r{\A/riders/([^/?]+)\z} => '/admin/riders/manage/\1',
    %r{\A/money/shifts/([^/?]+)\z} => '/admin/finance/shifts/\1',
    %r{\A/orders/([^/?]+)\z} => '/admin/orders?order=\1'
  }.freeze
  WAITING_ORDER_KINDS = %w[qr_order online_order].freeze

  # Where the notification opens in the admin panel: what the feed and the browser push carry. 29 Dec 2026 review: the
  # stored link went out with /admin in front, and for support requests, billing notices, orders, table calls, rider
  # shortfalls and shift differences that is no page, so the title on Settings, Notifications and the push opened
  # "not found". The stored link is left as its source wrote it (the stock alerts find their earlier rows and their
  # item by it), so rows stored before this open the right page as well. Nil when there is no link.
  def admin_path
    path = link.to_s
    return nil if path.blank?
    return path if path.start_with?("/admin")
    return "/admin/orders/qr?order=#{waiting_order_id}" if waiting_order_id
    pattern, page = ADMIN_PAGES.find { |known, _| path.match?(known) }
    pattern ? path.sub(pattern, page) : "/admin#{path}"
  end

  # The order a guest's alert is about: the alert opens that order's own page (31 Dec 2026), not the whole queue.
  def waiting_order_id = WAITING_ORDER_KINDS.include?(kind) ? link.to_s[%r{\A/orders/([^/?]+)\z}, 1] : nil

  # The same page on a till, whose login does not open the admin panel.
  def till_path = waiting_order_id && "/pos/qr?order=#{waiting_order_id}"

  after_create_commit { Push::Notifier.from_notification(self) } # browser push to the people who should see it
end
