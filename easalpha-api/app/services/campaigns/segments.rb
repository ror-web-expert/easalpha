module Campaigns
  # Resolves a campaign segment to customers who can be messaged: opted in, not opted out, with a phone.
  module Segments
    module_function

    def customers(segment)
      scope = Customer.active.where(is_walk_in: false).where.not(phone: [ nil, "" ])
      p = segment.with_indifferent_access
      case p[:kind].to_s
      when "group" then scope = scope.where(group_id: p[:group_id])
      when "inactive" then scope = scope.where("last_order_at < ? OR (last_order_at IS NULL AND created_at < ?)", (p[:days] || 30).to_i.days.ago, (p[:days] || 30).to_i.days.ago)
      when "birthday_month" then scope = scope.where("EXTRACT(MONTH FROM birthday) = ?", (p[:month] || Date.current.month).to_i)
      # The top N are picked by id in a subquery, so the result carries no order or limit of its own. 29 Dec 2026
      # review: it was the scope itself that was ordered and limited, and the sender walks it with find_each, which
      # drops the order and keeps the limit: the first N customers by id got the message, not the N who spent most.
      # The audience count now also says how many of those N can be reached, as the sender counts them.
      when "top_spenders" then scope = scope.where(id: scope.order(net_spent_minor: :desc, id: :asc).limit((p[:limit] || 50).to_i).select(:id))
      when "khata_due" then scope = scope.where("balance_minor > 0")
      end
      scope
    end

    def audience(segment)
      all = customers(segment)
      reachable = all.where(whatsapp_opt_in: true, opted_out_at: nil)
      { total: all.count, reachable: reachable.count, not_opted_in: all.count - reachable.count }
    end

    def reachable(segment) = customers(segment).where(whatsapp_opt_in: true, opted_out_at: nil)
  end
end
