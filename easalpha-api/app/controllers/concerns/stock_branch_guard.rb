# Stock is read by section, and a section id says nothing of its branch. The base controller checks only the branch
# the request works in (the X-Branch-Id header), so a member limited to some branches read another branch's daily
# sheet and ledger by sending one of its section ids (29 Dec 2026 review, stock-server-4). The stock report
# controllers run this before every action. StockDocumentsController guards its documents itself (branch_guard!).
module StockBranchGuard
  extend ActiveSupport::Concern

  private

  # A section_id in the request must be a section of a branch the member works at. An unknown id is left to the action.
  # The code is not branch.not_allowed: that one is for the branch the request works at (the top bar's branch,
  # resolve_branch), which the admin answers by letting go of the picked branch (lib/api.ts). Refusing one section
  # must not move the member to another branch, so a record of another branch has a code of its own.
  def section_branch_guard!
    return if params[:section_id].blank? || current_membership.all_branches
    section = StockSection.find_by(id: params[:section_id]) or return
    return if current_membership.branch_allowed?(section.branch_id)
    raise Api::Errors::Forbidden.new("branch.record_not_allowed", "#{section.name} is a section of a branch you do not work at")
  end

  # Ledger rows carry the branch of their section. A member limited to some branches reads the rows of those
  # branches; someone who works at every branch reads them all.
  def own_branch_rows(scope)
    current_membership.all_branches ? scope : scope.where(branch_id: current_membership.branch_ids)
  end
end
