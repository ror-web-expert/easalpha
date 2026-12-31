# One line of an order's story (SPEC): punched, reopened, edited, completed, cancelled or payment, with the person, role,
# time and the item and money diff of an edit. Rows are never updated.
class OrderEvent < ApplicationRecord
  include Tenanted
  # order_taker_changed: the waiter on a saved order was changed on the till (note says from whom to whom).
  # Since the upgrade spec of 31 Dec 2026 (1.10, every action writes a history event): type_changed (note says from what
  # to what), discount and refund (note says how much and why), printed (note says which paper).
  TYPES = %w[punched reopened edited completed cancelled payment order_taker_changed type_changed discount refund printed].freeze
  belongs_to :order
  validates :event_type, inclusion: { in: TYPES }
  def readonly? = persisted?
end
