class VoucherAttempts < ActiveRecord::Migration[8.1]
  # ARFAPOS Voucher Performance: "Redeemed vs failed attempts" and "Why redemptions failed" need every failed try kept.
  def change
    create_table :voucher_attempts, id: :uuid do |t|
      t.uuid :business_id, null: false
      t.uuid :branch_id
      t.uuid :order_id
      t.string :code, null: false
      t.string :reason, null: false
      t.uuid :by_membership_id
      t.date :business_day, null: false
      t.datetime :created_at, null: false
    end
    add_index :voucher_attempts, [ :business_id, :business_day ]
    EasAlpha::Rls.apply!(%w[voucher_attempts])
  end
end
