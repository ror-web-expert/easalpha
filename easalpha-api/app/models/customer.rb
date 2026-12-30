class Customer < ApplicationRecord
  include Tenanted
  SOURCES = %w[in_store online qr phone import].freeze
  STATUSES = %w[active pending_approval deactivated].freeze
  belongs_to :group, class_name: "CustomerGroup", optional: true
  has_many :addresses, class_name: "CustomerAddress", dependent: :destroy
  has_many :orders
  has_many :adjustments, class_name: "CustomerAdjustment", dependent: :restrict_with_error

  validates :name, presence: true
  validates :source, inclusion: { in: SOURCES }
  validates :status, inclusion: { in: STATUSES }
  validates :phone, format: { with: /\A\+[1-9]\d{7,14}\z/ }, allow_nil: true
  validates :phone, uniqueness: { scope: :business_id, conditions: -> { where(archived_at: nil) } }, allow_nil: true
  validates :guardian_phone, format: { with: /\A\+[1-9]\d{7,14}\z/ }, allow_nil: true
  # A roll number is one person's (30 Dec 2026): two students may share a name, never a roll number. Checked when the
  # number is set or changed, so two customers who already shared one before this rule can still be edited and sold to.
  # An archived customer's number is free again.
  validate :roll_number_free, if: -> { member_no.present? && archived_at.nil? && (new_record? || will_save_change_to_member_no? || will_save_change_to_archived_at?) }
  before_validation :normalize
  before_update :keep_old_name, if: :will_save_change_to_name?
  # From the business's counter, as customer payments are: max + 1 gave two customers made at the same moment (two
  # storefront guests) the same number, and the unique index turned the second order into a 500. The counter carries
  # on from the numbers given before it existed.
  before_create do
    self.khata_no ||= DocumentCounter.next!("customer_khata_no", business_id: business_id, after: Customer.unscoped.where(business_id: business_id).maximum(:khata_no).to_i)
  end
  scope :active, -> { where(archived_at: nil) }

  def self.walk_in
    find_by(is_walk_in: true) || create!(name: "Walk-in customer", is_walk_in: true, source: "in_store")
  end

  scope :with_roll, ->(roll) { active.where("lower(customers.member_no) = ?", roll.to_s.squish.downcase) }

  # Search by a name or a number (Customers::Search): the admin lists and the till use the same rules.
  def self.lookup(q) = Customers::Search.scope(q)

  def over_limit?(extra_minor = 0) = credit_limit_minor.present? && (balance_minor + extra_minor) > credit_limit_minor

  # Phones that receive account messages and bills: the customer's own, and the guardian's when asked for (or when the
  # customer has no phone of their own).
  def account_phones
    list = [ phone ]
    list << guardian_phone if guardian_phone.present? && (notify_guardian || phone.blank?)
    list.compact_blank.uniq
  end

  private

  # The lock makes two tills saving the same roll number at one moment wait for each other. A unique index would do it
  # too, but cannot be made while a business still has two customers with one number, which only the owner can settle.
  def roll_number_free
    self.class.connection.execute(self.class.sanitize_sql_array([ "SELECT pg_advisory_xact_lock(hashtext(?))", "customer_roll:#{business_id}:#{member_no.downcase}" ]))
    other = Customer.where(business_id: business_id).with_roll(member_no).where.not(id: id).first
    errors.add(:base, :roll_taken, message: "Roll / employee number #{member_no} already belongs to #{other.name} (Khata #{other.khata_no})") if other
  end

  def keep_old_name
    return if is_walk_in
    self.old_names = Customers::OldNames.after_change(old_names, from: name_in_database, to: name, at: Time.current, by: Current.user&.name)
  end

  def normalize
    self.phone = User.normalize_phone(phone)
    self.guardian_phone = guardian_phone.present? ? User.normalize_phone(guardian_phone) : nil
    self.member_no = member_no.to_s.squish.presence
    self.room = room.to_s.strip.presence
    self.guardian_name = guardian_name.to_s.strip.presence
    self.email = email.to_s.strip.downcase.presence
    self.name = name.to_s.strip
  end
end
