# Owner's ask of 8 Dec 2026 (docs/WAITER-ORDERS-PLAN-2026-12.md): the kitchen ticket names the waiter, so the printed
# ticket and the KDS card say whom to call; the Order Takers report groups the day's orders by waiter.
class AddWaiterNameToKitchenTickets < ActiveRecord::Migration[8.0]
  def change
    add_column :kitchen_tickets, :waiter_name, :string
    add_index :orders, [ :branch_id, :business_day, :waiter_membership_id ], name: "index_orders_on_branch_day_waiter"
  end
end
