require "rails_helper"

# 29 Dec 2026 review: a till locks for 15 minutes after five wrong PINs, but any successful sign-in cleared the count.
# A cashier who typed four guesses and then his own PIN, over and over, was never locked and could try every PIN there
# is: the owner's was found after 40 wrong tries, and all 10,000 take about twenty minutes. The PIN found signs in as
# its holder and approves voids and discounts as them. A second count that a success does not clear now stops it.
RSpec.describe "Guessing PINs on a till", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:till) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current) } }
  let!(:cashier) { add_member!(biz, "cashier", pin: "1111") }

  before do
    allow(Rails).to receive(:cache).and_return(ActiveSupport::Cache::MemoryStore.new) # the test store keeps nothing
    within(biz) { owner.set_pin!("9040") }
  end

  def try_pin(pin, device: till)
    api_post "/api/v1/devices/pin_login", { pin: pin }, headers: device_headers(device)
    response.status == 200 ? "ok:#{json.dig(:membership, :role, :system_key)}" : json.dig(:error, :code)
  end

  it "locks the till when guesses are mixed with the guesser's own PIN, long before the owner's PIN is reached" do
    answers = []
    (9000..9040).each_slice(4) do |guesses|
      answers.concat(guesses.map { |g| try_pin(format("%04d", g)) })
      answers << try_pin("1111") # his own PIN, which used to wipe the count
    end
    expect(answers).not_to include("ok:owner")
    expect(answers.count("pin.invalid")).to eq(Auth::PinThrottle::SLOW_LIMIT)
    expect(answers.last(3).uniq).to eq([ "pin.locked" ])
    expect(try_pin("9040")).to eq("pin.locked") # the right PIN is not even looked at while the till is locked
  end

  it "keeps that lock to 15 minutes, then locks again at the next wrong PIN until the hour is over" do
    5.times { |round| 4.times { |i| try_pin(format("80%02d", round * 4 + i)) }; try_pin("1111") }
    expect(try_pin("1111")).to eq("pin.locked")
    travel 16.minutes
    expect(try_pin("1111")).to eq("ok:cashier")
    expect(try_pin("8099")).to eq("pin.invalid")
    expect(try_pin("1111")).to eq("pin.locked")
    travel 61.minutes
    expect(try_pin("1111")).to eq("ok:cashier")
    expect(try_pin("8098")).to eq("pin.invalid")
    expect(try_pin("1111")).to eq("ok:cashier")
  end

  it "leaves an honest shift alone: a slip now and then, with sign-ins between, never locks the till" do
    answers = (1..(Auth::PinThrottle::SLOW_LIMIT - 1)).flat_map { |i| [ try_pin(format("70%02d", i)), try_pin("1111") ] }
    expect(answers.uniq).to contain_exactly("pin.invalid", "ok:cashier")
    travel 61.minutes # yesterday's slips are not held against today
    answers = (1..(Auth::PinThrottle::SLOW_LIMIT - 1)).flat_map { |i| [ try_pin(format("71%02d", i)), try_pin("1111") ] }
    expect(answers.uniq).to contain_exactly("pin.invalid", "ok:cashier")
  end

  it "still locks after five wrong PINs in a row, for 15 minutes, and only the till they were typed on" do
    other = within(biz) { Device.create!(branch: Branch.first, name: "Till 2", kind: "till", paired_at: Time.current) }
    expect(6.times.map { |i| try_pin(format("60%02d", i)) }).to eq([ "pin.invalid" ] * 5 + [ "pin.locked" ])
    expect(try_pin("1111")).to eq("pin.locked")
    expect(try_pin("1111", device: other)).to eq("ok:cashier")
    travel 16.minutes
    expect(try_pin("1111")).to eq("ok:cashier")
  end

  it "counts a manager approval the same way: a friend's PIN that approves something else wipes nothing" do
    waiter = add_member!(biz, "waiter", pin: "3333")
    manager = add_member!(biz, "manager", pin: "7391")
    within(biz) do
      approve = ->(pin, permission) { Auth::PinApproval.find_approver(pin: pin, permission: permission, exclude_membership: waiter) }
      wrong = 0
      locked = false
      found = nil
      (7360..7391).each_slice(4) do |guesses|
        guesses.each do |g|
          found ||= approve.(format("%04d", g), "orders.void")
          wrong += 1 unless found
        rescue Api::Errors::Unauthorized => e
          locked ||= e.code == "pin.locked"
        end
        break if found || locked
        expect(approve.("1111", "payments.take")).to eq(cashier) # the cashier's PIN approves a payment for the waiter
      rescue Api::Errors::Unauthorized => e
        locked ||= e.code == "pin.locked"
        break
      end
      expect(found).to be_nil
      expect(locked).to be true
      expect(wrong).to be <= Auth::PinThrottle::SLOW_LIMIT
      expect(manager.reload.pin_locked?).to be false # the manager is not the one locked out
    end
  end
end
