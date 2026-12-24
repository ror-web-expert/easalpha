module Api
  module V1
    # GET /supplier_ledger?supplier_id=&type=&from=&to=  (ARFAPOS Supplier Ledger: all suppliers' transactions and the four cards)
    class SupplierLedgerController < BaseController
      before_action :authenticate!
      before_action -> { require_permission!("SUPPLIER_LEDGER", "SUPPLIER_VIEW_LEDGER", "SUPPLIER_RECORD_PAYMENT", "finance.view") }

      def index
        from = params[:from].present? ? Date.parse(params[:from]) : nil
        to = params[:to].present? ? Date.parse(params[:to]) : nil
        render json: Suppliers::LedgerReport.call(supplier_id: params[:supplier_id].presence, type: params[:type].presence, from: from, to: to)
      end
    end
  end
end
