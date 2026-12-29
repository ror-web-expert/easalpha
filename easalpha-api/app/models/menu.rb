class Menu < ApplicationRecord
  include Tenanted
  has_many :categories, -> { where(archived_at: nil).order(:sort_order) }, dependent: :destroy
  validates :name, presence: true
  scope :active, -> { where(archived_at: nil) }
  # The menu that stops being the default is stamped as changed, so the change feed sends it to the tills too: without
  # the stamp a paired till kept two default menus (29 Dec 2026 check, sync-offline-till-5).
  after_save { Menu.where.not(id: id).where(is_default: true).update_all(is_default: false, updated_at: Time.current) if is_default }

  DEFAULT_NAME = "Main menu".freeze

  # The menu a category goes into when none is named: the default one, else the first, else a new "Main menu". A new
  # business has no menu, and its first category used to wait on a Menu box with nothing in it (S7, 6 Nov 2026).
  def self.default!
    active.find_by(is_default: true) || active.order(:sort_order, :created_at).first || create!(name: DEFAULT_NAME, is_default: true)
  end

  # time_rules: { "days" => [1..7], "start" => "06:00", "end" => "11:00" }; empty means always available.
  def available_at?(time, zone: "Asia/Karachi")
    return true if time_rules.blank?
    local = time.in_time_zone(zone)
    days = Array(time_rules["days"]).map(&:to_i)
    return false if days.any? && !days.include?(local.wday.zero? ? 7 : local.wday)
    s, e = time_rules["start"], time_rules["end"]
    return true if s.blank? || e.blank?
    hm = local.strftime("%H:%M")
    s <= e ? (hm >= s && hm < e) : (hm >= s || hm < e)
  end
end
