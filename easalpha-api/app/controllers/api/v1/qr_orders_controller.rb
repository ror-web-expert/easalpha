module Api
  module V1
    # Cashier side of QR ordering: pending orders to accept or reject, and table requests to handle.
    class QrOrdersController < BaseController
      include OrderBranchGuard # accept and reject take an order by id: only one of a branch the member works at

      before_action :authenticate!
      # 29 Dec 2026 review: kitchen.view was let through here, so a kitchen-only login (the Kitchen role, or KDS alone)
      # read guests' phones and addresses in this queue and accepted or rejected their orders. The queue is the
      # till's: only a session that takes orders (waiters, cashiers, managers) opens it.
      before_action -> { require_permission!("orders.create") }
      before_action :read_only_guard!, except: %i[index show requests]

      # GET /qr_orders?status=pending
      def index
        # QR table orders and website orders share the accept-or-reject queue; ?source=qr|online narrows it. A guest's
        # round on a table a waiter opened at the till waits here too (F4): qr_status is set only by guests' orders.
        status = params[:status].presence || "pending"
        scope = Order.includes(:dining_table, :items, :address, :customer).where(branch_id: current_branch.id).where.not(qr_status: nil).order(created_at: :desc)
        scope = scope.where(source: params[:source] == "qr" ? %w[qr till] : params[:source]) if params[:source].present?
        scope = scope.where(qr_status: status)
        today = current_branch.business_day_for(Time.current)
        # What waits is shown from yesterday's business day too: a round added after the day ended, to an order begun before.
        scope = status == "pending" ? scope.where(business_day: (today - 1)..) : scope.on_day(today) unless params[:all_days] == "true"
        rows, cursor = paginate(scope)
        render_page(rows, cursor) do |o|
          OrderSerializers.summary(o).merge(qr_status: o.qr_status, guest_name: o.guest_name, address_text: o.address&.to_s.presence || o.delivery_address, guest_phone: phone_of(o), notes: o.notes,
                                            waiting_items: Qr::Ordering.waiting_round(o, o.items).map { |i| { name: i.name_snapshot, quantity: i.quantity.to_s("F").sub(/\.0+\z/, "") } })
        end
      end

      # GET /qr_orders/:id: one guest's order on its own page, where it is approved or rejected (31 Dec 2026). It
      # answers for an order already handled too, so a second till that opens it reads what became of it.
      def show
        order = find_order!(params[:id])
        waiting = order.qr_status == "pending" ? Qr::Ordering.waiting_round(order) : []
        render json: OrderSerializers.full(order).merge(qr_status: order.qr_status, guest_phone: phone_of(order), waiting_item_ids: waiting.map(&:id))
      end

      def accept
        order = find_order!(params[:id])
        Qr::Ordering.accept!(order, actor: current_membership, device: current_device)
        audit!("qr_accept", record: order)
        render json: OrderSerializers.full(order.reload)
      end

      def reject
        order = find_order!(params[:id])
        Qr::Ordering.reject!(order, actor: current_membership, reason: params[:reason].presence || "not accepted")
        audit!("qr_reject", record: order, after: { reason: params[:reason] })
        render json: OrderSerializers.full(order.reload)
      end

      # GET /qr_orders/requests?open=true
      def requests
        scope = TableRequest.includes(:table).where(branch_id: current_branch.id).order(requested_at: :desc)
        scope = scope.open if params[:open] != "false"
        render json: { data: scope.limit(200).map { |r| { id: r.id, table_id: r.table_id, table_code: r.table.code, kind: r.kind, guest_name: r.guest_name, note: r.note, requested_at: r.requested_at, handled_at: r.handled_at, handled_by_membership_id: r.handled_by_membership_id } } }
      end

      def handle_request
        r = TableRequest.find(params[:id])
        r.update!(handled_at: Time.current, handled_by_membership_id: current_membership.id) if r.handled_at.nil?
        render json: { id: r.id, handled_at: r.handled_at }
      end

      private

      # An order that went onto the storefront's own customer record keeps the phone there, not on the order.
      def phone_of(order) = order.guest_phone.presence || order.customer&.phone
    end
  end
end
