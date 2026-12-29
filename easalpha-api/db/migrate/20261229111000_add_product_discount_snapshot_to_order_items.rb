# 29 Dec 2026 review: a line stores its name, price and tax as they were when it was rung up, but the product's own
# discount (% or Rs, set on the product) was read from the product on every recalculation. Changing or removing a
# product's discount therefore repriced every open order that held the product on its next save or payment: a bill
# printed at Rs 835.20 came to Rs 1,044 and stayed part paid. The line now keeps the discount it was made with.
# Lines that exist take the product's discount as it stands today, which is what the next recalculation would have
# used anyway; a line whose product is gone keeps none.
class AddProductDiscountSnapshotToOrderItems < ActiveRecord::Migration[8.1]
  def up
    add_column :order_items, :product_discount_type, :string
    add_column :order_items, :product_discount_value, :decimal, precision: 12, scale: 2
    execute(<<~SQL)
      UPDATE order_items oi
      SET product_discount_type = p.discount_type, product_discount_value = p.discount_value
      FROM products p
      WHERE p.id = oi.product_id
    SQL
  end

  def down
    remove_column :order_items, :product_discount_value
    remove_column :order_items, :product_discount_type
  end
end
