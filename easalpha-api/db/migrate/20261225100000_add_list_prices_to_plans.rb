# 25 Dec 2026 (the owner's decision): every plan costs 27% less, monthly and yearly, in PKR and USD. The price a plan
# is charged at stays in price_*_minor, so invoices follow it; the price before the discount moves to list_price_*_minor
# and is only shown crossed out. A plan whose stored price was changed by hand is left alone.
class AddListPricesToPlans < ActiveRecord::Migration[8.1]
  # code => column => [list price, price after 27% off]
  PRICES = {
    "starter" => { "pkr" => [ 2_500_00, 1_825_00 ], "usd" => [ 19_00, 13_87 ] },
    "pro" => { "pkr" => [ 4_999_00, 3_649_00 ], "usd" => [ 39_00, 28_47 ] },
    "business" => { "pkr" => [ 8_999_00, 6_569_00 ], "usd" => [ 69_00, 50_37 ] }
  }.freeze

  def up
    add_column :plans, :list_price_pkr_minor, :bigint
    add_column :plans, :list_price_usd_minor, :bigint
    PRICES.each do |code, by_currency|
      by_currency.each do |cur, (list, price)|
        execute "UPDATE plans SET list_price_#{cur}_minor = #{list}, price_#{cur}_minor = #{price} " \
                "WHERE code = #{connection.quote(code)} AND price_#{cur}_minor = #{list}"
      end
    end
  end

  def down
    %w[pkr usd].each do |cur|
      execute "UPDATE plans SET price_#{cur}_minor = list_price_#{cur}_minor WHERE list_price_#{cur}_minor IS NOT NULL"
    end
    remove_column :plans, :list_price_pkr_minor
    remove_column :plans, :list_price_usd_minor
  end
end
