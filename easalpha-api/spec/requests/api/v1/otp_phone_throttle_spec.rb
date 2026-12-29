require "rails_helper"

# 29 Dec 2026 review: the limit of 5 codes in 10 minutes for one phone counted the phone as typed, while the controller
# sends to the phone as normalised. "0300 1234567", "0300-1234567", "+923001234567" and so on were separate counts and
# one phone: nineteen spellings got nineteen codes sent to one number in a minute, each new code cancelling the last.
# Rack::Attack is not mounted in the test environment, so it is put in front of the application here as the
# initializer does in production, with a memory store to count in.
RSpec.describe "The per-phone limit on login codes", type: :request do
  let(:stack) { Rack::Attack.new(Rails.application) }
  let(:phone) { "+923001234567" }
  let(:spellings) do
    [ "03001234567", "+923001234567", "923001234567", "0300 1234567", "0300-1234567", "(0300)1234567", "0 3001234567", "03-001234567",
      "0300 123 4567", "+92 300 1234567", "(0300) 123-4567", " 0300\t1234567 " ]
  end

  around do |example|
    old = Rack::Attack.cache.store
    Rack::Attack.cache.store = ActiveSupport::Cache::MemoryStore.new
    example.run
  ensure
    Rack::Attack.cache.store = old
  end

  # Each request from its own address, so only the per-phone limit can stop it (the per-address limit is 20 a minute).
  def ask(raw, purpose: "signup", type: :json)
    @n = @n.to_i + 1
    body, content = type == :json ? [ { phone: raw, purpose: purpose }.to_json, "application/json" ] : [ URI.encode_www_form(phone: raw, purpose: purpose), "application/x-www-form-urlencoded" ]
    env = Rack::MockRequest.env_for("/api/v1/auth/otp/request", method: "POST", input: body, "CONTENT_TYPE" => content, "HTTP_ACCEPT" => "application/json", "REMOTE_ADDR" => "198.51.100.#{@n}")
    status, _headers, out = stack.call(env)
    out.close if out.respond_to?(:close) # completes the request's executor, as a server does
    status
  end

  it "counts one phone however it is written: five codes, then 429" do
    statuses = spellings.map { |s| ask(s) }
    expect(statuses).to eq([ 200 ] * 5 + [ 429 ] * (spellings.size - 5))
    expect(OtpCode.where(phone: phone).count).to eq(5)
  end

  it "counts a form-encoded phone with the JSON ones" do
    statuses = spellings.each_with_index.map { |s, i| ask(s, type: i.even? ? :json : :form) }
    expect(statuses.count(200)).to eq(5)
  end

  it "keeps another phone's count apart, and gives the key the controller's own normalisation" do
    5.times { ask("0300 1234567") }
    expect(ask("03001234567")).to eq(429)
    expect(ask("03001234568")).to eq(200)
    key = ->(raw) { Rack::Attack.throttles.fetch("otp/phone").block.call(Rack::Attack::Request.new(Rack::MockRequest.env_for("/api/v1/auth/otp/request", method: "POST", input: { phone: raw }.to_json, "CONTENT_TYPE" => "application/json"))) }
    expect(spellings.map(&key).uniq).to eq([ phone ])
    expect(key.("+44 20 7946 0958")).to eq(User.normalize_phone("+44 20 7946 0958"))
    expect(key.("")).to be_nil
  end
end
