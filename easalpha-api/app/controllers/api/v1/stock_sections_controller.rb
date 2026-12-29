module Api
  module V1
    class StockSectionsController < BaseController
      before_action :authenticate!
      before_action -> { require_permission!("stock.actions", "settings.manage") }, except: :index

      def index
        require_permission!("stock.view", "stock.actions", "stock.waste", "stock.count")
        scope = StockSection.active.order(:sort_order, :name)
        # 29 Dec 2026 review (stock-server-4): all_branches=true and branch_id handed a member limited to some branches
        # the sections of every branch, and so their ids. Both now reach only the branches the member works at.
        branch_ids = params[:all_branches] == "true" ? (current_membership.branch_ids unless current_membership.all_branches) : [ params[:branch_id].presence || current_branch.id ]
        # branch.record_not_allowed, as for a section or a document of another branch (StockBranchGuard says why).
        raise Api::Errors::Forbidden.new("branch.record_not_allowed", "These are the sections of a branch you do not work at") unless branch_ids.nil? || branch_ids.all? { |id| current_membership.branch_allowed?(id) }
        scope = scope.where(branch_id: branch_ids) if branch_ids
        StockSection.default_for(current_branch) if scope.empty?
        render json: { data: scope.reload.map { |s| StockSerializers.section(s) } }
      end

      def create
        s = StockSection.create!(params.permit(:name, :slug, :sort_order, :is_default, :cogs_primary).merge(branch: Branch.active.find(params[:branch_id].presence || current_branch.id)))
        StockSection.where(branch_id: s.branch_id).where.not(id: s.id).update_all(cogs_primary: false) if s.cogs_primary
        only_default!(s)
        render json: StockSerializers.section(s), status: :created
      end

      def update
        s = StockSection.active.find(params[:id])
        s.update!(params.permit(:name, :slug, :sort_order, :is_default, :cogs_primary))
        StockSection.where(branch_id: s.branch_id).where.not(id: s.id).update_all(cogs_primary: false) if s.cogs_primary
        only_default!(s)
        render json: StockSerializers.section(s)
      end

      def destroy
        s = StockSection.active.find(params[:id])
        raise Api::Errors::Conflict.new("stock.section_system", "#{s.name} is a system section and cannot be removed") if s.is_system
        raise Api::Errors::Conflict.new("stock.section_has_stock", "Move or count the stock out of this section first") if StockLevel.where(stock_section_id: s.id).where.not(quantity: 0).exists?
        s.update!(archived_at: Time.current)
        head :no_content
      end

      private

      # 29 Dec 2026 review (stock-server-9): ticking Default on a section left the flag on the one that had it, so
      # two or three sections showed "Sales deduct here" and sales went on taking stock from whichever sorted first
      # (StockSection.default_for), not from the one just chosen. A section saved as the default is now the only
      # default of its branch, as with COGS Primary above. Only a save that says so moves it: the "Make COGS Primary"
      # button sends no is_default, and must not move where sales take their stock on a branch that already holds
      # two flagged sections from before this fix.
      def only_default!(section)
        return unless section.is_default && params.key?(:is_default)
        StockSection.where(branch_id: section.branch_id).where.not(id: section.id).update_all(is_default: false)
      end
    end
  end
end
