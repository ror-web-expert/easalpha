class OrderItem < ApplicationRecord
  include Tenanted
  STATUSES = %w[pending sent preparing ready served cancelled].freeze
  belongs_to :order
  belongs_to :product, optional: true
  belongs_to :variant, class_name: "ProductVariant", optional: true
  belongs_to :deal, optional: true
  has_many :modifiers, class_name: "OrderItemModifier", dependent: :destroy
  before_create { self.id ||= SecureRandom.uuid }
  # The product's own discount as it stood when the line was made, on every path that makes a line (till, QR,
  # website, split, offline replay). Orders::Pricing reads this, not the product, so a later change of the
  # product's discount never reprices an order already taken (29 Dec 2026 review).
  before_create :keep_product_discount
  validates :name_snapshot, presence: true
  validates :status, inclusion: { in: STATUSES }
  validates :quantity, numericality: { greater_than: 0 }
  validates :unit_price_minor, numericality: { greater_than_or_equal_to: 0 }
  validates :label_price_minor, numericality: { only_integer: true, greater_than: 0 }, allow_nil: true

  def cancelled? = status == "cancelled"

  # What the product's own discount takes off this line. A line not saved yet, or one with no snapshot, reads the product.
  def product_discount_minor
    return 0 if product.nil? || price_overridden
    return product.discount_minor_for(line_subtotal_minor, quantity) if product_discount_type.nil?
    Product.discount_minor(product_discount_type, product_discount_value, line_subtotal_minor, quantity)
  end

  def keep_product_discount(force: false)
    return unless product && (force || product_discount_type.nil?)
    self.product_discount_type = product.discount_type
    self.product_discount_value = product.discount_value
  end
  def gross_unit_minor = unit_price_minor + modifiers_minor
  # A price-embedded scale label prices the line (Orders::Pricing); an override replaces it.
  # The options the customer chose in a deal (its parts that carry a choice group), as the receipt names them under
  # the deal: "Chai", "2× Cola". A deal with no options, and any other line, has none.
  def deal_choice_names
    Array(deal_components).filter_map do |part|
      part = part.to_h.with_indifferent_access
      next if part[:choice_group].blank?
      qty = part[:quantity].to_d
      qty > 1 ? "#{qty.to_s('F').sub(/\.0+\z/, '')}× #{part[:name]}" : part[:name].to_s
    end
  end

  def label_priced? = label_price_minor.present? && !price_overridden
end
