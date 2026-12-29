module Api
  module V1
    class PaymentsController < BaseController
      include OrderBranchGuard # money is taken and given back only on an order of a branch the member works at

      before_action :authenticate!
      before_action :read_only_guard!

      # POST /orders/:order_id/payments  payments: [...], tip_minor, approver_pin?, approval_codes?
      def create
        # A till user who takes orders but not payments (a waiter) pays with a manager's PIN for payments.take, as the
        # till's dialog names it (final round, item 13); without one the answer is approval.required naming it.
        require_permission!("payments.take", "orders.create")
        approver = require_approval!("payments.take")
        order = find_order!(params[:id], Order.includes(items: :modifiers))
        result = Payments::Processor.new(order, actor: current_membership, device: current_device, shift: current_shift)
                                    .call(payments: payments_param, tip_minor: params[:tip_minor].to_i, approvals: discount_approvals(order))
        if approver != current_membership && result.payments.any?(&:previously_new_record?)
          audit!("approve", record: order, approved_by: approver.user, after: { payments_take: true, payment_ids: result.payments.map(&:id) })
        end
        render json: { order: OrderSerializers.full(result.order), payments: result.payments.map { |p| PaymentSerializers.payment(p) }, change_minor: result.change_minor,
                       receipt: result.order.payment_status == "paid" ? Receipts::Builder.build(result.order) : nil }, status: :created
      end

      # POST /orders/:order_id/refunds  amount_minor, method_code, reason, approver_pin, customer_id? (whose account a khata
      # refund of a split order credits; left out, the order's customer), restock? (true: the order was cancelled before
      # it was made, so a full refund puts its items back in stock; left out, the stock stays out as waste).
      # Answers stock_action: returned, waste or none (a part refund, or an order that had taken no stock).
      def refund
        require_permission!("orders.create", "orders.refund")
        order = find_order!(params[:id])
        approver = require_approval!("orders.refund")
        refund = Payments::Refunder.call(order, amount_minor: params.require(:amount_minor).to_i, method_code: params.require(:method_code), reason: params.require(:reason),
                                         actor: current_membership, approver: approver == current_membership ? nil : approver, device: current_device, shift: refund_shift(order), id: params[:refund_id].presence,
                                         customer_id: params[:customer_id].presence, restock: ActiveModel::Type::Boolean.new.cast(params[:restock]) || false)
        render json: { refund: PaymentSerializers.refund(refund), order: OrderSerializers.full(order.reload), stock_action: refund.stock_action }, status: :created
      end

      def index
        require_permission!("payments.take", "reports.view_all", "reports.view_branch")
        scope = Payment.where(branch_id: current_branch.id).order(received_at: :desc)
        scope = scope.where(business_day: params[:business_day]) if params[:business_day].present?
        scope = scope.where(method_code: params[:method_code]) if params[:method_code].present?
        scope = scope.where(shift_id: params[:shift_id]) if params[:shift_id].present?
        rows, cursor = Paginator.call(scope, cursor: params[:cursor], limit: params[:limit], order_column: :received_at)
        render_page(rows, cursor) { |p| PaymentSerializers.payment(p) }
      end

      private

      # The till a refund belongs to. A refund by any other method is the refunder's own shift, as before. A cash
      # refund is cash out of a drawer, so it must name the drawer it leaves: the refunder's own open till, else the
      # one the request names (shift_id; "none" for the company's cash, not a till), else the branch's only open till.
      # 30 Dec 2026, the client's list (refund deducted from sales and not from cash): a cash refund from the admin
      # page by someone with no till open went to the company cash account, so no till's expected cash went down
      # though the notes left a drawer, and the cashier closed short. With several tills open and none named the
      # refund is refused, so the admin page asks.
      def refund_shift(order)
        return current_shift unless PaymentMethod.active.find_by(code: params[:method_code])&.cash?
        open = Shift.open.where(branch_id: order.branch_id)
        if params[:shift_id].present?
          return nil if params[:shift_id].to_s == "none"
          return open.find_by(id: params[:shift_id]) || raise(Api::Errors::Conflict.new("refund.till_closed", "That till is closed now. Choose the till the cash comes from."))
        end
        mine = current_shift
        return mine if mine
        tills = open.order(:opened_at).to_a
        return tills.first if tills.size <= 1
        names = Membership.unscoped.where(id: tills.map(&:cashier_membership_id)).includes(:user).to_h { |m| [ m.id, m.user&.name ] }
        raise Api::Errors::Unprocessable.new("refund.till_required", "#{tills.size} tills are open. Choose the till the cash comes from.",
                                             details: { shifts: tills.map { |s| { id: s.id, cashier_name: names[s.cashier_membership_id], till: s.device&.name } } })
      end

      # The manager whose PIN came with the payment, when the order's manual discounts are above the limit with nobody
      # behind them and the money is taken only with discounts.above_limit (Orders::DiscountLimit.settle!, 29 Dec 2026
      # check). Looked up only for such an order: a PIN that approves the payment alone (a waiter's) is never counted
      # as a wrong PIN. Empty, the processor answers approval.required naming the permission, and the till asks.
      def discount_approvals(order)
        code = Orders::DiscountLimit::ABOVE
        return {} if params[:approver_pin].blank? || !Orders::DiscountLimit.pin_needed?(order, current_membership)
        codes = approval_codes
        return {} unless codes.nil? || codes.include?(code)
        approver = Auth::PinApproval.find_approver(pin: params[:approver_pin], permission: code, exclude_membership: current_membership)
        log_legacy_approval("approves #{code}") if approver && codes.nil?
        approver ? { code => approver } : {}
      end

      def payments_param
        raw = params[:payments]
        raw = raw.to_unsafe_h.values if raw.respond_to?(:to_unsafe_h)
        Array(raw).map { |p| p.respond_to?(:to_unsafe_h) ? p.to_unsafe_h : p.to_h }
      end
    end
  end
end
