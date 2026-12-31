class AuditLog < ApplicationRecord
  # Not Tenanted: platform events have no business. Queries always filter by business_id explicitly.
  # Every action the API writes, with the label the admin's Audit Logs filter shows: SPEC actions first, then the
  # EasAlpha extras. The filter lists exactly these (GET /audit_logs/entities), so a new action written anywhere
  # belongs here too; audit_actions_spec reads the code to keep the two together (review of 6 Nov 2026, R16).
  ACTION_LABELS = {
    "create" => "Create", "update" => "Update", "delete" => "Delete", "bulk_update" => "Bulk update", "bulk_delete" => "Bulk delete",
    "cancel" => "Cancel", "receive" => "Receive", "status_change" => "Status change", "ledger_debit" => "Ledger debit", "ledger_credit" => "Ledger credit",
    "void" => "Void", "refund" => "Refund", "discount" => "Discount", "price_change" => "Price change", "permission_change" => "Permission change",
    "login" => "Sign-in", "store_open" => "Store opened by EasAlpha", "logout" => "Sign-out", "pin_login" => "PIN sign-in", "pin_unlock" => "Page opened with a PIN", "pin_failed" => "Wrong PIN", "pin_set_refused" => "PIN setting refused", "export" => "Export",
    "settings_change" => "Settings change", "pair_device" => "Device paired", "revoke_device" => "Device removed", "approve" => "Manager approval",
    # Offline sales replayed by the server
    "client_time_clamped" => "Till clock corrected", "offline_payment_adjusted" => "Offline payment adjusted",
    "khata_over_limit_offline" => "Khata over limit (offline)", "khata_overdue_offline" => "Khata overdue (offline)",
    "offline_price_kept" => "Offline price kept", "offline_total_differs" => "Offline total differs",
    # Stock and purchasing
    "stock_post" => "Stock action posted", "stock_cancel" => "Stock action cancelled", "counting" => "Stock counting", "production" => "Production",
    "goods_receipt" => "Goods received", "goods_receipt_cancel" => "Goods receipt cancelled", "purchase_return" => "Purchase return",
    "po_send" => "Purchase order sent", "po_cancel" => "Purchase order cancelled", "po_close" => "Purchase order closed", "supplier_payment" => "Supplier payment",
    "ledger_adjustment" => "Supplier ledger adjustment", "import" => "Import",
    # People, riders and the day
    "payroll_generate" => "Payroll generated", "payroll_pay" => "Payroll paid", "day_end_settlement" => "Day-end settlement",
    "checklist_complete" => "Checklist completed", "rider_float_issue" => "Rider float issued", "rider_float_return" => "Rider float returned",
    "rider_float_spend" => "Rider float spent", "rider_float_adjust" => "Rider float adjusted", "rider_settle" => "Rider settled",
    # Customers and guests
    "reverse" => "Account adjustment reversed", "khata_charge" => "Products charged to khata", "loyalty_adjust" => "Loyalty points adjusted", "loyalty_redeem" => "Loyalty points redeemed",
    "campaign_send" => "Campaign sent", "qr_accept" => "QR order accepted", "qr_reject" => "QR order rejected",
    "reservation_confirmed" => "Reservation confirmed", "reservation_no_show" => "Reservation no-show",
    "reservation_cancelled" => "Reservation cancelled", "reservation_completed" => "Reservation completed"
  }.freeze
  ACTIONS = ACTION_LABELS.keys.freeze

  # A store's own Audit Logs leave out what an EasAlpha super admin did there; the super admin's Activity page shows it
  # (the owner's decision of 31 Dec 2026). The rows are always written, with super_admin_id.
  scope :for_store, ->(business) { where(business_id: business.id, super_admin_id: nil) }
  scope :by_super_admin, -> { where.not(super_admin_id: nil) }

  # What a super admin does from the owner panel, where Current holds no membership and no support session.
  def self.record_super(super_admin, ip: Current.ip, **attrs)
    record(**attrs, actor: { super_admin_id: super_admin.id, ip: ip })
  end

  # The Audit Logs filters, shared by the store's page and the super admin's Activity page.
  def self.filtered(scope, params, zone: "UTC")
    scope = scope.where(action: params[:action_name]) if params[:action_name].present?
    scope = scope.where(table_name: params[:table_name]) if params[:table_name].present?
    scope = scope.where(record_id: params[:record_id]) if params[:record_id].present?
    if params[:q].present?
      # ARFAPOS Audit Logs Search box: the action, entity, identifier or anything inside the before/after snapshots.
      q = "%#{ActiveRecord::Base.sanitize_sql_like(params[:q].to_s.strip)}%"
      scope = scope.where("audit_logs.action ILIKE :q OR audit_logs.table_name ILIKE :q OR audit_logs.record_id::text ILIKE :q OR audit_logs.before::text ILIKE :q OR audit_logs.after::text ILIKE :q", q: q)
    end
    scope = scope.where(user_id: params[:user_id]) if params[:user_id].present?
    scope = scope.where("occurred_at >= ?", Date.parse(params[:from]).in_time_zone(zone).beginning_of_day) if params[:from].present?
    scope = scope.where("occurred_at <= ?", Date.parse(params[:to]).in_time_zone(zone).end_of_day) if params[:to].present?
    scope
  end

  # Who acts now: the signed-in person, or EasAlpha support on an approved session, which works through the owner's
  # membership but is logged as itself (super_admin_id, no user; QA of 6 Nov 2026, P3).
  def self.current_actor
    support = Current.support_session&.super_admin_id
    { user_id: support ? nil : Current.user_id, super_admin_id: support, branch_id: Current.branch_id, device_id: Current.device&.id, ip: Current.ip }
  end

  # The Entity filter shows these instead of table names (S13); any other table reads as its words ("Order items").
  ENTITY_LABELS = {
    "businesses" => "Business", "branches" => "Branches", "memberships" => "Staff", "users" => "User accounts", "roles" => "Roles",
    "dining_tables" => "Tables", "account_entries" => "Account ledger", "payment_accounts" => "Payment accounts",
    "stock_ledger_entries" => "Stock ledger", "devices" => "Devices", "settings" => "Settings"
  }.freeze

  def self.entity_label(table) = table.blank? ? nil : ENTITY_LABELS.fetch(table.to_s) { table.to_s.humanize }

  # Credentials that can sit inside a row's jsonb (a branch's tax registration, the business settings column) or in
  # what a controller logs. The row keeps the key, so the log still shows that it changed, but never the value (S1).
  # The settings registry's own secrets (PRA access code and bearer token, the expense PIN digest) and setting keys
  # ending .token or .secret match by key too. A bare "token" is a secret only inside a tax registration: elsewhere it
  # is a meal token label ("L-012") the canteen logs.
  SECRET_KEYS = %w[secret password api_key access_token refresh_token bearer_token access_code client_secret webhook_secret private_key].freeze
  NESTED_SECRETS = { "tax_registration" => %w[token] }.freeze
  REDACTED = "[redacted]".freeze

  def self.redact(value, parent = nil)
    case value
    when Hash then value.to_h { |k, v| [ k, secret_key?(k, parent) && v.is_a?(String) && v.present? ? REDACTED : redact(v, k) ] }
    when Array then value.map { |v| redact(v, parent) }
    else value
    end
  end

  def self.secret_key?(key, parent = nil)
    k = key.to_s
    SECRET_KEYS.include?(k) || k.end_with?(".token", ".secret") || NESTED_SECRETS.fetch(parent.to_s, []).include?(k) || Settings::Registry.key(k)&.secret || false
  end

  # Rows written before redact existed: a branch's tax token in the branch form's before/after and in the automatic
  # change rows. The log is append-only, so its trigger is off only while those values are replaced, inside one
  # transaction. Returns the number of rows rewritten. Run by the migration of 7 Nov 2026 and by `rails audit:redact`.
  def self.redact_stored!
    keys = SECRET_KEYS + NESTED_SECRETS.values.flatten + Settings::Registry::KEYS.values.select(&:secret).map(&:key)
    pattern = %("(#{keys.map { |k| Regexp.escape(k) }.join('|')}|[^"]*\\.token|[^"]*\\.secret)":)
    count = 0
    transaction do
      connection.execute("ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_append_only")
      unscoped.where("before::text ~ :p OR after::text ~ :p", p: pattern).select(:id, :before, :after).find_each do |row|
        before, after = redact(row.before), redact(row.after)
        next if before == row.before && after == row.after
        unscoped.where(id: row.id).update_all(before: before, after: after)
        count += 1
      end
      connection.execute("ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_append_only")
    end
    count
  end

  # actor: who made the change, captured earlier by the Audited concern; defaults to the current request context.
  def self.record(action:, record: nil, before: nil, after: nil, business: Current.business, approved_by: nil, table_name: nil, record_id: nil, business_id: nil, actor: nil)
    actor ||= current_actor
    table_name ||= record&.class&.table_name
    record_id ||= record&.id
    # The Audited concern already wrote this create, update or delete in this request; keep the one richer row.
    return if action.to_s.in?(%w[create update delete]) && record_id && seen?(table_name, record_id, action)
    remember(table_name, record_id, action)
    create!(
      business_id: business_id || business&.id, branch_id: actor[:branch_id], user_id: actor[:user_id], device_id: actor[:device_id],
      super_admin_id: actor[:super_admin_id], approved_by_user_id: approved_by&.id, action: action.to_s,
      table_name: table_name, record_id: record_id,
      before: redact(before), after: redact(after), ip: actor[:ip], occurred_at: Time.current
    )
  end

  # Called by the Audited concern after a commit. Skips when a controller already wrote the same row.
  def self.record_change(model, action:, before: nil, after: nil, actor: nil)
    return if seen?(model.class.table_name, model.id, action)
    record(action: action, record: model, before: before, after: after, business_id: model.business_id, actor: actor)
  end

  def self.seen?(table, id, action) = (Current.audited || []).include?([ table.to_s, id.to_s, action.to_s ])
  def self.remember(table, id, action)
    return unless id
    (Current.audited ||= []) << [ table.to_s, id.to_s, action.to_s ]
  end

  def readonly? = persisted?
end
