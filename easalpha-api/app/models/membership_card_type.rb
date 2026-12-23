# ARFAPOS Membership cards: a card type (Gold, Platinum, Student) with an automatic discount at the till.
class MembershipCardType < ApplicationRecord
  include Tenanted
  has_many :cards, class_name: "MembershipCard", foreign_key: :card_type_id
  validates :name, presence: true
  validates :kind, inclusion: { in: %w[percent fixed] }
  validates :value, numericality: { greater_than: 0 }
  scope :active, -> { where(active: true, archived_at: nil) }

  # The discount the card gives on an order base (after product discounts), capped by max_discount_minor.
  def discount_for(amount_minor)
    return 0 if amount_minor <= 0 || amount_minor < min_order_minor
    raw = kind == "percent" ? (amount_minor * value / 100).round : (value * 100).to_i
    [ raw, amount_minor, max_discount_minor || raw ].min
  end
end
