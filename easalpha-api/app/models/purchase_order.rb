class PurchaseOrder < ApplicationRecord
  include Tenanted
  STATUSES = %w[draft sent partial received cancelled].freeze
  belongs_to :branch
  belongs_to :supplier
  has_many :lines, -> { order(:sort_order, :created_at) }, class_name: "PurchaseOrderLine", dependent: :destroy
  has_many :goods_receipts, dependent: :nullify
  validates :status, inclusion: { in: STATUSES }

  # 29 Dec 2026 review: Paid, Partial and the amount due compared the payments with the ordered total, which a receipt
  # at another quantity or price never changes. An order of Rs 5,200 that came in at Rs 7,200 read Paid with Rs 2,000
  # of its own receipt unpaid, and one that came in at Rs 5,000 stayed Partial with Rs 200 due for good. What the
  # supplier is to be paid for an order is what its posted receipts billed, less the credit notes on those receipts:
  #   received            that figure alone (the ordered total when no receipt is on file);
  #   sent or partial     the ordered total, or that figure once it is higher, because more is still to come;
  #   draft or cancelled  the ordered total, as before.
  # A cash refund is money back for goods still owed for, so it changes nothing here. Written in SQL so the list's
  # payment filter and the figure on the order are one rule.
  POSTED_RECEIPTS_SQL = "FROM goods_receipts g WHERE g.purchase_order_id = purchase_orders.id AND g.status = 'posted'".freeze
  BILLED_SQL = "GREATEST((SELECT COALESCE(SUM(g.total_minor), 0) #{POSTED_RECEIPTS_SQL}) - " \
               "(SELECT COALESCE(SUM(r.amount_minor), 0) FROM purchase_returns r WHERE r.status = 'posted' AND r.settlement = 'credit_note' AND r.goods_receipt_id IN (SELECT g.id #{POSTED_RECEIPTS_SQL})), 0)".freeze
  PAYABLE_SQL = "(CASE WHEN purchase_orders.status = 'received' AND EXISTS (SELECT 1 #{POSTED_RECEIPTS_SQL}) THEN #{BILLED_SQL} " \
                "WHEN purchase_orders.status IN ('sent', 'partial') THEN GREATEST(purchase_orders.total_minor, #{BILLED_SQL}) " \
                "ELSE purchase_orders.total_minor END)::bigint".freeze

  # payable_minor for many orders in one query (the list).
  def self.payable_by_id(ids) = where(id: ids).pluck(:id, Arel.sql(PAYABLE_SQL)).to_h

  def label = "PO-#{number}"
  def payable_minor = self.class.payable_by_id([ id ])[id] || total_minor
  def due_minor(payable = payable_minor) = [ payable - paid_minor, 0 ].max
  # SPEC Payment column: Unpaid, Partial or Paid from the payments recorded against this order.
  def payment_status(payable = payable_minor) = paid_minor <= 0 ? "unpaid" : (paid_minor >= payable ? "paid" : "partial")
  def draft? = status == "draft"
  def open? = status.in?(%w[sent partial])
  def recompute_total! = update_columns(total_minor: lines.sum { |l| (BigDecimal(l.unit_cost_minor.to_s) * l.quantity).round })

  def refresh_status!
    return unless status.in?(%w[sent partial received])
    all = lines.all? { |l| l.received_base_qty >= l.base_quantity }
    any = lines.any? { |l| l.received_base_qty.positive? }
    update!(status: all ? "received" : (any ? "partial" : "sent"), received_at: all ? (received_at || Time.current) : nil)
  end
end
