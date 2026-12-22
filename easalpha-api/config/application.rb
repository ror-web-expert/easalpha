require_relative "boot"

require "rails"
# Pick the frameworks you want:
require "active_model/railtie"
require "active_job/railtie"
require "active_record/railtie"
require "active_storage/engine"
require "action_controller/railtie"
require "action_mailer/railtie"
require "action_mailbox/engine"
require "action_text/engine"
require "action_view/railtie"
require "action_cable/engine"
# require "rails/test_unit/railtie"

# Require the gems listed in Gemfile, including any gems
# you've limited to :test, :development, or :production.
Bundler.require(*Rails.groups)
require_relative "../lib/easalpha/rls"
require_relative "../lib/easalpha/triggers"
require_relative "../lib/easalpha/version"

module EasAlphaApi
  class Application < Rails::Application
    # Initialize configuration defaults for originally generated Rails version.
    config.load_defaults 8.0

    # Please, add to the `ignore` list any other `lib` subdirectories that do
    # not contain `.rb` files, or that should not be reloaded or eager loaded.
    # Common ones are `templates`, `generators`, or `middleware`, for example.
    config.autoload_lib(ignore: %w[assets tasks easalpha])

    # Configuration for the application, engines, and railties goes here.
    #
    # These settings can be overridden in specific environments using the files
    # in config/environments, which are processed later.
    #
    # config.time_zone = "Central Time (US & Canada)"
    # config.eager_load_paths << Rails.root.join("extras")

    # Only loads a smaller set of middleware suitable for API only apps.
    # Middleware like session, flash, cookies can be added back manually.
    # Skip views, helpers and assets when generating a new resource.
    config.api_only = true

    # The API is never a page to index: Google Search Console showed an uploaded image's URL on api.easalpha.com crawled
    # (22 Dec 2026). Every response, uploads included, carries the header; the public site lives on easalpha.com.
    config.action_dispatch.default_headers["X-Robots-Tag"] = "noindex"

    config.time_zone = "UTC"
    config.generators do |g|
      g.orm :active_record, primary_key_type: :uuid
      g.test_framework :rspec, fixture: false
      g.helper false
      g.assets false
    end
    config.active_job.queue_adapter = :solid_queue
    config.i18n.available_locales = %i[en ur]
    config.i18n.default_locale = :en
    config.i18n.fallbacks = [ :en ]
    config.action_cable.mount_path = "/cable"
  end
end
