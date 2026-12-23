class DiscountApplied < ApplicationRecord
  include Tenanted
  self.table_name = "discounts_applied"
  KINDS = %w[percent fixed promotion loyalty voucher regular membership].freeze # SPEC: vouchers, regular (recency) discounts, membership cards
  belongs_to :order
  validates :kind, inclusion: { in: KINDS }
  validates :value, numericality: { greater_than: 0 }
end
