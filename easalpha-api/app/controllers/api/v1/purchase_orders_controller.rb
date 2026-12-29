module Api
  module V1
    class PurchaseOrdersController < BaseController
      include PurchasingBranchGuard # an order is loaded with find_purchase_order!, which refuses one of a branch the member does not work at
      before_action :authenticate!
      # SPEC Purchase Orders (9): each step of create, receive and pay has its own permission.
      before_action -> { require_permission!("PURCHASE_ORDERS", "stock.view") }, only: %i[index show summary]
      before_action -> { require_permission!("PO_CREATE") }, only: :create
      before_action -> { require_permission!("PO_EDIT") }, only: %i[update send_order cancel close]
      before_action -> { require_permission!("PO_DELETE") }, only: :destroy
      before_action -> { require_permission!("PO_RECEIVE") }, only: :receive
      before_action -> { require_permission!("PO_PAYMENT") }, only: :pay
      before_action :read_only_guard!, except: %i[index show summary]

      def index
        scope = PurchaseOrder.includes(:supplier, :lines).where(branch_id: current_branch.id).order(created_at: :desc)
        scope = scope.where(status: params[:status]) if params[:status].present?
        scope = scope.where(status: %w[sent partial]) if params[:open] == "true"
        scope = scope.where(supplier_id: params[:supplier_id]) if params[:supplier_id].present?
        scope = scope.where(purchaser_id: params[:purchaser_id]) if params[:purchaser_id].present?
        scope = scope.where(id: searched_ids(params[:q])) if params[:q].present? # SPEC: search PO number, product or SKU
        scope = scope.where(created_at: Date.parse(params[:from]).beginning_of_day..) if params[:from].present?
        scope = scope.where(created_at: ..Date.parse(params[:to]).end_of_day) if params[:to].present?
        # Against what the order's receipts billed, the same figure its Payment badge uses (PurchaseOrder::PAYABLE_SQL).
        scope = scope.where("purchase_orders.paid_minor <= 0") if params[:payment] == "unpaid"
        scope = scope.where("purchase_orders.paid_minor > 0 AND purchase_orders.paid_minor < #{PurchaseOrder::PAYABLE_SQL}") if params[:payment] == "partial"
        scope = scope.where("purchase_orders.paid_minor > 0 AND purchase_orders.paid_minor >= #{PurchaseOrder::PAYABLE_SQL}") if params[:payment] == "paid"
        rows, cursor = paginate(scope)
        payables = PurchaseOrder.payable_by_id(rows.map(&:id))
        render_page(rows, cursor) { |po| SupplierSerializers.purchase_order(po, payables: payables) }
      end

      # GET /purchase_orders/summary  SPEC KPI tiles: total POs, drafts, received and total value
      def summary
        scope = PurchaseOrder.where(branch_id: current_branch.id)
        scope = scope.where(created_at: Date.parse(params[:from]).beginning_of_day..) if params[:from].present?
        scope = scope.where(created_at: ..Date.parse(params[:to]).end_of_day) if params[:to].present?
        by_status = scope.group(:status).count
        render json: { total: scope.count, drafts: by_status["draft"] || 0, open: (by_status["sent"] || 0) + (by_status["partial"] || 0), received: by_status["received"] || 0, cancelled: by_status["cancelled"] || 0,
                       total_value_minor: scope.where.not(status: "cancelled").sum(:total_minor), paid_minor: scope.where.not(status: "cancelled").sum(:paid_minor),
                       cancelled_paid_minor: scope.where(status: "cancelled").sum(:paid_minor), by_status: by_status }
      end

      # POST /purchase_orders/:id/pay { amount_minor, method_code, reference?, note? }  (SPEC: create -> receive -> pay)
      def pay
        po = find_purchase_order!(params[:id], PurchaseOrder.includes(:supplier))
        raise Api::Errors::Conflict.new("purchase_order.status", "A #{po.status} order cannot be paid") if po.status.in?(%w[draft cancelled])
        sp = Purchasing::Payments.record!(po.supplier, amount_minor: params.require(:amount_minor).to_i, method_code: params.require(:method_code), actor: current_membership, branch: current_branch,
                                          shift: current_shift, reference: params[:reference], note: params[:note], purchase_order_id: po.id, paid_on: params[:paid_on].present? ? Date.parse(params[:paid_on]) : nil)
        render json: { payment: SupplierSerializers.payment(sp), purchase_order: SupplierSerializers.purchase_order(po.reload, full: true) }, status: :created
      end

      def show
        render json: SupplierSerializers.purchase_order(find_purchase_order!(params[:id], PurchaseOrder.includes(:supplier, lines: %i[stock_item unit], goods_receipts: %i[supplier lines])), full: true)
      end

      # POST /purchase_orders { supplier_id, expected_on, note, lines: [{stock_item_id, unit_id, quantity, unit_cost_minor}], send: true }
      def create
        po = Purchasing::Orders.create!(po_params, lines: lines_param, actor: current_membership, branch: current_branch)
        Purchasing::Orders.send!(po) if ActiveModel::Type::Boolean.new.cast(params[:send])
        audit!("create", record: po, after: { number: po.number, total_minor: po.total_minor })
        render json: SupplierSerializers.purchase_order(po.reload, full: true), status: :created
      end

      def update
        po = find_purchase_order!(params[:id])
        raise Api::Errors::Conflict.new("purchase_order.status", "Only a draft can be edited") unless po.draft?
        po.update!(po_params.except(:supplier_id))
        Purchasing::Orders.replace_lines!(po, lines_param) if params.key?(:lines)
        render json: SupplierSerializers.purchase_order(po.reload, full: true)
      end

      def send_order
        po = find_purchase_order!(params[:id])
        Purchasing::Orders.send!(po)
        render json: SupplierSerializers.purchase_order(po.reload, full: true)
      end

      def cancel
        po = find_purchase_order!(params[:id])
        Purchasing::Orders.cancel!(po, reason: params[:reason])
        render json: SupplierSerializers.purchase_order(po.reload, full: true)
      end

      # POST /purchase_orders/:id/close { reason? }  ends a partly received order whose rest will not come
      def close
        po = find_purchase_order!(params[:id])
        Purchasing::Orders.close!(po, reason: params[:reason])
        render json: SupplierSerializers.purchase_order(po.reload, full: true)
      end

      # POST /purchase_orders/:id/receive { section_id?, invoice_ref?, received_on?, lines?: [{purchase_order_line_id, quantity, unit_cost_minor, batch_no, expires_on}] }
      # The receipt belongs to the order's own branch, whichever branch the request works in: it was filed under the
      # session's branch before, so an order of one branch opened from the supplier ledger while working in another
      # put its goods into the other branch's default section (29 Dec 2026 review).
      def receive
        po = find_purchase_order!(params[:id], PurchaseOrder.includes(:branch, lines: %i[stock_item unit]))
        grn = Purchasing::Orders.receive!(po, actor: current_membership, branch: po.branch, section: purchasing_section!(po.branch), lines: params[:lines].present? ? lines_param : nil, invoice_ref: params[:invoice_ref],
                                          received_on: params[:received_on].present? ? Date.parse(params[:received_on]) : nil, note: params[:note])
        render json: { receipt: SupplierSerializers.goods_receipt(grn, full: true), purchase_order: SupplierSerializers.purchase_order(po.reload, full: true) }, status: :created
      end

      def destroy
        po = find_purchase_order!(params[:id])
        raise Api::Errors::Conflict.new("purchase_order.status", "Only a draft can be deleted") unless po.draft?
        po.destroy!
        head :no_content
      end

      private

      def po_params = params.permit(:supplier_id, :expected_on, :note, :purchaser_id).to_h.symbolize_keys

      # "PO-12" or "12" finds the order by number; any other text finds orders with a line whose item name or SKU contains it.
      def searched_ids(q)
        text = q.to_s.strip
        number = text.sub(/\APO-?/i, "")
        by_number = number.match?(/\A\d+\z/) ? PurchaseOrder.where(number: number.to_i).select(:id) : PurchaseOrder.none
        by_item = PurchaseOrderLine.joins(:stock_item).where("stock_items.name ILIKE :q OR stock_items.sku ILIKE :q", q: ApplicationRecord.contains_pattern(text)).select(:purchase_order_id)
        PurchaseOrder.where(id: by_number).or(PurchaseOrder.where(id: by_item)).select(:id)
      end

      def lines_param
        Array(params[:lines]).map { |l| l.respond_to?(:to_unsafe_h) ? l.to_unsafe_h.symbolize_keys : l.to_h.symbolize_keys }
      end
    end
  end
end
