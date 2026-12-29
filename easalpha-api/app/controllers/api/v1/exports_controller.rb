require "csv"

module Api
  module V1
    # Owners can take all their data out as CSV at any time: menu, orders, customers, payments, stock later.
    class ExportsController < BaseController
      before_action -> { require_permission!("settings.manage", "reports.view_all", "billing.manage") }

      KINDS = %w[menu orders order_items customers payments staff audit_logs stock_items stock_ledger stock_documents suppliers purchases supplier_payments].freeze

      def index
        render json: { kinds: KINDS, note: "GET /exports/:kind.csv?from=YYYY-MM-DD&to=YYYY-MM-DD for orders, order_items, payments and audit_logs" }
      end

      def show
        kind = params[:kind].to_s
        raise Api::Errors::NotFound.new("export.kind", "Unknown export #{kind}") unless KINDS.include?(kind)
        require_permission!("staff.manage") if kind == "staff" # phones and emails, as GET /staff (QA of 6 Nov 2026, P7)
        audit!("export", table_name: kind, after: { from: params[:from], to: params[:to] })
        send_data send(:"csv_#{kind}"), filename: "easalpha-#{current_business.slug}-#{kind}-#{today}.csv", type: "text/csv"
      end

      private

      def range
        from = params[:from].present? ? Date.parse(params[:from]) : today - 30
        to = params[:to].present? ? Date.parse(params[:to]) : today
        from..to
      end

      def csv(headers)
        SafeCsv.generate { |csv| csv << headers; yield csv }
      end

      # Rows in the order a person reads them, in batches. find_each walks the primary key and drops any other order,
      # and ids are random UUIDs (29 Dec 2026 review: ten orders of one day came out as serials 5, 7, 3, 6, 2, 9, 4, 10,
      # 8, 1, and the payments and order items the same way; the stock ledger, stock documents and supplier payments
      # asked for an order that was dropped). The ids are read first, in the wanted order and on their own, then the
      # rows a thousand at a time with what they need preloaded, so a long range is never loaded at once.
      def in_order_batches(scope, order, preload: [])
        id = scope.klass.arel_table[:id]
        scope.order(*order, id).pluck(id).each_slice(1_000) do |ids|
          rows = scope.klass.where(id: ids)
          rows = rows.preload(*preload) if preload.any?
          found = rows.index_by(&:id)
          yield ids.filter_map { |i| found[i] }
        end
      end

      def each_in_order(scope, order, preload: [], &block) = in_order_batches(scope, order, preload: preload) { |rows| rows.each(&block) }

      # Times in the branch's own clock, as every screen shows them, not UTC (S13).
      def local(time) = time&.in_time_zone(current_branch&.time_zone || current_business.time_zone)&.strftime("%Y-%m-%d %H:%M:%S")

      def csv_menu
        csv(%w[menu category product sku price description active show_online tax_rate]) do |out|
          Product.where(archived_at: nil).includes(category: :menu).includes(:tax_rate).find_each do |p|
            out << [ p.category.menu.name, p.category.name, p.name, p.sku, p.base_price_minor / 100.0, p.description, p.active, p.show_online, p.tax_rate&.name ]
          end
        end
      end

      # By business day and serial. The columns from subtotal to rounding add up to the total (subtotal - discount +
      # service charge + tax that is not already in the prices + delivery charge + tip + rounding), and refunded is
      # what has gone back on the order, which the Sales report takes off its revenue. 29 Dec 2026 review: without
      # delivery charge, tip, rounding and refunded the file could not be reconciled with the reports.
      # 29 Dec 2026 check: that sum held only when tax goes on top of the prices. With tax-inclusive prices the tax is
      # already inside the subtotal (a Rs 450 burger read subtotal 450, tax 62.07, total 450) and no column said so.
      # tax_in_prices is that part of the tax column, so subtotal - discount + service_charge + tax - tax_in_prices +
      # delivery_charge + tip + rounding is the total. A staff meal is the one row that does not add up: its total is 0
      # whatever the food comes to (Orders::Pricing), and staff_meal marks it.
      def csv_orders
        csv(%w[business_day serial type source status payment_status customer table subtotal discount service_charge tax tax_in_prices delivery_charge tip rounding total paid refunded staff_meal placed_at paid_at voided_reason number]) do |out|
          # The Orders screen sends the filters it shows (status, type, source, payment, rider, search) with its Export
          # CSV, and they are applied as the list applies them. With none sent the file is every order of the range.
          orders = Orders::ListFilters.apply(Order.where(branch_id: current_branch.id, business_day: range), params)
          orders = Orders::ListFilters.search(orders, params[:q])
          in_order_batches(orders, %i[business_day serial created_at], preload: %i[customer dining_table]) do |batch|
            refunded = Refund.where(order_id: batch.map(&:id)).group(:order_id).sum(:amount_minor)
            in_prices = tax_in_prices(batch.map(&:id))
            batch.each do |o|
              out << [ o.business_day, o.serial, o.order_type, o.source, o.status, o.payment_status, o.customer&.name, o.dining_table&.code, o.subtotal_minor / 100.0, o.discount_minor / 100.0,
                      o.service_charge_minor / 100.0, o.tax_minor / 100.0, in_prices[o.id].to_i / 100.0, o.delivery_charge_minor / 100.0, o.tip_minor / 100.0, o.rounding_minor / 100.0, o.total_minor / 100.0,
                      o.paid_minor / 100.0, refunded[o.id].to_i / 100.0, o.is_staff_meal, local(o.placed_at), local(o.paid_at), o.void_reason, o.display_number ] # number: the day number, last so older sheets keep their columns
            end
          end
        end
      end

      # For each order, the tax of its tax-inclusive lines: the lines its figures are made of, as Orders::Pricing adds
      # them up. Those are the lines not cancelled, and for a voided order the lines the void itself cancelled
      # ("void: reason", Orders::Transitions.void!): a voided order keeps the figures it had, while a line taken off
      # before the void ("removed") had already left them.
      def tax_in_prices(order_ids)
        OrderItem.joins(:order).where(order_id: order_ids, tax_inclusive_snapshot: true)
                 .where("order_items.status <> 'cancelled' OR (orders.status = 'voided' AND order_items.cancelled_reason LIKE 'void: %')")
                 .group(:order_id).sum(:line_tax_minor)
      end

      # In the orders file's order, and within an order the lines as they were rung up.
      def csv_order_items
        csv(%w[business_day serial item quantity unit_price modifiers line_total status]) do |out|
          items = OrderItem.joins(:order).where(orders: { branch_id: current_branch.id, business_day: range })
          each_in_order(items, %w[orders.business_day orders.serial orders.created_at order_items.order_id order_items.sort_order order_items.created_at], preload: %i[order modifiers]) do |i|
            out << [ i.order.business_day, i.order.serial, i.name_snapshot, i.quantity, i.unit_price_minor / 100.0, i.modifiers.map(&:name_snapshot).join("; "), i.line_total_minor / 100.0, i.status ]
          end
        end
      end

      def csv_customers
        csv(%w[khata_no name phone email company group balance orders net_spent last_order_at]) do |out|
          Customer.active.includes(:group).find_each { |c| out << [ c.khata_no, c.name, c.phone, c.email, c.company, c.group&.name, c.balance_minor / 100.0, c.orders_count, c.net_spent_minor / 100.0, local(c.last_order_at) ] }
        end
      end

      # By the day the money came in, then the order it paid (an older day's order first) and the time it was taken.
      # The refunds of the period follow, each on its own row with the method the money went back through and a minus
      # amount (30 Dec 2026: the file had no refund in it), so the amount column of a method adds up to what it keeps.
      def csv_payments
        csv(%w[business_day serial method amount tendered change reference received_at kind]) do |out|
          payments = Payment.joins(:order).where(branch_id: current_branch.id, business_day: range, status: "captured")
          each_in_order(payments, %w[payments.business_day orders.business_day orders.serial payments.received_at payments.created_at], preload: %i[order]) do |p|
            out << [ p.business_day, p.order.serial, p.method_code, p.amount_minor / 100.0, p.tendered_minor && p.tendered_minor / 100.0, p.change_minor / 100.0, p.reference, local(p.received_at), "payment" ]
          end
          Refund.where(branch_id: current_branch.id, business_day: range).includes(:order, :payment_method).order(:business_day, :refunded_at, :id).each do |r|
            out << [ r.business_day, r.order.serial, r.payment_method.code, -r.amount_minor / 100.0, nil, nil, r.reason, local(r.refunded_at), "refund" ]
          end
        end
      end

      def csv_stock_items
        csv(%w[name sku category base_unit purchase_unit minimum reorder avg_cost quantity value]) do |out|
          StockItem.active.includes(:base_unit, :purchase_unit, :stock_levels).order(:name).each do |i|
            out << [ i.name, i.sku, i.category, i.base_unit.code, i.purchase_unit&.code, i.minimum_qty, i.reorder_qty, (i.avg_cost_minor_per_base / 100).round(4), i.total_quantity, i.total_value_minor / 100.0 ]
          end
        end
      end

      def csv_stock_ledger
        csv(%w[business_day occurred_at kind section item quantity before after unit_cost value reason ref_table ref_id]) do |out|
          each_in_order(StockLedgerEntry.where(branch_id: current_branch.id, business_day: range), %i[occurred_at], preload: %i[stock_section stock_item]) do |e|
            out << [ e.business_day, local(e.occurred_at), e.kind, e.stock_section.name, e.stock_item.name, e.quantity, e.before_qty, e.after_qty, (e.unit_cost_minor / 100).round(4), e.value_minor / 100.0, e.reason, e.ref_table, e.ref_id ]
          end
        end
      end

      def csv_stock_documents
        csv(%w[number kind status business_day from_section to_section reason invoice_ref lines posted_at]) do |out|
          each_in_order(StockDocument.where(branch_id: current_branch.id), %i[number], preload: %i[from_section to_section lines]) do |d|
            out << [ d.label, d.kind, d.status, d.business_day, d.from_section&.name, d.to_section&.name, d.reason, d.invoice_ref, d.lines.size, local(d.posted_at) ]
          end
        end
      end

      def csv_suppliers
        csv(%w[name contact phone email terms_days balance]) do |out|
          Supplier.active.order(:name).each { |s| out << [ s.name, s.contact_name, s.phone, s.email, s.payment_terms_days, s.balance_minor / 100.0 ] }
        end
      end

      def csv_purchases
        csv(%w[receipt received_on supplier invoice item quantity unit unit_cost line_total]) do |out|
          GoodsReceiptLine.joins(:goods_receipt).where(goods_receipts: { branch_id: current_branch.id, status: "posted", received_on: range }).includes(:stock_item, :unit, goods_receipt: :supplier).find_each do |l|
            out << [ l.goods_receipt.label, l.goods_receipt.received_on, l.goods_receipt.supplier.name, l.goods_receipt.invoice_ref, l.stock_item.name, l.quantity, l.unit.code, l.unit_cost_minor / 100.0, l.line_total_minor / 100.0 ]
          end
        end
      end

      def csv_supplier_payments
        csv(%w[number supplier direction amount method reference paid_on]) do |out|
          each_in_order(SupplierPayment.where(paid_on: range), %i[paid_on], preload: %i[supplier payment_method]) { |p| out << [ p.label, p.supplier.name, p.direction, p.amount_minor / 100.0, p.payment_method&.code, p.reference, p.paid_on ] }
        end
      end

      def csv_staff
        csv(%w[name phone email role status created_at]) do |out|
          Membership.includes(:user, :role).find_each { |m| out << [ m.user.name, m.user.phone, m.user.email, m.role.name, m.status, local(m.created_at) ] }
        end
      end

      # Days and times in the business's clock; the details redacted again, for rows stored before redaction (S1, S13).
      def csv_audit_logs
        zone = ActiveSupport::TimeZone[current_business.time_zone] || Time.zone
        window = zone.parse(range.begin.to_s)..zone.parse(range.end.to_s).end_of_day
        csv(%w[occurred_at action table record_id user_id device_id approved_by after support_admin_id]) do |out|
          AuditLog.where(business_id: current_business.id, occurred_at: window).find_each do |a|
            out << [ a.occurred_at.in_time_zone(zone).strftime("%Y-%m-%d %H:%M:%S"), a.action, a.table_name, a.record_id, a.user_id, a.device_id, a.approved_by_user_id, AuditLog.redact(a.after)&.to_json, a.super_admin_id ]
          end
        end
      end
    end
  end
end
