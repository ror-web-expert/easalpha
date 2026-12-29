require "rails_helper"

# 29 Dec 2026 check: "this PIN is already in use" is an answer about somebody else's PIN. A Manager sent POST /staff with
# one PIN after another and no name, so nothing was saved, and read which PINs were in use: every PIN of the business in
# about 17 minutes, the owner's among them. That PIN then signed in as the owner on a till. No wrong PIN was counted
# anywhere, and the guard that refuses a manager who sets the owner's PIN was never asked. Every PIN a member who is not
# an owner tries to set is now counted against that member, taken or free, and a taken one is a strike like a wrong PIN.
RSpec.describe "Finding PINs by asking which ones are taken", type: :request do
  let!(:owner) { signup_business(name: "Oracle Grill") }
  let(:biz) { owner.business }
  let(:role) { ->(key) { within(biz) { Role.find_by!(system_key: key) } } }
  let!(:manager) { add_member!(biz, "manager", pin: "1111") }
  let!(:cashier) { add_member!(biz, "cashier", pin: "2222") }
  def mh = auth_headers(manager) # a new token each time: the examples move the clock past a token's 15 minutes
  let(:till) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current) } }

  before do
    allow(Rails).to receive(:cache).and_return(ActiveSupport::Cache::MemoryStore.new) # the test store keeps nothing
    within(biz) { owner.set_pin!("9040") }
  end

  def code = response.status == 409 || response.status == 429 ? json.dig(:error, :code) : response.status
  def refusals(reason) = within(biz) { AuditLog.where(business_id: biz.id, action: "pin_set_refused").select { |a| a.after["reason"] == reason } }

  # The three ways a member who sets PINs can ask about one.
  def ask_by_adding(pin, headers: mh) = (api_post("/api/v1/staff", { role_id: role.("waiter").id, pin: pin }, headers: headers); code)
  def ask_by_own_pin(pin, headers: mh, member: manager) = (api_post("/api/v1/staff/#{member.id}/set_pin", { pin: pin }, headers: headers); code)
  def ask_by_rider(pin, headers: mh) = (api_post("/api/v1/riders", { name: "R", phone: "0300#{pin}000", create_login: true, pin: pin }, headers: headers); code)

  it "stops a manager who walks through the PINs with Add Staff and no name, long before he has seen them all" do
    answers = (9000..9049).map { |n| ask_by_adding(format("%04d", n)) }
    expect(answers.first(Auth::PinThrottle::SET_LIMIT).uniq).to eq([ 400 ]) # a free PIN: the name is missing
    expect(answers.drop(Auth::PinThrottle::SET_LIMIT).uniq).to eq([ "pin.set_locked" ])
    expect(answers).not_to include("pin.taken") # 9040, the owner's, was never answered
    expect(response).to have_http_status(:too_many_requests)
    expect(json[:error][:message]).to eq("Too many PINs tried. Wait 15 minutes, or ask an owner to set this PIN.")
    expect(refusals("too_many_tries").size).to eq(1)
  end

  it "counts one member's tries together, whichever of the three ways he asks" do
    tries = (0...Auth::PinThrottle::SET_LIMIT).map do |i|
      pin = format("80%02d", i)
      [ -> { ask_by_adding(pin) }, -> { ask_by_own_pin(pin) }, -> { ask_by_rider(pin) } ][i % 3].call
    end
    expect(tries).not_to include("pin.set_locked")
    expect([ ask_by_adding("8090"), ask_by_own_pin("8091"), ask_by_rider("8092") ]).to eq([ "pin.set_locked" ] * 3)
    # Locked means the PIN is not looked at: the owner's is not told apart from a free one.
    expect(ask_by_own_pin("9040")).to eq("pin.set_locked")
    expect(within(biz) { Membership.find(manager.id).pin_matches?("8091") }).to be false
  end

  it "locks PIN setting for 15 minutes after five PINs that were taken, and writes each in the audit log" do
    more = %w[3333 4444 5555].map { |pin| add_member!(biz, "waiter", pin: pin) }
    expect(more.size).to eq(3)
    expect(%w[9040 2222 3333].map { |pin| ask_by_own_pin(pin) }).to eq([ "pin.taken" ] * 3)
    expect(ask_by_rider("4444")).to eq("pin.taken")
    expect(ask_by_own_pin("7001")).to eq(200) # a PIN that is free still saves, and wipes nothing
    expect(ask_by_adding("5555")).to eq("pin.taken")
    expect(ask_by_own_pin("7002")).to eq("pin.set_locked")
    expect(refusals("in_use").sort_by(&:occurred_at).map { |a| [ a.user_id, a.after["at"], a.after["locked"] ] })
      .to eq([ [ manager.user_id, "staff#set_pin", false ] ] * 3 + [ [ manager.user_id, "riders#create", false ], [ manager.user_id, "staff#create", true ] ])
    expect(within(biz) { Rider.count }).to eq(0)
    travel 16.minutes
    expect(ask_by_own_pin("7002")).to eq(200)
  end

  it "keeps the lock going for the rest of the hour: one try each 15 minutes, then a fresh count" do
    Auth::PinThrottle::SET_LIMIT.times { |i| ask_by_adding(format("60%02d", i)) }
    expect(ask_by_adding("6090")).to eq("pin.set_locked")
    travel 16.minutes
    expect(ask_by_adding("6091")).to eq(400)
    expect(ask_by_adding("6092")).to eq("pin.set_locked")
    travel 61.minutes
    expect((0...5).map { |i| ask_by_adding(format("61%02d", i)) }.uniq).to eq([ 400 ])
  end

  it "does not sign in as the owner with a PIN the manager could not find" do
    (9000..9039).each { |n| ask_by_adding(format("%04d", n)) }
    travel 16.minutes
    found = (9036..9044).select { |n| ask_by_adding(format("%04d", n)) == "pin.taken" }
    expect(found).to eq([])
    api_post "/api/v1/devices/pin_login", { pin: "1111" }, headers: device_headers(till)
    expect(json.dig(:membership, :role, :system_key)).to eq("manager") # his own PIN still signs him in
  end

  it "leaves an owner alone: he may set anyone's PIN as it is" do
    answers = (0...(Auth::PinThrottle::SET_LIMIT + 10)).map { |i| ask_by_own_pin(format("50%02d", i), headers: auth_headers(owner), member: cashier) }
    expect(answers.uniq).to eq([ 200 ])
    expect(%w[1111 1111 1111 1111 1111 1111].map { |pin| ask_by_own_pin(pin, headers: auth_headers(owner), member: cashier) }.uniq).to eq([ "pin.taken" ])
    expect(within(biz) { AuditLog.where(business_id: biz.id, action: "pin_set_refused").count }).to eq(0)
  end

  it "leaves a manager's ordinary work alone: staff added with PINs, a taken PIN now and then, and edits without a PIN" do
    10.times do |i|
      api_post "/api/v1/staff", { name: "Waiter #{i}", email: "waiter#{i}@example.com", role_id: role.("waiter").id, pin: format("40%02d", i) }, headers: mh
      expect(response).to have_http_status(:created), response.body
    end
    expect(ask_by_adding("2222")).to eq("pin.taken")
    expect(ask_by_own_pin("9040", member: cashier)).to eq("pin.taken")
    expect(ask_by_own_pin("4099", member: cashier)).to eq(200)
    # Requests that carry no PIN are not counted at all.
    40.times { api_patch "/api/v1/staff/#{cashier.id}", { staff_type: "cashier" }, headers: mh }
    expect(response).to have_http_status(:ok), response.body
    expect(ask_by_own_pin("4098", member: cashier)).to eq(200)
  end

  it "counts each member on their own: a locked manager does not lock another" do
    other = add_member!(biz, "manager", pin: "1212")
    (Auth::PinThrottle::SET_LIMIT + 1).times { |i| ask_by_adding(format("30%02d", i)) }
    expect(ask_by_adding("3090")).to eq("pin.set_locked")
    expect(ask_by_adding("3091", headers: auth_headers(other))).to eq(400)
  end
end
