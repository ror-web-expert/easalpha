module Api
  module V1
    class PurchaseReturnsController < BaseController
      include PurchasingBranchGuard # a return, and the receipt it names, are refused when they belong to a branch the member does not work at
      before_action :authenticate!
      before_action -> { require_permission!("PURCHASE_ORDERS", "PO_RETURN", "stock.view") }, only: %i[index show summary]
      before_action -> { require_permission!("PO_RETURN") }, only: :create # SPEC: returns have their own permission
      before_action :read_only_guard!, only: :create

      # GET /purchase_returns?supplier_id=&settlement=credit_note|cash_refund&q=&from=&to=  (SPEC: Date | Search | Type)
      def index
        rows, cursor = paginate(filtered.includes(:supplier).order(created_at: :desc))
        render_page(rows, cursor) { |r| SupplierSerializers.purchase_return(r) }
      end

      # GET /purchase_returns/summary  SPEC cards: Total Returns | Total Returned | Credit Notes | Cash Refunds, over the same filters.
      def summary
        scope = filtered
        by_kind = scope.group(:settlement).sum(:amount_minor)
        counts = scope.group(:settlement).count
        render json: { total: scope.count, returned_minor: scope.sum(:amount_minor), credit_notes: counts["credit_note"] || 0, credit_notes_minor: by_kind["credit_note"] || 0,
                       cash_refunds: counts["cash_refund"] || 0, cash_refunds_minor: by_kind["cash_refund"] || 0 }
      end

      def show = render(json: SupplierSerializers.purchase_return(guard_branch!(PurchaseReturn.includes(:supplier, lines: %i[stock_item unit]).find(params[:id]), "purchase return"), full: true))

      # POST /purchase_returns { supplier_id, goods_receipt_id?, section_id?, reason, settlement (credit_note|cash_refund), method_code?, lines: [{stock_item_id, unit_id, quantity, unit_cost_minor}] }
      # A return is filed at the branch the request works in. One that names a receipt of another branch is refused
      # there (422 purchase_return.receipt_branch, Purchasing::Returns.check_receipt_branch!), also for a member who
      # may work at both.
      def create
        find_goods_receipt!(params[:goods_receipt_id]) if params[:goods_receipt_id].present?
        ret = Purchasing::Returns.create!(params.permit(:supplier_id, :goods_receipt_id, :reason, :settlement, :method_code).to_h.symbolize_keys, lines: lines_param, actor: current_membership, branch: current_branch, section: purchasing_section!(current_branch), shift: current_shift)
        render json: SupplierSerializers.purchase_return(ret.reload, full: true), status: :created
      end

      private

      def filtered
        scope = PurchaseReturn.where(branch_id: current_branch.id, status: "posted")
        scope = scope.where(supplier_id: params[:supplier_id]) if params[:supplier_id].present?
        scope = scope.where(settlement: params[:settlement]) if params[:settlement].in?(%w[credit_note cash_refund])
        scope = scope.where(returned_on: Date.parse(params[:from])..) if params[:from].present?
        scope = scope.where(returned_on: ..Date.parse(params[:to])) if params[:to].present?
        if params[:q].present?
          q = ApplicationRecord.contains_pattern(params[:q])
          number = params[:q].to_s.strip.sub(/\ARET-?/i, "")
          scope = scope.where("purchase_returns.reason ILIKE :q OR purchase_returns.supplier_id IN (:sids) OR purchase_returns.number = :n",
                              q: q, sids: Supplier.where("name ILIKE ?", q).select(:id), n: number.match?(/\A\d+\z/) ? number.to_i : -1)
        end
        scope
      end

      def lines_param
        Array(params[:lines]).map { |l| l.respond_to?(:to_unsafe_h) ? l.to_unsafe_h.symbolize_keys : l.to_h.symbolize_keys }
      end
    end
  end
end
