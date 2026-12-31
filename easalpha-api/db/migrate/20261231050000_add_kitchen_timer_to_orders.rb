# The kitchen timer (owner's rule, 31 Dec 2026; Kitchen::Timer). kitchen_started_at: when the kitchen began the order, by
# the cook's Start or by the timer. kitchen_auto: what the timer did itself, "started" or "ready" (null: nothing), so the
# board marks it and a preparation time nobody measured stays out of the average. kitchen_late_at: when the till was told
# that the kitchen has not started the order.
class AddKitchenTimerToOrders < ActiveRecord::Migration[8.1]
  def change
    add_column :orders, :kitchen_started_at, :datetime
    add_column :orders, :kitchen_auto, :string
    add_column :orders, :kitchen_late_at, :datetime
  end
end
