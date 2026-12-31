module Api
  module V1
    # Public, unauthenticated storefront driven by Website Config: identity, pages, the online menu and reviews.
    class StorefrontController < ActionController::API
      rescue_from ActiveRecord::RecordNotFound do
        render json: { error: { code: "not_found", message: "Not found" } }, status: :not_found
      end
      rescue_from Api::Errors::ApiError do |e|
        render json: { error: { code: e.code, message: e.message, details: e.details }.compact }, status: e.status
      end
      rescue_from ActiveRecord::RecordInvalid do |e|
        render json: { error: { code: "validation_failed", message: e.record.errors.full_messages.to_sentence } }, status: :unprocessable_content
      end

      # GET /public/storefront/:slug
      def show
        cfg = Tenancy::Context.unscoped { WebsiteConfig.find_by!(slug: params[:slug], published: true) }
        business = Business.find(cfg.business_id)
        Tenancy::Context.with(business) do
          branch = Branch.active.order(is_main: :desc).first
          menus = Menu.active.where(show_online: true).order(:sort_order).select { |m| m.available_at?(Time.current, zone: business.time_zone) }
          # 29 Dec 2026 review: the categories and dishes of a menu hidden from online, or outside its hours, were
          # listed and sold here; only what the visible menus hold is shown, as on the QR menu (Qr::Ordering.menu).
          categories = Category.active.where(menu_id: menus.map(&:id), show_online: true).order(:sort_order).to_a
          products = Product.live.where(category_id: categories.map(&:id)).order(:sort_order).includes(:variants, :category, :product_prices).to_a
          # 29 Dec 2026 review: the page showed the base price while the order is charged the price of its order type
          # at this branch (Orders::Builder), so each dish and size carries what a delivery and a pickup order pay.
          prices = ->(p, v = nil) { Storefront::Ordering::ORDER_TYPES.index_with { |t| p.price_for(order_type: t, variant: v, branch_id: branch&.id) } }
          # 29 Dec 2026 review: an entry from the Customer Feedback QR is private (kept as a review with source "qr",
          # the guest's name, phone and table in its comment): never on the public page, nor in its rating.
          public_reviews = Review.where.not(source: "qr")
          reviews = public_reviews.rated.order(created_at: :desc).limit(10)
          render json: { business: { name: business.name, slug: business.slug, currency: business.currency, logo_key: business.logo_key, phone: business.phone },
                         branch: branch && { id: branch.id, name: branch.name, address: branch.respond_to?(:address) ? branch.address : nil, hours: branch.business_day_window },
                         config: cfg.sections, menus: menus.map { |m| { id: m.id, name: m.name } },
                         categories: categories.map { |c| { id: c.id, name: c.name, subtitle: c.respond_to?(:subtitle) ? c.subtitle : nil, menu_id: c.respond_to?(:menu_id) ? c.menu_id : nil } },
                         products: products.map { |p| { id: p.id, name: p.name, description: p.description, category_id: p.category_id, price_minor: p.base_price_minor, prices: prices.call(p), image_key: p.image_key,
                                                        variants: p.variants.map { |v| { id: v.id, name: v.name, price_minor: v.price_minor, prices: prices.call(p, v) } } } },
                         reviews: { summary: Reviews.summary(public_reviews), recent: reviews.map { |r| { rating: r.rating, rating_word: r.rating_word, comment: r.comment, order_type: r.order_type, at: r.created_at } } } }
        end
      end

      # POST /public/storefront/:slug/orders { lines: [{ product_id, variant_id, quantity, modifiers }], order_type: delivery|takeaway,
      #   customer: { name, phone, address, area, city }, notes, client_id }  -> the order plus a guest token for tracking
      def create_order
        cfg = Tenancy::Context.unscoped { WebsiteConfig.find_by!(slug: params[:slug], published: true) }
        business = Business.find(cfg.business_id)
        Tenancy::Context.with(business) do
          lines = Orders::Builder.guest_lines(params[:lines])
          customer = params[:customer].respond_to?(:to_unsafe_h) ? params[:customer].to_unsafe_h : {}
          order = Storefront::Ordering.place!(business, cfg, lines: lines, order_type: params[:order_type], customer: customer, notes: params[:notes], client_id: params[:client_id])
          render json: Storefront::Ordering.guest_view(order, cfg), status: :created
        end
      end

      # POST /public/storefront/:slug/quote { lines, order_type, customer: { address, area, city } }  -> the bill, nothing saved
      def quote
        cfg = Tenancy::Context.unscoped { WebsiteConfig.find_by!(slug: params[:slug], published: true) }
        business = Business.find(cfg.business_id)
        Tenancy::Context.with(business) do
          customer = params[:customer].respond_to?(:to_unsafe_h) ? params[:customer].to_unsafe_h : {}
          render json: Storefront::Ordering.quote(business, cfg, lines: Orders::Builder.guest_lines(params[:lines]), order_type: params[:order_type], customer: customer)
        end
      end

      # GET /public/storefront/:slug/orders/:id?guest_token=  tracking while the kitchen works
      def order
        cfg = Tenancy::Context.unscoped { WebsiteConfig.find_by!(slug: params[:slug], published: true) }
        Tenancy::Context.with(Business.find(cfg.business_id)) do
          order = Order.find_by!(id: params[:id], source: "online")
          raise ActiveRecord::RecordNotFound unless order.qr_guest_token.present? && order.qr_guest_token == params[:guest_token].to_s
          render json: Storefront::Ordering.guest_view(order, cfg)
        end
      end

      # POST /public/storefront/:slug/reviews { rating, comment, order_label? }  (SPEC: reviews come in from the website)
      def create_review
        cfg = Tenancy::Context.unscoped { WebsiteConfig.find_by!(slug: params[:slug], published: true) }
        business = Business.find(cfg.business_id)
        Tenancy::Context.with(business) do
          order = params[:order_label].present? ? Order.find_by(serial: params[:order_label].to_s.delete("#")) : nil
          r = Reviews.create!({ rating: params[:rating], comment: params[:comment].to_s[0, 1000], source: "website" }, order: order)
          render json: { id: r.id, rating: r.rating, rating_word: r.rating_word }, status: :created
        end
      end
    end
  end
end
