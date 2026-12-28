# The table Solid Cable keeps its messages in. db/cable_schema.rb was empty, so the cable database was made without
# it: on production every live connection (/cable) failed with "relation solid_cable_messages does not exist" and
# every broadcast was dropped, and the kitchen display, the order list and the token screen only caught up by their
# own re-check every 5 to 10 seconds (found in the live server's log, 29 Dec 2026). Development and the specs use
# other adapters (async, test), so nothing there showed it. A migration, not only the schema file: db:prepare loads
# a schema into a new database only, and production's cable database already exists.
class CreateSolidCableMessages < ActiveRecord::Migration[8.1]
  def change
    create_table :solid_cable_messages, if_not_exists: true do |t|
      t.binary :channel, limit: 1024, null: false
      t.binary :payload, limit: 536_870_912, null: false
      t.datetime :created_at, null: false
      t.integer :channel_hash, limit: 8, null: false
      t.index :channel_hash, name: "index_solid_cable_messages_on_channel_hash", if_not_exists: true
      t.index :created_at, name: "index_solid_cable_messages_on_created_at", if_not_exists: true
    end
  end
end
