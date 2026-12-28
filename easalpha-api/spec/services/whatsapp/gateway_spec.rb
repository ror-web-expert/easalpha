require "rails_helper"

RSpec.describe Whatsapp::Gateway do
  let(:business) { instance_double(Business, id: 7) }
  let(:sent) { [] }

  # Answers every gateway call with the given reply and keeps the requests; nothing leaves the machine.
  def gateway_replies(klass, code, body)
    res = klass.new("1.1", code, "")
    res.instance_variable_set(:@read, true)
    res.body = body.to_json
    http = double("http")
    allow(http).to receive(:request) { |req| sent << req; res }
    allow(Net::HTTP).to receive(:start) { |*_args, **_opts, &blk| blk.call(http) }
  end

  before { allow(described_class).to receive(:url).and_return("http://gateway.test") }

  it "sends a document up to 10 MB inline as base64" do
    gateway_replies(Net::HTTPOK, "200", { ok: true, message_id: "wamid.9" })
    data = "%PDF" + ("x" * (10.megabytes - 4))
    id = described_class.send_document!(business, to: "+923001234567", text: "Your bill", filename: "bill.pdf", data: data)
    expect(id).to eq("wamid.9")
    body = JSON.parse(sent.first.body)
    expect(body).to include("to" => "923001234567", "text" => "Your bill")
    expect(Base64.strict_decode64(body.dig("document", "base64")).bytesize).to eq(10.megabytes)
  end

  it "refuses a document over 10 MB with the reason and never calls the gateway" do
    gateway_replies(Net::HTTPOK, "200", { ok: true, message_id: "wamid.9" })
    expect {
      described_class.send_document!(business, to: "+923001234567", text: "Your bill", filename: "bill.pdf", data: "x" * 12.megabytes)
    }.to raise_error(Api::Errors::Conflict, /bill\.pdf is 12 MB; the linked phone sends files up to 10 MB/)
    expect(Net::HTTP).not_to have_received(:start)
  end

  it "passes on the reason the gateway gives in last_error" do
    gateway_replies(Net::HTTPPayloadTooLarge, "413", { ok: false, last_error: "document must be at most 10 MB" })
    expect {
      described_class.send_document!(business, to: "+923001234567", text: "Your bill", filename: "bill.pdf", data: "%PDF-1.4")
    }.to raise_error(Api::Errors::Conflict, "document must be at most 10 MB")
  end

  # 29 Dec 2026: one failed try used to be final, so a message made while the phone reconnected or the gateway
  # restarted (every deploy) was lost.
  it "tells a refusal that may pass (the phone is reconnecting, the gateway is down) from one that will not" do
    gateway_replies(Net::HTTPServiceUnavailable, "503", { ok: false, retryable: true, last_error: "The linked phone is reconnecting to WhatsApp." })
    expect { described_class.send_text!(business, to: "+923001234567", text: "Hi") }.to raise_error(Whatsapp::Gateway::Temporary, "The linked phone is reconnecting to WhatsApp.")

    allow(Net::HTTP).to receive(:start).and_raise(Errno::ECONNREFUSED)
    expect { described_class.send_text!(business, to: "+923001234567", text: "Hi") }.to raise_error(Whatsapp::Gateway::Temporary, /Gateway unreachable/)

    gateway_replies(Net::HTTPConflict, "409", { ok: false, retryable: false, last_error: "No phone is linked. Scan the QR code in Settings, WhatsApp." })
    expect { described_class.send_text!(business, to: "+923001234567", text: "Hi") }.to raise_error { |e|
      expect(e).to be_a(Api::Errors::Conflict).and have_attributes(message: "No phone is linked. Scan the QR code in Settings, WhatsApp.")
      expect(e).not_to be_a(Whatsapp::Gateway::Temporary)
    }
  end

  it "counts a phone that is reconnecting by itself as linked, and names EasAlpha's own session \"platform\"" do
    gateway_replies(Net::HTTPOK, "200", { status: "connecting", linked: true })
    expect(described_class.usable?(business)).to be(true)
    expect(described_class.connected?(business)).to be(false)
    expect(described_class.usable?(Whatsapp::Gateway::PLATFORM)).to be(true)
    expect(sent.map { |req| req.path }).to eq([ "/sessions/7", "/sessions/7", "/sessions/platform" ])
    gateway_replies(Net::HTTPOK, "200", { status: "disconnected", linked: false })
    expect(described_class.usable?(business)).to be(false)
  end

  # WhatsApp refused the number, or another connection took over: the gateway stops and waits for Connect again. Until
  # then nothing can leave, so a receipt is not reported sent and a login code is not promised.
  it "does not count a linked phone the gateway has stopped as able to send" do
    gateway_replies(Net::HTTPOK, "200", { status: "disconnected", linked: true, last_error: "WhatsApp refused this number (403); it may be blocked." })
    expect(described_class.usable?(business)).to be(false)
    expect(described_class.usable?(Whatsapp::Gateway::PLATFORM)).to be(false)
    allow(Whatsapp::Provider).to receive(:cloud?).and_return(false)
    expect(Whatsapp::Provider.platform_live?).to be(false)
    expect(described_class.can_send?({ status: "connected", linked: true })).to be(true)
    expect(described_class.can_send?({ status: "qr", linked: false })).to be(false)
    expect(described_class.can_send?({ status: "unavailable" })).to be(false)
  end

  it "gives the gateway the message's key, so a repeated try is not a second message" do
    gateway_replies(Net::HTTPOK, "200", { ok: true, message_id: "wamid.9" })
    described_class.send_text!(business, to: "+923001234567", text: "Hi", key: "6f1c")
    described_class.send_document!(business, to: "+923001234567", text: "Your bill", filename: "bill.pdf", data: "%PDF-1.4", key: "6f1d")
    described_class.send_text!(business, to: "+923001234567", text: "Hi")
    expect(sent.map { |req| JSON.parse(req.body)["key"] }).to eq([ "6f1c", "6f1d", nil ])
    expect(JSON.parse(sent.last.body).keys).to contain_exactly("to", "text")
  end

  it "says whether the gateway was reached at all" do
    expect(described_class.reached?({ status: "disconnected" })).to be(true)
    expect(described_class.reached?(described_class.unavailable("Gateway unreachable: connection refused"))).to be(false)
  end
end
