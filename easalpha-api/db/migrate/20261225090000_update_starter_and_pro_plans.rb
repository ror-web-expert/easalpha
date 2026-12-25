# 25 Dec 2026 (the owner's change): Starter includes 2 tills (was 1), 10 staff (was 3) and riders; Pro includes
# 2 branches (was 1), so it counts as multi-branch. Prices and the other limits and features stay as stored.
class UpdateStarterAndProPlans < ActiveRecord::Migration[8.1]
  # code => { column => { key => [before, after] } }
  CHANGES = {
    "starter" => { "limits" => { "tills" => [ 1, 2 ], "staff" => [ 3, 10 ] }, "features" => { "riders" => [ false, true ] } },
    "pro" => { "limits" => { "branches" => [ 1, 2 ] }, "features" => { "multi_branch" => [ false, true ] } }
  }.freeze

  def up = apply(1)
  def down = apply(0)

  private

  def apply(to)
    CHANGES.each do |code, columns|
      row = select_one("SELECT id, limits, features FROM plans WHERE code = #{quote(code)}")
      next unless row
      columns.each do |column, keys|
        value = row[column].is_a?(String) ? JSON.parse(row[column]) : (row[column] || {})
        keys.each { |key, values| value[key] = values[to] }
        execute("UPDATE plans SET #{column} = #{quote(value.to_json)}, updated_at = NOW() WHERE id = #{quote(row['id'])}")
      end
    end
  end
end
