module Api
  module V1
    class OrdersController < BaseController
      include OrderBranchGuard # an order is loaded with find_order!, which refuses one of a branch the member does not work at

      before_action :authenticate!
      before_action :read_only_guard!, except: %i[index show summary]

      # GET /orders?business_day=&status=&order_type=&source=&payment_status=&q=&open=true
      def index
        require_permission!("orders.create", "reports.view_all", "reports.view_branch", "reports.view_own", "kitchen.view")
        scope = Order.includes(:dining_table, :items, :customer, waiter: :user, taken_by: :user).where(branch_id: current_branch.id)
        scope = scope.on_day(params[:business_day].presence || current_branch.business_day_for(Time.current)) unless params[:all_days] == "true" || params[:preorders] == "true"
        scope = scope.open if params[:open] == "true"
        scope = scope.where.not(scheduled_for: nil).reorder(:scheduled_for) if params[:preorders] == "true"
        # SPEC filters: status accepts the SPEC names (pending, preparing, ready, dispatched, completed, cancelled) or open;
        # payment_status the SPEC names (paid, pending, unpaid, account, complimentary); payment_method; a date range.
        scope = scope.where(status: Orders::SpecStatus.internal_for(params[:status])) if params[:status].present?
        scope = Orders::SpecStatus.payment_scope(scope, params[:payment_status]) if params[:payment_status].present?
        scope = scope.where(id: Payment.where(status: "captured", method_code: params[:payment_method]).select(:order_id)) if params[:payment_method].present?
        if params[:from].present? || params[:to].present?
          scope = scope.unscope(where: :business_day).where(business_day: (params[:from].presence || "2000-01-01")..(params[:to].presence || "2100-01-01"))
        end
        %i[order_type source rider_id table_id waiter_membership_id].each { |f| scope = scope.where(f => params[f]) if params[f].present? }
        # A customer's orders: their own, and the group orders a share of which they paid (a split bill names each payer on their payment).
        scope = scope.where(customer_id: params[:customer_id]).or(scope.where(id: Payment.where(customer_id: params[:customer_id], status: "captured").select(:order_id))) if params[:customer_id].present?
        scope = scope.where(taken_by_membership_id: current_membership.id) if only_own?
        if params[:q].present?
          q = params[:q].to_s.strip
          # A receipt number (yymmdd-BRANCH-serial, the barcode on the receipt) matches exactly, whatever day it is from:
          # an equality, so a _ or % in it is a character, not a wildcard (R14). The branch part may be any code a
          # branch was given before codes were limited to A-Z and 0-9 (R15), a space included.
          scope = if q.match?(/\A#?\d+\z/) then scope.where(serial: q.delete("#").to_i)
          elsif q.match?(/\A\d{6}-.+-\d+\z/) then scope.unscope(where: :business_day).where("lower(orders.receipt_number) = lower(?)", q)
          # ... or the waiter's name, so the till finds a waiter's open orders to add the next round.
          # ... the waiter's name (the till finds a waiter's open orders), or ARFAPOS Orders Management's table code and
          # customer name or phone.
          else scope.left_joins(waiter: :user).left_joins(:customer).left_joins(:dining_table).where("orders.till_serial ILIKE :q OR orders.guest_name ILIKE :q OR orders.notes ILIKE :q OR users.name ILIKE :q OR dining_tables.code ILIKE :q OR customers.name ILIKE :q OR customers.phone ILIKE :q", q: ApplicationRecord.contains_pattern(q))
          end
        end
        if params[:sort].present? && params[:sort] != "newest"
          # SPEC sorts other than newest use page and limit rather than a cursor.
          order_by = { "oldest" => "orders.created_at ASC", "serial_asc" => "orders.serial ASC NULLS LAST", "serial_desc" => "orders.serial DESC NULLS LAST",
                       "amount_desc" => "orders.total_minor DESC", "amount_asc" => "orders.total_minor ASC" }.fetch(params[:sort]) { raise Api::Errors::BadRequest.new("sort.unknown", "Unknown sort #{params[:sort]}") }
          limit = [ [ params[:limit].to_i, 1 ].max, 200 ].min
          limit = 50 if params[:limit].blank?
          page = [ params[:page].to_i, 1 ].max
          rows = scope.reorder(Arel.sql(order_by)).offset((page - 1) * limit).limit(limit + 1).to_a
          more = rows.size > limit
          return render json: { data: rows.first(limit).map { |o| OrderSerializers.summary(o) }, next_cursor: nil, next_page: more ? page + 1 : nil }
        end
        rows, cursor = paginate(scope)
        render_page(rows, cursor) { |o| OrderSerializers.summary(o) }
      end

      # GET /orders/pending  SPEC Pending Orders: orders left open across days, with tiles and a calendar
      def pending
        require_permission!("orders.create", "reports.view_all", "reports.view_branch", "ORDERS")
        today = current_branch.business_day_for(Time.current)
        scope = Order.open.where(branch_id: current_branch.id).where.not(status: "draft")
        by_day = scope.group(:business_day).count
        tiles = { today: by_day[today].to_i, yesterday: by_day[today - 1].to_i, last_30_days: by_day.select { |d, _| d >= today - 29 }.values.sum,
                  previous_days: by_day.reject { |d, _| d == today }.values.sum, all_time: by_day.values.sum, oldest_day: by_day.keys.min }
        list = params[:business_day].present? ? scope.where(business_day: params[:business_day]) : scope
        rows, cursor = paginate(list.includes(:dining_table, :items, :customer, waiter: :user, taken_by: :user))
        render json: { tiles: tiles, calendar: by_day.sort.map { |d, n| { day: d, count: n } }, data: rows.map { |o| OrderSerializers.summary(o) }, next_cursor: cursor }
      end

      # POST /orders/bulk_complete  business_day?  SPEC Mark All Completed: every open, paid order of the day completes
      def bulk_complete
        require_permission!("COMPLETE_ORDER", "orders.create")
        day = params[:business_day].presence || current_branch.business_day_for(Time.current)
        scope = Order.open.where(branch_id: current_branch.id, business_day: day).where.not(status: %w[draft held])
        done, skipped, overpaid, empty, discount = 0, 0, 0, 0, 0
        scope.find_each do |o|
          if Orders::Transitions.overpaid_minor(o).positive?
            overpaid += 1 # its excess is refunded first (order.overpaid), so it waits rather than stopping the rest
          elsif o.active_items.empty?
            empty += 1 # every item was taken off: it is voided, not completed (order.empty), and must not stop the rest
          elsif !(o.payment_status == "paid" || o.total_minor.zero?)
            skipped += 1
          elsif Orders::DiscountLimit.pin_needed?(o, current_membership)
            discount += 1 # its discounts are above the limit with no manager behind them: completed alone, with a PIN
          else
            Orders::Transitions.close!(o, actor: current_membership, device: current_device, approvals: {})
            done += 1
          end
        end
        audit!("bulk_update", table_name: "orders", after: { business_day: day, completed: done, skipped_unpaid: skipped, skipped_overpaid: overpaid, skipped_empty: empty, skipped_discount: discount })
        render json: { completed: done, skipped_unpaid: skipped, skipped_overpaid: overpaid, skipped_empty: empty, skipped_discount: discount, business_day: day }
      end

      # POST /orders/sync_complimentary  SPEC Sync Complimentary: complimentary orders left with a due amount are settled at zero
      def sync_complimentary
        require_permission!("COMPLIMENTARY_ORDER", "orders.staff_meal")
        fixed = 0
        Order.where(branch_id: current_branch.id, is_staff_meal: true).where.not(payment_status: "paid").where.not(status: %w[voided refunded]).find_each do |o|
          Orders::Pricing.recompute!(o) if Orders::Pricing.respond_to?(:recompute!)
          next unless o.total_minor.zero?
          o.update!(payment_status: "paid")
          Orders::Transitions.mark_paid!(o, actor: current_membership, device: current_device) unless o.completed?
          fixed += 1
        end
        render json: { synced: fixed }
      end

      # POST /orders/:id/reopen  approver_pin?, approval_codes?  SPEC reopen flow
      def reopen
        require_permission!("REOPEN_ORDER", "orders.refund", "orders.create")
        order = find_order!(params[:id])
        day_lock_guard!(order.business_day)
        # A till user who may not reopen asks a manager, whose PIN approves REOPEN_ORDER as the dialog names it (QA T11:
        # the cashier was refused outright, PIN or not).
        approver = current_membership.can?("orders.refund") ? current_membership : require_approval!("REOPEN_ORDER")
        order = Orders::Transitions.reopen!(order, actor: current_membership, device: current_device)
        audit!("update", record: order, after: { reopened: true, reopen_count: order.reopen_count }, approved_by: approver == current_membership ? nil : approver.user)
        render json: OrderSerializers.full(order.reload)
      end

      # POST /orders/:id/complete  SPEC COMPLETE_ORDER; unpaid completes only through Direct Unpaid Orders
      def complete
        require_permission!("COMPLETE_ORDER", "orders.create")
        order = find_order!(params[:id], Order.includes(:items))
        raise Api::Errors::Conflict.new("order.status", "Order is #{order.status}") unless order.open? && order.sent?
        allow_unpaid = current_business.setting("pos.order_behavior.direct_unpaid_orders") && (current_membership.staff_type == "admin" || current_membership.can?("PLACE_UNPAID_DIRECT"))
        # A manager's PIN may come with the request: an order completed with nothing more to pay is asked for one
        # when its discounts are above the limit with nobody behind them (Orders::DiscountLimit.settle!).
        order = Orders::Transitions.close!(order, actor: current_membership, device: current_device, allow_unpaid: allow_unpaid, approvals: collect_approvals)
        render json: OrderSerializers.full(order.reload)
      end

      # GET /orders/:id/cost_analysis  SPEC Cost Analysis tab: revenue, COGS, profit and margin, itemised by ingredient
      def cost_analysis
        require_permission!("reports.view_all", "reports.view_branch", "finance.view", "ORDERS")
        order = find_order!(params[:id], Order.includes(:items))
        entries = StockLedgerEntry.where(ref_table: "orders", ref_id: order.id, reversed_by_entry_id: nil, reverses_entry_id: nil).includes(stock_item: :base_unit)
        # The value the ledger row holds. Worked out again from the unit cost cut to a whole paisa, an onion at 9.5 paisa
        # a gram was costed at 9, and an item under a paisa a gram at nothing (29 Dec 2026 review, recipes-costing-server-6).
        ingredients = entries.map { |e| { item: e.stock_item.name, quantity: e.quantity.abs.to_s("F"), unit: e.stock_item.base_unit.code, cost_minor: e.value_minor.abs, line_id: e.ref_line_id, kind: e.kind } }
        cogs = ingredients.sum { |i| i[:cost_minor] }
        cogs = order.active_items.sum { |i| i.recipe_cost_minor_snapshot.to_i } if cogs.zero?
        labour = defined?(Overhead) && Overhead.respond_to?(:per_order_minor) ? Overhead.per_order_minor(current_branch, order.business_day) : 0
        revenue = order.total_minor - order.tax_minor
        profit = revenue - cogs - labour
        render json: { order_id: order.id, revenue_minor: revenue, cogs_minor: cogs, labour_minor: labour, profit_minor: profit,
                       margin_percent: revenue.positive? ? (profit * 100.0 / revenue).round(1) : nil, ingredients: ingredients,
                       items: order.active_items.map { |i| { id: i.id, name: i.name_snapshot, quantity: i.quantity.to_s("F"), revenue_minor: i.line_total_minor, cost_minor: i.recipe_cost_minor_snapshot.to_i } } }
      end

      # GET /orders/summary?business_day=  totals for the day: paid, open, voided, counts by type and status
      def summary
        require_permission!("orders.create", "reports.view_all", "reports.view_branch")
        day = params[:business_day].present? ? Date.parse(params[:business_day]) : current_branch.business_day_for(Time.current)
        scope = Order.where(branch_id: current_branch.id, business_day: day)
        paid = scope.where(status: %w[paid closed])
        open = scope.open
        # The money follows the one revenue rule, as the sales overview for the day does (Reports::Revenue): a sale on its
        # order's day, a refund on its own day, staff meals out. Summing the day's paid totals dropped a fully refunded
        # order from its own day, kept a part refund in and counted a staff meal's tax and discount.
        sold = Reports::Revenue.period(branch: current_branch, from: day, to: day).totals
        render json: {
          business_day: day,
          orders: scope.count, paid_orders: paid.count, open_orders: open.count, voided_orders: scope.where(status: "voided").count,
          revenue_minor: sold[:revenue_minor], open_minor: open.sum(:total_minor), voided_minor: scope.where(status: "voided").sum(:total_minor),
          discount_minor: sold[:discount_minor], tax_minor: sold[:tax_minor], service_charge_minor: sold[:parts][:service_charge],
          average_order_minor: sold[:orders].zero? ? 0 : sold[:revenue_minor] / sold[:orders],
          sold_orders: sold[:orders], refunds_minor: sold[:refunds_minor],
          by_type: scope.group(:order_type).count, by_status: scope.group(:status).count, by_source: scope.group(:source).count,
          staff_meals: scope.where(is_staff_meal: true).count
        }
      rescue Date::Error
        raise Api::Errors::BadRequest.new("orders.business_day", "business_day must be YYYY-MM-DD")
      end

      def show
        order = find_order!(params[:id], Order.includes(items: :modifiers))
        render json: OrderSerializers.full(order)
      end

      # POST /orders  { id?, order_type, source, table_id, guest_name, covers, customer_id, notes, client_created_at, till_serial, lines: [...], place: true|false,
      #                 is_staff_meal, staff_meal_reason, approver_pin }
      def create
        require_permission!("orders.create")
        if params[:id].present? && (existing = Order.find_by(id: params[:id]))
          guard_order_branch!(existing)
          # A repeated create answers with the order it made; a finished one is not that (refuse_closed!).
          refuse_closed!(existing)
          return render json: OrderSerializers.full(existing), status: :ok
        end
        approvals = collect_approvals
        attrs = order_attrs
        if attrs[:is_staff_meal]
          attrs[:staff_meal_approved_by_id] = (approvals["orders.staff_meal"] || require_approval!("orders.staff_meal")).id
        end
        # The till's clock dates the order, within a week back and an hour ahead (Orders::ClientTime); the day lock is checked on the day it lands.
        attrs[:client_created_at] = Orders::ClientTime.clamp(attrs[:client_created_at], record_id: attrs[:id].presence) if attrs.key?(:client_created_at)
        day_lock_guard!(current_branch.business_day_for(attrs[:client_created_at] || Time.current))
        builder = Orders::Builder.create!(attrs, lines: lines_param, actor: current_membership, device: current_device, branch: current_branch, approvals: approvals)
        order = builder.order
        audit!("create", record: order, after: { total_minor: order.total_minor, items: order.items.size })
        Orders::Transitions.place!(order, actor: current_membership, device: current_device) if ActiveModel::Type::Boolean.new.cast(params[:place]) || ActiveModel::Type::Boolean.new.cast(params[:complete])
        if ActiveModel::Type::Boolean.new.cast(params[:complete])
          # SPEC PLACE_AND_COMPLETE_ORDER
          require_permission!("PLACE_AND_COMPLETE_ORDER", "orders.create")
          allow_unpaid = current_business.setting("pos.order_behavior.direct_unpaid_orders") && (current_membership.staff_type == "admin" || current_membership.can?("PLACE_UNPAID_DIRECT"))
          Orders::Transitions.close!(order.reload, actor: current_membership, device: current_device, allow_unpaid: allow_unpaid)
        end
        render json: OrderSerializers.full(order.reload), status: :created
      end

      # POST /orders/:id/tax_choice { tax_rate_id } or { none: true }  (SPEC: No Tax / 16% choice on a linked account)
      def tax_choice
        require_permission!("orders.create")
        order = find_order!(params[:id], Order.includes(:items))
        refuse_closed!(order)
        if ActiveModel::Type::Boolean.new.cast(params[:none])
          Orders::Builder.apply_tax_choice!(order, none: true)
        else
          Orders::Builder.apply_tax_choice!(order, tax_rate: TaxRate.active.find(params.require(:tax_rate_id)))
        end
        render json: OrderSerializers.full(order.reload)
      end

      # PATCH /orders/:id  same payload as create (lines replace the current lines; omit lines to leave them)
      def update
        require_permission!("orders.create")
        order = find_order!(params[:id], Order.includes(items: :modifiers))
        refuse_closed!(order)
        approvals = collect_approvals
        require_order_update_pin!(order) if order.reopened?
        before_items = Orders::Story.snapshot(order)
        amount_before = order.total_minor
        builder = Orders::Builder.new(order, actor: current_membership, device: current_device, branch: current_branch)
        # The till's clock dates an order once, at create, inside the Orders::ClientTime window; every save sends that
        # time back. An update never re-dates it, so it cannot move the order a year back and buy a regular-discount
        # tier (review orders-money#7), nor clamp a long-open order's time again on each save.
        builder.update!(attrs: staff_meal_change(order, order_attrs.except(:id, :client_created_at), approvals), lines: lines_param, approvals: approvals)
        Orders::Transitions.after_edit!(order, added: builder.added, removed: builder.removed)
        if order.sent?
          diff = Orders::Story.diff(before_items, Orders::Story.snapshot(order.reload))
          unless Orders::Story.empty_diff?(diff) && amount_before == order.total_minor
            order.increment!(:edit_count)
            Orders::Story.record!(order, "edited", actor: current_membership, device: current_device, diff: diff, amount_before: amount_before, amount_after: order.total_minor)
          end
        end
        audit!("update", record: order, after: { total_minor: order.total_minor, added: builder.added.size, removed: builder.removed.size, staff_meal: order.is_staff_meal })
        render json: OrderSerializers.full(order.reload)
      end

      def place
        require_permission!("orders.create")
        order = find_order!(params[:id])
        Orders::Transitions.place!(order, actor: current_membership, device: current_device)
        render json: OrderSerializers.full(order.reload)
      end

      def hold
        require_permission!("orders.create")
        render json: OrderSerializers.full(Orders::Transitions.hold!(find_order!(params[:id]), actor: current_membership, device: current_device))
      end

      def resume
        require_permission!("orders.create")
        render json: OrderSerializers.full(Orders::Transitions.resume!(find_order!(params[:id]), actor: current_membership, device: current_device))
      end

      def serve
        require_permission!("orders.create")
        render json: OrderSerializers.full(Orders::Transitions.serve!(find_order!(params[:id]), actor: current_membership, device: current_device))
      end

      def close
        require_permission!("orders.create")
        render json: OrderSerializers.full(Orders::Transitions.close!(find_order!(params[:id]), actor: current_membership, device: current_device, approvals: collect_approvals))
      end

      # POST /orders/:id/void  reason, approver_pin
      def void
        require_permission!("orders.create")
        order = find_order!(params[:id])
        reason = params.require(:reason).to_s.strip
        raise Api::Errors::BadRequest.new("void.reason_required", "A reason is required") if reason.blank?
        approver = require_approval!("orders.void")
        Orders::Transitions.void!(order, reason: reason, actor: current_membership, approver: approver == current_membership ? nil : approver, device: current_device)
        render json: OrderSerializers.full(order.reload)
      end

      # POST /orders/:id/discounts  kind (percent|fixed; promotion with coupon_code), value, reason, order_item_id?, coupon_code?, voucher_code?, approver_pin?
      def add_discount
        require_permission!("orders.create", "discounts.apply")
        order = find_order!(params[:id], Order.includes(items: :modifiers))
        raise Api::Errors::Conflict.new("order.not_editable", "This order can no longer be changed") unless order.editable?
        day_lock_guard!(order.business_day) # an open order left on a day locked by force changes no more, as in Builder#update!
        # The owner can switch discounts off for the tills (Settings, Point of Sale, Payment Screen). Loyalty points and the
        # regular discount have their own switches and paths, so they are not stopped here.
        unless current_business.setting("pos.payment.discounts")
          raise Api::Errors::Conflict.new("discount.disabled", "Discounts are switched off. The owner can turn them on in Settings, Point of Sale, Payment Screen.")
        end
        # Review 3.9: every discount change is logged with the order's discount and total before and after.
        before = { discount_minor: order.discount_minor, total_minor: order.total_minor }
        if params[:voucher_code].present?
          # SPEC: a voucher's value was fixed when the batch was created, so it never counts against the cashier's limit.
          Marketing::Vouchers.redeem!(order, code: params[:voucher_code], actor: current_membership)
          order.reload
          audit!("discount", record: order, before: before, after: { kind: "voucher", code: params[:voucher_code].to_s.upcase, discount_minor: order.discount_minor, total_minor: order.total_minor })
          return render json: OrderSerializers.full(order)
        end
        kind, value, promotion = params[:kind].to_s, params[:value].to_d, nil
        if params[:coupon_code].present?
          promotion = Promotion.active.find_by(coupon_code: params[:coupon_code].to_s.strip.upcase)
          raise Api::Errors::NotFound.new("coupon.invalid", "This coupon does not exist") unless promotion
          raise Api::Errors::Conflict.new("coupon.unavailable", "This coupon is not valid right now") unless promotion.available_at?(Time.current, zone: current_business.time_zone)
          raise Api::Errors::Conflict.new("discount.applied", "#{promotion.coupon_code} is already applied to this order") if order.discounts.exists?(promotion_id: promotion.id)
          check_coupon!(order, promotion)
          kind = promotion.kind == "fixed" ? "fixed" : "promotion"
          value = promotion.value
        end
        # By hand a cashier gives a percent or an amount, weighed against their limit (or a manager's PIN) below. A
        # coupon takes its kind from its promotion; points, vouchers and the regular discount have paths of their own
        # (redeem_points and redeem_option, voucher_code, the recency tiers). A "promotion" with no coupon was priced as
        # a percent but weighed as an amount, so a cashier with a 10% limit took 50% off any order over Rs 500.
        unless promotion || %w[percent fixed].include?(kind)
          raise Api::Errors::Unprocessable.new("discount.kind", "A discount given by hand is a percent or an amount. Coupons, vouchers and loyalty points are applied with their own codes.")
        end
        approver = limit = nil
        if kind != "promotion" && kind != "fixed" || promotion.nil?
          limit = current_membership.limit_for("discounts.apply")
          over = kind == "percent" ? (limit && value > limit) : (limit && order.subtotal_minor.positive? && (value * 100 * 100 / order.subtotal_minor) > limit)
          approver = require_approval!("discounts.above_limit") if over || !current_membership.can?("discounts.apply")
        end
        raise Api::Errors::BadRequest.new("discount.reason_required", "A reason is required") if promotion.nil? && current_business.setting("discount_requires_reason") && params[:reason].blank?
        d = nil
        Order.transaction do
          # A coupon's own targets choose its lines, never a line the request names.
          d = order.discounts.create!(kind: kind, value: value, reason: params[:reason].presence || promotion&.name, order_item_id: promotion ? nil : params[:order_item_id].presence, promotion_id: promotion&.id,
                                      applied_by_membership_id: current_membership.id, approved_by_membership_id: approver && approver != current_membership ? approver.id : nil)
          Orders::Pricing.recalculate!(order.reload)
          # The limit is for everything given by hand on the order together (Orders::DiscountLimit): weighed against
          # this discount alone, eight of 10 percent made 57 percent with no PIN. Refused, nothing of it is kept.
          if promotion.nil? && approver.nil? && Orders::DiscountLimit.over?(order, limit)
            approver = require_approval!("discounts.above_limit")
            order.discounts.find { |x| x.id == d.id }&.approved_by_membership_id = approver.id unless approver == current_membership
          end
          Orders::Pricing.save_all!(order)
        end
        d.reload
        promotion&.increment!(:units_sold)
        audit!("discount", record: order, before: before, after: { kind: kind, value: value.to_f, amount_minor: d.amount_minor, reason: d.reason, discount_minor: order.discount_minor, total_minor: order.total_minor }, approved_by: approver&.user)
        render json: OrderSerializers.full(order.reload)
      end

      # DELETE /orders/:id/discounts/:discount_id  approver_pin?, approval_codes?
      def remove_discount
        require_permission!("orders.create")
        order = find_order!(params[:id])
        approver = before = nil
        points = 0
        Order.transaction do
          # Locked first: a second removal of the same discount waits here and then finds it gone, and a void waits for
          # this one to finish, so what the discount took (a voucher, a coupon use, loyalty points) goes back once.
          order.lock!
          # As for adding one: a settled sale, or one on a locked day, keeps its discounts (and its voucher stays used).
          raise Api::Errors::Conflict.new("order.not_editable", "This order can no longer be changed") unless order.editable?
          day_lock_guard!(order.business_day)
          d = order.discounts.find(params[:discount_id])
          # The regular discount is the owner's offer to a returning customer, put on by the server and locked on the
          # till: taking it off is a discount decision, so it needs discounts.apply, as adding a discount does, or the
          # PIN of a manager who holds it.
          approver = require_approval!("discounts.apply") if d.kind == "regular"
          before = { kind: d.kind, value: d.value.to_f, amount_minor: d.amount_minor, discount_minor: order.discount_minor, total_minor: order.total_minor }
          Marketing::Vouchers.release!(d) if d.kind == "voucher"
          # A coupon taken off gives its use back, as a void does, so a one-use offer is not spent on a sale without it.
          Promotion.where(id: d.promotion_id).update_all("units_sold = GREATEST(units_sold - 1, 0)") if d.promotion_id
          # And the points a loyalty discount spent go back to whoever spent them, as a void gives them back.
          points = Loyalty.refund_on_remove!(d, by: current_membership) if d.kind == "loyalty"
          d.destroy!
          Orders::Pricing.recalculate!(order.reload)
          # Taken off by a decision, the regular discount stays off this order: the next save that carries lines, online
          # or from the sync queue, no longer puts it back (RegularDiscounts.apply!).
          order.regular_discount_removed_at = Time.current if d.kind == "regular"
          Orders::Pricing.save_all!(order)
        end
        audit!("discount", record: order, before: before, after: { removed: true, discount_minor: order.discount_minor, total_minor: order.total_minor, points_returned: points.positive? ? points : nil }.compact,
               approved_by: approver && approver != current_membership ? approver.user : nil)
        render json: OrderSerializers.full(order.reload)
      end

      private

      # A paid, closed, voided or refunded order takes no more lines. The till may still hold it (its receipt left on
      # screen, or paid on another till): answered order.closed with the order, from a create or a save alike, it
      # starts a new order instead of dropping the lines added to the finished one (QA T9).
      def refuse_closed!(order)
        return if order.open?
        raise Api::Errors::Conflict.new("order.closed", "#{order.label} is already #{order.status}: start a new order", details: { order: OrderSerializers.full(order) })
      end

      # A coupon's own rules before it goes on (QA T2). One coupon per order: a promotion has no stacking field and the
      # SPEC names none. Its minimum order is weighed against what the order comes to now, before tax (as a voucher's
      # minimum spend is), and a coupon for some products or categories needs one of them on the order. Pricing keeps
      # the same rules on every later recalculation.
      def check_coupon!(order, promotion)
        if (other = order.discounts.where.not(promotion_id: nil).first)
          applied = Promotion.find_by(id: other.promotion_id)&.coupon_code || other.reason
          raise Api::Errors::Conflict.new("coupon.one_per_order", "#{applied} is already on this order: remove it to use #{promotion.coupon_code}")
        end
        rs = ->(minor) { "Rs #{Customers::Notify.rupees(minor)}" }
        comes_to = order.subtotal_minor - order.discount_minor
        if comes_to < promotion.min_order_minor
          raise Api::Errors::Conflict.new("coupon.min_order", "#{promotion.coupon_code} needs an order of #{rs.(promotion.min_order_minor)} or more; this order comes to #{rs.(comes_to)}",
                                          details: { min_order_minor: promotion.min_order_minor, order_minor: comes_to })
        end
        return unless promotion.targeted? && order.active_items.none? { |i| promotion.covers?(i) }
        raise Api::Errors::Conflict.new("coupon.no_items", "#{promotion.coupon_code} is for #{promotion.target_names} only: add it to the order first")
      end

      # SPEC REQUIRE_PIN_FOR_ORDER_UPDATE: a restriction that demands the order-update PIN (the user's own PIN, or a
      # manager's PIN) before a reopened order is saved.
      def require_order_update_pin!(order)
        return unless current_membership.can?("REQUIRE_PIN_FOR_ORDER_UPDATE")
        pin = params[:pin].to_s
        return if pin.present? && current_membership.authenticate_pin(pin)
        codes = approval_codes
        approver = Auth::PinApproval.find_approver(pin: params[:approver_pin], permission: "REOPEN_ORDER", exclude_membership: current_membership) if codes.nil? || codes.include?("REOPEN_ORDER")
        raise Api::Errors.approval_required([ "REOPEN_ORDER" ], "The order-update PIN is required to save a reopened order", code: "pin.required") unless approver
        audit!("approve", record: order, approved_by: approver.user, after: { reopened_order_update: true })
      end

      # Lines arrive as nested parameters; the builder works on plain hashes.
      def lines_param
        return nil unless params[:lines].is_a?(Array) || params[:lines].is_a?(ActionController::Parameters)
        raw = params[:lines].respond_to?(:to_unsafe_h) ? params[:lines].to_unsafe_h.values : params[:lines]
        raw.map { |l| l.respond_to?(:to_unsafe_h) ? l.to_unsafe_h : l.to_h }
      end

      def only_own?
        !current_membership.can?("reports.view_all") && !current_membership.can?("reports.view_branch") && !current_membership.can?("orders.create")
      end

      def order_attrs
        attrs = params.permit(:id, :order_type, :source, :table_id, :guest_name, :covers, :customer_id, :address_id, :notes, :client_created_at, :till_serial, :is_staff_meal, :staff_meal_reason, :delivery_charge_minor, :delivery_charge_percent, :service_charge_percent, :service_charge_fixed_minor, :scheduled_for, :waiter_membership_id).to_h.symbolize_keys
        attrs[:is_staff_meal] = ActiveModel::Type::Boolean.new.cast(attrs[:is_staff_meal]) if attrs.key?(:is_staff_meal)
        attrs[:order_type] ||= current_business.setting("default_order_type") if action_name == "create"
        attrs
      end

      # The staff-meal flag on an existing order (the till sends it on every update). Switching it on needs
      # orders.staff_meal, the role's own or a manager's PIN, and records the approver; switching it off charges the
      # order normally and needs nothing more; an update without the flag leaves it as it is.
      def staff_meal_change(order, attrs, approvals)
        return attrs.except(:is_staff_meal, :staff_meal_reason) unless attrs.key?(:is_staff_meal)
        if attrs[:is_staff_meal]
          attrs[:staff_meal_approved_by_id] = (approvals["orders.staff_meal"] || require_approval!("orders.staff_meal")).id unless order.is_staff_meal
          attrs[:staff_meal_reason] = order.staff_meal_reason if attrs[:staff_meal_reason].blank?
        else
          attrs[:staff_meal_reason] = nil
          attrs[:staff_meal_approved_by_id] = nil
        end
        attrs
      end

      # A manager PIN sent with the request grants, for this request only, what the till's PIN dialog showed the
      # manager (approval_codes, from the details.permissions of the approval.required it answered) and that the
      # manager holds; anything else still asks. Without approval_codes (a till from before 6 Nov 2026) the PIN
      # unlocks every permission the manager holds, as it did, for one release, and the log says so (R6).
      def collect_approvals
        return {} if params[:approver_pin].blank?
        approver = Auth::PinApproval.find_approver(pin: params[:approver_pin], permission: "app.pos", exclude_membership: current_membership)
        raise Api::Errors::Forbidden.new("approval.invalid", "Manager PIN is wrong") unless approver
        codes = approval_codes
        log_legacy_approval("grants every permission of the PIN's holders") unless codes
        # Each code goes to a holder of this PIN who has it, as at sync replay: two members may share a PIN (made before
        # duplicates were refused), and the first one found must not decide what is approved (final round, sync-auth#7).
        Auth::PinApproval.approvals_for(pin: params[:approver_pin], permissions: codes, exclude_membership: current_membership)
      end
    end
  end
end
