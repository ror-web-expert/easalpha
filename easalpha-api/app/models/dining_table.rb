class DiningTable < ApplicationRecord
  include Tenanted
  STATUSES = %w[available occupied reserved bill_requested maintenance].freeze
  belongs_to :branch
  belongs_to :floor, optional: true
  validates :code, presence: true, uniqueness: { scope: :branch_id, conditions: -> { where(archived_at: nil) } }
  validates :status, inclusion: { in: STATUSES }
  validates :seats, numericality: { greater_than: 0, only_integer: true }
  scope :active, -> { where(archived_at: nil) }
  before_validation { self.qr_token ||= SecureRandom.urlsafe_base64(12) }

  def occupy!(order) = update!(status: "occupied", current_order_id: order.id)

  # The order has left the table. Two tills with no connection can each open an order on one table (31 Dec 2026 audit):
  # the table keeps the order it already shows, and passes to the other one when that order is done.
  def release!(order)
    return if current_order_id && current_order_id != order.id && Order.open.exists?(id: current_order_id)
    waiting = Order.open.where(table_id: id).where.not(id: order.id).order(:created_at).first
    waiting ? occupy!(waiting) : update!(status: "available", current_order_id: nil)
  end
end
