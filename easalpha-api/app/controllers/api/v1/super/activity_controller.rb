module Api
  module V1
    module Super
      # The owner panel's Activity page (31 Dec 2026): what every store did, or one store with business_id, and with
      # by=super what EasAlpha's own super admins did. It looks back 30 days; the rows themselves are kept.
      class ActivityController < BaseController
        WINDOW = 30.days
        ZONE = "Asia/Karachi".freeze # the panel's days; the stores' own page keeps its own
        # Written by the system beside the order's own row; listed only when the Section filter asks for them.
        BESIDE_THE_ORDER = %w[order_events order_status_events kitchen_tickets].freeze
        before_action :authenticate_super!

        def index
          scope = AuditLog.where("occurred_at >= ?", WINDOW.ago)
          scope = params[:by] == "super" ? scope.by_super_admin : scope.where(super_admin_id: nil).where.not(business_id: nil)
          scope = scope.where(business_id: params[:business_id]) if params[:business_id].present?
          scope = scope.where("table_name IS NULL OR table_name NOT IN (?)", BESIDE_THE_ORDER) if params[:table_name].blank?
          rows, cursor = Paginator.call(AuditLog.filtered(scope, params, zone: ZONE), cursor: params[:cursor], limit: params[:limit], order_column: :occurred_at)
          names = User.where(id: rows.flat_map { |a| [ a.user_id, a.approved_by_user_id ] }.compact.uniq).pluck(:id, :name).to_h
          admins = SuperAdmin.where(id: rows.filter_map(&:super_admin_id).uniq).pluck(:id, :name).to_h
          stores = Business.where(id: rows.filter_map(&:business_id).uniq).pluck(:id, :name).to_h
          branches = Branch.unscoped.where(id: rows.filter_map(&:branch_id).uniq).pluck(:id, :name).to_h
          devices = Device.unscoped.where(id: rows.filter_map(&:device_id).uniq).pluck(:id, :name).to_h
          render_page(rows, cursor) do |a|
            Serializers.audit_log(a, names: names, support_names: admins).merge(user_name: a.super_admin_id ? admins[a.super_admin_id] : names[a.user_id], branch_name: branches[a.branch_id], device_name: devices[a.device_id],
                                                                                              business: a.business_id && { id: a.business_id, name: stores[a.business_id] })
          end
        end

        # GET /super/activity/options  the filters' choices: every store by name, every action with its label, and the sections seen.
        def options
          tables = AuditLog.where("occurred_at >= ?", WINDOW.ago).distinct.pluck(:table_name).compact
          render json: { sections: tables.map { |t| { table: t, label: AuditLog.entity_label(t) } }.sort_by { |s| s[:label] }, businesses: Business.order(:name).pluck(:id, :name).map { |id, name| { id: id, name: name } }, actions: AuditLog::ACTIONS, action_labels: AuditLog::ACTION_LABELS, days: WINDOW.in_days.to_i }
        end
      end
    end
  end
end
