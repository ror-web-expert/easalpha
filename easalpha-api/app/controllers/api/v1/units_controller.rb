module Api
  module V1
    class UnitsController < BaseController
      before_action :authenticate!
      before_action -> { require_permission!("stock.actions", "settings.manage") }, except: :index

      def index
        require_permission!("stock.view", "stock.actions", "stock.waste", "stock.count", "menu.edit")
        Unit.seed_defaults! unless Unit.exists?
        units = Unit.active.order(:kind, :factor_to_base).to_a
        # Each unit's stored pairs ride along ({ to_unit_id => factor }), so a screen converts as Unit#factor_to does:
        # the stored pair first, the base factors only when there is none. 29 Dec 2026 review: the screens had the
        # factor alone, and a unit whose pair differs from it (pet12 at factor 1 with 1 pet12 = 12 pcs stored) showed
        # one bottle's cost on a recipe line the server stores, costs and deducts as twelve.
        pairs = UnitConversion.where(from_unit_id: units.map(&:id)).pluck(:from_unit_id, :to_unit_id, :factor).group_by(&:first)
        render json: { data: units.map { |u| StockSerializers.unit(u).merge(conversions: (pairs[u.id] || []).to_h { |_, to, factor| [ to, factor.to_s("F") ] }) } }
      end

      def create
        u = Unit.create!(params.permit(:code, :name, :kind, :factor_to_base))
        render json: StockSerializers.unit(u), status: :created
      end

      def update
        u = Unit.active.find(params[:id])
        attrs = params.permit(:name, :factor_to_base)
        if attrs.key?(:factor_to_base) && BigDecimal(attrs[:factor_to_base].to_s) != u.factor_to_base
          raise Api::Errors::Conflict.new("unit.standard", "#{u.name} is a standard unit; its size cannot change") if u.standard?
          raise Api::Errors::Conflict.new("unit.base", "#{u.name} is the base unit of its kind; its size is always 1") if u.is_base
        end
        Unit.transaction do
          u.update!(attrs)
          # The stored pair to the base follows the new size, so quantities and costs keep converting alike.
          base = Unit.active.find_by(kind: u.kind, is_base: true)
          UnitConversion.set!(from: u, to: base, factor: u.factor_to_base) if base && base.id != u.id && u.saved_change_to_factor_to_base?
        end
        render json: StockSerializers.unit(u)
      end

      # GET /unit_conversions  SPEC: every stored factor, each direction its own row
      def conversions
        require_permission!("stock.view", "stock.actions", "stock.waste", "stock.count", "menu.edit")
        UnitConversion.seed_defaults!
        render json: { data: UnitConversion.includes(:from_unit, :to_unit).order(:created_at).map { |c| StockSerializers.unit_conversion(c) } }
      end

      # POST /unit_conversions  from_unit_id, to_unit_id, factor  (writes both directions)
      def set_conversion
        from = Unit.active.find(params.require(:from_unit_id))
        to = Unit.active.find(params.require(:to_unit_id))
        rows = UnitConversion.transaction do
          UnitConversion.set!(from: from, to: to, factor: params.require(:factor)).each { |pair| size_follows_pair!(pair) }
        end
        audit!("update", table_name: "unit_conversions", record_id: rows.first.id, after: { from: from.code, to: to.code, factor: params[:factor] })
        render json: { data: rows.map { |c| StockSerializers.unit_conversion(c.reload) } }
      end

      def destroy
        u = Unit.active.find(params[:id])
        raise Api::Errors::Conflict.new("unit.in_use", "Unit is used by stock items") if StockItem.active.where(base_unit_id: u.id).or(StockItem.active.where(purchase_unit_id: u.id)).exists?
        u.update!(archived_at: Time.current)
        head :no_content
      end

      private

      # A custom unit's size and its stored pair with the base unit of its kind are one fact kept in two places.
      # `update` moves the pair with the size; this moves the size with the pair, so Factor to base never parts from
      # what the server converts with (29 Dec 2026 review: pet12 was left at factor 1 and then given 1 pet12 = 12 pcs
      # here, and the two disagreed from then on). The standard units keep their sizes, and a pair between two units
      # that are not a kind's base unit (1 carton = 4 dz) says nothing about either size.
      def size_follows_pair!(pair)
        unit = pair.from_unit
        base = pair.to_unit
        return unless base.is_base && base.archived_at.nil? && unit.kind == base.kind && !unit.is_base && !unit.standard?
        unit.update!(factor_to_base: pair.factor) if unit.factor_to_base != pair.factor
      end
    end
  end
end
