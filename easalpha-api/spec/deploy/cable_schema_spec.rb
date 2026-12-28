require "rails_helper"

# Production sends live updates (order list, kitchen display, token screen) through Solid Cable, which keeps them in
# the "cable" database. Until 29 Dec 2026 db/cable_schema.rb was empty and db/cable_migrate did not exist, so that
# database never got its table: every broadcast failed, was swallowed, and the screens fell back to polling. The specs
# use the test adapter and cannot see that, so this reads the files a deploy builds the database from.
RSpec.describe "Solid Cable database files" do
  let(:cable) { YAML.safe_load(ERB.new(Rails.root.join("config/cable.yml").read).result, aliases: true) }
  let(:schema) { Rails.root.join("db/cable_schema.rb").read }
  let(:migrations) { Dir[Rails.root.join("db/cable_migrate/*.rb")].map { |f| File.read(f) }.join("\n") }

  it "production broadcasts through the cable database" do
    expect(cable["production"]).to include("adapter" => "solid_cable")
    expect(cable["production"].dig("connects_to", "database", "writing")).to eq("cable")
    expect(ActiveRecord::Base.configurations.configs_for(env_name: "production", name: "cable").migrations_paths).to eq("db/cable_migrate")
  end

  it "a new server gets the table from the schema file" do
    expect(schema).to match(/create_table "solid_cable_messages"/)
    %w[channel payload created_at channel_hash].each { |column| expect(schema).to match(/t\.\w+ "#{column}", .*null: false/) }
    expect(schema).to include('index_solid_cable_messages_on_channel_hash', 'index_solid_cable_messages_on_created_at')
  end

  it "a server that already has the database gets it from a migration" do
    expect(migrations).to match(/create_table :solid_cable_messages, if_not_exists: true/)
    version = Dir[Rails.root.join("db/cable_migrate/*.rb")].map { |f| File.basename(f)[/\A\d+/] }.max
    expect(schema).to include("version: #{version.sub(/(\d{4})(\d{2})(\d{2})(\d{6})/, '\1_\2_\3_\4')}")
  end
end
