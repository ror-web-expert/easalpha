# A payment account or an expense is opened by its id, and the id says nothing of its branch. The base controller
# checks only the branch the request works in (the X-Branch-Id header), so a manager limited to one branch read and
# emptied another branch's safe and drawer, whose ids the account list handed him, and voided its expenses, while the
# shift endpoints refused him (29 Dec 2026 review, cash-finance-server-1). Every action that takes such an id loads
# the record through here.
# The code is branch.record_not_allowed, as for a stock section of another branch: branch.not_allowed is for the
# branch the request works at, which the admin answers by letting go of the branch picked in the top bar (lib/api.ts).
module CashBranchGuard
  extend ActiveSupport::Concern

  private

  # A cashier's drawer and a branch's safe are that branch's. An account with no branch (Cash, Bank, the wallets) is
  # the whole business's, for everyone who may see accounts.
  def own_branch_accounts(scope)
    current_membership.all_branches ? scope : scope.where(branch_id: [ nil, *current_membership.branch_ids ])
  end

  def guard_account_branch!(account)
    return account if account.branch_id.nil? || current_membership.branch_allowed?(account.branch_id)
    raise Api::Errors::Forbidden.new("branch.record_not_allowed", "#{account.name} is an account of a branch you do not work at")
  end

  def guard_expense_branch!(expense)
    return expense if current_membership.branch_allowed?(expense.branch_id)
    raise Api::Errors::Forbidden.new("branch.record_not_allowed", "#{expense.label} is an expense of a branch you do not work at")
  end
end
