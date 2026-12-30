require "rails_helper"

# The owner's rule of 30 Dec 2026: a roll number is one student's. The same name with another roll number is another
# student, and a student whose name is changed is shown and found by the old name too.
RSpec.describe "Roll numbers and old names", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }

  def add(attrs) = api_post("/api/v1/customers", attrs, headers: headers)
  def find(q) = (get("/api/v1/customers/search", params: { q: q }, headers: headers) && json[:data].map { |c| c[:name] })

  it "refuses a roll number another customer has, however it is typed, and names who has it" do
    add(name: "Ali Raza", member_no: "R-12")
    expect(response).to have_http_status(:created)
    khata = json[:khata_no]
    add(name: "Bilal", member_no: " r-12 ")
    expect(response).to have_http_status(:conflict)
    expect(json[:error]).to include(code: "customer.roll_exists", message: "Roll / employee number r-12 already belongs to Ali Raza (Khata #{khata})")
    add(name: "Bilal", member_no: "R-13")
    api_patch "/api/v1/customers/#{json[:id]}", { member_no: "R-12" }, headers: headers
    expect(response).to have_http_status(:conflict)
  end

  it "takes the same name with another roll number as another student, with no warning" do
    add(name: "Ali Raza", member_no: "R-12")
    get "/api/v1/customers/duplicates", params: { name: "Ali Raza", member_no: "R-13" }, headers: headers
    expect(json[:data]).to be_empty
    get "/api/v1/customers/duplicates", params: { name: "Ali Raza" }, headers: headers
    expect(json[:data].size).to eq(1)
    add(name: "Ali Raza", member_no: "R-13")
    expect(response).to have_http_status(:created)
    add(name: "No Roll One")
    add(name: "No Roll Two")
    expect(response).to have_http_status(:created)
  end

  it "frees the number of an archived customer, and leaves an old pair that shares one usable" do
    add(name: "Left College", member_no: "R-1")
    delete "/api/v1/customers/#{json[:id]}", headers: headers
    add(name: "New Student", member_no: "R-1")
    expect(response).to have_http_status(:created)
    twin = within(biz) { Customer.create!(name: "Twin", member_no: "R-9").tap { |c| c.update_columns(member_no: "R-1") } }
    api_patch "/api/v1/customers/#{twin.id}", { name: "Twin Khan", member_no: "R-1" }, headers: headers
    expect(response).to have_http_status(:ok)
  end

  it "keeps the old name, shows it and finds the customer by it" do
    add(name: "Ali Ahmed", member_no: "R-12")
    id = json[:id]
    api_patch "/api/v1/customers/#{id}", { name: "ali  ahmed" }, headers: headers
    expect(json[:old_names]).to eq([])
    api_patch "/api/v1/customers/#{id}", { name: "Ali Raza" }, headers: headers
    expect(json[:name]).to eq("Ali Raza")
    expect(json[:old_names].first).to include(name: "ali  ahmed", by: within(biz) { owner.user.name })
    expect(find("ahmed")).to eq([ "Ali Raza" ])
    get "/api/v1/customers/duplicates", params: { name: "Ali Ahmed" }, headers: headers
    expect(json[:data].first[:reasons]).to include("Same as an old name")
    api_patch "/api/v1/customers/#{id}", { name: "Ali Ahmed" }, headers: headers
    expect(json[:old_names].pluck(:name)).to eq([ "Ali Raza" ])
  end

  it "imports by roll number first and refuses a known phone under another roll number" do
    add(name: "Ali Raza", member_no: "R-12", phone: "+923001112233")
    api_post "/api/v1/customers/import", { data: "name,phone,roll_no\nAli R Khan,,r-12\nUsman,03001112233,R-20\nAli Raza,,R-21\n" }, headers: headers
    expect(json).to include(created: 1, updated: 1)
    expect(json[:error_rows].first[:error]).to match(/belongs to Ali R Khan, roll number r-12/i)
    ali = within(biz) { Customer.find_by(phone: "+923001112233") }
    expect(ali).to have_attributes(name: "Ali R Khan")
    expect(ali.old_names.first["name"]).to eq("Ali Raza")
  end

  it "fills in names changed earlier from the audit log" do
    add(name: "Ali Ahmed")
    id = json[:id]
    Current.reset
    api_patch "/api/v1/customers/#{id}", { name: "Ali Raza" }, headers: headers
    within(biz) { Customer.find(id).update_columns(old_names: []) }
    expect { Customers::OldNames.backfill! }.to output(/old name: Ali Ahmed/).to_stdout
    expect(within(biz) { Customer.find(id).old_names }).to eq([])
    expect { Customers::OldNames.backfill!(dry_run: false) }.to output.to_stdout
    expect(within(biz) { Customer.find(id).old_names.first["name"] }).to eq("Ali Ahmed")
  end

  it "lists a shared roll number on the Duplicates tab, and not two students with one name" do
    add(name: "Ali Raza", member_no: "R-1")
    add(name: "Ali Raza", member_no: "R-2")
    get "/api/v1/customers/duplicate_groups", headers: headers
    expect(json[:data]).to be_empty
    within(biz) { Customer.create!(name: "Bilal", member_no: "R-3").update_columns(member_no: "r-1") }
    get "/api/v1/customers/duplicate_groups", headers: headers
    expect(json[:data].map { |g| [ g[:reason], g[:customers].size ] }).to eq([ [ "Same roll number", 2 ] ])
  end
end
