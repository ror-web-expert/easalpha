module Campaigns
  module Sender
    module_function

    # Sends the campaign body to every reachable customer. {name} and {code} are filled per customer.
    def send!(campaign)
      refuse_unless_waiting!(campaign)
      # One look at the provider for the whole campaign, and the messages leave a random pause apart (Whatsapp::Pacing).
      # 29 Dec 2026 review: with no provider that can send, every message was only stored ("logged") and the campaign
      # still read Sent with a count, and a sent campaign cannot be sent again. Now nothing changes and the caller is
      # told: a person gets the message, CampaignSendJob leaves the campaign scheduled for the next sweep.
      Whatsapp::Provider.require_live!
      pace = Whatsapp::Pacing.new
      # One send at a time, and all of it or none (29 Dec 2026 review: a run that stopped part-way left the campaign
      # "sending", and the retry started again from the first customer, who got the message twice; two jobs for one
      # campaign each sent to everyone). The campaign's row is held for the whole send: a second send waits for it, and
      # then finds the campaign sent and stops. A run that fails takes its messages, their delivery jobs and the status
      # back with it, and no message has left by then (hand_over! saves the jobs inside this transaction), so the next
      # run starts clean. "sending" is refused: it is this send seen from inside, or a campaign an older version left
      # half sent.
      campaign.with_lock do
        refuse_unless_waiting!(campaign)
        campaign.update!(status: "sending", started_at: Time.current)
        sent = skipped = 0
        jobs = []
        Segments.customers(campaign.segment).find_each do |c|
          unless c.whatsapp_opt_in && c.opted_out_at.nil?
            skipped += 1
            next
          end
          text = campaign.body.gsub("{name}", c.name).gsub("{code}", campaign.promotion&.coupon_code.to_s).gsub("{balance}", "Rs #{c.balance_minor / 100}")
          wait = pace.next_wait
          msg = Whatsapp::Sender.deliver(phone: c.phone, template: "campaign", kind: "marketing", customer_id: c.id, variables: { text: text, campaign: campaign.name },
                                         live: true, enqueue: false)
          if msg
            msg.update_column(:campaign_id, campaign.id)
            jobs << (wait.positive? ? WhatsappDeliveryJob.new(msg.id).set(wait: wait.seconds) : WhatsappDeliveryJob.new(msg.id))
          end
          sent += 1
        end
        hand_over!(jobs)
        campaign.update!(status: "sent", finished_at: Time.current, sent_count: sent, skipped_count: skipped, audience_count: sent + skipped)
      end
      campaign
    end

    # The delivery jobs go to the queue in one piece, inside the send's transaction: the queue's tables are in this
    # database (Whatsapp::Sender#enqueue says what changes if they move), so the jobs are saved with the messages and
    # the Sent status, or not at all. 29 Dec 2026 check: they used to be handed over one by one after the commit, and a
    # worker stopped part-way (a deploy) left the campaign Sent with the rest of its messages "queued" and no job to
    # send them, for good. A queue that refuses fails the send, and the campaign stays as it was for the next try.
    def hand_over!(jobs)
      return if jobs.empty?
      ActiveJob.perform_all_later(jobs)
      missed = jobs.reject(&:successfully_enqueued?)
      raise ActiveRecord::StatementInvalid, "the queue did not take #{missed.size} of #{jobs.size} campaign messages" if missed.any?
    end

    def refuse_unless_waiting!(campaign)
      raise Api::Errors::Conflict.new("campaign.status", "Campaign is #{campaign.status}") unless campaign.status.in?(%w[draft scheduled])
    end

    def stats(campaign)
      msgs = WhatsappMessage.where(campaign_id: campaign.id)
      redeemed = campaign.promotion ? DiscountApplied.where(promotion_id: campaign.promotion_id).count : 0
      { audience: campaign.audience_count, sent: campaign.sent_count, skipped: campaign.skipped_count, delivered: msgs.where(status: %w[delivered read]).count, read: msgs.where(status: "read").count,
        failed: msgs.where(status: "failed").count, redeemed: redeemed, opted_out_after: Customer.where(id: msgs.select(:customer_id)).where("opted_out_at > ?", campaign.started_at || Time.current).count }
    end
  end
end
