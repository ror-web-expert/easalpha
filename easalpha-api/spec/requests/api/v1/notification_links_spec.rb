require "rails_helper"

# Where a notification opens. 29 Dec 2026 review: the links the alerts store were written for pages the admin panel
# does not have (/admin/settings/support, /admin/settings/billing, /admin/orders/<id>, /admin/tables/<id>,
# /admin/riders/<id>, /admin/money/shifts/<id>), so the title on Settings, Notifications and the browser push both
# opened the not-found page. The feed and the push now carry the page that exists, for rows stored before too.
RSpec.describe "Notification links", type: :request do
  let!(:owner) { signup_business(name: "Karachi Grill") }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:id) { "0b7c1d1e-5a43-4f0b-9a57-3a1d0c8e2f11" }

  # kind, the link as the alert's source stores it => the page it opens
  let(:links) do
    {
      [ "support_request", "/settings/support" ] => "/admin/support",
      [ "trial_reminder", "/settings/billing" ] => "/admin/settings/plan",
      [ "invoice_due", "/settings/billing" ] => "/admin/settings/plan",
      [ "qr_order", "/orders/#{id}" ] => "/admin/orders/qr?order=#{id}",
      [ "online_order", "/orders/#{id}" ] => "/admin/orders/qr?order=#{id}",
      [ "table_request", "/tables/#{id}" ] => "/admin/orders/qr",
      [ "aggregator_order", "/orders/#{id}" ] => "/admin/orders?order=#{id}",
      [ "preorder_due", "/orders/#{id}" ] => "/admin/orders?order=#{id}",
      [ "big_void", "/orders/#{id}" ] => "/admin/orders?order=#{id}",
      [ "offline_price_lower", "/orders/#{id}" ] => "/admin/orders?order=#{id}",
      [ "rider_short", "/riders/#{id}" ] => "/admin/riders/manage/#{id}",
      [ "cash_short", "/money/shifts/#{id}" ] => "/admin/finance/shifts/#{id}",
      [ "campaign_not_sent", "/customers/campaigns/#{id}" ] => "/admin/customers/campaigns/#{id}",
      [ "daily_summary", "/reports?day=2026-12-29" ] => "/admin/reports?day=2026-12-29",
      [ "low_stock", "/inventory/items/#{id}" ] => "/admin/inventory/items/#{id}",
      [ "bill_run", "/admin/customers/bills" ] => "/admin/customers/bills",
      [ "support_reply", "/admin/support" ] => "/admin/support"
    }
  end

  it "gives the feed a page that exists for every link the alerts store, and leaves the stored link alone" do
    within(biz) { links.each_key { |kind, link| Notification.create!(kind: kind, title: "#{kind} #{link}", link: link) } }
    get "/api/v1/notifications/feed", params: { limit: 100 }, headers: headers
    expect(response).to have_http_status(:ok)
    shown = json[:data].to_h { |row| [ row[:title], row[:link] ] }
    links.each { |(kind, link), page| expect(shown["#{kind} #{link}"]).to eq(page), "#{kind} #{link} opens #{shown["#{kind} #{link}"]}" }
    within(biz) { expect(Notification.pluck(:link)).to match_array(links.keys.map(&:last)) }
    within(biz) { Notification.create!(kind: "pending_customer", title: "No link") }
    get "/api/v1/notifications/feed", params: { tab: "unread", limit: 100 }, headers: headers
    expect(json[:data].find { |row| row[:title] == "No link" }[:link]).to be_nil
  end

  it "sends a till to the order's own page there, and the admin panel to its own" do
    %w[admin pos].each { |app| api_post "/api/v1/push/subscriptions", { endpoint: "https://push.example/#{app}", keys: { p256dh: "p", auth: "a" }, app: app }, headers: headers }
    allow(PushDeliveryJob).to receive(:perform_later)
    within(biz) { Notification.create!(kind: "online_order", title: "Online order", link: "/orders/#{id}") }
    expect(PushDeliveryJob).to have_received(:perform_later).with(anything, hash_including(url: "/pos/qr?order=#{id}")).once
    expect(PushDeliveryJob).to have_received(:perform_later).with(anything, hash_including(url: "/admin/orders/qr?order=#{id}")).once
  end

  it "sends the same page with the browser push" do
    api_post "/api/v1/push/subscriptions", { endpoint: "https://push.example/abc", keys: { p256dh: "p", auth: "a" }, app: "admin" }, headers: headers
    expect(response).to have_http_status(:created)
    allow(PushDeliveryJob).to receive(:perform_later)
    within(biz) do
      Notification.create!(kind: "cash_short", title: "Cash short", body: "Rs 500", link: "/money/shifts/#{id}")
      Notification.create!(kind: "support_request", title: "Support asks", link: "/settings/support")
      Notification.create!(kind: "pending_customer", title: "No link")
    end
    expect(PushDeliveryJob).to have_received(:perform_later).with(anything, hash_including(title: "Cash short", url: "/admin/finance/shifts/#{id}")).once
    expect(PushDeliveryJob).to have_received(:perform_later).with(anything, hash_including(title: "Support asks", url: "/admin/support")).once
    expect(PushDeliveryJob).to have_received(:perform_later).with(anything, hash_including(title: "No link", url: "/admin")).once
  end

  # The admin panel's pages are folders of the web app in this repository: each page named above must be one of them.
  it "names only pages the admin panel has" do
    admin = Rails.root.join("../easalpha-web/src/app/(admin)")
    skip "the web app is not checked out next to the API" unless admin.directory?
    page = lambda do |path|
      dir = path.split("?").first.split("/").reject(&:empty?).reduce(admin) do |at, part|
        break nil unless at
        at.join(part).directory? ? at.join(part) : at.children.find { |c| c.directory? && c.basename.to_s.match?(/\A\[[^.\]]+\]\z/) }
      end
      dir ? dir.join("page.tsx").file? : false
    end
    expect(page.call("/admin/orders/#{id}")).to be(false) # the check itself: this is the page that never existed
    links.each_value { |path| expect(page.call(path)).to be(true), "#{path} is not a page of the admin panel" }
  end
end
