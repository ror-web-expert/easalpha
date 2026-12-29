module Api
  module V1
    # Employees, departments, salary components, attendance rules, leave and holidays. staff.manage runs the HR side;
    # pay (the salary or wage, the pay type, tips sharing and the salary components) needs payroll.manage or PAYROLL.
    class EmployeesController < BaseController
      # What only payroll may set on an employee: each changes what they are paid.
      PAY_PARAMS = %w[base_salary_minor pay_frequency shares_tips components].freeze

      before_action :authenticate!
      before_action -> { require_permission!("payroll.manage", "PAYROLL", "staff.manage") }
      before_action -> { require_permission!("payroll.manage", "PAYROLL") }, only: %i[components create_component destroy_component]
      before_action -> { require_module!("payroll") }
      before_action :read_only_guard!, except: %i[index show departments components rules leaves holidays]
      before_action :pay_guard!, only: %i[create update]

      def index
        scope = Employee.active.includes(:department, employee_salary_components: :salary_component).order(:name)
        scope = scope.where(department_id: params[:department_id]) if params[:department_id].present?
        scope = scope.where("name ILIKE :q OR cnic ILIKE :q OR designation ILIKE :q", q: ApplicationRecord.contains_pattern(params[:q])) if params[:q].present?
        render json: { data: scope.map { |e| PayrollSerializers.employee(e, pay: payroll_access?) } }
      end

      def show = render(json: PayrollSerializers.employee(Employee.includes(:department, employee_salary_components: :salary_component).find(params[:id]), pay: payroll_access?))

      # POST /employees { name, phone, cnic, designation, department_id, branch_id, membership_id, base_salary_minor, joined_on, shares_tips, components: [{salary_component_id, amount_minor, percent}] }
      # Without payroll the pay keys are refused, and a new employee starts on a monthly salary of 0 for payroll to set.
      def create
        e = Employee.transaction do
          emp = Employee.create!(employee_params)
          set_components!(emp, params[:components]) if params.key?(:components)
          emp
        end
        audit!("create", record: e, after: { name: e.name, base_salary_minor: e.base_salary_minor })
        render json: PayrollSerializers.employee(e.reload, pay: payroll_access?), status: :created
      end

      def update
        e = Employee.active.find(params[:id])
        before = { base_salary_minor: e.base_salary_minor }
        Employee.transaction do
          e.update!(employee_params)
          set_components!(e, params[:components]) if params.key?(:components)
        end
        audit!("update", record: e, before: before, after: { base_salary_minor: e.base_salary_minor })
        render json: PayrollSerializers.employee(e.reload, pay: payroll_access?)
      end

      def destroy
        e = Employee.active.find(params[:id])
        e.update!(archived_at: Time.current, left_on: e.left_on || today)
        head :no_content
      end

      # Departments
      def departments = render(json: { data: Department.active.order(:name).map { |d| { id: d.id, name: d.name, employees: d.employees.where(archived_at: nil).count } } })
      def create_department = render(json: Department.create!(params.permit(:name)).slice(:id, :name), status: :created)
      def destroy_department
        Department.active.find(params[:id]).update!(archived_at: Time.current)
        head :no_content
      end

      # Salary components
      def components = render(json: { data: SalaryComponent.active.order(:kind, :name).map { |c| c.slice(:id, :name, :kind, :default_amount_minor, :is_percent, :percent) } })
      # 29 Dec 2026 review: the panel sent default_amount_minor: null with a Percent component, the insert failed on the
      # column (it cannot be empty) and no percent component could be added. An empty value takes the column's default.
      def create_component
        c = SalaryComponent.create!(storable(SalaryComponent, params.permit(:name, :kind, :default_amount_minor, :is_percent, :percent)))
        render json: c.slice(:id, :name, :kind, :default_amount_minor, :is_percent, :percent), status: :created
      end

      # Removing a component takes it off every employee's pay from the next run on: the run and the employee's own
      # list read only components still on the list (EmployeeSalaryComponent#live?). Generated payslips keep it.
      def destroy_component
        SalaryComponent.active.find(params[:id]).update!(archived_at: Time.current)
        head :no_content
      end

      # Attendance rules: the Defaults (no employee) first, then each employee's own.
      # Until a business saves its Defaults, payroll runs on the rule a new row holds (Employee#rule): a day without a
      # scan is absent, Sunday is off, the checkout gap is 5 minutes. 29 Dec 2026 review: nothing was served for it,
      # so the Defaults tab showed blanks of its own (a no-scan day not absent, no weekly off, gap 0) and the owner
      # could not see what the first run would charge. That rule is served with no id, which says it is not saved yet.
      def rules
        rows = AttendanceRule.order(Arel.sql("employee_id NULLS FIRST")).to_a
        rows.unshift(AttendanceRule.new) unless rows.first&.defaults?
        render json: { data: rows.map { |r| PayrollSerializers.rule(r) } }
      end

      # A blank shift time keeps the saved one, or 10:00 to 22:00 on a new rule (29 Dec 2026 review: the form posted
      # null for a blank field, both columns must hold a time, and the save failed with no rules saved at all).
      def upsert_rule
        r = AttendanceRule.find_or_initialize_by(employee_id: params[:employee_id].presence)
        # An older client names the late threshold grace_minutes; the rule that counts is late_after_minutes.
        params[:late_after_minutes] = params[:grace_minutes] if params.key?(:grace_minutes) && !params.key?(:late_after_minutes)
        r.update!(storable(AttendanceRule, params.permit(:shift_start, :shift_end, :grace_minutes, :late_fine_minor, :late_fine_after_minutes, :absent_rule, :fixed_divisor, :require_fingerprint_to_close_shift, :rules_enabled,
                                                         :late_after_minutes, :half_day_after_minutes, :absent_after_minutes, :overtime_enabled, :overtime_rate_minor_per_hour, :no_scan_counts_absent, :free_lates, :free_half_days, :free_absents,
                                                         :late_penalty, :half_day_penalty, :absent_penalty, :half_day_fine_minor, :absent_fine_minor, :fine_cap_minor, :checkout_gap_minutes, working_days: [])))
        audit!("settings_change", record: r, after: PayrollSerializers.rule(r))
        render json: PayrollSerializers.rule(r)
      end

      # Leave
      def leaves
        scope = LeaveRequest.includes(:employee).order(from_date: :desc)
        scope = scope.where(status: params[:status]) if params[:status].present?
        scope = scope.where(employee_id: params[:employee_id]) if params[:employee_id].present?
        render json: { data: scope.limit(200).map { |l| PayrollSerializers.leave(l) } }
      end
      def create_leave
        l = LeaveRequest.create!(params.permit(:employee_id, :kind, :from_date, :to_date, :reason))
        render json: PayrollSerializers.leave(l), status: :created
      end
      def decide_leave
        l = LeaveRequest.find(params[:id])
        raise Api::Errors::Conflict.new("leave.status", "Leave is #{l.status}") unless l.status == "pending"
        l.update!(status: ActiveModel::Type::Boolean.new.cast(params[:approve]) ? "approved" : "rejected", approved_by_membership_id: current_membership.id, decided_at: Time.current)
        render json: PayrollSerializers.leave(l)
      end

      # Holidays
      def holidays = render(json: { data: Holiday.order(:on_date).map { |h| PayrollSerializers.holiday(h) } })
      def create_holiday = render(json: PayrollSerializers.holiday(Holiday.create!(params.permit(:branch_id, :name, :on_date, :paid))), status: :created)
      def destroy_holiday
        Holiday.find(params[:id]).destroy!
        head :no_content
      end

      private

      def pay_guard!
        sent = PAY_PARAMS.select { |k| params.key?(k) }
        return if sent.empty? || payroll_access?
        raise Api::Errors::Forbidden.new("permission.denied", "Missing permission: payroll.manage or PAYROLL, to set #{sent.join(', ')}")
      end

      def employee_params = params.permit(:name, :phone, :cnic, :designation, :department_id, :branch_id, :membership_id, :base_salary_minor, :pay_frequency, :joined_on, :left_on, :fingerprint_enrolled, :shares_tips, :notes, :whatsapp_notify)

      # The attributes without an empty value for a column that cannot be empty: the stored value stays (the column's
      # default on a new row) instead of the save failing in the database with a server error.
      def storable(model, attrs) = attrs.to_h.reject { |k, v| (v.nil? || v == "") && model.columns_hash[k]&.null == false }

      def set_components!(emp, comps)
        emp.employee_salary_components.destroy_all
        Array(comps).each do |c|
          c = c.respond_to?(:to_unsafe_h) ? c.to_unsafe_h : c.to_h
          emp.employee_salary_components.create!(salary_component_id: c["salary_component_id"], amount_minor: c["amount_minor"].presence, percent: c["percent"].presence)
        end
      end
    end
  end
end
