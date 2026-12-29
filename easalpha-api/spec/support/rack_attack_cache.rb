# The rate limiter (Rack::Attack, which its gem mounts in every environment) takes Rails.cache the first time it is
# asked for its cache, and keeps it. A spec that swaps Rails.cache for a store that remembers (the PIN throttle specs
# do) could be the first of a run to send a request: the limiter then kept that store for the rest of the run, and
# sign-ins past 20 a minute answered 429 in whatever specs came next (seen 29 Dec 2026, with pin_in_use_oracle_spec.rb
# listed first). It is given the test store here, before any spec runs.
Rack::Attack.cache.store = Rails.cache
