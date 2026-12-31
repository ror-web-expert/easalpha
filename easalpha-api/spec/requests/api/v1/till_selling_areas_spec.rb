require "rails_helper"

# EASALPHA_POS_SPEC 1.9, "This till sells from": the till gets the selling areas with its menu and with every change feed.
RSpec.describe "The selling areas a till gets", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current, code: "T5") } }
  let(:pos) { auth_headers(add_member!(biz, "cashier", pin: "1111"), app: "pos", device: device) }
  let(:area) { within(biz) { SellingArea.create!(name: "Tea counter", category_ids: [ m[:burger].category_id ]) } }

  def areas(path)
    get path, headers: pos
    expect(response).to have_http_status(:ok)
    json[:selling_areas]
  end
  def enable! = within(biz) { biz.update!(settings: (biz.settings || {}).merge("pos.areas.enabled" => true)) }

  it "sends none while the feature is off, and the feed says so, so a till drops the ones it has" do
    area
    expect(areas("/api/v1/catalog")).to be_nil
    expect(areas("/api/v1/sync/changes")).to be(false)
  end

  it "names the area of this till, and holds the till to it only when the area limits its tills" do
    enable!
    within(biz) { device.update!(selling_area_id: area.id) }
    expect(areas("/api/v1/catalog")).to include(own_id: area.id, held: false, areas: [ { id: area.id, name: "Tea counter", category_ids: [ m[:burger].category_id ] } ])
    within(biz) { area.update!(limit_tills: true) }
    expect(areas("/api/v1/sync/changes")).to include(own_id: area.id, held: true)
  end

  it "leaves out an archived area and does not hold a till that was on it" do
    enable!
    within(biz) { device.update!(selling_area_id: area.id); area.update!(limit_tills: true, archived_at: Time.current) }
    expect(areas("/api/v1/catalog")).to eq(own_id: nil, held: false, areas: [])
  end
end
