module Api
  module V1
    # SPEC Audit Logs: filter by date range, actor, action and entity; a Search Insights tab; CSV through /exports/audit_logs.
    class AuditLogsController < BaseController
      before_action -> { require_permission!("audit.view", "reports.view_all") }

      def index
        rows, cursor = Paginator.call(filtered, cursor: params[:cursor], limit: params[:limit], order_column: :occurred_at)
        names = User.where(id: rows.flat_map { |a| [ a.user_id, a.approved_by_user_id ] }.compact.uniq).pluck(:id, :name).to_h
        render_page(rows, cursor) { |a| Serializers.audit_log(a, names: names) }
      end

      # GET /audit_logs/entities  the entity types seen in this business and every action with its label, for the filter.
      # entity_labels names each table as a person reads it ("Order items", "Staff"), not as the database does (S13).
      def entities
        tables = AuditLog.for_store(current_business).distinct.order(:table_name).pluck(:table_name).compact
        render json: { data: tables, entity_labels: tables.to_h { |t| [ t, AuditLog.entity_label(t) ] },
                       actions: AuditLog::ACTIONS, action_labels: AuditLog::ACTION_LABELS }
      end

      # GET /audit_logs/insights?from&to  counts by action, actor and entity for the range. Like
      # the list, without what an EasAlpha super admin did.
      def insights
        scope = filtered
        by_actor = scope.group(:user_id).count
        names = User.where(id: by_actor.keys.compact).pluck(:id, :name).to_h
        render json: {
          total: scope.count,
          by_action: scope.group(:action).order(Arel.sql("count_all desc")).count,
          by_entity: scope.group(:table_name).order(Arel.sql("count_all desc")).limit(30).count,
          by_actor: by_actor.sort_by { |uid, n| [ -n, uid ? 0 : 1, uid.to_s ] }.first(30)
                            .map { |uid, n| { user_id: uid, name: names[uid] || (uid ? "Unknown" : "System"), count: n } },
          by_day: scope.group(Arel.sql("date_trunc('day', occurred_at)")).order(Arel.sql("date_trunc('day', occurred_at)")).count.transform_keys { |d| d.to_date.iso8601 }
        }
      end

      private

      def filtered = AuditLog.filtered(AuditLog.for_store(current_business), params)
    end
  end
end
