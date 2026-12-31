module Api
  module V1
    module Super
      # The owner panel's Activity page (31 Dec 2026): what every store did, or one store with business_id, and with
      # by=super what EasAlpha's own super admins did. It looks back 30 days; the rows themselves are kept.
      class ActivityController < BaseController
        WINDOW = 30.days
        ZONE = "Asia/Karachi".freeze # the panel's days; the stores' own page keeps its own
        before_action :authenticate_super!

        def index
          scope = AuditLog.where("occurred_at >= ?", WINDOW.ago)
          scope = params[:by] == "super" ? scope.by_super_admin : scope.where(super_admin_id: nil).where.not(business_id: nil)
          scope = scope.where(business_id: params[:business_id]) if params[:business_id].present?
          rows, cursor = Paginator.call(AuditLog.filtered(scope, params, zone: ZONE), cursor: params[:cursor], limit: params[:limit], order_column: :occurred_at)
          names = User.where(id: rows.flat_map { |a| [ a.user_id, a.approved_by_user_id ] }.compact.uniq).pluck(:id, :name).to_h
          admins = SuperAdmin.where(id: rows.filter_map(&:super_admin_id).uniq).pluck(:id, :name).to_h
          stores = Business.where(id: rows.filter_map(&:business_id).uniq).pluck(:id, :name).to_h
          render_page(rows, cursor) do |a|
            Serializers.audit_log(a, names: names, support_names: admins).merge(user_name: a.super_admin_id ? admins[a.super_admin_id] : names[a.user_id], business: a.business_id && { id: a.business_id, name: stores[a.business_id] })
          end
        end

        # GET /super/activity/options  the filters' choices: every store by name, and every action with its label.
        def options
          render json: { businesses: Business.order(:name).pluck(:id, :name).map { |id, name| { id: id, name: name } }, actions: AuditLog::ACTIONS, action_labels: AuditLog::ACTION_LABELS, days: WINDOW.in_days.to_i }
        end
      end
    end
  end
end
