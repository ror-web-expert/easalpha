namespace :customers do
  desc "Fill in the old names of customers renamed before 30 Dec 2026, from the audit log (dry run unless DRY_RUN=0)"
  task backfill_old_names: :environment do
    dry = ENV["DRY_RUN"] != "0"
    n = Customers::OldNames.backfill!(dry_run: dry)
    puts "#{n} customers#{dry ? ' would be filled (dry run, nothing written)' : ' filled'}"
  end
end
