require "csv"

module Stock
  # CSV columns: name, sku, category, unit, purchase_unit, minimum, reorder, opening_qty, cost, section. The ArfaPOS Items export maps onto these.
  class Import
    # unit is the unit the item will have: the one the file names (unit_named), else the item's own, else pcs for a new
    # item. error: the row is not imported. note: the row is imported, and this part of it is left out.
    Row = Struct.new(:line, :name, :sku, :category, :unit, :purchase_unit, :minimum, :reorder, :opening_qty, :cost, :section, :error, :note, :unit_named, keyword_init: true)
    ALIASES = { "item" => "name", "item name" => "name", "item_name" => "name", "code" => "sku", "base unit" => "unit", "base_unit" => "unit", "uom" => "unit", "min" => "minimum", "minimum_qty" => "minimum",
                "min_qty" => "minimum", "reorder_qty" => "reorder", "opening" => "opening_qty", "opening stock" => "opening_qty", "quantity" => "opening_qty", "qty" => "opening_qty", "unit_cost" => "cost",
                "cost_price" => "cost", "avg_cost" => "cost", "store" => "section", "location" => "section" }.freeze
    attr_reader :rows

    def initialize(data)
      @data = data
      @rows = []
      @sections = {}
    end

    # branch: where opening quantities go, so the preview can say which of them the import will leave out.
    def parse(branch: Current.branch)
      units = Unit.active.pluck(:code).to_set
      SafeCsv.parse(@data.to_s, headers: true, header_converters: ->(h) { h = h.to_s.strip.downcase; ALIASES[h] || h.tr(" ", "_") }).each_with_index do |r, i|
        row = Row.new(line: i + 2, name: r["name"].to_s.strip, sku: r["sku"].presence, category: r["category"].presence, unit: r["unit"].to_s.strip.downcase.presence,
                      purchase_unit: r["purchase_unit"].to_s.strip.downcase.presence, minimum: r["minimum"], reorder: r["reorder"], opening_qty: r["opening_qty"], cost: r["cost"], section: r["section"].presence)
        row.error = "name is required" if row.name.blank?
        item = row.error ? nil : find_item(row)
        row.unit_named = row.unit.present?
        # A file with no unit column used to read as pcs for every row, also for an item counted in grams.
        row.unit ||= item ? item.base_unit.code : "pcs"
        row.error ||= "unknown unit #{row.unit}" unless units.include?(row.unit) || (item && !row.unit_named)
        row.error ||= "unknown purchase unit #{row.purchase_unit}" if row.purchase_unit && !units.include?(row.purchase_unit)
        %w[minimum reorder cost].each { |f| row.error ||= "#{f} must be a number" if row.public_send(f).present? && !row.public_send(f).to_s.strip.match?(/\A-?\d+(\.\d+)?\z/) }
        row.error ||= "opening quantity must be a number" if row.opening_qty.present? && !row.opening_qty.to_s.match?(/\A-?\d+(\.\d+)?\z/)
        # An opening quantity is stock that is there; a negative one took stock out as an adjustment.
        row.error ||= "opening quantity cannot be negative" if row.opening_qty.present? && row.opening_qty.to_d.negative?
        check_existing(row, item, branch) if item && row.error.nil?
        rows << row
      end
      self
    end

    def preview
      { rows: rows.first(500).map(&:to_h), row_count: rows.size, valid_count: rows.count { |r| r.error.nil? }, error_rows: rows.select(&:error).map { |r| { line: r.line, name: r.name, error: r.error } } }
    end

    # Creates or updates items by SKU then name; opening quantities post as one Opening Balance document per section.
    # 29 Dec 2026 review, for an item that is already here: its base unit was overwritten (5,000 g of chicken became
    # 5,000 kg; the edit screen refuses that), its minimum and reorder levels were reset to 0 when the file had no
    # such column, and its opening quantity was added again by every import of the same file.
    def apply!(branch:, actor:)
      units = Unit.active.index_by(&:code)
      created = updated = opening_skipped = 0
      openings = Hash.new { |h, k| h[k] = [] }
      StockItem.transaction do
        rows.reject(&:error).each do |r|
          item = find_item(r)
          attrs = { name: r.name, sku: r.sku, category: r.category, purchase_unit: r.purchase_unit && units[r.purchase_unit] }
          if item
            # What the file does not say stays as it is: the unit only when the file names one (parse refused the
            # row if the item's history forbids the change), a level only when its cell holds a figure.
            item.update!(attrs.merge(base_unit: (units[r.unit] if r.unit_named), minimum_qty: r.minimum.presence, reorder_qty: r.reorder.presence).compact)
            updated += 1
          else
            item = StockItem.create!(attrs.merge(base_unit: units[r.unit], minimum_qty: r.minimum.presence || 0, reorder_qty: r.reorder.presence || 0))
            created += 1
          end
          next unless opening?(r)
          section = opening_section(r, branch, create: true)
          if moved?(item, section)
            opening_skipped += 1
          else
            openings[section.id] << { stock_item_id: item.id, unit_id: item.base_unit_id, quantity: r.opening_qty, unit_cost_minor: r.cost.present? ? (r.cost.to_d * 100).round : nil }
          end
        end
        # An Opening Balance, not an adjustment (same review): the journal books an adjustment against Waste and
        # Spoilage, so imported opening stock showed as profit on a day with no orders; an opening balance is the
        # owner's capital.
        docs = openings.map do |section_id, lines|
          doc = Posting.create!({ kind: "opening_balance", to_section_id: section_id, reason: "Opening stock import", note: "Imported #{Date.current}" }, lines: lines, actor: actor, branch: branch)
          Posting.post!(doc, actor: actor)
        end
        { created: created, updated: updated, skipped: rows.count(&:error), opening_documents: docs.map(&:label), opening_skipped: opening_skipped }
      end
    end

    private

    def find_item(row) = (row.sku && StockItem.active.find_by(sku: row.sku)) || StockItem.active.find_by(name: row.name)

    def opening?(row) = row.opening_qty.present? && row.opening_qty.to_d != 0

    # An opening quantity is the first stock of an item in a section. Once the item has moved there, the import leaves
    # its stock alone. Only rows that still stand count: a voided document's rows and the rows that reversed them
    # are a movement that never happened. Counting them, an import whose Opening Balance was voided to correct a
    # cost could never post the corrected file (29 Dec 2026 review).
    def moved?(item, section) = StockLedgerEntry.where(stock_item_id: item.id, stock_section_id: section.id, reversed_by_entry_id: nil, reverses_entry_id: nil).exists?

    # The section an opening quantity goes into: the named one (made when the import runs, if it is new), else the default.
    def opening_section(row, branch, create:)
      @sections[row.section] ||= if row.section
        StockSection.active.where(branch_id: branch.id).find_by(name: row.section) || (StockSection.create!(branch: branch, name: row.section) if create)
      else
        StockSection.default_for(branch)
      end
    end

    # What the row would do to an item that is already here, said in the preview before anything is written.
    def check_existing(row, item, branch)
      if row.unit_named && row.unit != item.base_unit.code && item.unit_history?
        row.error = "#{item.name} is counted in #{item.base_unit.code} and already has stock, recipes or orders, so its unit cannot change to #{row.unit}. Write #{item.base_unit.code}, or leave the unit empty."
      elsif opening?(row) && branch && (section = opening_section(row, branch, create: false)) && moved?(item, section)
        # The way in that is named is an Opening Balance: a count or an adjustment books the stock against Waste and
        # Spoilage, which shows opening stock as profit (the reason the import itself posts an Opening Balance).
        row.note = "Opening quantity left out: #{item.name} already has stock movements in #{section.name}. If this is opening stock that was never entered, post it as an Opening Balance in Stock Actions."
      end
    end
  end
end
