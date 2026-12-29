module Api
  module V1
    class DeliveryZonesController < BaseController
      before_action :authenticate!
      before_action -> { require_permission!("settings.manage", "orders.create", "menu.view") }, only: %i[index quote]
      before_action -> { require_permission!("settings.manage") }, except: %i[index quote]

      def index
        scope = kept.where(branch_id: params[:branch_id].presence || current_branch.id).order(:charge_minor, :name)
        render json: { data: scope.map { |z| DeliverySerializers.zone(z) } }
      end

      # GET /delivery_zones/quote?text=  charge for an address text (area, city)
      def quote = render(json: Deliveries::Manager.quote(branch: current_branch, text: params[:text].to_s))

      def create
        z = DeliveryZone.create!(zone_params.merge(branch_id: params[:branch_id].presence || current_branch.id))
        render json: DeliverySerializers.zone(z), status: :created
      end

      def update
        z = kept.find(params[:id])
        z.update!(zone_params)
        render json: DeliverySerializers.zone(z)
      end

      def destroy
        kept.find(params[:id]).update!(archived_at: Time.current, active: false)
        head :no_content
      end

      private

      # 29 Dec 2026 review: this screen listed and found active zones only, so a zone whose Active switch was turned
      # off left the page for good and could not be switched on again. Switched off is not archived: the screen works
      # on every zone that is not archived, and the quote and the till keep reading active zones (DeliveryZone.active).
      def kept = DeliveryZone.where(archived_at: nil)

      def zone_params
        p = params.permit(:name, :charge_minor, :min_order_minor, :eta_minutes, :active, areas: [], polygon: [])
        p[:areas] = Array(p[:areas]).map(&:to_s).map(&:strip).reject(&:blank?) if p.key?(:areas)
        p
      end
    end
  end
end
