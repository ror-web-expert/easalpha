# Every minute: orders the kitchen has not started or finished in time (Kitchen::Timer).
class KitchenTimerJob < ApplicationJob
  queue_as :default

  def perform
    waiting = Tenancy::Context.unscoped do
      Order.in_kitchen.where(business_day: 2.days.ago.to_date..).where(id: OrderItem.where(status: %w[sent preparing]).select(:order_id)).distinct.pluck(:business_id, :branch_id)
    end
    waiting.group_by(&:first).each do |business_id, pairs|
      within_business(business_id) { Branch.where(id: pairs.map(&:last)).each { |b| Kitchen::Timer.run!(b) } }
    end
  end
end
