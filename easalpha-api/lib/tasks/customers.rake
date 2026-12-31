namespace :customers do
  desc "Give each person on a bill split before 31 Dec 2026 their own part of its spend, order count and points (dry run unless DRY_RUN=0)"
  task share_split_orders: :environment do
    dry = ENV["DRY_RUN"] != "0"
    n = Orders::PayerShares.repair!(dry_run: dry)
    puts "#{n} customers#{dry ? ' would be changed (dry run, nothing written)' : ' changed'}"
  end

  desc "Fill in the old names of customers renamed before 30 Dec 2026, from the audit log (dry run unless DRY_RUN=0)"
  task backfill_old_names: :environment do
    dry = ENV["DRY_RUN"] != "0"
    n = Customers::OldNames.backfill!(dry_run: dry)
    puts "#{n} customers#{dry ? ' would be filled (dry run, nothing written)' : ' filled'}"
  end
end
