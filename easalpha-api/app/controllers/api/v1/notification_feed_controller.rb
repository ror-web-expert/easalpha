module Api
  module V1
    # ARFAPOS Notifications (24 Dec 2026): the alert feed behind Settings, Notifications. Tabs All | Unread | Stock
    # Alerts | Expiry Alerts, each page carrying the four tab counts; a stock alert row names the item, its SKU and the
    # quantity on hand now (read from the item the alert links to), with a severity. Clear All and Delete remove rows:
    # a person's own rows always, business-wide rows (user_id nil) with settings.manage.
    class NotificationFeedController < BaseController
      before_action :authenticate!

      STOCK_KINDS = %w[low_stock negative_stock out_of_stock].freeze
      EXPIRY_KINDS = %w[expiry expiring batch_expiry].freeze
      SEVERITY = { "negative_stock" => "danger", "big_void" => "danger", "low_stock" => "warning", "cash_short" => "warning", "out_of_stock" => "warning", "expiry" => "warning" }.freeze

      # GET /notifications/feed?tab=all|unread|stock|expiry
      def index
        rows, cursor = paginate(tab_scope(params[:tab]))
        items = stock_items_for(rows)
        render json: { data: rows.map { |n| row(n, items) }, next_cursor: cursor, counts: counts }
      end

      # DELETE /notifications/:id
      def destroy
        n = visible.find(params[:id])
        refuse_business_wide!(n)
        n.destroy!
        head :no_content
      end

      # POST /notifications/clear_all  { tab }  removes every row the tab shows
      def clear_all
        scope = tab_scope(params[:tab])
        scope = scope.where(user_id: current_user.id) unless current_membership.can?("settings.manage")
        deleted = scope.delete_all
        render json: { deleted: deleted, counts: counts }
      end

      private

      def visible = Notification.where(user_id: [ nil, current_user.id ])

      def tab_scope(tab)
        case tab.to_s
        when "unread" then visible.unread
        when "stock" then visible.where(kind: STOCK_KINDS)
        when "expiry" then visible.where(kind: EXPIRY_KINDS)
        else visible
        end
      end

      def counts
        { all: visible.count, unread: visible.unread.count, stock: visible.where(kind: STOCK_KINDS).count, expiry: visible.where(kind: EXPIRY_KINDS).count }
      end

      def refuse_business_wide!(n)
        return if n.user_id == current_user.id || current_membership.can?("settings.manage")
        raise Api::Errors::Forbidden.new("permission.denied", "Missing permission: settings.manage")
      end

      # Stock alerts link to /inventory/items/:id (low stock) or /stock/items/:id (below zero); the item gives the name
      # and SKU, its levels the quantity on hand now.
      ITEM_LINK = %r{/(?:inventory|stock)/items/([0-9a-f-]{36})}
      def stock_items_for(rows)
        ids = rows.select { |n| STOCK_KINDS.include?(n.kind) }.filter_map { |n| n.link.to_s[ITEM_LINK, 1] }.uniq
        return {} if ids.empty?
        on_hand = StockLevel.where(stock_item_id: ids).group(:stock_item_id).sum(:quantity)
        StockItem.where(id: ids).includes(:base_unit).index_by(&:id).transform_values do |item|
          { id: item.id, name: item.name, sku: item.sku, on_hand: on_hand[item.id].to_d.to_s("F"), unit: item.base_unit&.code, minimum: item.minimum_qty.to_s("F") }
        end
      end

      def row(n, items)
        item = items[n.link.to_s[ITEM_LINK, 1]]
        Serializers.notification(n).merge(severity: SEVERITY[n.kind] || "info", item: item)
      end
    end
  end
end
