module InventoryReports
  # Prep Batches to the ARFAPOS spec: what the kitchen made against what each recipe says one batch makes. Every
  # production run is one batch; expected is the recipe's yield per batch, so the variance says whether the kitchen
  # produced a whole batch, more, or less.
  module PrepBatches
    module_function

    def fmt(x) = BigDecimal(x.to_s).to_s("F")

    def build(branch:, from:, to:, recipe_id: nil)
      # 29 Dec 2026 review: a batch whose document was voided (its stock went back) still counted, with its quantity
      # and cost. The report is what the kitchen made, so a voided batch is left out.
      scope = ProductionBatch.includes(:stock_document, recipe: :yield_unit).where(branch_id: branch.id).left_joins(:stock_document)
                             .where("stock_documents.status IS NULL OR stock_documents.status NOT IN ('voided', 'cancelled')")
                             .where("COALESCE(stock_documents.business_day, DATE(production_batches.produced_at)) BETWEEN ? AND ?", from, to)
      scope = scope.where(recipe_id: recipe_id) if recipe_id.present?
      batches = scope.order(produced_at: :desc).to_a
      people = Membership.includes(:user).where(id: batches.map(&:by_membership_id).compact.uniq).index_by(&:id)
      rows = batches.map do |b|
        expected = b.recipe.yield_qty
        { id: b.id, at: b.produced_at, business_day: b.stock_document&.business_day || b.produced_at.to_date, document: b.stock_document&.label, document_id: b.stock_document_id,
          recipe_id: b.recipe_id, recipe: b.recipe.name, unit: b.recipe.yield_unit&.code, made_qty: fmt(b.quantity_produced), expected_qty: fmt(expected),
          variance: fmt(b.quantity_produced - expected), cost_minor: b.cost_minor, by: people[b.by_membership_id]&.user&.name }
      end
      by_recipe = batches.group_by(&:recipe).map do |recipe, bs|
        made = bs.sum(&:quantity_produced)
        expected = recipe.yield_qty * bs.size
        { recipe_id: recipe.id, recipe: recipe.name, unit: recipe.yield_unit&.code, batches: bs.size, made_qty: fmt(made), expected_qty: fmt(expected), variance: fmt(made - expected),
          variance_percent: expected.positive? ? ((made - expected) * 100 / expected).round(1).to_f : 0.0, cost_minor: bs.sum(&:cost_minor) }
      end.sort_by { |r| -r[:batches] }
      { from: from, to: to, recipe_id: recipe_id, cards: { batches: batches.size, recipes: by_recipe.size, cost_minor: batches.sum(&:cost_minor),
                                                            over: rows.count { |r| BigDecimal(r[:variance]).positive? }, under: rows.count { |r| BigDecimal(r[:variance]).negative? } },
        by_recipe: by_recipe, batches: rows }
    end
  end
end
