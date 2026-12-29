module People
  # Delivery Boy Management and Rider Vault (ARFAPOS spec, 24 Dec 2026): per rider, the deliveries and the delivery
  # charges in the date range (from the deliveries table, charge_minor on delivered ones), and the vault's movements
  # in the range (issued, returned, spent, adjusted) over every rider, with the float out with riders right now.
  # Return, spend and settle are stored negative (cash leaving the rider's hands); the cards show them as positive sums.
  # A voided spend's row is a spend stored positive (the money back on the float, Riders::Float.unspend!), so Spent is
  # the spends less what came back, not the size of their sum: a void counted as one more spend on its day (29 Dec 2026 check).
  module RiderSummary
    module_function

    def call(from:, to:, rider_ids:)
      window = from.in_time_zone.beginning_of_day..to.in_time_zone.end_of_day
      deliveries = Delivery.where(rider_id: rider_ids, created_at: window).where.not(status: "unassigned")
      count = deliveries.group(:rider_id).count
      completed = deliveries.where(status: "delivered").group(:rider_id).count
      charges = deliveries.where(status: "delivered").group(:rider_id).sum(:charge_minor)
      moves = RiderCashMovement.where(rider_id: rider_ids, business_day: from..to).group(:kind).sum(:amount_minor)
      holding = Rider.where(id: rider_ids).where("float_minor <> 0").pluck(:id, :float_minor)
      {
        from: from, to: to,
        cards: { deliveries: count.values.sum, completed: completed.values.sum, charges_minor: charges.values.sum,
                 out_with_riders_minor: holding.sum { |_, f| f }, issued_minor: moves["issue"] || 0, returned_minor: (moves["return"] || 0).abs,
                 spent_minor: -(moves["spend"] || 0), adjustment_minor: moves["adjust"] || 0, settled_minor: (moves["settle"] || 0).abs },
        riders: rider_ids.map { |id| { rider_id: id, deliveries: count[id] || 0, completed: completed[id] || 0, charges_minor: charges[id] || 0 } }
      }
    end
  end
end
