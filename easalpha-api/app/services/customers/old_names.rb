module Customers
  # The names a customer had before (customers.old_names), newest first.
  module OldNames
    module_function

    LIMIT = 20

    # The list after a change of name. The same name written differently (case, spaces, dots) is a correction and is
    # not kept; a name taken again leaves the list.
    def after_change(list, from:, to:, at:, by: nil)
      return list if from.blank? || key(from) == key(to)
      rows = Array(list).reject { |o| key(o["name"]).in?([ key(from), key(to) ]) }
      [ { "name" => from, "until" => at.iso8601, "by" => by }.compact, *rows ].first(LIMIT)
    end

    # Letters of any script count, so an Urdu name is a name too.
    def key(s) = s.to_s.downcase.gsub(/[^\p{L}\p{M}\p{N}]/, "")

    # Names changed before the column existed, from the audit log. Prints each customer it fills; writes nothing on a
    # dry run and skips a customer who already has old names, so it is safe to run twice.
    def backfill!(dry_run: true)
      count = 0
      Tenancy::Context.unscoped do
        logs = AuditLog.where(table_name: "customers", action: "update").where("before->>'name' IS NOT NULL AND after->>'name' IS NOT NULL AND before->>'name' <> after->>'name'")
        logs.order(:occurred_at).group_by(&:record_id).each do |id, rows|
          c = Customer.find_by(id: id)
          next if c.nil? || c.is_walk_in || c.old_names.any?
          names = User.where(id: rows.map(&:user_id).compact.uniq).pluck(:id, :name).to_h
          list = rows.reduce([]) { |l, r| after_change(l, from: r.before["name"], to: r.after["name"], at: r.occurred_at, by: names[r.user_id]) }
          list = list.reject { |o| key(o["name"]) == key(c.name) }
          next if list.empty?
          count += 1
          puts "khata #{c.khata_no}: #{c.name} (old name: #{list.pluck('name').join(', ')})"
          c.update_columns(old_names: list, updated_at: Time.current) unless dry_run
        end
      end
      count
    end
  end
end
