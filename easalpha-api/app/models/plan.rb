class Plan < ApplicationRecord
  validates :code, :name, presence: true, uniqueness: { scope: [] }
  scope :active, -> { where(active: true) }

  # A nil limit means unlimited. 17 Oct 2026: Pro went from 3 tills to 10 and Business from 10 to unlimited tills
  # (migration 20261017150000 updates the stored plans). 25 Dec 2026: Starter has 2 tills, 10 staff and riders; Pro has
  # 2 branches (migration 20261225090000). The same day every plan became 27% cheaper: price_*_minor is what a plan is
  # charged at, list_price_*_minor is the price before the discount, shown crossed out (migration 20261225100000).
  DISCOUNT_PERCENT = 27
  DEFAULTS = [
    { code: "starter", name: "Starter", price_pkr_minor: 1_825_00, price_usd_minor: 13_87, list_price_pkr_minor: 2_500_00, list_price_usd_minor: 19_00, sort_order: 1,
      limits: { "tills" => 2, "staff" => 10, "branches" => 1, "whatsapp_utility_messages" => 300 },
      features: { "kitchen_display" => false, "tables" => false, "riders" => true, "inventory" => false, "tax" => false, "online_ordering" => false, "multi_branch" => false, "payroll" => false, "loyalty" => false, "aggregators" => false, "own_whatsapp_number" => false, "custom_domain" => false } },
    { code: "pro", name: "Pro", price_pkr_minor: 3_649_00, price_usd_minor: 28_47, list_price_pkr_minor: 4_999_00, list_price_usd_minor: 39_00, sort_order: 2,
      limits: { "tills" => 10, "staff" => nil, "branches" => 2, "whatsapp_utility_messages" => 1000 },
      features: { "kitchen_display" => true, "tables" => true, "riders" => true, "inventory" => true, "tax" => true, "online_ordering" => true, "multi_branch" => true, "payroll" => false, "loyalty" => false, "aggregators" => false, "own_whatsapp_number" => false, "custom_domain" => false } },
    { code: "business", name: "Business", price_pkr_minor: 6_569_00, price_usd_minor: 50_37, list_price_pkr_minor: 8_999_00, list_price_usd_minor: 69_00, sort_order: 3,
      limits: { "tills" => nil, "staff" => nil, "branches" => 20, "whatsapp_utility_messages" => 3000 },
      features: { "kitchen_display" => true, "tables" => true, "riders" => true, "inventory" => true, "tax" => true, "online_ordering" => true, "multi_branch" => true, "payroll" => true, "loyalty" => true, "aggregators" => true, "own_whatsapp_number" => true, "custom_domain" => true } }
  ].freeze

  def self.seed!
    DEFAULTS.each { |attrs| find_or_initialize_by(code: attrs[:code]).update!(attrs) }
  end

  def feature?(key) = features[key.to_s] == true
end
