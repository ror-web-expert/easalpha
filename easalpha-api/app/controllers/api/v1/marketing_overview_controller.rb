module Api
  module V1
    # ARFAPOS Loyalty Points and Vouchers pages (24 Dec 2026): the summary cards and the Customer Points / Points History
    # tabs. Read only; the writes stay on LoyaltyController and MarketingController.
    class MarketingOverviewController < BaseController
      before_action :authenticate!
      before_action -> { require_permission!("settings.manage", "customers.view", "orders.create", "reports.view_all", "MARKETING") }

      MOVEMENTS = { "earned" => "earn", "redeemed" => "redeem", "adjusted" => "adjust", "reversed" => %w[refund expire] }.freeze

      # GET /loyalty/overview  cards: Active Rules | Customers with Points | Total Points Issued | Total Points Redeemed
      def loyalty
        s = Loyalty.settings(current_business)
        rules = (ActiveModel::Type::Boolean.new.cast(s["loyalty_enabled"]) ? 1 : 0) + (s["birthday_discount_percent"].to_i.positive? ? 1 : 0)
        render json: { active_rules: rules, customers_with_points: Customer.active.where("loyalty_points > 0").count,
                       issued: LoyaltyTransaction.where(kind: "earn").sum(:points), redeemed: -LoyaltyTransaction.where(kind: "redeem").sum(:points),
                       outstanding: Customer.active.sum(:loyalty_points), redemption_options: LoyaltyRedemptionOption.active.count }
      end

      # GET /loyalty/customers?q=  customers holding points, most first
      def loyalty_customers
        scope = Customer.active.where("loyalty_points > 0")
        scope = scope.merge(Customer.lookup(params[:q])) if params[:q].present?
        rows, cursor = Paginator.call(scope.order(loyalty_points: :desc, created_at: :desc), cursor: params[:cursor], limit: params[:limit], order_column: :created_at)
        last = LoyaltyTransaction.where(customer_id: rows.map(&:id)).group(:customer_id).maximum(:occurred_at)
        earned = LoyaltyTransaction.where(customer_id: rows.map(&:id), kind: "earn").group(:customer_id).sum(:points)
        value = Loyalty.settings(current_business)["loyalty_point_value_minor"].to_i
        render json: { data: rows.map { |c| { id: c.id, name: c.name, phone: c.phone, khata_no: c.khata_no, points: c.loyalty_points, value_minor: c.loyalty_points * value, earned_total: earned[c.id] || 0, last_movement_at: last[c.id] } }, next_cursor: cursor }
      end

      # GET /loyalty/history?movement=earned|redeemed|adjusted|reversed&q=  every points movement, newest first
      def loyalty_history
        scope = LoyaltyTransaction.includes(:customer)
        scope = scope.where(kind: MOVEMENTS[params[:movement]] || params[:movement]) if params[:movement].present?
        scope = scope.where(customer_id: Customer.lookup(params[:q]).select(:id)) if params[:q].present?
        rows, cursor = Paginator.call(scope, cursor: params[:cursor], limit: params[:limit], order_column: :occurred_at)
        labels = Order.where(id: rows.map(&:order_id).compact).to_h { |o| [ o.id, o.label ] }
        names = Membership.unscoped.includes(:user).where(id: rows.map(&:by_membership_id).compact.uniq).index_by(&:id)
        render json: { data: rows.map { |t| { id: t.id, at: t.occurred_at, customer_id: t.customer_id, customer: t.customer&.name, kind: t.kind, points: t.points, balance_after: t.balance_after, order_id: t.order_id, order: labels[t.order_id], note: t.note, by: names[t.by_membership_id]&.user&.name } }, next_cursor: cursor }
      end

      # GET /vouchers/overview  cards: Codes | Sent | Times used
      def vouchers
        # A public code's redemptions each make a Voucher row as well (Marketing::Vouchers.redeem!), so one count covers both kinds.
        live = Voucher.joins(:voucher_batch).where(voucher_batches: { archived_at: nil })
        render json: { codes: live.count, sent: live.where.not(sent_at: nil).count, used: live.where.not(redeemed_at: nil).count }
      end
    end
  end
end
