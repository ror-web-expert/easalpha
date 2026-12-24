module People
  # Cashier Sessions (ARFAPOS spec, 24 Dec 2026): a cashier's session is a till shift, from Login (opened_at) to Logout
  # (closed_at), with its Settlement state. Cards and rows come from one scope so they always agree; the range is a
  # window of business days and rows are capped at MAX, sorted by login, logout or duration.
  module CashierSessions
    module_function

    MAX = 200
    SORTS = { "login" => "shifts.opened_at DESC", "logout" => "shifts.closed_at DESC NULLS FIRST", "duration" => "COALESCE(shifts.closed_at, NOW()) - shifts.opened_at DESC" }.freeze

    def call(branch:, business:, from:, to:, status: nil, settlement: nil, cashier_id: nil, q: nil, sort: nil, limit: nil)
      scope = Shift.where(branch_id: branch.id, business_day: from..to)
      scope = scope.where(status: status == "closed" ? %w[closed force_closed] : status) if status.present?
      scope = scope.where(settlement_status: settlement) if settlement.present?
      scope = scope.where(cashier_membership_id: cashier_id) if cashier_id.present?
      if q.present?
        ids = Membership.unscoped.where(business_id: business.id).joins(:user).where("users.name ILIKE ?", "%#{ActiveRecord::Base.sanitize_sql_like(q.to_s.strip)}%").select(:id)
        scope = scope.where(cashier_membership_id: ids)
      end
      cards = { total: scope.count, active: scope.where(status: "open").count, ended: scope.where.not(status: "open").count, cashiers: scope.distinct.count(:cashier_membership_id) }
      limit = limit.to_i.clamp(1, MAX)
      rows = scope.order(Arel.sql(SORTS[sort.to_s] || SORTS["login"])).limit(limit).to_a
      names = Membership.unscoped.where(id: rows.map(&:cashier_membership_id)).includes(:user).to_h { |m| [ m.id, m.user&.name ] }
      { from: from, to: to, cards: cards, truncated: cards[:total] > rows.size, data: rows.map { |s| row(s, names) } }
    end

    def row(s, names)
      ShiftSerializers.shift(s, names: names).except(:movements).merge(duration_seconds: ((s.closed_at || Time.current) - s.opened_at).to_i)
    end
  end
end
