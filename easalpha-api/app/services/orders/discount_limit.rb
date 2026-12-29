module Orders
  # The role's discount limit (docs/FLOWS.md 2.7 and 14: Cashier 10 percent, above it a manager's PIN and both names
  # saved) holds for everything given by hand on an order together, and for as long as the order changes. It was
  # weighed against each discount alone, and only when the discount was added (29 Dec 2026 review,
  # orders-payments-server-1 and -4): eight 10 percent discounts made 57 percent with no PIN, and a fixed Rs 450 given
  # on Rs 4,580 stayed whole after the order was cut to one Rs 450 burger.
  module DiscountLimit
    module_function

    MANUAL = %w[percent fixed].freeze
    ABOVE = "discounts.above_limit".freeze

    # A discount typed by hand: a percent or an amount with no coupon behind it. Coupons, vouchers, points, the regular
    # discount and membership cards have rules of their own and never count against the limit.
    def manual?(discount) = discount.promotion_id.nil? && MANUAL.include?(discount.kind)

    # The manual discounts nobody who may go above the limit stands behind: no manager's PIN is recorded on the row,
    # and whoever added it cannot go above the limit themselves (a manager's own discount needs no second name).
    # A discount on a line that was taken off the order gives nothing and is not one of them: counted with the amount
    # it last took, it held up a cashier's ordinary save for a discount the till no longer shows (29 Dec 2026 check).
    def unbacked(order)
      live = order.items.reject(&:cancelled?).map(&:id)
      rows = order.discounts.select { |d| manual?(d) && d.approved_by_membership_id.nil? && (d.order_item_id.nil? || live.include?(d.order_item_id)) }
      return rows if rows.empty?
      appliers = Membership.includes(:role).where(id: rows.filter_map(&:applied_by_membership_id).uniq).index_by(&:id)
      rows.reject { |d| appliers[d.applied_by_membership_id]&.can?(ABOVE) }
    end

    # True when those discounts together take more of the order than limit percent of its subtotal (the amounts as
    # Pricing last worked them out, so recalculate first). A paisa of rounding per discount is not counted: 10 percent
    # of Rs 457.95 is Rs 45.80, a hair above a tenth.
    def over?(order, limit, rows = unbacked(order))
      return false if limit.nil?
      return false if rows.empty?
      rows.sum(&:amount_minor) * 100 > limit.to_d * order.subtotal_minor + rows.size * 100
    end

    # A manager's PIN approved the discounts as they stand: the manager's name goes on each, as on a discount approved
    # when it was added, so later saves do not ask again. Set on the order's own rows; the caller saves them
    # (Pricing.save_all!) together with the amounts it has just worked out.
    def back!(order, approver)
      rows = unbacked(order)
      return if rows.empty? || !approver.is_a?(Membership)
      rows.each { |d| d.approved_by_membership_id = approver.id }
      AuditLog.record(action: "discount", record: order, approved_by: approver.user,
                      after: { above_limit: true, discount_ids: rows.map(&:id), amount_minor: rows.sum(&:amount_minor), subtotal_minor: order.subtotal_minor })
    end

    # --- where an order is settled ---
    # The limit is checked where a discount is added and where a save changes the order, and two roads went round both
    # (29 Dec 2026 check): two tables with 10 percent each, merged, carried 19 percent, and a fixed Rs 450 given while
    # a guest's round of Rs 4,130 waited was the whole bill once the cashier turned the round away. Neither asked for
    # a PIN or saved a manager's name. So the same question is asked once more where no road can skip it: when money
    # is taken for the order at a till, and when it is completed with nothing more to pay.

    # True when the manual discounts nobody stands behind take more than the members who gave them may give alone:
    # the highest of their limits (a discount inside its giver's limit is not held up because a member with a lower
    # limit takes the money). No limit at all when one of them has none, or cannot be found.
    def held?(order)
      rows = unbacked(order)
      return false if rows.empty?
      ids = rows.map(&:applied_by_membership_id).uniq
      givers = ids.include?(nil) ? [] : Membership.includes(:role).where(id: ids).to_a
      return false if givers.size < ids.size
      limits = givers.map { |g| g.limit_for("discounts.apply") }
      !limits.include?(nil) && over?(order, limits.max, rows)
    end

    # The order is held and actor is asked: a staff meal is free by its own approval, and a step no member takes (a
    # kiosk, a job) is not asked.
    def asked?(order, actor) = !actor.nil? && !order.is_staff_meal && held?(order)

    # True when actor cannot settle the order alone and a manager's PIN must come with the request.
    def pin_needed?(order, actor) = asked?(order, actor) && !actor.can?(ABOVE)

    # The order is about to be settled by actor. Held, it needs discounts.above_limit: the member's own (a manager
    # taking the money stands behind the discounts) or a manager's PIN sent with the request (approver). That name
    # goes on the discounts and into the audit log, and they are saved here: the callers save the order alone.
    def settle!(order, actor:, approver: nil)
      return unless asked?(order, actor)
      by = actor.can?(ABOVE) ? actor : approver
      unless by.is_a?(Membership)
        raise Api::Errors.approval_required([ ABOVE ], "The discounts on #{order.label} are above the limit and no manager has approved them. Ask a manager for a PIN, or take a discount off.")
      end
      back!(order, by)
      order.discounts.each { |d| d.save! if d.changed? }
    end
  end
end
