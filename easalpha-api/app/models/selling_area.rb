# ARFAPOS Areas: a counter the shop sells from, with its own categories and staff. A till assigned to an area shows only
# the area's categories when limit_tills is on (pos.areas.enabled switches the whole feature on).
class SellingArea < ApplicationRecord
  include Tenanted
  validates :name, presence: true
  scope :active, -> { where(archived_at: nil) }
end
