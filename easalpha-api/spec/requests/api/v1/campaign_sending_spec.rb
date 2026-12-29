require "rails_helper"

# Who a campaign reaches, and when it may say Sent (29 Dec 2026 review). No message leaves this machine: the provider
# is stubbed as in whatsapp_sending_spec, and the delivery jobs are only counted, never run.
RSpec.describe "Campaign sending", type: :request do
  let!(:owner) { signup_business(name: "Karachi Grill") }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }

  def all = Tenancy::Context.unscoped { yield }
  def campaign(id) = all { Campaign.unscoped.find(id) }
  def messages(id) = all { WhatsappMessage.unscoped.where(campaign_id: id).to_a }
  def delivery_jobs = enqueued_jobs.select { |j| j[:job] == WhatsappDeliveryJob }
  def send_jobs = enqueued_jobs.select { |j| j[:job] == CampaignSendJob }
  def connected!(yes = true) = allow(Whatsapp::Provider).to(receive(:live?).and_return(yes))

  def customers!(count)
    count.times.map do |i|
      api_post "/api/v1/customers", { name: "Guest #{i}", phone: "0300111000#{i}", whatsapp_opt_in: true }, headers: headers
      expect(response).to have_http_status(:created)
      json[:id]
    end
  end

  def scheduled!(name: "Eid")
    api_post "/api/v1/campaigns", { name: name, body: "Hi {name}", segment: { kind: "all" }, scheduled_at: 1.hour.from_now.iso8601 }, headers: headers
    expect(json[:status]).to eq("scheduled")
    json[:id]
  end

  # What the worker does when the time comes: the sweep, then the jobs it started, as the live database role.
  def sweep_and_send!
    as_app_role do
      CampaignSweepJob.perform_now
      perform_enqueued_jobs(only: CampaignSendJob)
    end
  end

  describe "with no WhatsApp connection" do
    before { connected!(false) }

    it "keeps a due scheduled campaign scheduled, tells the owner once, and sends it when WhatsApp is back" do
      customers!(3)
      id = scheduled!
      travel_to(61.minutes.from_now) do
        sweep_and_send!
        expect(campaign(id)).to have_attributes(status: "scheduled", sent_count: 0, started_at: nil)
        expect(messages(id)).to be_empty
        notes = all { Notification.unscoped.where(kind: "campaign_not_sent").to_a }
        expect(notes.size).to eq(1)
        expect(notes.first).to have_attributes(title: "Campaign Eid was not sent: WhatsApp is not connected", link: "/customers/campaigns/#{id}",
                                               body: "Link the WhatsApp phone again in Settings, WhatsApp. The campaign goes out by itself once WhatsApp can send. Delete it if that will be too late.")

        travel 5.minutes
        sweep_and_send! # still not connected: tried again, the owner is not told a second time
        expect(campaign(id).status).to eq("scheduled")
        expect(all { Notification.unscoped.where(kind: "campaign_not_sent").count }).to eq(1)

        connected!
        travel 5.minutes
        sweep_and_send!
        expect(campaign(id)).to have_attributes(status: "sent", sent_count: 3)
        expect(messages(id).map(&:status)).to eq(%w[queued queued queued])
        expect(delivery_jobs.size).to eq(3)
      end
    end

    it "refuses Send now with a plain message and saves nothing, so sending again does not leave a second copy" do
      customers!(2)
      api_post "/api/v1/campaigns", { name: "Now", body: "Hi {name}", segment: { kind: "all" }, send_now: true }, headers: headers
      expect(response).to have_http_status(:conflict)
      expect(json[:error]).to include(code: "whatsapp.not_connected", message: "Link a WhatsApp phone in Settings, then send again.")
      within(biz) do
        expect(Campaign.count).to eq(0)
        expect(WhatsappMessage.count).to eq(0)
      end
    end

    it "refuses Send on a saved campaign and leaves it as it was, to be sent later" do
      customers!(2)
      api_post "/api/v1/campaigns", { name: "Draft", body: "Hi {name}", segment: { kind: "all" } }, headers: headers
      id = json[:id]
      api_post "/api/v1/campaigns/#{id}/send", {}, headers: headers
      expect(response).to have_http_status(:conflict)
      expect(json[:error][:code]).to eq("whatsapp.not_connected")
      expect(campaign(id)).to have_attributes(status: "draft", sent_count: 0, started_at: nil)

      connected!
      api_post "/api/v1/campaigns/#{id}/send", {}, headers: headers
      expect(response).to have_http_status(:ok)
      expect(json).to include(status: "sent", sent_count: 2)
    end

    it "still saves a draft and a campaign for later: only a send needs the connection" do
      api_post "/api/v1/campaigns", { name: "Draft", body: "Hi {name}", segment: { kind: "all" } }, headers: headers
      expect(json[:status]).to eq("draft")
      api_post "/api/v1/campaigns", { name: "Later", body: "Hi {name}", segment: { kind: "all" }, scheduled_at: 2.hours.from_now.iso8601, send_now: true }, headers: headers
      expect(response).to have_http_status(:created)
      expect(json[:status]).to eq("scheduled")
    end
  end

  describe "sent once" do
    before { connected! }

    it "starts again from nothing after a run that stopped part-way, so nobody gets the message twice" do
      ids = customers!(3)
      id = scheduled!
      calls = 0
      allow(Whatsapp::Sender).to receive(:deliver).and_wrap_original do |original, **args|
        calls += 1
        raise ActiveRecord::Deadlocked, "deadlock detected" if calls == 3 # the first run stops at the third customer
        original.call(**args)
      end
      travel_to(61.minutes.from_now) do
        sweep_and_send! # two customers, then the deadlock: ApplicationJob hands the job back to the queue
        expect(campaign(id)).to have_attributes(status: "scheduled", sent_count: 0)
        expect(messages(id)).to be_empty
        expect(delivery_jobs).to be_empty
        expect(send_jobs.size).to eq(1)

        as_app_role { perform_enqueued_jobs(only: CampaignSendJob) } # the retry
        expect(campaign(id)).to have_attributes(status: "sent", sent_count: 3)
        expect(messages(id).map(&:customer_id)).to match_array(ids)
        expect(delivery_jobs.size).to eq(3)
      end
    end

    # 29 Dec 2026 check: the delivery jobs were handed to the queue one by one after the campaign was saved as Sent. A
    # worker stopped in the middle of that (a deploy) left the campaign Sent, the rest of the messages "queued" with no
    # job for good, and a retry had nothing to do. The jobs now go to the queue in one piece, inside the send.
    it "hands every message to the queue in one piece with the Sent status, and sends nothing when the queue fails" do
      ids = customers!(3)
      id = scheduled!
      handed = []
      queue_down = true
      allow(ActiveJob).to receive(:perform_all_later).and_wrap_original do |original, *jobs|
        raise ActiveRecord::StatementInvalid, "the queue is down" if queue_down
        handed << jobs.flatten.size
        original.call(*jobs)
      end
      travel_to(61.minutes.from_now) do
        within(biz) { expect { Campaigns::Sender.send!(Campaign.find(id)) }.to raise_error(ActiveRecord::StatementInvalid) }
        expect(campaign(id)).to have_attributes(status: "scheduled", sent_count: 0, started_at: nil)
        expect(messages(id)).to be_empty
        expect(delivery_jobs).to be_empty

        queue_down = false
        within(biz) { Campaigns::Sender.send!(Campaign.find(id)) }
        expect(campaign(id)).to have_attributes(status: "sent", sent_count: 3)
        expect(handed).to eq([ 3 ]) # one hand-over for the whole campaign
        expect(delivery_jobs.map { |j| j[:args].first }).to match_array(messages(id).map(&:id))
        expect(messages(id).map(&:customer_id)).to match_array(ids)
      end
    end

    it "sends once when two sweeps started a job each for the same campaign" do
      ids = customers!(2)
      id = scheduled!
      travel_to(61.minutes.from_now) do
        as_app_role { CampaignSweepJob.perform_now }
        travel 5.minutes
        as_app_role { CampaignSweepJob.perform_now } # the worker was busy: the campaign is still "scheduled"
        expect(send_jobs.size).to eq(2)
        expect { as_app_role { perform_enqueued_jobs(only: CampaignSendJob) } }.not_to raise_error
        expect(messages(id).map(&:customer_id)).to match_array(ids)
        expect(campaign(id)).to have_attributes(status: "sent", sent_count: 2)
      end
    end

    it "refuses a second send that starts while the first is under way" do
      ids = customers!(2)
      id = scheduled!
      started = false
      allow(Whatsapp::Sender).to receive(:deliver).and_wrap_original do |original, **args|
        unless started
          started = true
          CampaignSendJob.perform_now(id) # a second worker picks the same campaign up in the middle of the first
        end
        original.call(**args)
      end
      travel_to(61.minutes.from_now) do
        as_app_role { CampaignSendJob.perform_now(id) }
        expect(messages(id).map(&:customer_id)).to match_array(ids)
        expect(campaign(id)).to have_attributes(status: "sent", sent_count: 2)
      end
    end

    it "holds the campaign's row for the whole send and looks at its status again once it has it" do
      customers!(2)
      id = scheduled!
      locked = []
      watch = ActiveSupport::Notifications.subscribe("sql.active_record") { |*, payload| locked << payload[:sql] if payload[:sql].match?(/FROM "campaigns".*FOR UPDATE/m) }
      # Another worker finished the campaign after this one read it and before it got the row.
      allow(Whatsapp::Pacing).to receive(:new).and_wrap_original do |original, *args|
        all { Campaign.unscoped.where(id: id).update_all(status: "sent") }
        original.call(*args)
      end
      within(biz) do
        expect { Campaigns::Sender.send!(Campaign.find(id)) }.to raise_error(Api::Errors::Conflict) { |e| expect(e.code).to eq("campaign.status") }
        expect(WhatsappMessage.count).to eq(0)
      end
      expect(locked.size).to eq(1)
    ensure
      ActiveSupport::Notifications.unsubscribe(watch) if watch
    end

    it "does not send a campaign that was taken off the schedule after the sweep had started its job" do
      customers!(1)
      id = scheduled!
      travel_to(61.minutes.from_now) do
        as_app_role { CampaignSweepJob.perform_now }
        api_patch "/api/v1/campaigns/#{id}", { name: "Eid", body: "Not ready", segment: { kind: "all" } }, headers: auth_headers(owner)
        expect(json[:status]).to eq("draft")
        as_app_role { perform_enqueued_jobs(only: CampaignSendJob) }
        expect(campaign(id).status).to eq("draft")
        expect(messages(id)).to be_empty
      end
    end
  end

  describe "Top spenders" do
    before { connected! }

    it "reaches the customers who spent the most, whatever their ids are" do
      ids = customers!(8)
      # Spend falls as the id rises, so the two lowest ids are the two smallest spenders.
      within(biz) { Customer.where(id: ids).order(:id).each_with_index { |c, i| c.update_columns(net_spent_minor: (i + 1) * 1_000_000) } }
      top = within(biz) { Customer.order(net_spent_minor: :desc).limit(2).pluck(:id) }
      get "/api/v1/campaigns/audience?kind=top_spenders&limit=2", headers: headers
      expect(json).to include(total: 2, reachable: 2, not_opted_in: 0)
      api_post "/api/v1/campaigns", { name: "Thanks", body: "Thank you {name}", segment: { kind: "top_spenders", limit: 2 }, send_now: true }, headers: headers
      expect(response).to have_http_status(:created)
      expect(json).to include(status: "sent", sent_count: 2, skipped_count: 0)
      expect(messages(json[:id]).map(&:customer_id)).to match_array(top)
    end

    it "counts a top spender who did not opt in as skipped, and does not move on to the next one down" do
      ids = customers!(4)
      within(biz) do
        Customer.where(id: ids).order(:id).each_with_index { |c, i| c.update_columns(net_spent_minor: (i + 1) * 1_000_000) }
        Customer.order(net_spent_minor: :desc).first.update_columns(whatsapp_opt_in: false)
      end
      second = within(biz) { Customer.order(net_spent_minor: :desc).second.id }
      get "/api/v1/campaigns/audience?kind=top_spenders&limit=2", headers: headers
      expect(json).to include(total: 2, reachable: 1, not_opted_in: 1)
      api_post "/api/v1/campaigns", { name: "Thanks", body: "Thank you {name}", segment: { kind: "top_spenders", limit: 2 }, send_now: true }, headers: headers
      expect(json).to include(status: "sent", sent_count: 1, skipped_count: 1)
      expect(messages(json[:id]).map(&:customer_id)).to eq([ second ])
    end
  end
end
