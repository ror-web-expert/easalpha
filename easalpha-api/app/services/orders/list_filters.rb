module Orders
  # The filters of the Orders screen, in one place for the list (GET /orders) and for its Export CSV (GET
  # /exports/orders), so the file holds the rows the screen shows. 29 Dec 2026 review: the export took the date range
  # only and its own copy of the conditions had none of the rest, so with Type and Status chosen on screen the file
  # still held every order of the range.
  module ListFilters
    module_function

    FIELDS = %i[order_type source rider_id table_id waiter_membership_id].freeze

    # SPEC filters: status accepts the SPEC names (pending, preparing, ready, dispatched, completed, cancelled) or open;
    # payment_status the SPEC names (paid, pending, unpaid, account, complimentary); payment_method; and the plain fields.
    def apply(scope, params)
      scope = scope.where(status: SpecStatus.internal_for(params[:status])) if params[:status].present?
      scope = SpecStatus.payment_scope(scope, params[:payment_status]) if params[:payment_status].present?
      scope = scope.where(id: Payment.where(status: "captured", method_code: params[:payment_method]).select(:order_id)) if params[:payment_method].present?
      FIELDS.each { |f| scope = scope.where(f => params[f]) if params[f].present? }
      scope
    end

    # The search box. Call it after the day or date range is on the scope: a receipt number lifts that.
    def search(scope, text)
      return scope if text.blank?
      q = text.to_s.strip
      # A receipt number (yymmdd-BRANCH-serial, the barcode on the receipt) matches exactly, whatever day it is from:
      # an equality, so a _ or % in it is a character, not a wildcard (R14). The branch part may be any code a
      # branch was given before codes were limited to A-Z and 0-9 (R15), a space included.
      if q.match?(/\A#?\d+\z/) then scope.where(serial: q.delete("#").to_i)
      elsif q.match?(/\A\d{6}-.+-\d+\z/) then scope.unscope(where: :business_day).where("lower(orders.receipt_number) = lower(?)", q)
      # ... the waiter's name (the till finds a waiter's open orders), or ARFAPOS Orders Management's table code and
      # customer name or phone.
      else scope.left_joins(waiter: :user).left_joins(:customer).left_joins(:dining_table).where("orders.till_serial ILIKE :q OR orders.guest_name ILIKE :q OR orders.notes ILIKE :q OR users.name ILIKE :q OR dining_tables.code ILIKE :q OR customers.name ILIKE :q OR customers.phone ILIKE :q", q: ApplicationRecord.contains_pattern(q))
      end
    end
  end
end
