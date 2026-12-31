module Orders
  # Whose spend an order is (khata audit of 30 Dec 2026, finding 09). A bill split between people counted in full for
  # the order's customer and not at all for the others: their spend, order count and points stayed where they were.
  # Each person who paid a part, on account or in money with their name on it, now has that part.
  module PayerShares
    module_function

    # { customer_id => minor }. An order nobody else shared is its customer's whole total, as it always was. What no
    # payment covers (a zero-total part, rounding) stays with the order's customer.
    def for(order)
      paid = Payment.where(order_id: order.id, status: "captured").group(:customer_id).sum(:amount_minor)
      split(paid, customer_id: order.customer_id, total: order.total_minor)
    end

    def split(paid, customer_id:, total:)
      named = paid.each_with_object(Hash.new(0)) { |(id, minor), h| h[id || customer_id] += minor }
      named.delete(nil)
      others = named.keys - [ customer_id ]
      return customer_id ? { customer_id => total } : {} if others.empty?
      named[customer_id] += total - named.values.sum if customer_id && total > named.values.sum
      named.select { |_, minor| minor.positive? }
    end

    # The order's first payment in full: one more order and their own part for each person on it.
    def count!(order)
      now = Time.current
      self.for(order).each do |id, minor|
        Customer.where(id: id).update_all([ "orders_count = orders_count + 1, net_spent_minor = net_spent_minor + ?, last_order_at = ?, updated_at = ?", minor, now, now ])
      end
    end

    # A refund comes off the spend of the person it goes back to. credited_id: whose account took it. Money handed back
    # names nobody, so it comes off the parts paid in money, the order's customer first.
    def refund!(order, amount_minor, credited_id: nil)
      shares = self.for(order)
      return if shares.empty?
      parts = credited_id && shares.key?(credited_id) ? { credited_id => amount_minor } : money_parts(order, shares, amount_minor)
      parts.each { |id, minor| Customer.where(id: id).update_all([ "net_spent_minor = net_spent_minor - ?", minor ]) if minor.positive? }
    end

    # The same people in the same order every time, so a second part refund carries on where the first one stopped.
    def money_parts(order, shares, amount_minor)
      return { shares.keys.first => amount_minor } if shares.one?
      money = Refund.where(order_id: order.id).sum(:amount_minor) - Refund.by_method_kind("khata").where(order_id: order.id).sum(:amount_minor)
      was, now = money_share(order, shares, [ money - amount_minor, 0 ].max), money_share(order, shares, money)
      now.to_h { |id, minor| [ id, minor - was[id] ] }
    end

    # Orders split before this rule: spend, order count and points are put right for the people on them. Spend and count
    # are worked out again from all of a person's paid orders, and points are moved between the people of an order
    # without making new ones, so a second run changes nothing. Returns the number of customers changed.
    def repair!(dry_run: true, out: $stdout)
      changed = 0
      Tenancy::Context.unscoped do
        split_ids = Payment.where(status: "captured").joins(:order).where.not(customer_id: nil).where("payments.customer_id IS DISTINCT FROM orders.customer_id").distinct.pluck(:order_id)
        orders = Order.where(id: split_ids).where.not(paid_at: nil).to_a
        people = orders.flat_map { |o| self.for(o).keys + [ o.customer_id ] }.compact.uniq
        Customer.where(id: people, is_walk_in: false).order(:business_id, :khata_no).each do |c|
          count, spent = totals_for(c)
          next if c.orders_count == count && c.net_spent_minor == spent
          changed += 1
          out.puts "khata #{c.khata_no} #{c.name}: orders #{c.orders_count} -> #{count}, spend Rs #{c.net_spent_minor / 100} -> Rs #{spent / 100}"
          c.update_columns(orders_count: count, net_spent_minor: spent, updated_at: Time.current) unless dry_run
        end
        orders.each { |o| move_points!(o, dry_run: dry_run, out: out) }
      end
      changed
    end

    def totals_for(customer)
      ids = Order.where(customer_id: customer.id).or(Order.where(id: Payment.where(customer_id: customer.id, status: "captured").select(:order_id))).where.not(paid_at: nil)
      count = spent = 0
      ids.find_each do |o|
        share = self.for(o)[customer.id] or next
        count += 1
        spent += share - refunded_from(o, customer.id)
      end
      [ count, spent ]
    end

    # What the order's refunds took off one person's part, replayed in the order they were made.
    def refunded_from(order, customer_id)
      shares = self.for(order)
      return Refund.where(order_id: order.id).sum(:amount_minor) if shares.one?
      khata = Refund.by_method_kind("khata").where(order_id: order.id).group(:customer_id).sum(:amount_minor)
      own = khata.sum { |id, minor| (id || order.customer_id) == customer_id ? minor : 0 }
      money = Refund.where(order_id: order.id).sum(:amount_minor) - khata.values.sum
      return own unless money.positive?
      own + money_share(order, shares, money)[customer_id].to_i
    end

    def money_share(order, shares, money)
      on_account = Payment.by_method_kind("khata").where(order_id: order.id, status: "captured").group(:customer_id).sum(:amount_minor)
      left = money
      people = shares.keys.sort_by { |id| [ id == order.customer_id ? 0 : 1, id.to_s ] }
      parts = people.index_with do |id|
        room = [ shares[id] - on_account[id].to_i - (id == order.customer_id ? on_account[nil].to_i : 0), 0 ].max
        part = [ left, room ].min
        left -= part
        part
      end
      parts[people.first] += left if left.positive?
      parts
    end

    # Only an order whose points all went to one person is touched: a later one already gave each person their own.
    def move_points!(order, dry_run:, out:)
      held = LoyaltyTransaction.where(order_id: order.id, kind: "earn").group(:customer_id).sum(:points).select { |_, n| n.positive? }
      return unless held.one?
      holder, points = held.first
      shares = self.for(order)
      total = shares.values.sum
      return unless total.positive?
      Customer.where(id: shares.keys - [ holder ], is_walk_in: false).each do |c|
        part = points * shares[c.id] / total
        next unless part.positive?
        out.puts "order #{order.label}: #{part} points move to #{c.name}"
        next if dry_run
        Tenancy::Context.with(order.business) do
          Loyalty.post!(Customer.find(holder), points: -part, kind: "earn", order: order, note: "Part of #{order.label} paid by #{c.name}")
          Loyalty.post!(c, points: part, kind: "earn", order: order, note: "Your part of order #{order.label}")
        end
      end
    end
  end
end
