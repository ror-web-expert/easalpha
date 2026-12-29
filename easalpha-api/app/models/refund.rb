class Refund < ApplicationRecord
  include Tenanted
  include MethodKind
  belongs_to :order
  belongs_to :payment_method
  belongs_to :payment_account, optional: true
  # What the refund did with the order's stock, for the answer to the till: returned, waste or none. Not stored: the
  # audit trail and Deduction Health keep it.
  attr_accessor :stock_action
  # The account a khata refund credits: the order's customer, or the sharer whose part of a split order goes back.
  belongs_to :customer, optional: true
  validates :amount_minor, numericality: { greater_than: 0, only_integer: true }
  validates :reason, presence: true
  before_create { self.id ||= SecureRandom.uuid }

  # { "cash" => 5000 }: the refunds of a scope by the code of the method the money went back through (30 Dec 2026, the
  # client's report "refunds are not properly separated by payment method"). Every by-method table takes its refunds
  # from here, so a day with a Rs 500 cash refund reads Cash collected, Cash refunded and Cash net on every screen.
  def self.by_method_code = joins(:payment_method).group("payment_methods.code").sum(:amount_minor)
end
