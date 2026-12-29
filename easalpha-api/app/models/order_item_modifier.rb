class OrderItemModifier < ApplicationRecord
  include Tenanted
  belongs_to :order_item
  # Orders::Builder checks an extra before it is stored; this stops any other writer from storing one that would
  # subtract from the line (29 Dec 2026 review: a quantity of -22 priced a Rs 450 burger at Rs 10).
  validates :quantity, numericality: { greater_than: 0 }
end
