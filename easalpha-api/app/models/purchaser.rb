# ARFAPOS Purchasers: the people who do the buying, named on each purchase order; optionally a staff member.
class Purchaser < ApplicationRecord
  include Tenanted
  belongs_to :membership, optional: true
  validates :name, presence: true
  scope :active, -> { where(retired_at: nil) }
  scope :retired, -> { where.not(retired_at: nil) }
  def active? = retired_at.nil?
end
