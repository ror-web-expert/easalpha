# Every 10 minutes: pre-orders due within two hours are pushed to the kitchen screen and the owner is told.
class PreorderDueJob < ApplicationJob
  queue_as :messages

  def perform
    due = Tenancy::Context.unscoped { due_preorders.pluck(:business_id).uniq }
    due.each do |bid|
      within_business(bid) do
        due_preorders.find_each do |o|
          o.update_columns(preorder_notified_at: Time.current)
          Notification.create!(kind: "preorder_due", title: "Pre-order #{o.label} is due at #{o.scheduled_for.in_time_zone(o.branch.time_zone).strftime('%I:%M %p')}", body: o.guest_name.to_s, link: "/orders/#{o.id}")
          Realtime.order_changed(o)
        end
      end
    end
  end

  private

  # Open orders, and orders further on that the kitchen still has lines to make (Order.in_kitchen). 29 Dec 2026
  # review: only open orders were looked at, and a pre-order paid in full has status paid, so the one order already
  # paid for was the one nobody was told about. A paid pre-order the kitchen has finished, and a voided one, stay out.
  #
  # Due from two hours ahead back to twelve hours ago (29 Dec 2026 check). Without the lower end, the first run after
  # paid pre-orders were added would have announced every old paid pre-order whose lines were never bumped as "due",
  # one notification and push each. Twelve hours still covers a worker that was down overnight.
  PAST = 12.hours

  def due_preorders
    Order.where(preorder_notified_at: nil).where(scheduled_for: PAST.ago..2.hours.from_now).merge(Order.open.or(Order.in_kitchen))
  end
end
