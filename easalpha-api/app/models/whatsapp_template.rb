class WhatsappTemplate < ApplicationRecord
  # business_id nil = shared EasAlpha template. Not Tenanted so shared rows are visible to everyone.
  CATEGORIES = %w[authentication utility marketing].freeze
  validates :name, :body, presence: true
  validates :category, inclusion: { in: CATEGORIES }

  DEFAULTS = [
    [ "login_otp", "en", "authentication", "Your EasAlpha code is {{code}}. It expires in 10 minutes.", %w[code] ],
    [ "login_otp", "ur", "authentication", "آپ کا EasAlpha کوڈ {{code}} ہے۔ یہ 10 منٹ میں ختم ہو جائے گا۔", %w[code] ],
    [ "staff_invite", "en", "utility", "{{business}} added you on EasAlpha as {{role}}. Open the app to start.", %w[business role] ],
    [ "digital_receipt", "en", "utility", "Thank you for your order {{order_label}} at {{business_name}}. Total Rs {{total}}. Receipt: {{link}}", %w[business_name order_label total receipt_number link] ],
    [ "digital_receipt", "ur", "utility", "{{business_name}} پر آپ کے آرڈر {{order_label}} کا شکریہ۔ کل Rs {{total}}۔ رسید: {{link}}", %w[business_name order_label total receipt_number link] ],
    [ "order_status", "en", "utility", "{{business_name}}: your order {{order_label}} is {{status}}.", %w[business_name order_label status] ],
    [ "birthday_offer", "en", "marketing", "Happy birthday {{name}}! Enjoy {{percent}}% off with code {{code}} in the next {{days}} days.", %w[name code percent days] ],
    [ "campaign", "en", "marketing", "{{text}}", %w[text campaign] ],
    [ "reservation_confirmed", "en", "utility", "{{name}}, your table for {{party}} is booked for {{when}}{{table}}. Reply to change it.", %w[name when party table] ],
    [ "reservation_reminder", "en", "utility", "{{name}}, a reminder: your table for {{party}} is at {{when}} today. See you soon!", %w[name when party] ],
    [ "scheduled_report", "en", "utility", "{{name}}\n{{text}}", %w[name text] ],
    [ "khata_payment_received", "en", "utility", "{{business_name}} received Rs {{amount}} from {{customer_name}}. New balance: Rs {{new_balance}}.", %w[customer_name amount new_balance business_name] ],
    [ "khata_payment_received", "ur", "utility", "{{business_name}} نے {{customer_name}} سے Rs {{amount}} وصول کیے۔ نیا بیلنس: Rs {{new_balance}}۔", %w[customer_name amount new_balance business_name] ],
    [ "daily_summary", "en", "utility", "{{business_name}} {{branch}} {{day}}: {{summary}}", %w[business_name branch day summary] ],
    [ "alert_cash_short", "en", "utility", "Cash short Rs {{amount}} on {{day}}. Open EasAlpha to review the shift.", %w[amount day] ],
    [ "alert_big_void", "en", "utility", "A void of Rs {{amount}} ({{reason}}) was approved by {{approver}} on order {{order_label}}.", %w[amount reason approver order_label] ],
    [ "trial_reminder", "en", "utility", "{{business_name}}: your EasAlpha trial ends in {{days}} days on {{ends_on}}. Pay yearly before then and get an extra month free.", %w[business_name days ends_on] ],
    [ "trial_reminder", "ur", "utility", "{{business_name}}: آپ کا EasAlpha ٹرائل {{days}} دن میں {{ends_on}} کو ختم ہو رہا ہے۔", %w[business_name days ends_on] ],
    [ "invoice_due", "en", "utility", "{{business_name}}: invoice {{number}} of Rs {{amount}} is due on {{due_on}}. Pay by JazzCash, EasyPaisa or bank transfer and reply with the reference.", %w[business_name number amount due_on] ],
    [ "account_read_only", "en", "utility", "{{business_name}}: your EasAlpha account is now read-only. Renew to keep taking orders. Your data is safe for 60 days.", %w[business_name] ]
  ].freeze

  # Shared templates that go to owners, managers and staff, never to a customer: codes, invitations, alerts, the daily
  # summary and EasAlpha's billing notices. Manual Send and Bulk Send do not offer them and refuse them. (Bulk Send
  # offered "account_read_only", which tells the reader their EasAlpha account is read-only.)
  OWNER_NOTICES = %w[login_otp staff_invite daily_summary alert_cash_short alert_big_void trial_reminder invoice_due account_read_only scheduled_report].freeze

  # A business's own template is always its to send, whatever its name.
  def for_customers? = business_id.present? || OWNER_NOTICES.exclude?(name)

  # Every shared template, at boot (db:seed): the general ones, account statements and receipts, khata notices
  # (adjustment, opening, bill, overdue) and payroll messages. A business never has to create one mid-request.
  def self.seed_defaults!
    shared_write do
      DEFAULTS.each do |name, lang, cat, body, vars|
        find_or_initialize_by(business_id: nil, name: name, language: lang).update!(category: cat, body: body, variables: vars, approval_status: "approved")
      end
      Whatsapp::Account.seed_account_templates! # SPEC account statements and receipts
      Customers::Notify.seed_templates!
      Payroll::Notify.seed_templates!
    end
  end

  # Writes shared rows (no business) from inside a business's request: Row-Level Security refuses them there
  # (lib/easalpha/rls.rb), so the block runs with the bypass flag and the connection goes back to the business after.
  # Used only for the fixed template texts in the code, never for anything a request sends.
  def self.shared_write
    return yield if Thread.current[:shared_template_write] # nested: the outer call restores the connection
    begin
      Thread.current[:shared_template_write] = true
      EasAlpha::Rls.bypass!(connection, true)
      yield
    ensure
      Thread.current[:shared_template_write] = nil
      if Current.business_id then EasAlpha::Rls.set_business!(connection, Current.business_id)
      elsif Current.allow_unscoped then EasAlpha::Rls.bypass!(connection, true)
      else EasAlpha::Rls.reset!(connection)
      end
    end
  end
end
