module Api
  module V1
    # ARFAPOS Products > Areas: counters the shop sells from, each with its own categories and staff.
    class SellingAreasController < BaseController
      before_action -> { require_permission!("menu.view", "menu.edit", "settings.manage") }, only: :index
      before_action -> { require_permission!("settings.manage", "menu.edit") }, except: :index
      before_action :read_only_guard!, except: :index

      def index
        areas = SellingArea.active.order(:sort_order, :name)
        in_area = areas.flat_map(&:category_ids).uniq
        all_categories = Category.where(archived_at: nil).count
        render json: { data: areas.map { |a| MenuSerializers.selling_area(a) },
                       summary: { areas: areas.size, categories_in_area: in_area.size, staff_in_area: areas.flat_map(&:membership_ids).uniq.size, sold_everywhere: [ all_categories - in_area.size, 0 ].max },
                       enabled: ActiveModel::Type::Boolean.new.cast(current_business.setting("pos.areas.enabled")),
                       sell_only_own: ActiveModel::Type::Boolean.new.cast(current_business.setting("pos.areas.sell_only_own_categories")) }
      end

      def create
        a = SellingArea.create!(area_params)
        audit!("create", record: a, after: MenuSerializers.selling_area(a))
        render json: MenuSerializers.selling_area(a), status: :created
      end

      def update
        a = SellingArea.active.find(params[:id])
        before = MenuSerializers.selling_area(a)
        a.update!(area_params)
        audit!("update", record: a, before: before, after: MenuSerializers.selling_area(a))
        render json: MenuSerializers.selling_area(a)
      end

      def destroy
        a = SellingArea.active.find(params[:id])
        a.update!(archived_at: Time.current)
        Device.where(selling_area_id: a.id).update_all(selling_area_id: nil)
        audit!("delete", record: a)
        head :no_content
      end

      private

      def area_params
        p = params.permit(:name, :limit_tills, :sort_order, category_ids: [], membership_ids: []).to_h.symbolize_keys
        p[:category_ids] = Category.where(id: p[:category_ids]).pluck(:id) if p.key?(:category_ids)
        p[:membership_ids] = Membership.where(id: p[:membership_ids]).pluck(:id) if p.key?(:membership_ids)
        p
      end
    end
  end
end
