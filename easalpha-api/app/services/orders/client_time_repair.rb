module Orders
  # Orders that carry the time of the order before them (30 Dec 2026, a client working nights: order #6 punched at
  # 2:38 am on 29 Dec read 28 Dec 11:42 pm). Until 29 Dec 2026 the till stamped a new order with the moment its empty
  # cart was made, which is when the order before it finished, so the first order after a quiet gap showed that time.
  # The till now stamps an order when its first line goes on; this puts the old ones right.
  #
  # Which orders: rung up at a till that was online (an order queued offline carries a till serial, and its own time
  # is the truth: the server only heard of it later), with a stamp more than ten minutes before the server received
  # it. Such an order reached the server as it was saved, so the time the server received it is when it was punched.
  #
  # What changes: the order's time only. Its business day, its day number and its place in the reports, the books and
  # a closed day stay as they are: an order the stamp put on the day before is listed, with the day its real time
  # falls on, and is not moved.
  module ClientTimeRepair
    module_function

    GAP = 10.minutes

    def run!(dry_run: true)
      candidates.map do |o|
        real_day = o.branch.business_day_for(o.created_at)
        row = { order: o.label, id: o.id, branch: o.branch.name, business_day: o.business_day, stamped_at: o.client_created_at, punched_at: o.created_at,
                other_day: o.business_day && o.business_day != real_day ? real_day : nil }
        unless dry_run
          o.update_columns(client_created_at: o.created_at, updated_at: Time.current)
          AuditLog.record(action: "update", record: o, before: { client_created_at: row[:stamped_at] }, after: { client_created_at: o.created_at, reason: "order time repair" })
        end
        row
      end
    end

    def candidates
      Order.where(source: "till", till_serial: nil).where.not(client_created_at: nil).where("orders.client_created_at < orders.created_at - interval '#{GAP.to_i} seconds'")
           .includes(:branch).order(:created_at).to_a
    end
  end
end
