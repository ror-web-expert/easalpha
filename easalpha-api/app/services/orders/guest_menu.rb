module Orders
  # What a guest may order without staff: the dishes and deals the guest menus show (the storefront, the QR table
  # menu). 29 Dec 2026 review: both guest order endpoints took any active product by its id, so a dish hidden from
  # online, or one of a hidden category or menu (a staff menu), could be ordered at its price by a hand-made request.
  # Staff still sell all of them at the till.
  module GuestMenu
    module_function

    # lines: as Orders::Builder.guest_lines returns them. A product or deal the business does not have is left to the
    # builder, which answers not found.
    #
    # hours: true where no cashier stands between the guest and the kitchen (a QR table with cashier accept off). There
    # a dish of a menu outside its hours is refused: the menu no longer lists it, yet it went straight to the kitchen
    # when its id was sent, also from a page opened before the menu closed (29 Dec 2026 check). Where a cashier accepts
    # or rejects the order (the storefront, QR with cashier accept on) such a dish still reaches the cashier.
    def check!(lines, hours: false, zone: Current.business&.time_zone)
      lines = Array(lines)
      deal_ids = lines.filter_map { |l| l[:deal_id].to_s.presence }
      product_lines = lines.select { |l| l[:deal_id].blank? && l[:product_id].present? }
      products = Product.where(id: product_lines.map { |l| l[:product_id].to_s }).includes(:variants, category: :menu).index_by(&:id)
      hidden = products.values.find { |p| !shown?(p) }
      hidden ||= Deal.where(id: deal_ids, show_online: false).first if deal_ids.any?
      raise Api::Errors::Unprocessable.new("product.not_online", "#{hidden.name} cannot be ordered here. Please ask the staff.") if hidden
      closed = hours && products.values.find { |p| !p.category.menu.available_at?(Time.current, zone: zone || "Asia/Karachi") }
      raise Api::Errors::Unprocessable.new("product.not_now", "#{closed.name} is not served right now. Please ask the staff.") if closed
      sizes!(product_lines, products)
    end

    # A size a guest sends must be one of the dish's own, and a dish priced only by its sizes (base price Rs 0) needs
    # one. 29 Dec 2026 check: a guest's line with no size, or with the size of another dish, was charged the dish's
    # base price, so three pizzas with sizes of Rs 600 and Rs 1,200 and a base of Rs 0 came out free. The store page
    # and the QR menu always send a size. A dish with sizes that also has a base price of its own is still taken at
    # that price with no size (docs/PLAN.md: the owner decides whether a size is always required).
    def sizes!(product_lines, products)
      product_lines.each do |l|
        product = products[l[:product_id].to_s] or next
        next if product.variants.empty?
        size = l[:variant_id].to_s
        next if size.present? ? product.variants.any? { |v| v.id == size } : product.base_price_minor.positive?
        raise Api::Errors::Unprocessable.new("product.size_required", "Choose a size for #{product.name}.")
      end
    end

    def shown?(product)
      category = product.category
      menu = category&.menu
      product.show_online && category.present? && category.show_online && category.archived_at.nil? && menu.present? && menu.show_online && menu.archived_at.nil?
    end
  end
end
