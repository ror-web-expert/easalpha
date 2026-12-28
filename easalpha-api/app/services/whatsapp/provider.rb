module Whatsapp
  # Which WhatsApp provider can send right now: the Meta Cloud API with credentials, or a phone linked by QR code.
  module Provider
    module_function

    def cloud? = ENV["WHATSAPP_ACCESS_TOKEN"].present? && ENV["WHATSAPP_PHONE_NUMBER_ID"].present?
    def mode(business) = business ? business.setting("whatsapp.provider").to_s : "cloud"

    # Live when the chosen provider can actually send: Meta credentials for cloud, a linked phone for web (connected,
    # or reconnecting by itself). With no business it is EasAlpha's own sender.
    def live?(business = Current.business)
      return platform_live? if business.nil?
      return cloud? if mode(business) == "cloud"
      Gateway.configured? && Gateway.usable?(business)
    end

    # EasAlpha's own sender, for what belongs to no business (login and invitation codes): the Meta Cloud API, or the
    # phone the super admin linked.
    def platform_live? = cloud? || (Gateway.configured? && Gateway.usable?(Gateway::PLATFORM))

    # For a person pressing Send: without a live provider each message is only stored ("logged"), so say nothing can go
    # out instead of reporting it sent.
    def require_live!(business = Current.business)
      return if live?(business)
      message = mode(business) == "cloud" ? "The WhatsApp Cloud API is not set up, so nothing was sent." : "Link a WhatsApp phone in Settings, then send again."
      raise Api::Errors::Conflict.new("whatsapp.not_connected", message)
    end
  end
end
