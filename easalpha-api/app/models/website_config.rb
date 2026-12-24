# SPEC Website Config: the storefront builder, one row per business with a section per screen.
class WebsiteConfig < ApplicationRecord
  include Tenanted
  # ARFAPOS Website Config (24 Dec 2026): the left menu is Storefront, Business, Reach and Advanced, in this order.
  SECTIONS = %w[identity theme pages menu_slider documents footer availability signups location branches delivery pricing contact social whatsapp instagram seo mobile_app system].freeze
  GROUPS = { "storefront" => %w[identity theme pages menu_slider documents footer], "business" => %w[availability signups location branches delivery pricing],
             "reach" => %w[contact social whatsapp instagram seo], "advanced" => %w[mobile_app system] }.freeze
  validates :slug, format: { with: /\A[a-z0-9]+(?:-[a-z0-9]+)*\z/ }, allow_nil: true
  before_validation { self.slug = slug.to_s.parameterize.presence }

  def self.for_business!
    find_by(business_id: Current.business_id) || create!(slug: Current.business&.slug, sections: defaults(Current.business))
  end

  def self.defaults(business)
    { "identity" => { "name" => business&.name, "slug" => business&.slug, "description" => nil, "theme_color" => "#10294D", "logo_key" => business&.logo_key, "cover_key" => nil, "favicon_key" => nil },
      "theme" => { "style" => "classic" },
      "pages" => { "home" => true, "menu" => true, "about" => false, "contact" => true, "reviews" => true, "landing_page" => "home", "hero_heading" => nil, "hero_subtitle" => nil, "hero_background_key" => nil, "highlights" => [], "scrolling_band" => nil },
      "menu_slider" => { "items" => [], "image_1_key" => nil, "image_2_key" => nil, "image_3_key" => nil, "image_4_key" => nil, "image_5_key" => nil },
      "documents" => { "terms" => nil, "privacy" => nil, "refund" => nil },
      "footer" => { "text" => nil, "links" => [], "logo_shape" => "circle", "background_color" => "#10294D", "footer_width" => "full" },
      "availability" => { "online_ordering" => true, "accept_outside_hours" => false, "closed_message" => "We are closed right now", "order_types" => %w[dine_in takeaway delivery], "payment_methods" => %w[cash],
                          "store_status" => "open", "web_order_start" => 1, "opening_time" => nil, "closing_time" => nil, "timezone" => business&.time_zone, "hours_per_day" => false },
      "signups" => { "enabled" => true, "require_approval" => false, "forgot_password" => true, "guest_orders" => true, "customer_details" => %w[name phone] },
      "location" => { "address" => nil, "city" => nil, "state" => nil, "country" => business&.country, "postal_code" => nil, "lat" => nil, "lng" => nil, "map_link" => nil },
      "branches" => { "show_picker" => false },
      "delivery" => { "enabled" => true, "min_order_minor" => 0, "free_above_minor" => nil, "eta_minutes" => 45, "pickup_eta_minutes" => 20, "delivery_charge_minor" => nil },
      "pricing" => { "show_prices" => true, "order_type_prices" => false, "currency_code" => business&.currency, "currency_symbol" => "Rs", "tax_percent" => nil, "delivery_fee_minor" => nil, "min_order_minor" => nil },
      "contact" => { "phone" => business&.phone, "email" => business&.email, "whatsapp" => nil },
      "social" => { "facebook" => nil, "instagram" => nil, "twitter" => nil, "tiktok" => nil, "youtube" => nil },
      "whatsapp" => { "number" => nil, "greeting" => nil, "show_button" => true, "button_label" => "Need help?", "position" => "bottom_right" },
      "instagram" => { "handle" => nil, "feed" => false, "reels" => false, "heading" => nil, "subheading" => nil },
      "seo" => { "title" => business&.name, "description" => nil, "keywords" => [] },
      "mobile_app" => { "android_url" => nil, "ios_url" => nil, "show_banner" => false, "app_look" => "light", "maintenance" => false, "announcement" => nil, "push_notifications" => false, "category_screen" => "grid", "banner_key" => nil },
      "system" => { "maintenance" => false, "analytics_id" => nil } }
  end
end
