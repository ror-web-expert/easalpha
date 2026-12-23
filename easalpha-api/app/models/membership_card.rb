# A card held by one customer. Live until it expires, is suspended or is cancelled; the till applies its type's discount.
class MembershipCard < ApplicationRecord
  include Tenanted
  STATUSES = %w[live suspended cancelled].freeze
  belongs_to :customer
  belongs_to :card_type, class_name: "MembershipCardType"
  validates :number, presence: true, uniqueness: { scope: :business_id }
  validates :status, inclusion: { in: STATUSES }
  scope :live, -> { where(status: "live").where("expires_on IS NULL OR expires_on >= ?", Date.current) }
  scope :expiring_within, ->(days) { where(status: "live").where(expires_on: Date.current..(Date.current + days)) }

  before_validation { self.number = MembershipCard.next_number if number.blank? }

  def expired? = expires_on.present? && expires_on < Date.current
  def usable? = status == "live" && !expired? && card_type.active?
  # The state the admin sees: live, expiring soon (30 days), expired, suspended, cancelled.
  def state
    return status unless status == "live"
    return "expired" if expired?
    expires_on.present? && expires_on <= Date.current + 30 ? "expiring" : "live"
  end

  def self.next_number
    last = MembershipCard.where("number ~ '^MC-[0-9]+$'").order(Arel.sql("length(number) DESC, number DESC")).pick(:number)
    "MC-#{format('%04d', (last ? last.delete_prefix('MC-').to_i : 0) + 1)}"
  end
end
