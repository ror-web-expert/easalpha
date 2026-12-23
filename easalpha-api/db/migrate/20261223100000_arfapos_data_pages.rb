# ARFAPOS admin spec (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md), data pages phase: selling areas (counters with their own
# categories and staff, a till belongs to one), purchasers (the people who buy, named on each purchase order) and
# membership cards (card types with an automatic discount at the till, cards held by customers).
class ArfaposDataPages < ActiveRecord::Migration[8.0]
  def up
    create_table :selling_areas, id: :uuid do |t|
      t.uuid :business_id, null: false
      t.string :name, null: false
      t.uuid :category_ids, array: true, null: false, default: []
      t.uuid :membership_ids, array: true, null: false, default: []
      t.boolean :limit_tills, null: false, default: false
      t.integer :sort_order, null: false, default: 0
      t.datetime :archived_at
      t.timestamps
    end
    add_index :selling_areas, :business_id
    add_column :devices, :selling_area_id, :uuid

    create_table :purchasers, id: :uuid do |t|
      t.uuid :business_id, null: false
      t.string :name, null: false
      t.string :phone
      t.uuid :membership_id
      t.datetime :retired_at
      t.timestamps
    end
    add_index :purchasers, :business_id
    add_column :purchase_orders, :purchaser_id, :uuid

    create_table :membership_card_types, id: :uuid do |t|
      t.uuid :business_id, null: false
      t.string :name, null: false
      t.string :kind, null: false, default: "percent"
      t.decimal :value, precision: 12, scale: 2, null: false
      t.integer :validity_months
      t.bigint :max_discount_minor
      t.bigint :min_order_minor, null: false, default: 0
      t.string :colour
      t.boolean :active, null: false, default: true
      t.datetime :archived_at
      t.timestamps
    end
    add_index :membership_card_types, :business_id
    add_check_constraint :membership_card_types, "kind IN ('percent','fixed')", name: "membership_card_types_kind_check"

    create_table :membership_cards, id: :uuid do |t|
      t.uuid :business_id, null: false
      t.uuid :customer_id, null: false
      t.uuid :card_type_id, null: false
      t.string :number, null: false
      t.date :issued_on, null: false
      t.date :expires_on
      t.string :status, null: false, default: "live"
      t.text :note
      t.timestamps
    end
    add_index :membership_cards, [ :business_id, :number ], unique: true
    add_index :membership_cards, [ :business_id, :customer_id ]
    add_index :membership_cards, :card_type_id
    add_check_constraint :membership_cards, "status IN ('live','suspended','cancelled')", name: "membership_cards_status_check"
    add_column :discounts_applied, :membership_card_id, :uuid
    EasAlpha::Rls.apply!(%w[selling_areas purchasers membership_card_types membership_cards])
  end

  def down
    remove_column :discounts_applied, :membership_card_id
    remove_column :purchase_orders, :purchaser_id
    remove_column :devices, :selling_area_id
    drop_table :membership_cards
    drop_table :membership_card_types
    drop_table :purchasers
    drop_table :selling_areas
  end
end
