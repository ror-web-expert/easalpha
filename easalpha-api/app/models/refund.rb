class Refund < ApplicationRecord
  include Tenanted
  include MethodKind
  belongs_to :order
  belongs_to :payment_method
  belongs_to :payment_account, optional: true
  # The account a khata refund credits: the order's customer, or the sharer whose part of a split order goes back.
  belongs_to :customer, optional: true
  validates :amount_minor, numericality: { greater_than: 0, only_integer: true }
  validates :reason, presence: true
  before_create { self.id ||= SecureRandom.uuid }
end
