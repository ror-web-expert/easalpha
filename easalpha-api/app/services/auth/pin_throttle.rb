module Auth
  # Wrong PINs are counted where they were typed: per till for a sign-in, per acting member for a manager approval.
  # A PIN login names nobody, so counting a wrong try against every member who has a PIN (as before) let five wrong
  # tries on one till lock the whole staff out for fifteen minutes. The count lives in the cache and expires on its own.
  #
  # Two counts. The quick one locks after LIMIT wrong PINs and is cleared by a right one, so a slip now and then never
  # adds up over a shift. The slow one is never cleared by a right PIN: until 29 Dec 2026 there was only the quick one,
  # and a cashier who typed four guesses and then his own PIN, over and over, was never locked and could try all 10,000
  # PINs in twenty minutes (the owner's was found after 40 tries). Past SLOW_LIMIT wrong PINs in SLOW_WINDOW the scope
  # is locked for LOCK, and again at every further wrong PIN until the window has run out.
  module PinThrottle
    LIMIT = 5
    LOCK = 15.minutes
    SLOW_LIMIT = 20
    SLOW_WINDOW = 1.hour
    SET_LIMIT = 30
    SET_WINDOW = 1.hour

    module_function

    def locked?(scope) = Rails.cache.read(key(scope)).to_i >= LIMIT

    # Raises pin.locked once the scope has used up its tries.
    def check!(scope)
      raise Api::Errors::Unauthorized.new("pin.locked", "Too many wrong PINs. Try again in 15 minutes.") if locked?(scope)
    end

    def failed!(scope)
      count!(key(scope), LOCK)
      Rails.cache.write(key(scope), LIMIT, expires_in: LOCK) if count!(slow_key(scope), SLOW_WINDOW) >= SLOW_LIMIT
    end

    # A right PIN: the quick count starts again. The slow count stays.
    def clear!(scope) = Rails.cache.delete(key(scope))

    # Setting a PIN (29 Dec 2026 check). The answer "this PIN is already in use" let a member who sets PINs learn
    # every PIN of the business without one wrong PIN being counted. A PIN that is free tells as much as one that is
    # taken, so each PIN a scope tries to set is counted here, taken or not, and a taken one is a failed! as well. Past
    # SET_LIMIT in SET_WINDOW the scope is locked for LOCK, and again at every further try until the window has run
    # out: 10,000 PINs take two weeks of trying around the clock, as slow as guessing at a till. True when it locked.
    def set_tried!(scope)
      return false if count!(set_key(scope), SET_WINDOW) < SET_LIMIT
      Rails.cache.write(key(scope), LIMIT, expires_in: LOCK)
      true
    end

    def key(scope) = "pin_fail:#{scope}"
    def slow_key(scope) = "pin_fail_slow:#{scope}"
    def set_key(scope) = "pin_set:#{scope}"

    # One more on a count that expires `ttl` after its first try; returns the count.
    def count!(key, ttl)
      Rails.cache.increment(key, 1, expires_in: ttl) || Rails.cache.write(key, 1, expires_in: ttl)
      Rails.cache.read(key).to_i
    end
  end
end
