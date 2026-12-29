# A purchase order, goods receipt or purchase return is opened by its id, and the id says nothing of its branch. The
# base controller checks only the branch the request works in (the X-Branch-Id header), so a manager limited to one
# branch read, received, paid and cancelled another branch's orders and receipts by id, and received goods into its
# stock sections. The ids come from the supplier ledger, which covers every branch (29 Dec 2026 review,
# purchasing-server-5). Every purchasing action that takes such an id loads the record through here, and takes its
# stock section through here.
module PurchasingBranchGuard
  extend ActiveSupport::Concern

  private

  # The record (anything with a branch_id), for a member who may work at its branch. what names it in the answer.
  def guard_branch!(record, what)
    return record if current_membership.branch_allowed?(record.branch_id)
    raise Api::Errors::Forbidden.new("branch.not_allowed", "This #{what} belongs to a branch you do not work at")
  end

  def find_purchase_order!(id, scope = PurchaseOrder) = guard_branch!(scope.find(id), "purchase order")
  def find_goods_receipt!(id, scope = GoodsReceipt) = guard_branch!(scope.find(id), "goods receipt")

  # The section goods go into or come out of: the one the request names, which must be a section of the branch the
  # document belongs to, or that branch's default. A section was taken by its id alone before, whatever its branch.
  def purchasing_section!(branch)
    return StockSection.default_for(branch) if params[:section_id].blank?
    section = StockSection.active.find(params[:section_id])
    return section if section.branch_id == branch.id
    raise Api::Errors::Unprocessable.new("stock_section.other_branch", "#{section.name} is a section of another branch. Choose a section of #{branch.name}, or leave it on the default section.")
  end
end
