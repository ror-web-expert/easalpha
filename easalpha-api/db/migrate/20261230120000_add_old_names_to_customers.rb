# A customer whose name is changed keeps the names they had before, newest first: [{ name, until, by }]. A student is
# found by the old name too, so nobody opens a second account for them. Names changed before this column existed are
# filled in from the audit log by `rails customers:backfill_old_names`.
class AddOldNamesToCustomers < ActiveRecord::Migration[8.1]
  def change
    add_column :customers, :old_names, :jsonb, null: false, default: []
  end
end
