class Payment < ApplicationRecord
  include Tenanted
  include MethodKind
  belongs_to :order
  belongs_to :received_by, class_name: "Membership", foreign_key: :received_by_membership_id, optional: true
  belongs_to :payment_method
  belongs_to :payment_account, optional: true
  # Whose money, or whose account: the order's customer unless the line named someone else (a group order split
  # between several people, each share on its own khata).
  belongs_to :customer, optional: true
  validates :amount_minor, numericality: { greater_than: 0, only_integer: true }
  before_create { self.id ||= SecureRandom.uuid }
end
