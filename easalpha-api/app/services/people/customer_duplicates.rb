module People
  # The Customers screen's Duplicates tab (ARFAPOS spec, 24 Dec 2026): active customers whose names are the same once
  # case, spaces and dots are ignored, and customers who share a guardian phone (a phone itself is unique per business,
  # so two accounts can never hold the same one). One group per shared value, largest first. Since 30 Dec 2026 a roll
  # number is one person's: customers who still share one from before are listed first, to be corrected, and people
  # with the same name but different roll numbers are different students, so they are not listed.
  module CustomerDuplicates
    module_function

    LIMIT = 50
    NAME_KEY = "regexp_replace(lower(name), '[^a-z0-9]', '', 'g')".freeze

    def groups
      base = Customer.active.where(is_walk_in: false)
      groups = []
      rolls = base.where.not(member_no: [ nil, "" ]).group("lower(member_no)").having("count(*) > 1").count.keys
      base.where("lower(member_no) IN (?)", rolls).order(:member_no, :created_at).group_by { |c| c.member_no.downcase }.each_value do |rows|
        groups << group("Same roll number", rows.first.member_no, rows)
      end
      names = base.group(Arel.sql(NAME_KEY)).having("count(*) > 1").count.keys.reject(&:blank?)
      base.where("#{NAME_KEY} IN (?)", names).order(:name, :created_at).group_by { |c| normalize(c.name) }.each_value do |rows|
        next if rows.all?(&:member_no) && rows.map { |c| c.member_no.downcase }.uniq.size == rows.size
        groups << group("Same name", rows.first.name, rows)
      end
      phones = base.where.not(guardian_phone: [ nil, "" ]).group(:guardian_phone).having("count(*) > 1").count.keys
      base.where(guardian_phone: phones).order(:guardian_phone, :created_at).group_by(&:guardian_phone).each do |phone, rows|
        groups << group("Same guardian phone", phone, rows)
      end
      groups.sort_by { |g| [ g[:reason] == "Same roll number" ? 0 : 1, -g[:customers].size ] }.first(LIMIT)
    end

    def group(reason, value, rows)
      { reason: reason, value: value, customers: rows.map { |c| CustomerSerializers.customer(c) } }
    end

    def normalize(s) = s.to_s.downcase.gsub(/[^a-z0-9]/, "")
  end
end
