module Orders
  # Orders a till took offline before 30 Dec 2026: they carry the time the connection came back, not the time they
  # were punched. Such an order has the till's own serial, and the till's time beside it (client_created_at, already
  # held in Orders::ClientTime's window). This puts placed_at, and paid_at where the payments carry the till's time,
  # on the till's clock. Only times change: the business day, the number, the reports by day and the books were right.
  module OfflineTimeRepair
    module_function

    GAP = 1.minute

    def run!(dry_run: true)
      Order.where(source: "till").where.not(till_serial: nil).where.not(client_created_at: nil)
           .where("orders.placed_at > orders.client_created_at + interval '#{GAP.to_i} seconds'").includes(:branch).order(:placed_at).map do |o|
        paid = o.paid_at && Payment.where(order_id: o.id, status: "captured").maximum(:client_created_at)
        times = { placed_at: o.client_created_at }
        times[:paid_at] = paid if paid && paid >= o.client_created_at && paid < o.paid_at
        row = { order: o.label, branch: o.branch.name, business_day: o.business_day, was: o.placed_at, now: o.client_created_at }
        unless dry_run
          before = o.slice(*times.keys)
          o.update_columns(times.merge(updated_at: Time.current))
          AuditLog.record(action: "update", record: o, before: before, after: times.merge(reason: "offline order time repair"))
        end
        row
      end
    end
  end
end
