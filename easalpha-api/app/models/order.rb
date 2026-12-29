class Order < ApplicationRecord
  include Tenanted
  ORDER_TYPES = %w[dine_in takeaway delivery walk_in].freeze
  SOURCES = %w[till qr online app phone foodpanda kiosk].freeze
  STATUSES = %w[draft held placed preparing ready served dispatched paid closed voided refunded].freeze
  OPEN_STATUSES = %w[draft held placed preparing ready served dispatched].freeze
  KITCHEN_STATUSES = %w[placed preparing ready].freeze
  AFTER_KITCHEN_STATUSES = %w[served dispatched paid closed].freeze

  belongs_to :branch
  belongs_to :device, optional: true
  belongs_to :dining_table, class_name: "DiningTable", foreign_key: :table_id, optional: true
  belongs_to :customer, optional: true
  belongs_to :shift, optional: true
  belongs_to :address, class_name: "CustomerAddress", optional: true
  # The waiter (SPEC Order Taker) the till picked for this order; taken_by_membership_id stays who punched it.
  belongs_to :waiter, class_name: "Membership", foreign_key: :waiter_membership_id, optional: true
  belongs_to :taken_by, class_name: "Membership", foreign_key: :taken_by_membership_id, optional: true
  has_many :items, -> { order(:sort_order, :created_at) }, class_name: "OrderItem", dependent: :destroy
  has_many :status_events, -> { order(:occurred_at) }, class_name: "OrderStatusEvent", dependent: :destroy
  has_many :story_events, -> { order(:occurred_at) }, class_name: "OrderEvent", dependent: :destroy
  # In the order they were applied: a fixed and a percent discount price differently the other way round.
  has_many :discounts, -> { order(:created_at, :id) }, class_name: "DiscountApplied", dependent: :destroy
  has_many :voids, dependent: :destroy
  has_many :kitchen_tickets, dependent: :destroy
  has_many :payments, dependent: :destroy
  has_many :refunds, dependent: :destroy

  before_create { self.id ||= SecureRandom.uuid }
  validates :order_type, inclusion: { in: ORDER_TYPES }
  validates :source, inclusion: { in: SOURCES }
  validates :status, inclusion: { in: STATUSES }
  validates :staff_meal_reason, presence: true, if: :is_staff_meal

  scope :open, -> { where(status: OPEN_STATUSES) }
  scope :on_day, ->(day) { where(business_day: day) }
  # Orders the kitchen is working on, and any order further on with lines it has not finished: paid at once (a
  # takeaway), served or reopened with a line added. Paying is not cooking, so they stay until those are bumped (QA F2).
  scope :in_kitchen, -> { where(status: KITCHEN_STATUSES).or(where(status: AFTER_KITCHEN_STATUSES, id: OrderItem.where(status: %w[sent preparing]).select(:order_id))) }
  # Pre-orders stay off the kitchen screen until two hours before they are due.
  scope :due_in_kitchen, -> { where("scheduled_for IS NULL OR scheduled_for <= ?", 2.hours.from_now) }
  scope :preorders, -> { where.not(scheduled_for: nil) }

  def open? = OPEN_STATUSES.include?(status)
  def sent? = placed_at.present?
  def preorder? = scheduled_for.present?
  def paid? = payment_status == "paid"
  # Dispatched is a delivery's "served": the food has left, the bill is still settled at the till, and the till saves
  # the order before it pays (Orders::Builder#update!), so a dispatched order takes a save like a served one does.
  def editable? = status.in?(%w[draft held placed preparing ready served dispatched])
  def active_items = items.reject { |i| i.status == "cancelled" }
  # A refunded or voided order owes nothing: its reprint never reads BALANCE DUE (QA T8).
  def due_minor = status.in?(%w[voided refunded]) ? 0 : [ total_minor - paid_minor, 0 ].max
  def label = serial ? "##{serial}" : (till_serial || "draft")

  # The order's number with its day, so #6 of one day is told from #6 of another (owner's request, 30 Dec 2026): the
  # business day as day, month and year, then the day's serial: 281226-6. A business with more than one branch puts
  # the branch code first: MAIN-281226-6. Branch first, so a number never reads like one of the receipt numbers
  # printed until this date (year first: 261228-MAIN-6). The day is the business day: an order at 1 am belongs to the
  # day that is still open. Nothing before the order is placed (no serial yet).
  def day_number
    return nil unless serial && business_day
    core = "#{business_day.strftime('%d%m%y')}-#{serial}"
    codes = Order.branch_codes(business_id)
    codes.size > 1 ? "#{codes[branch_id] || branch.code}-#{core}" : core
  end

  # What the screens show and the receipt prints: the number the order was given when it was paid, else the one it
  # would get now. A paid order keeps its number whatever happens to the business's branches afterwards.
  def display_number = receipt_number.presence || day_number

  # The business's branch codes by branch id, asked once per request: a list of two hundred orders must not read the
  # branches two hundred times.
  def self.branch_codes(business_id)
    memo = (Current.branch_codes ||= {})
    memo.fetch(business_id) { memo[business_id] = Branch.unscoped.where(business_id: business_id).pluck(:id, :code).to_h }
  end

  # A number typed or scanned, read back into its day and serial: [date, serial, branch code or nil]. nil when the
  # text is not a day number. The old receipt number (year first, branch in the middle) is not one: it is found by
  # its text.
  def self.parse_day_number(text)
    m = text.to_s.strip.match(/\A(?:(?<code>.+)-)?(?<d>\d{2})(?<m>\d{2})(?<y>\d{2})-(?<serial>\d+)\z/)
    return nil unless m
    [ Date.new(2000 + m[:y].to_i, m[:m].to_i, m[:d].to_i), m[:serial].to_i, m[:code] ]
  rescue Date::Error
    nil
  end
  # Who the sale is credited to in the Order Takers report and the order-taker commission (docs/FLOWS.md,
  # D3): the waiter picked on the till when there is one, else whoever punched the order.
  def order_taker_membership_id = waiter_membership_id || taken_by_membership_id
  def waiter_name = waiter&.user&.name
  # Who punched the order, named: the Orders screen's Cashier field for an order another till or an earlier day took
  # (it showed a dash for every order the till had not placed itself, seen 22 Dec 2026).
  def cashier_name = taken_by&.user&.name
  def completed? = status.in?(%w[paid closed])
  def reopened? = reopened_at.present?
  # True when the order was reopened after its last payment, so it must go through the payment screen again (SPEC).
  def reopened_since_payment?
    return false unless reopened_at
    last = payments.where(status: "captured").maximum(:created_at)
    last.nil? || reopened_at > last
  end
  def spec_status = Orders::SpecStatus.of(self)
  def spec_payment_status = Orders::SpecStatus.payment_of(self)
end
