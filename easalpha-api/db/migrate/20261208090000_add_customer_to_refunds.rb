class AddCustomerToRefunds < ActiveRecord::Migration[8.0]
  # A refund to a customer's account (khata) names the person it credits. Until now that was always the order's
  # customer; a group order split between several people puts each share on its own account, so a refund of one
  # share must name whose account it goes back to. Existing account refunds credited the order's customer.
  def up
    add_column :refunds, :customer_id, :uuid
    add_index :refunds, :customer_id
    execute <<~SQL
      UPDATE refunds SET customer_id = orders.customer_id
      FROM orders
      WHERE refunds.order_id = orders.id AND refunds.customer_id IS NULL AND orders.customer_id IS NOT NULL
        AND refunds.payment_method_id IN (SELECT id FROM payment_methods WHERE kind = 'khata')
    SQL
  end

  def down
    remove_index :refunds, :customer_id
    remove_column :refunds, :customer_id
  end
end
