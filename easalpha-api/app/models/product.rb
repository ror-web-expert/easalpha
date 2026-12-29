class Product < ApplicationRecord
  include Tenanted
  ORDER_TYPES = %w[dine_in takeaway delivery walk_in online].freeze
  DISCOUNT_TYPES = %w[percent amount].freeze
  has_many :order_type_consumables, dependent: :destroy
  has_many :quick_add_items, dependent: :destroy
  has_many :barcodes, -> { order(:created_at) }, class_name: "ProductBarcode", dependent: :delete_all
  # The product form sends no discount as null type and value: that is "no discount", kept as 0 percent (the columns
  # are not null). Validating the nulls refused every product without a discount and made removing one impossible (S2).
  before_validation do
    self.discount_value = 0 if discount_value.blank?
    self.discount_type = "percent" if discount_type.blank?
  end
  validates :discount_type, inclusion: { in: DISCOUNT_TYPES, message: "must be percent or amount" }
  validates :discount_value, numericality: { greater_than_or_equal_to: 0 }
  validates :discount_value, numericality: { less_than_or_equal_to: 100 }, if: -> { discount_type == "percent" }

  # SPEC product discount: a % of the line, or Rs per unit, taken before order-level discounts.
  def discount_minor_for(line_subtotal_minor, quantity) = Product.discount_minor(discount_type, discount_value, line_subtotal_minor, quantity)

  # The same sum from a type and value kept elsewhere (an order line keeps the discount it was made with).
  def self.discount_minor(type, value, line_subtotal_minor, quantity)
    return 0 if value.to_d <= 0
    amount = type == "percent" ? (line_subtotal_minor * value.to_d / 100) : (value.to_d * 100 * quantity)
    [ amount.round, line_subtotal_minor ].min
  end
  belongs_to :category
  belongs_to :tax_rate, optional: true
  has_many :variants, -> { where(archived_at: nil).order(:sort_order) }, class_name: "ProductVariant", dependent: :destroy
  has_many :product_prices, dependent: :destroy
  has_many :product_modifier_groups, -> { order(:sort_order) }, dependent: :destroy
  has_many :modifier_groups, through: :product_modifier_groups
  validates :name, presence: true
  validates :base_price_minor, numericality: { greater_than_or_equal_to: 0, only_integer: true }
  validates :sku, uniqueness: { scope: :business_id, conditions: -> { where(archived_at: nil) } }, allow_nil: true
  scope :active, -> { where(archived_at: nil, active: true) }
  scope :live, -> { active.where(show_online: true) }
  before_validation { self.sku = sku.presence }

  # Price for an order type, variant and branch, falling back to the base price.
  def price_for(order_type:, variant: nil, branch_id: nil)
    candidates = product_prices.select { |p| p.variant_id == variant&.id && p.order_type == order_type.to_s }
    row = candidates.find { |p| p.branch_id == branch_id } || candidates.find { |p| p.branch_id.nil? }
    return row.price_minor if row
    variant ? variant.price_minor : base_price_minor
  end
end
