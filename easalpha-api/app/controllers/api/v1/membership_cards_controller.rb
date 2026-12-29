module Api
  module V1
    # ARFAPOS Settings > Membership Cards: card types with an automatic discount at the till, and the cards customers hold.
    class MembershipCardsController < BaseController
      READS = %i[types index].freeze
      TYPE_WRITES = %i[create_type update_type destroy_type].freeze
      before_action -> { require_permission!("settings.manage", "customers.view", "customers.manage", "orders.create", "reports.view_all", "MARKETING") }, only: READS
      # A card type is a discount rule, set up by whoever sets up regular discounts and vouchers (MarketingController).
      # customers.manage made and changed them too until 29 Dec 2026, and the default Cashier holds it to add customers:
      # a cashier made a 99% card, gave it to a customer and sold at 1%, with no manager PIN. Giving a customer a card
      # the owner made, and suspending one, stay the desk work customers.manage is for.
      before_action -> { require_permission!("settings.manage", "MARKETING") }, only: TYPE_WRITES
      before_action -> { require_permission!("settings.manage", "customers.manage", "MARKETING") }, except: READS + TYPE_WRITES
      before_action :read_only_guard!, except: READS

      # GET /membership_card_types
      def types
        types = MembershipCardType.where(archived_at: nil).order(:name)
        live = MembershipCard.live.group(:card_type_id).count
        month = current_branch.business_day_for(Time.current).beginning_of_month
        this_month = DiscountApplied.joins(:order).where(kind: "membership", orders: { business_day: month.., status: %w[paid closed refunded] }).sum(:amount_minor)
        render json: { data: types.map { |t| MarketingSerializers.membership_card_type(t, live_holders: live[t.id] || 0) },
                       summary: { active_holders: MembershipCard.live.count, expiring_30: MembershipCard.expiring_within(30).count, types_on: types.count(&:active), discount_this_month_minor: this_month } }
      end

      def create_type
        t = MembershipCardType.create!(type_params)
        audit!("create", record: t, after: MarketingSerializers.membership_card_type(t))
        render json: MarketingSerializers.membership_card_type(t), status: :created
      end

      def update_type
        t = MembershipCardType.where(archived_at: nil).find(params[:id])
        before = MarketingSerializers.membership_card_type(t)
        t.update!(type_params)
        audit!("update", record: t, before: before, after: MarketingSerializers.membership_card_type(t))
        render json: MarketingSerializers.membership_card_type(t)
      end

      def destroy_type
        t = MembershipCardType.where(archived_at: nil).find(params[:id])
        t.update!(archived_at: Time.current, active: false)
        audit!("delete", record: t)
        head :no_content
      end

      # GET /membership_cards?state=live|expiring|expired|suspended|cancelled|all&card_type_id=&q=
      def index
        scope = MembershipCard.includes(:customer, :card_type).order(created_at: :desc)
        scope = scope.where(card_type_id: params[:card_type_id]) if params[:card_type_id].present?
        scope = scope.where(customer_id: Customer.lookup(params[:q]).select(:id)).or(scope.where("membership_cards.number ILIKE ?", "%#{params[:q].to_s.strip}%")) if params[:q].present?
        today = Date.current
        scope = case params[:state].presence || "live"
        when "live" then scope.where(status: "live").where("expires_on IS NULL OR expires_on >= ?", today)
        when "expiring" then scope.where(status: "live").where(expires_on: today..(today + 30))
        when "expired" then scope.where(status: "live").where("expires_on < ?", today)
        when "suspended", "cancelled" then scope.where(status: params[:state])
        else scope
        end
        rows, cursor = paginate(scope)
        render_page(rows, cursor) { |c| MarketingSerializers.membership_card(c) }
      end

      # POST /membership_cards { customer_id, card_type_id, number?, issued_on?, expires_on?, note? }
      def create
        t = MembershipCardType.active.find(params[:card_type_id])
        issued = params[:issued_on].present? ? Date.parse(params[:issued_on]) : Date.current
        expires = params[:expires_on].present? ? Date.parse(params[:expires_on]) : (t.validity_months ? issued >> t.validity_months : nil)
        c = MembershipCard.create!(customer: Customer.find(params[:customer_id]), card_type: t, number: params[:number].presence, issued_on: issued, expires_on: expires, note: params[:note].presence)
        audit!("create", record: c, after: MarketingSerializers.membership_card(c))
        render json: MarketingSerializers.membership_card(c), status: :created
      end

      # PATCH /membership_cards/:id { status?, expires_on?, note? }
      def update
        c = MembershipCard.find(params[:id])
        before = MarketingSerializers.membership_card(c)
        attrs = params.permit(:status, :note).to_h.symbolize_keys
        attrs[:expires_on] = params[:expires_on].present? ? Date.parse(params[:expires_on]) : nil if params.key?(:expires_on)
        c.update!(attrs)
        audit!("update", record: c, before: before, after: MarketingSerializers.membership_card(c))
        render json: MarketingSerializers.membership_card(c)
      end

      private

      def type_params
        p = params.permit(:name, :kind, :value, :validity_months, :max_discount_minor, :min_order_minor, :colour, :active).to_h.symbolize_keys
        p[:validity_months] = p[:validity_months].presence&.to_i if p.key?(:validity_months)
        p[:max_discount_minor] = p[:max_discount_minor].presence&.to_i if p.key?(:max_discount_minor)
        p
      end
    end
  end
end
