module Api
  module V1
    # ARFAPOS "people" screens (24 Dec 2026): the Customers Duplicates tab, Cashier Sessions (till shifts with cards and
    # filters), Sign out of all devices on the staff lists, and the per-rider deliveries, charges and vault totals for
    # Delivery Boy Management and Rider Vault. Totals are summed on the server over the same scope as the rows.
    class PeopleController < BaseController
      before_action :authenticate!

      # GET /customers/duplicate_groups
      def customer_duplicates
        require_permission!("customers.view", "customers.manage", "orders.create")
        render json: { data: People::CustomerDuplicates.groups }
      end

      # GET /staff/cashier_sessions?from&to&status=open|closed&settlement=pending|settled&cashier_membership_id&q&sort=login|logout|duration&limit
      def cashier_sessions
        require_permission!("shifts.any", "reports.view_all", "reports.view_branch", "staff.manage")
        from, to = range
        render json: People::CashierSessions.call(branch: current_branch, business: current_business, from: from, to: to, status: params[:status], settlement: params[:settlement],
                                                   cashier_id: params[:cashier_membership_id], q: params[:q], sort: params[:sort], limit: params[:limit] || 100)
      end

      # POST /staff/:id/revoke_sessions  Sign out of all devices: every live session of that member stops at once
      def revoke_sessions
        require_permission!("staff.manage")
        read_only_guard!
        m = Membership.includes(:user, :role).find(params[:id])
        guard_member!(m) # a manager signed the owner out of every device (29 Dec 2026 check)
        tokens = RefreshToken.where(membership_id: m.id).valid.to_a
        tokens.each(&:revoke!)
        audit!("logout", record: m, after: { revoked_by: current_user.id, sessions: tokens.size, all_devices: true })
        render json: { revoked: tokens.size }
      end

      # GET /riders/summary?from&to  deliveries, charges and vault movements in the range
      def rider_summary
        require_permission!("RIDERS", "RIDER_VIEW", "DUMMY_RIDER_VIEW", "orders.create", "reports.view_all", "cash.in_out", "shifts.any", "staff.manage")
        from, to = range
        # A rider switched off (not deleted) still counts: the cash they hold is the company's (29 Dec 2026 review).
        scope = Rider.where(archived_at: nil)
        scope = scope.where("branch_id = ? OR branch_id IS NULL", current_branch.id) unless params[:all_branches] == "true"
        render json: People::RiderSummary.call(from: from, to: to, rider_ids: scope.pluck(:id))
      end

      private

      # The same window the reports use: business days, today by default, at most 366 days.
      def range
        today = current_branch.business_day_for(Time.current)
        from = params[:from].present? ? Date.parse(params[:from]) : today
        to = params[:to].present? ? Date.parse(params[:to]) : from
        raise Api::Errors::BadRequest.new("report.range", "Range cannot exceed 366 days") if (to - from).to_i > 366
        [ from, to ]
      rescue Date::Error
        raise Api::Errors::BadRequest.new("report.range", "Dates must be YYYY-MM-DD")
      end
    end
  end
end
