require "rails_helper"

# 29 Dec 2026 review (canteen-billing-4, ledger-server-1, canteen-billing-7). The canteen salary deduction was the
# sum of the worker's meal claims and never looked at the worker's account: a meal already paid at the counter, or
# refunded to the account, was deducted from the salary again and left the account in credit, and a later run never
# used that credit. The deduction is now capped at what the account still owes, when the run is generated and again
# when it is paid. And a run whose payslips carry the deduction settles the accounts when it is paid even if the
# setting or the canteen module was switched off in between: the salary was already reduced.
RSpec.describe "Canteen salary deduction and what the worker's account owes", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:branch) { within(biz) { Branch.order(:created_at).first } }
  let(:headers) { auth_headers(owner) }
  let(:m) { build_menu!(biz) }
  let(:month) { today_for(biz).beginning_of_month }

  before do
    within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? }
    api_patch "/api/v1/settings", { values: { "modules.canteen" => true } }, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end

  # Present every day of the month, so the whole salary is earned and the canteen line is the only deduction.
  def worker!(name = "Akbar", salary: 3_000_000)
    within(biz) do
      e = Employee.create!(name: name, base_salary_minor: salary, pay_frequency: "monthly", joined_on: Date.new(2026, 1, 1))
      (month..month.end_of_month).each { |d| Attendance.create!(employee_id: e.id, business_day: d, status: "present", source: "manual") }
      e
    end
  end

  # Every session is open the whole business day, so a second session gives the worker a second meal today.
  def claim!(e, session: "Lunch")
    within(biz) do
      s = MealSession.find_by(name: session) || MealSession.create!(branch: branch, name: session, starts_at: "02:01", ends_at: "02:00")
      plan = Canteen::Plans.publish!(Canteen::Plans.save!(branch: branch, session: s, date: today_for(biz), items: [ { product_id: m[:burger].id, worker_price_minor: 20_000 } ]))
      Canteen::Claims.claim!(branch: branch, actor: owner, employee_id: e.id, meal_plan_item_id: plan.items.first.id, meal_session_id: s.id)
    end
  end

  def account(worker) = within(biz) { Customer.find(Employee.find(worker.id).customer_id) }
  def balance(worker) = account(worker).balance_minor
  def pay_cash!(worker, amount) = within(biz) { Payments::Khata.receive!(account(worker), amount_minor: amount, method_code: "cash", actor: owner, branch: branch) }
  def generate!(for_month = month) = within(biz) { Payroll::Runner.generate!(month: for_month, actor: owner) }
  def pay!(run) = within(biz) { Payroll::Runner.pay!(run, actor: owner, branch: branch) }
  def slip(run, worker) = within(biz) { run.payslips.find_by!(employee_id: worker.id) }
  def canteen_line(payslip) = payslip.detail["components"].find { |c| c["canteen"] }
  def salary_deductions(worker) = within(biz) { CustomerPayment.joins(:payment_method).where(customer_id: account(worker).id, payment_methods: { code: Canteen::Claims::PAYROLL_CODE }).sum(:amount_minor) }

  it "does not deduct a meal the worker already paid for at the counter" do
    worker = worker!
    claim!(worker)
    pay_cash!(worker, 20_000)
    expect(balance(worker)).to eq(0)
    run = generate!
    p = slip(run, worker)
    expect(canteen_line(p)).to be_nil
    expect(p).to have_attributes(deductions_minor: 0, net_minor: 3_000_000)
    pay!(run)
    expect(balance(worker)).to eq(0)
    expect(salary_deductions(worker)).to eq(0)
    # The meal is held by this payslip, so no later run takes it either.
    following = generate!(month.next_month)
    expect(slip(following, worker).deductions_minor).to eq(0)
  end

  it "deducts only what the account still owes when part was paid at the counter" do
    worker = worker!
    claim!(worker)
    claim!(worker, session: "Dinner")
    pay_cash!(worker, 10_000)
    run = generate!
    p = slip(run, worker)
    expect(canteen_line(p)).to include("name" => "Canteen meals (2)", "amount_minor" => 30_000)
    expect(p).to have_attributes(deductions_minor: 30_000, net_minor: 2_970_000)
    pay!(run)
    expect(balance(worker)).to eq(0)
    expect(salary_deductions(worker)).to eq(30_000)
  end

  it "lowers the deduction when the worker pays the account between generate and pay, and pays that back in the salary" do
    worker = worker!
    claim!(worker)
    run = generate!
    expect(slip(run, worker)).to have_attributes(deductions_minor: 20_000, net_minor: 2_980_000)
    pay_cash!(worker, 20_000)
    pay!(run)
    p = slip(run, worker)
    expect(p).to have_attributes(deductions_minor: 0, net_minor: 3_000_000)
    expect(canteen_line(p)["amount_minor"]).to eq(0)
    expect(balance(worker)).to eq(0)
    expect(salary_deductions(worker)).to eq(0)
    within(biz) do
      expect(run.reload.net_minor).to eq(3_000_000)
      expect(Expense.where(source: "payroll_sync").sum(:amount_minor)).to eq(3_000_000)
    end
  end

  it "uses a credit on the account before it takes the next month's meals from the salary" do
    worker = nil
    travel_to(Time.zone.parse("2027-01-10 12:00 +0500")) do
      worker = worker! # `month` is January 2027 from here on
      meal = claim!(worker)
      run = generate!
      pay!(run)
      expect(balance(worker)).to eq(0)
      within(biz) { Canteen::Claims.cancel!(meal, by: owner, reason: "never eaten") } # after its run was paid
      expect(balance(worker)).to eq(-20_000)
    end
    travel_to(Time.zone.parse("2027-02-05 12:00 +0500")) do
      claim!(worker)
      expect(balance(worker)).to eq(0) # the credit paid for this meal
      run = generate!(Date.new(2027, 2, 1))
      expect(canteen_line(slip(run, worker))).to be_nil
      pay!(run)
      expect(balance(worker)).to eq(0)
      expect(salary_deductions(worker)).to eq(20_000) # January's only
    end
  end

  it "does not set aside for a second live run what the first one already holds" do
    worker = worker!
    claim!(worker)
    first = generate!
    claim!(worker, session: "Dinner") # after the month's run: the next run's
    second = generate!(month.next_month)
    expect(slip(first, worker).deductions_minor).to eq(20_000)
    expect(slip(second, worker).deductions_minor).to eq(20_000)
    pay_cash!(worker, 20_000) # one of the two meals, at the counter
    third = within(biz) do
      second.update!(status: "cancelled")
      Payroll::Runner.generate!(month: month.next_month, actor: owner)
    end
    expect(slip(third, worker).deductions_minor).to eq(0) # Rs 200 is owed and the first run holds Rs 200
    pay!(first)
    expect(balance(worker)).to eq(0)
  end

  # canteen-billing-7
  it "settles the account for a payslip that carries the deduction when the setting was switched off before Pay" do
    worker = worker!
    claim!(worker)
    run = generate!
    expect(slip(run, worker)).to have_attributes(deductions_minor: 20_000, net_minor: 2_980_000)
    api_patch "/api/v1/settings", { values: { "canteen.payroll_deduction" => false } }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    pay!(run)
    expect(slip(run, worker)).to have_attributes(deductions_minor: 20_000, net_minor: 2_980_000)
    expect(balance(worker)).to eq(0)
    expect(salary_deductions(worker)).to eq(20_000)
  end

  it "settles it when the canteen module itself was switched off before Pay" do
    worker = worker!
    claim!(worker)
    run = generate!
    api_patch "/api/v1/settings", { values: { "modules.canteen" => false } }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    pay!(run)
    expect(balance(worker)).to eq(0)
    expect(salary_deductions(worker)).to eq(20_000)
  end

  # Second review, same day (payroll-screens-3). A payslip stops at zero: the absence is cut to make room for the
  # canteen line. When that line was lowered at Pay (the worker had paid at the counter), the whole difference went
  # to the net, so a worker who had earned nothing was handed the price of the meal. What the line gives up goes
  # back to the fines and the absence first, up to what they were priced at.
  describe "on a payslip that was cut to what the month earned" do
    around { |example| travel_to(Time.zone.parse("2026-12-29 12:00 +0500")) { example.run } }

    # Fixed divisor 20: a day's absence costs Rs 1,500 of the Rs 30,000 salary. The owner marks the first `days` of
    # the 24 working days that have ended absent and the rest present.
    def absent_worker!(days, components: [])
      api_patch "/api/v1/payroll/settings", { salary_method: "fixed_divisor", fixed_divisor: 20 }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      api_post "/api/v1/employees", { name: "Floor", base_salary_minor: 3_000_000, pay_frequency: "monthly", joined_on: "2026-01-01", components: components }, headers: headers
      expect(response).to have_http_status(:created), response.body
      within(biz) do
        e = Employee.find(json[:id])
        (month..month + 27).reject(&:sunday?).each_with_index do |d, i|
          Attendance.create!(employee_id: e.id, business_day: d, status: i < days ? "absent" : "present", source: "manual", marked_by_membership_id: owner.id)
        end
        e
      end
    end

    it "gives the amount back to the absence, and pays nothing the month did not earn" do
      worker = absent_worker!(24) # Rs 36,000 asked of Rs 30,000
      claim!(worker)
      run = generate!
      p = slip(run, worker)
      expect(p).to have_attributes(deductions_minor: 20_000, absence_minor: 2_980_000, net_minor: 0)
      expect(p.detail["uncapped"]).to eq("absence_minor" => 3_600_000)
      pay_cash!(worker, 20_000)
      pay!(run)
      p = slip(run, worker)
      expect(p).to have_attributes(deductions_minor: 0, absence_minor: 3_000_000, net_minor: 0)
      expect(canteen_line(p)["amount_minor"]).to eq(0)
      expect(p.detail["uncapped"]).to eq("absence_minor" => 3_600_000)
      expect(balance(worker)).to eq(0)
      within(biz) do
        expect(run.reload).to have_attributes(net_minor: 0, deductions_minor: 3_000_000)
        expect(Expense.where(source: "payroll_sync").sum(:amount_minor)).to eq(0)
      end
    end

    it "pays the rest once the absence has all it was priced at" do
      api_post "/api/v1/employees/components", { name: "Allowance", kind: "earning", default_amount_minor: 10_000 }, headers: headers
      expect(response).to have_http_status(:created), response.body
      worker = absent_worker!(20, components: [ { salary_component_id: json[:id] } ]) # Rs 30,000 asked of Rs 30,100
      claim!(worker)
      run = generate!
      p = slip(run, worker)
      expect(p).to have_attributes(deductions_minor: 20_000, absence_minor: 2_990_000, net_minor: 0)
      expect(p.detail["uncapped"]).to eq("absence_minor" => 3_000_000)
      pay_cash!(worker, 20_000)
      pay!(run)
      p = slip(run, worker)
      expect(p).to have_attributes(deductions_minor: 0, absence_minor: 3_000_000, net_minor: 10_000)
      expect(p.detail).not_to have_key("uncapped") # nothing is cut any more
      within(biz) { expect(Expense.where(source: "payroll_sync").sum(:amount_minor)).to eq(10_000) }
    end

    # Joined on the 28th on Rs 31,000: four days' pay, Rs 4,000, against a Rs 3,900 late fine and a Rs 200 meal.
    it "gives a late fine that was cut its amount back too" do
      api_put "/api/v1/employees/rules", { rules_enabled: true, shift_start: "10:00", shift_end: "22:00", late_after_minutes: 15, late_penalty: "fine_only", late_fine_minor: 390_000, working_days: [ 1, 2, 3, 4, 5, 6 ] }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      worker = within(biz) do
        e = Employee.create!(name: "Joiner", base_salary_minor: 3_100_000, pay_frequency: "monthly", joined_on: Date.new(2026, 12, 28))
        Attendance.create!(employee_id: e.id, business_day: Date.new(2026, 12, 28), status: "late", late_minutes: 30, source: "manual", marked_by_membership_id: owner.id)
        e
      end
      claim!(worker)
      run = generate!
      p = slip(run, worker)
      expect(p).to have_attributes(base_minor: 400_000, deductions_minor: 20_000, late_fines_minor: 380_000, absence_minor: 0, net_minor: 0)
      expect(p.detail["uncapped"]).to eq("late_fines_minor" => 390_000)
      pay_cash!(worker, 20_000)
      pay!(run)
      p = slip(run, worker)
      expect(p).to have_attributes(deductions_minor: 0, late_fines_minor: 390_000, absence_minor: 0, net_minor: 10_000)
      expect(p.detail).not_to have_key("uncapped")
    end
  end
end
