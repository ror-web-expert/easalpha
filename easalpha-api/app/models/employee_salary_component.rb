class EmployeeSalaryComponent < ApplicationRecord
  include Tenanted
  belongs_to :employee
  belongs_to :salary_component

  # Whether the component is still on the list. Removing one in the Components dialog archives it and leaves this
  # row, and the payroll run went on paying it while the list no longer showed it (29 Dec 2026 review). The run and
  # the employee's own list now read only the rows that are live.
  def live? = salary_component.archived_at.nil?

  # What this employee gets for the component: [ :percent, n ] of the base, or [ :amount, minor ]. The employee's own
  # figure comes first, then the component's default. 29 Dec 2026 review: only the component's kind was read, so a
  # Fixed component set to "% of base" on the employee paid its default amount, and a Percent component set to an
  # Amount paid its default percent, while the dialog and the profile showed what was typed.
  # An amount of 0 on a Percent component is how the dialog saves "no figure typed", so it is not an own amount. A row
  # that holds both figures (the API can send them) follows the component's kind, as it always did.
  def terms
    component = salary_component
    own_amount = amount_minor if amount_minor && (amount_minor.positive? || !component.is_percent)
    if percent && (component.is_percent || own_amount.nil?) then [ :percent, percent ]
    elsif own_amount then [ :amount, own_amount ]
    elsif component.is_percent then [ :percent, component.percent || 0 ]
    else [ :amount, component.default_amount_minor ]
    end
  end

  def amount_for(base_minor)
    unit, value = terms
    unit == :percent ? (BigDecimal(base_minor.to_s) * value / 100).round : value
  end
end
