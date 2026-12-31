# The owner panel's Activity page reads every store's rows by time (31 Dec 2026); the indexes there start with business_id.
class AddActivityIndexToAuditLogs < ActiveRecord::Migration[8.0]
  disable_ddl_transaction!

  def change
    add_index :audit_logs, :occurred_at, algorithm: :concurrently, if_not_exists: true
  end
end
