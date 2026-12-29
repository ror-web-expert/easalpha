# An order is opened by its id, and the id says nothing of its branch. The base controller checks only the branch the
# request works in (the X-Branch-Id header or the till's own), so a member limited to one branch read, changed, paid and
# refunded another branch's order by its id, which a customer's order list hands out for every branch (29 Dec 2026
# review, orders-payments-server-9). Every action that takes an order id loads the order through here.
module OrderBranchGuard
  extend ActiveSupport::Concern

  private

  # The order with this id, for a member who may work at its branch. scope carries the includes the action wants.
  def find_order!(id, scope = Order)
    guard_order_branch!(scope.find(id))
  end

  def guard_order_branch!(order)
    return order if current_membership.nil? || current_membership.branch_allowed?(order.branch_id)
    raise Api::Errors::Forbidden.new("branch.not_allowed", "This order belongs to a branch you do not work at")
  end
end
