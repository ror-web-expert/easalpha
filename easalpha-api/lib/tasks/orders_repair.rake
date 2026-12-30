namespace :orders do
  desc "Correct open orders hit by the regular-discount bug (13 Oct 2026). DRY_RUN=0 to write; SLUG=demo-cafe for one business."
  task repair_regular_discounts: :environment do
    dry = ENV.fetch("DRY_RUN", "1") != "0"
    businesses = Business.where.not(status: "deleted") # a deleted business is shut out everywhere else too
    businesses = businesses.where(slug: ENV["SLUG"]) if ENV["SLUG"].present?
    Tenancy::Context.unscoped { businesses.to_a }.each do |b|
      Tenancy::Context.with(b) do
        rows = Orders::RegularDiscountRepair.run!(dry_run: dry)
        next if rows.empty?
        puts "#{b.name} (#{b.slug}): #{rows.size} order(s)#{dry ? ' (dry run, nothing written)' : ''}"
        rows.each { |r| puts "  #{r[:order]} #{r[:business_day]} #{r[:customer]}: discount #{r[:discount_was]} -> #{r[:discount_now]} paisa, total #{r[:total_was]} -> #{r[:total_now]}, paid #{r[:paid]}: #{r[:action]}" }
      end
    end
  end

  desc "Orders stamped with the time of the order before them (till bug fixed 29 Dec 2026): sets the time they were punched. DRY_RUN=0 to write; SLUG=demo-cafe for one business."
  task repair_order_times: :environment do
    dry = ENV.fetch("DRY_RUN", "1") != "0"
    businesses = Business.where.not(status: "deleted")
    businesses = businesses.where(slug: ENV["SLUG"]) if ENV["SLUG"].present?
    Tenancy::Context.unscoped { businesses.to_a }.each do |b|
      Tenancy::Context.with(b) do
        rows = Orders::ClientTimeRepair.run!(dry_run: dry)
        next if rows.empty?
        zone = ->(t, branch) { t.in_time_zone(Branch.find_by(name: branch)&.time_zone || b.time_zone).strftime("%-d %b %Y %H:%M") }
        puts "#{b.name} (#{b.slug}): #{rows.size} order(s)#{dry ? ' (dry run, nothing written)' : ''}"
        rows.each do |r|
          note = r[:other_day] ? " (stays on business day #{r[:business_day]}; by its real time it falls on #{r[:other_day]})" : ""
          puts "  #{r[:order]} #{r[:branch]} #{r[:business_day]}: #{zone.(r[:stamped_at], r[:branch])} -> #{zone.(r[:punched_at], r[:branch])}#{note}"
        end
        moved = rows.count { |r| r[:other_day] }
        puts "  #{moved} of them sit on the business day before their real time: not moved, their day's reports and books stay as closed" if moved.positive?
      end
    end
  end

  desc "Orders a till took offline that carry the time they were sent (before 30 Dec 2026): sets the time they were punched. DRY_RUN=0 to write; SLUG=demo-cafe for one business."
  task repair_offline_times: :environment do
    dry = ENV.fetch("DRY_RUN", "1") != "0"
    businesses = Business.where.not(status: "deleted")
    businesses = businesses.where(slug: ENV["SLUG"]) if ENV["SLUG"].present?
    Tenancy::Context.unscoped { businesses.to_a }.each do |b|
      Tenancy::Context.with(b) do
        rows = Orders::OfflineTimeRepair.run!(dry_run: dry)
        next if rows.empty?
        zone = ->(t) { t.in_time_zone(b.time_zone).strftime("%-d %b %Y %H:%M") }
        puts "#{b.name} (#{b.slug}): #{rows.size} order(s)#{dry ? ' (dry run, nothing written)' : ''}"
        rows.each { |r| puts "  #{r[:order]} #{r[:branch]} #{r[:business_day]}: #{zone.(r[:was])} -> #{zone.(r[:now])}" }
      end
    end
  end

  desc "Orders part-refunded before 7 Nov 2026 that still read Partial with a balance due. DRY_RUN=0 to write; SLUG=demo-cafe for one business."
  task repair_part_refunds: :environment do
    dry = ENV.fetch("DRY_RUN", "1") != "0"
    businesses = Business.where.not(status: "deleted")
    businesses = businesses.where(slug: ENV["SLUG"]) if ENV["SLUG"].present?
    Tenancy::Context.unscoped { businesses.to_a }.each do |b|
      Tenancy::Context.with(b) do
        rows = Orders::PartRefundRepair.run!(dry_run: dry)
        next if rows.empty?
        puts "#{b.name} (#{b.slug}): #{rows.size} order(s)#{dry ? ' (dry run, nothing written)' : ''}"
        rows.each { |r| puts "  #{r[:order]} #{r[:business_day]}: total #{r[:total]}, paid #{r[:paid_was]} -> #{r[:total]} (captured #{r[:captured]}, refunded #{r[:refunded]})" }
      end
    end
  end
end
