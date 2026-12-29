# 29 Dec 2026 review: the attendance rules form says a blank "Late after (minutes)" skips the late rule, but the server
# fell back to a hidden 15 minutes (grace_minutes, which no screen shows or edits), so staff were marked late, and
# fined where a late fine was set, by a rule nobody could see. From now on a blank field really skips the rule.
# So that no saved rule silently loses the late rule it runs on today, every rule with a blank field takes the
# figure it was really using, and the form shows it. A business that never saved its rules keeps "late after 15
# minutes" through the column default, which the Defaults tab now shows.
class LateAfterMinutesShowsTheRuleInForce < ActiveRecord::Migration[8.1]
  def up
    execute("UPDATE attendance_rules SET late_after_minutes = grace_minutes WHERE late_after_minutes IS NULL")
    change_column_default :attendance_rules, :late_after_minutes, from: nil, to: 15
  end

  def down
    change_column_default :attendance_rules, :late_after_minutes, from: 15, to: nil
  end
end
