module Whatsapp
  # The pause between the messages of one bulk send or campaign. They all used to leave at once; a burst from an
  # ordinary WhatsApp number is how WhatsApp blocks it (29 Dec 2026 review). Each message now waits a random time
  # between the minimum and maximum delay after the one before it (Settings, WhatsApp, Advanced). The Meta Cloud API
  # paces itself, so there the messages go at once.
  class Pacing
    def initialize(business = Current.business)
      low, high = [ business.setting("whatsapp.advanced.min_delay_seconds").to_i, business.setting("whatsapp.advanced.max_delay_seconds").to_i ].map { |n| n.clamp(0, 600) }.minmax
      @range = Provider.mode(business) == "web" ? (low..high) : (0..0)
      @at = 0
    end

    # Seconds from now at which the next message leaves: 0 for the first, then each a random pause after the last.
    def next_wait
      wait = @at
      @at += rand(@range)
      wait
    end
  end
end
