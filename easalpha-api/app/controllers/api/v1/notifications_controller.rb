module Api
  module V1
    class NotificationsController < BaseController
      before_action :authenticate!

      def index
        rows, cursor = paginate(Notification.visible_to(current_membership))
        render_page(rows, cursor) { |n| Serializers.notification(n) }
      end

      def read
        n = Notification.visible_to(current_membership).find(params[:id])
        n.update!(read_at: Time.current)
        render json: Serializers.notification(n)
      end
    end
  end
end
