require "csv"

module Api
  module V1
    class ExpensesController < BaseController
      include CashBranchGuard # an expense opened by its id is checked against the member's branches (29 Dec 2026 review)

      before_action :authenticate!
      before_action -> { require_permission!("expenses.manage", "EXPENSES", "finance.view", "reports.view_all") }, only: %i[index show summary categories export]
      before_action -> { require_permission!("expenses.manage", "EXPENSES") }, except: %i[index show summary categories export]
      before_action :read_only_guard!, except: %i[index show summary categories export]

      # GET /expenses?from=&to=&category_id=&subcategory_id=&method_code=&source=&q=  (SPEC filters)
      def index
        rows, cursor = paginate(filtered)
        render_page(rows, cursor) { |e| DeliverySerializers.expense(e) }
      end

      # GET /expenses/export  the same filters as CSV (SPEC: exports to PDF and CSV; the PDF is built in the browser)
      def export
        csv = SafeCsv.generate do |out|
          out << %w[number spent_on category amount method source paid_to note voided]
          filtered.find_each { |e| out << [ e.label, e.spent_on, e.category.full_name, e.amount_minor / 100.0, e.payment_method&.code, e.source, e.paid_to, e.note, e.voided? ? "yes" : "" ] }
        end
        send_data csv, filename: "expenses-#{range.begin}-#{range.end}.csv", type: "text/csv"
      end

      def show = render(json: DeliverySerializers.expense(guard_expense_branch!(readable.includes(:category, :payment_method).find(params[:id]))))

      # POST /expenses { category_id, amount_minor, method_code, spent_on, paid_to, note, receipt_key, client_id, approver_pin? }
      def create
        e = Expenses::Recorder.create!(params.permit(:category_id, :amount_minor, :method_code, :spent_on, :paid_to, :note, :receipt_key, :client_id).to_h.symbolize_keys, actor: current_membership, branch: current_branch,
                                       shift: current_shift, source: current_device ? "till" : "admin")
        render json: DeliverySerializers.expense(e), status: :created
      end

      def update
        e = guard_expense_branch!(Expense.live.find(params[:id]))
        e.update!(params.permit(:paid_to, :note, :receipt_key, :spent_on))
        render json: DeliverySerializers.expense(e)
      end

      def void
        e = guard_expense_branch!(Expense.find(params[:id]))
        # A wage is voided with its expense in Pay Wages, which also gives back any advance it recovered and needs the wage permission.
        if (wage = WagePayment.find_by(expense_id: e.id, status: "paid"))
          raise Api::Errors::Conflict.new("expense.wage", "This is wage #{wage.label} for #{wage.employee.name}. Void it from Pay Wages so any advance it recovered is given back")
        end
        # 29 Dec 2026 review: the salary of a paid payslip and a salary advance were voided here like any expense. The
        # cash came back, but the payslip stayed paid (its run could be neither paid again nor cancelled) and the
        # advance stayed outstanding, so the next payslip recovered money that was never given. A paid payroll has no
        # undo, so its salary is refused; an advance is cancelled with its expense while none of it is recovered.
        if (slip = Payslip.includes(:employee, :payroll_run).find_by(expense_id: e.id))
          raise Api::Errors::Conflict.new("expense.salary", "This is the salary paid to #{slip.employee.name} on payroll #{slip.payroll_run.label}. A paid payroll cannot be undone, so this expense cannot be voided")
        end
        advance = paid_advance(e)
        # Voiding it cancels the advance, which is a payroll decision: a member who may manage expenses but not
        # payroll (the Manager role) could wipe out an employee's debt from the Expenses page (29 Dec 2026 check).
        if advance && !payroll_access?
          raise Api::Errors::Forbidden.new("expense.advance", "This is a salary advance for #{advance.employee.name}. Voiding it cancels the advance, so ask someone who manages payroll to void it")
        end
        advance_voidable!(advance)
        approver = require_approval!("expenses.manage")
        reason = params.require(:reason)
        Expense.transaction do
          # Locked and looked at again, so pay that recovers the advance at the same moment is not lost.
          advance = paid_advance(e, lock: true)
          advance_voidable!(advance)
          Expenses::Recorder.void!(e, actor: current_membership, reason: reason)
          cancel_advance!(advance, reason) if advance
        end
        audit!("void", record: e, approved_by: approver&.user)
        render json: DeliverySerializers.expense(e.reload)
      end

      def summary = render(json: Reports::Expenses.summary(branch: current_branch, from: range.first, to: range.last, visible: readable))

      # GET /expenses/categories  tree, seeded on first use
      def categories
        ExpenseCategory.seed_defaults! unless ExpenseCategory.exists?
        roots = ExpenseCategory.active.where(parent_id: nil).order(:sort_order, :name).includes(:children)
        render json: { data: roots.map { |c| DeliverySerializers.expense_category(c, children: c.children.select { |x| x.archived_at.nil? }.sort_by { |x| [ x.sort_order, x.name ] }) } }
      end

      def create_category
        c = ExpenseCategory.create!(params.permit(:name, :parent_id, :sort_order))
        render json: DeliverySerializers.expense_category(c), status: :created
      end

      def update_category
        c = ExpenseCategory.active.find(params[:id])
        c.update!(params.permit(:name, :parent_id, :sort_order))
        render json: DeliverySerializers.expense_category(c)
      end

      def destroy_category
        c = ExpenseCategory.active.find(params[:id])
        raise Api::Errors::Conflict.new("expense_category.in_use", "Move its expenses first") if Expense.where(category_id: [ c.id ] + c.children.pluck(:id)).exists?
        ExpenseCategory.where(id: [ c.id ] + c.children.pluck(:id)).update_all(archived_at: Time.current)
        head :no_content
      end

      private

      # What this member may read here. Wages, salaries and advances name a colleague and what they are paid: only a
      # member who runs payroll, or who reads the finances, sees them (31 Dec 2026 audit: a cashier who records
      # expenses saw them all).
      def readable
        payroll_access? || current_membership&.can?("finance.view") || current_membership&.can?("reports.view_all") ? Expense.all : Expense.not_pay
      end

      # The salary advance this expense paid out, while it still stands (paid, or repaid through pay).
      def paid_advance(expense, lock: false)
        scope = Advance.where(expense_id: expense.id, status: %w[paid repaid])
        (lock ? scope.lock : scope).first
      end

      # An advance can be cancelled with its expense only while the employee owes all of it and no payslip is set to
      # take it: once pay has recovered a part, the cash coming back would leave that part taken from the employee.
      def advance_voidable!(advance)
        return unless advance
        who = "advance #{advance.label} for #{advance.employee.name}"
        recovered = advance.amount_minor - advance.outstanding_minor
        if recovered.positive?
          raise Api::Errors::Conflict.new("expense.advance", "This is #{who}, and Rs #{Customers::Notify.rupees(recovered)} of it has already been recovered from pay, so it cannot be voided. If a wage recovered it, void that wage in Pay Wages first")
        end
        held = Payslip.joins(:payroll_run).includes(:payroll_run).where(employee_id: advance.employee_id, payroll_runs: { status: Payroll::Runner::LIVE })
                      .find { |p| Array(p.detail["advances"]).any? { |ad| ad["advance"] == advance.label && ad["taken_minor"].to_i.positive? } }
        return unless held
        raise Api::Errors::Conflict.new("expense.advance", "This is #{who}, and payroll #{held.payroll_run.label} is set to recover it. Cancel that payroll run first, then void this expense")
      end

      # Closes the advance with the money back: nothing is owed, and no payroll run, wage, statement or ledger counts
      # it any more (they read paid and repaid advances). "rejected" is the one closed status an advance has that was
      # never given; its reason keeps why, and the voided expense and the audit log keep the payment.
      def cancel_advance!(advance, reason)
        before = advance.slice(:status, :outstanding_minor, :paid_at)
        advance.update!(status: "rejected", outstanding_minor: 0, paid_at: nil, reason: "#{advance.reason} (payment voided: #{reason})".strip)
        audit!("void", record: advance, before: before, after: { status: "rejected", amount_minor: advance.amount_minor, reason: reason })
      end

      def filtered
        scope = readable.includes(:category, :payment_method).where(branch_id: current_branch.id).order(spent_on: :desc, created_at: :desc)
        scope = scope.where(spent_on: range)
        scope = scope.where(category_id: ExpenseCategory.where(id: params[:category_id]).or(ExpenseCategory.where(parent_id: params[:category_id])).select(:id)) if params[:category_id].present?
        scope = scope.where(category_id: params[:subcategory_id]) if params[:subcategory_id].present?
        scope = scope.where(payment_method_id: PaymentMethod.where(code: params[:method_code]).select(:id)) if params[:method_code].present?
        scope = scope.where(source: params[:source]) if params[:source].present?
        scope = scope.live unless params[:include_voided] == "true"
        scope = scope.where("note ILIKE :q OR paid_to ILIKE :q", q: ApplicationRecord.contains_pattern(params[:q])) if params[:q].present?
        scope
      end
    end
  end
end
