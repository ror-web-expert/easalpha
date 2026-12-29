module Api
  module V1
    class StockItemsController < BaseController
      before_action :authenticate!
      before_action :read_only_guard!, except: %i[index show ledger categories]
      # The category list is read like the items: the Items and Demand pages filter by it, and it took stock.actions,
      # so a stock clerk who may look got a page with a failing filter (QA of 6 Nov 2026, P5).
      before_action -> { require_permission!("stock.view", "stock.actions", "stock.waste", "stock.count", "menu.edit") }, only: %i[index show ledger categories]
      before_action -> { require_permission!("stock.actions", "PO_ADD_ITEM") }, only: :create # SPEC: an item created inline while building a PO
      before_action -> { require_permission!("stock.actions") }, except: %i[index show ledger create categories]
      include StockBranchGuard
      before_action :section_branch_guard!, only: :ledger # a section_id only from a branch the member works at

      # GET /stock_items?q=&category=&low=true&packaging=true
      def index
        scope = StockItem.active.includes(:base_unit, :purchase_unit).order(:name)
        scope = scope.where("stock_items.name ILIKE :q OR stock_items.sku ILIKE :q OR stock_items.barcode = :exact", q: ApplicationRecord.contains_pattern(params[:q]), exact: params[:q]) if params[:q].present?
        scope = scope.where(category: params[:category]) if params[:category].present?
        scope = scope.where(is_packaging: true) if params[:packaging] == "true"
        scope = scope.where(active: false) if params[:inactive] == "true" # SPEC Items: the "Inactive items" filter
        scope = low_only(scope) if params[:low] == "true"
        rows, cursor = paginate(scope)
        levels = branch_levels(rows)
        # total: the SPEC "Items count" card, the whole filtered list and not just this page
        render json: { data: rows.map { |i| StockSerializers.item(i, levels: levels[i.id] || []) }, next_cursor: cursor, total: scope.count }
      end

      def show
        i = StockItem.includes(:base_unit, :purchase_unit).find(params[:id])
        render json: StockSerializers.item(i, levels: branch_levels([ i ])[i.id] || [])
      end

      def create
        Unit.seed_defaults! unless Unit.exists?
        i = StockItem.create!(item_params)
        audit!("create", record: i, after: { name: i.name, sku: i.sku })
        render json: StockSerializers.item(i, levels: []), status: :created
      end

      def update
        i = StockItem.active.find(params[:id])
        before = i.attributes.slice("name", "minimum_qty", "base_unit_id")
        if item_params[:base_unit_id].present? && item_params[:base_unit_id] != i.base_unit_id && i.unit_history?
          # Stock, costs, recipes and orders are all held in the base unit: switching g to kg would turn 5,000 g into
          # 5,000 kg. Changing what an item is counted in is only allowed before anything has used it.
          raise Api::Errors::Conflict.new("stock_item.base_unit_locked", "#{i.name} already has stock, recipes or orders counted in #{i.base_unit.code}, so its base unit cannot change. Set the purchase unit instead, or create a new item.")
        end
        i.update!(item_params)
        audit!("update", record: i, before: before, after: i.attributes.slice("name", "minimum_qty", "base_unit_id"))
        render json: StockSerializers.item(i, levels: branch_levels([ i ])[i.id] || [])
      end

      def destroy
        i = StockItem.active.find(params[:id])
        # Archiving is for the whole business, while the screens show this branch's stock: the refusal says where the
        # stock is, another branch's section with its branch.
        held = i.stock_levels.where.not(quantity: 0).includes(stock_section: :branch).map(&:stock_section)
        if held.any?
          places = held.map { |s| s.branch_id == current_branch.id ? s.name : "#{s.name} (#{s.branch.name})" }.uniq.sort
          raise Api::Errors::Conflict.new("stock.item_has_stock", "#{i.name} still has stock in #{places.to_sentence}. Count or adjust it to zero there before archiving it.")
        end
        still_used!(i)
        i.update!(archived_at: Time.current)
        head :no_content
      end

      # GET /stock_items/:id/ledger?from=&to=&kind=&section_id=&all_branches=true
      def ledger
        scope = StockLedgerEntry.where(stock_item_id: params[:id]).includes(:stock_section, stock_item: :base_unit).order(occurred_at: :desc, created_at: :desc)
        # 29 Dec 2026 review (stock-server-4): an item is shared by every branch, so its ledger held every branch's
        # rows, and the item page showed them to a member limited to one branch. They read their own branches' rows.
        # 29 Dec 2026 check (inventory-screens-3): the item page shows On hand and the section table of the branch
        # being viewed, and someone who works at every branch still got every branch's rows below them: "Receive,
        # Kitchen, +90" of the other branch under On hand 10, the two Kitchens looking like one. The ledger reads the
        # branch being viewed, as GET /stock/ledger does; all_branches=true asks for every branch the member works at.
        scope = params[:all_branches] == "true" ? own_branch_rows(scope) : scope.where(branch_id: current_branch.id)
        scope = scope.where(kind: params[:kind]) if params[:kind].present?
        scope = scope.where(stock_section_id: params[:section_id]) if params[:section_id].present?
        scope = scope.where(business_day: Date.parse(params[:from])..) if params[:from].present?
        scope = scope.where(business_day: ..Date.parse(params[:to])) if params[:to].present?
        rows, cursor = paginate(scope)
        render_page(rows, cursor) { |e| StockSerializers.ledger_entry(e) }
      end

      def categories
        render json: { data: StockItem.active.where.not(category: [ nil, "" ]).distinct.order(:category).pluck(:category) }
      end

      # POST /stock_items/import/preview  { csv }    POST /stock_items/import { csv }
      def import_preview
        render json: Stock::Import.new(params.require(:csv)).parse.preview
      end

      def import
        Unit.seed_defaults! unless Unit.exists?
        result = Stock::Import.new(params.require(:csv)).parse.apply!(branch: current_branch, actor: current_membership)
        audit!("import", table_name: "stock_items", after: result)
        render json: result
      end

      private

      # { item id => its levels in the sections of the branch being viewed }, one query for a page of items. An item is
      # shared by every branch, its stock is not. 29 Dec 2026 review (inventory-screens-3): the list and the item page
      # added every branch's levels to "On hand" and Value, beside section columns that hold this branch's only.
      def branch_levels(items)
        Reports::Stock.branch_levels(current_branch).where(stock_item_id: items.map(&:id)).group_by(&:stock_item_id)
      end

      # "Low only": a minimum is set and this branch holds less than it, the rule of StockItem#below_minimum? on the
      # branch's own stock. 29 Dec 2026 review (inventory-screens-8): the filter ran on each page after it was cut, so
      # with 62 items the first page came back empty beside "Items count 62" and the 2 low items sat behind Load more.
      def low_only(scope)
        held = Reports::Stock.branch_levels(current_branch).where("stock_levels.stock_item_id = stock_items.id").select("COALESCE(SUM(stock_levels.quantity), 0)")
        scope.where("stock_items.minimum_qty > 0 AND (?) < stock_items.minimum_qty", held)
      end

      # 29 Dec 2026 review (recipes-analysis-screens-7): an item with no stock was archived while a recipe still used
      # it. The recipe could then not be saved (Not found, no item named) and every sale took the archived item further
      # below zero, where no list shows it and no stock document can name it. Refused while a sale or a prep batch
      # would still take the item, with the places to take it out of.
      def still_used!(item)
        uses = item_uses(item)
        return if uses.empty?
        raise Api::Errors::Conflict.new("stock.item_in_use", "#{item.name} is still used by #{uses.join('; ')}. Take it out there first, then archive it: a sale would otherwise go on taking it from stock.")
      end

      def item_uses(item)
        recipes = Recipe.active.where(id: RecipeLine.where(stock_item_id: item.id).select(:recipe_id)).order(:name).pluck(:name)
        made_by = Recipe.active.where(output_stock_item_id: item.id).order(:name).pluck(:name)
        products = Product.where(archived_at: nil, id: OrderTypeConsumable.where(stock_item_id: item.id).select(:product_id)).order(:name).pluck(:name)
        order_types = PackagingRule.where(stock_item_id: item.id).distinct.pluck(:order_type).sort
        modifiers = Modifier.where(stock_item_id: item.id, modifier_group_id: ModifierGroup.active.select(:id)).order(:name).pluck(:name)
        [ named(recipes, "the recipe", "the recipes"),
          named(made_by, "the prep recipe that makes it,", "the prep recipes that make it,"),
          named(products, "the Order Inventory tab of the product", "the Order Inventory tab of the products"),
          named(order_types.map { |t| t.humanize }, "Inventory, Order Inventory for the order type", "Inventory, Order Inventory for the order types"),
          named(modifiers, "the modifier", "the modifiers") ].compact
      end

      # "the recipe Burger", "the recipes Burger, Zinger and 3 more".
      def named(names, one, many)
        return nil if names.empty?
        shown = names.first(3)
        shown << "#{names.size - 3} more" if names.size > 3
        "#{names.size == 1 ? one : many} #{shown.to_sentence}"
      end

      def item_params
        p = params.permit(:active, :name, :name_ur, :sku, :category, :base_unit_id, :purchase_unit_id, :minimum_qty, :reorder_qty, :track_expiry, :barcode, :is_packaging)
        p[:category] = params[:purchase_category] if params[:purchase_category].present? # SPEC name for the category
        p
      end
    end
  end
end
