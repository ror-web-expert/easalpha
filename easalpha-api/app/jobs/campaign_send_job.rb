class CampaignSendJob < ApplicationJob
  queue_as :messages

  def perform(campaign_id)
    c = Tenancy::Context.unscoped { Campaign.find_by(id: campaign_id) } or return
    within_business(c.business_id) do
      campaign = Campaign.find(campaign_id)
      # Only what the sweep handed over: still scheduled, and due. A campaign taken off the schedule or moved to a later
      # time while this job waited in the queue is left alone.
      next unless campaign.status == "scheduled" && campaign.scheduled_at && campaign.scheduled_at <= Time.current
      Campaigns::Sender.send!(campaign)
    rescue Api::Errors::Conflict => e
      # Another job sent it meanwhile (two sweeps can start a job each for one campaign): nothing to do.
      next if e.code == "campaign.status"
      raise unless e.code == "whatsapp.not_connected"
      tell_owner_once(campaign)
    end
  end

  private

  # WhatsApp cannot send: the campaign stays scheduled, so the sweep tries it again every five minutes, and the owner is
  # told the first time. 29 Dec 2026 review: it was marked Sent with a count while no message had left.
  def tell_owner_once(campaign)
    link = "/customers/campaigns/#{campaign.id}"
    return if Notification.where(kind: "campaign_not_sent", link: link).exists?
    fix = Whatsapp::Provider.mode(Current.business) == "cloud" ? "The WhatsApp Cloud API is not set up." : "Link the WhatsApp phone again in Settings, WhatsApp."
    Notification.create!(kind: "campaign_not_sent", title: "Campaign #{campaign.name} was not sent: WhatsApp is not connected",
                         body: "#{fix} The campaign goes out by itself once WhatsApp can send. Delete it if that will be too late.", link: link)
  end
end
