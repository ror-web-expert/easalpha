module Orders
  # The prices a till rang an order up at while it had no connection. docs/ARCHITECTURE.md 11: "Price changed in admin
  # while offline: the order keeps the price the till had. The snapshot on the item is the truth." The till sent no
  # prices, so the replay priced every line from the menu as it was when the record arrived: a chai sold and paid at
  # Rs 93 was stored at Rs 116 and left part paid for ever, or at Rs 58 with Rs 35 of change nobody gave (29 Dec 2026
  # review, sync-offline-till-3).
  #
  # A till since then sends, with each line of a queued order or update, what it charged: unit_price_minor, tax_rate,
  # tax_inclusive and each modifier's price_minor. Sync::Push hands one of these to Orders::Builder for the replay; the
  # online endpoints never do, so a price sent to them is still ignored. A new line then takes the till's figures, and
  # every figure that differs from the menu is kept in `kept` for the audit log (action offline_price_kept), with the
  # cashier's name: the price a line was sold at is then never a silent matter. A line from a till that sends none of
  # this (an older build, a record queued before the deploy) is priced from the menu, as before.
  #
  # 29 Dec 2026 check: taken as sent, the till's figure let any cashier sell at any price through the queue (the cart
  # is kept in the browser, where a price can be edited): a Rs 522 burger went through at Rs 1, with no
  # prices.override, no manager and no refusal. A figure of the till's now stands only where the server can see why
  # the till had it: the menu row it is read from was changed around the sale (changed?), so the till may have held
  # the row as it was before. On a row nobody touched the till has the menu's own figure, and anything else it sends
  # is not a price of the menu's: the line is priced from the menu, and Sync::Push writes offline_total_differs for
  # what the customer paid less or more. A price below zero for an extra is never taken unless the menu's own is.
  #
  # Not covered: the discount set on a product (a line keeps the one the product has when the record arrives) and the
  # service and delivery charge settings, which Orders::Pricing reads live. Sync::Push writes offline_total_differs
  # when the total the till charged still differs from the one stored.
  class TillPrices
    # The longest a till is taken to sell without reaching the server: every pull brings it the menu as it is, so a
    # figure of its own can only come from a row changed since then. A till that sold for longer than this without a
    # connection has its lines priced from the menu, as every till's were before 29 Dec 2026.
    OFFLINE_FOR = 24.hours

    attr_reader :kept

    # made_at: the record's own time (Sync::Signature.made_at of its payload); a record that carries none is judged by
    # the time it arrives.
    def initialize(made_at: nil)
      @kept = []
      @since = (made_at || Time.current) - OFFLINE_FOR
    end

    # A new line as the builder priced it from the menu, moved to what the till charged. An open item carries its own
    # price and an override is the cashier's (it needs prices.override, as online): neither is a menu price. A scale
    # label keeps its printed price, and its weight follows the till's unit price, as on the till.
    def keep!(item, line)
      keep_price!(item, line) unless item.open_item || item.price_overridden || line[:price_override_minor].present?
      keep_tax!(item, line)
      item
    end

    # The price of one modifier of a line: the till's when the line's modifier carries one, else the menu's.
    # An extra that lowers the price is the owner's to set: the till's is taken below zero only where the menu's is.
    def modifier_price(sent, modifier, item)
      till = TillPrices.whole(sent[:price_minor])
      return modifier.price_minor if till.nil? || till == modifier.price_minor
      return modifier.price_minor if till.negative? && !modifier.price_minor.negative?
      return modifier.price_minor unless changed?(modifier, modifier.modifier_group)
      note(item, "#{modifier.name} price", modifier.price_minor, till)
      till
    end

    # A whole number of paisa as an Integer, else nil: 8000 and "8000", never 80.5, "80 rupees" or nothing at all.
    def self.whole(value)
      return value if value.is_a?(Integer)
      return (value == value.to_i ? value.to_i : nil) if value.is_a?(Numeric) && value.finite?
      Integer(value.to_s, 10, exception: false)
    end

    private

    def keep_price!(item, line)
      till = TillPrices.whole(line[:unit_price_minor])
      return if till.nil? || till.negative? || till == item.unit_price_minor
      return unless changed?(*price_rows(item))
      note(item, "price", item.unit_price_minor, till)
      item.unit_price_minor = till
      weight = item.label_price_minor ? Builder.label_weight(item.label_price_minor, till) : 0
      item.quantity = weight if weight.positive?
    end

    # Both keys or neither: a rate without its kind is not a snapshot.
    def keep_tax!(item, line)
      return unless line.key?(:tax_rate) && line.key?(:tax_inclusive)
      rate = line[:tax_rate].is_a?(Numeric) || line[:tax_rate].to_s.match?(/\A\d+(\.\d+)?\z/) ? line[:tax_rate].to_d : nil
      return if rate.nil? || rate.negative? || rate > 100
      inclusive = ActiveModel::Type::Boolean.new.cast(line[:tax_inclusive]) ? true : false
      return if rate == item.tax_rate_snapshot.to_d && inclusive == item.tax_inclusive_snapshot
      # A rate of zero is neither inclusive nor exclusive: only the rate says anything then.
      return if rate.zero? && item.tax_rate_snapshot.to_d.zero?
      return unless changed?(item.product, item.deal) || tax_changed?
      note(item, "tax", tax_words(item.tax_rate_snapshot.to_d, item.tax_inclusive_snapshot), tax_words(rate, inclusive))
      item.tax_rate_snapshot = rate
      item.tax_inclusive_snapshot = inclusive
    end

    # True when one of these menu rows was changed around the sale: since OFFLINE_FOR before the record was made. The
    # admin's saves touch the row a price sits in or under (a product for its sizes and order-type prices, a group
    # for its extras: sync-offline-till-5), so a row taken away shows on its parent.
    def changed?(*rows) = rows.compact.any? { |r| r.updated_at && r.updated_at > @since }

    # The rows a line's menu price is read from (Product#price_for): the product, the size, its order-type prices; a
    # deal has its own price.
    def price_rows(item)
      return [ item.deal ] if item.deal_id
      product = item.product
      product ? [ product, item.variant, *product.product_prices ] : []
    end

    # What the tax of every line is read from besides its own product or deal (Builder#tax_for, TaxRate.for_sale): the
    # business's tax rates (any of them may be or have been the default one) and the switch in Settings, Charges & Tax.
    def tax_changed?
      return @tax_changed if defined?(@tax_changed)
      @tax_changed = TaxRate.where("updated_at > ?", @since).exists? || Setting.where(branch_id: nil, key: "tax.enabled").where("updated_at > ?", @since).exists?
    end

    def tax_words(rate, inclusive) = rate.zero? ? "none" : "#{rate.to_s('F').sub(/\.0\z/, '')}% #{inclusive ? 'inclusive' : 'exclusive'}"

    def note(item, what, menu, till)
      @kept << { line: item.name_snapshot, what: what, menu: menu, till: till }
    end
  end
end
