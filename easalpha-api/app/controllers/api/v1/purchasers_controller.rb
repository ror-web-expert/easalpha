module Api
  module V1
    # ARFAPOS Purchasing > Purchasers: the people who do the buying, named on each purchase order.
    class PurchasersController < BaseController
      before_action -> { require_permission!("purchasing.manage", "suppliers.manage", "stock.view", "finance.view", "reports.view_all", "PURCHASE_ORDERS") }, only: :index
      before_action -> { require_permission!("purchasing.manage", "suppliers.manage", "settings.manage") }, except: :index
      before_action :read_only_guard!, except: :index

      def index
        scope = Purchaser.includes(:membership).order(:name)
        scope = scope.where("purchasers.name ILIKE :q OR purchasers.phone ILIKE :q", q: "%#{params[:q].to_s.strip}%") if params[:q].present?
        scope = case params[:status] when "retired" then scope.retired when "all" then scope else scope.active end
        all = Purchaser.all
        render json: { data: scope.map { |p| SupplierSerializers.purchaser(p) }, summary: { purchasers: all.count, active: all.active.count, linked_to_staff: all.where.not(membership_id: nil).count } }
      end

      def create
        p = Purchaser.create!(purchaser_params)
        audit!("create", record: p, after: SupplierSerializers.purchaser(p))
        render json: SupplierSerializers.purchaser(p), status: :created
      end

      def update
        p = Purchaser.find(params[:id])
        before = SupplierSerializers.purchaser(p)
        attrs = purchaser_params
        attrs[:retired_at] = ActiveModel::Type::Boolean.new.cast(params[:active]) ? nil : (p.retired_at || Time.current) if params.key?(:active)
        p.update!(attrs)
        audit!("update", record: p, before: before, after: SupplierSerializers.purchaser(p))
        render json: SupplierSerializers.purchaser(p)
      end

      def destroy
        p = Purchaser.find(params[:id])
        raise Api::Errors::Conflict.new("purchaser.in_use", "This purchaser is named on purchase orders; retire them instead") if PurchaseOrder.where(purchaser_id: p.id).exists?
        p.destroy!
        audit!("delete", record: p)
        head :no_content
      end

      private

      def purchaser_params
        p = params.permit(:name, :phone, :membership_id).to_h.symbolize_keys
        p[:membership_id] = Membership.find_by(id: p[:membership_id])&.id if p.key?(:membership_id)
        p
      end
    end
  end
end
