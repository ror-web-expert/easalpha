module Api
  module V1
    # ARFAPOS Payroll Ledger (24 Dec 2026): the entry-level employee ledger for a range of days.
    class PayrollLedgersController < BaseController
      before_action :authenticate!
      before_action -> { require_permission!("payroll.manage", "PAYROLL") }
      before_action -> { require_module!("payroll") }

      # GET /payroll/ledger_entries?from=&to=&employee_id=&type=
      def entries
        type = params[:type].presence
        raise Api::Errors::BadRequest.new("ledger.type", "Unknown transaction type") if type && !Payroll::LedgerEntries::TYPES.include?(type)
        render json: Payroll::LedgerEntries.build(from: range.begin, to: range.end, employee_id: params[:employee_id].presence, type: type)
      end
    end
  end
end
