module Api
  module V1
    class ReportSchedulesController < BaseController
      before_action :authenticate!
      before_action -> { require_permission!("reports.view_all", "settings.manage") }

      def index = render(json: { data: ReportSchedule.order(:name).select { |s| own_branch?(s) }.map { |s| serialize(s) } })

      def create
        s = ReportSchedule.new(schedule_params.merge(created_by_membership_id: current_membership.id))
        guard_picked_branch!(s)
        s.save!
        audit!("create", record: s, after: { name: s.name, kind: s.kind })
        render json: serialize(s), status: :created
      end

      def update
        s = find_schedule!
        s.assign_attributes(schedule_params.merge(next_run_at: nil))
        guard_picked_branch!(s)
        s.save!
        render json: serialize(s)
      end

      def destroy
        find_schedule!.destroy!
        head :no_content
      end

      def preview = render(json: { text: Reports::Scheduled.text_for(find_schedule!) })

      # POST /report_schedules/:id/run  sends now
      def run
        s = find_schedule!
        result = Reports::Scheduled.deliver!(s)
        s.mark_run!
        render json: result.merge(schedule: serialize(s.reload))
      end

      private

      # A schedule's figures are those of its branch, and of the main branch for a schedule of all branches
      # (Reports::Scheduled.branch_for). 29 Dec 2026 check: the schedules took any branch_id and were opened by id
      # whatever their branch, so a manager limited to Main, who is refused North's own reports, made a schedule for
      # North and read its sales in the preview, and would have had them sent to his own email every day. A member
      # limited to some branches now has the schedules of those branches only: to list, preview, send, change and
      # delete, and to pick as the branch of a schedule.
      # The code is branch.record_not_allowed, as for an account or a stock section of another branch:
      # branch.not_allowed is for the branch the request works at, which the admin answers by letting go of the branch
      # picked in the top bar (lib/api.ts).
      def own_branch?(schedule)
        return true if current_membership.all_branches
        branch = Reports::Scheduled.branch_for(schedule)
        branch.nil? || current_membership.branch_allowed?(branch.id)
      end

      def find_schedule!
        s = ReportSchedule.find(params[:id])
        return s if own_branch?(s)
        raise Api::Errors::Forbidden.new("branch.record_not_allowed", "#{s.name} is a report of a branch you do not work at")
      end

      # The branch a new or changed schedule names.
      def guard_picked_branch!(schedule)
        return if own_branch?(schedule)
        branch = Reports::Scheduled.branch_for(schedule)
        said = schedule.branch_id ? "You do not work at #{branch.name}." : "A report for all branches is made from #{branch.name}, where you do not work."
        raise Api::Errors::Forbidden.new("branch.record_not_allowed", "#{said} Pick one of your own branches for this report.")
      end

      def schedule_params
        p = params.permit(:branch_id, :name, :kind, :cadence, :hour, :weekday, :day_of_month, :channel, :active, recipients: [])
        p[:recipients] = Array(p[:recipients]).map(&:to_s).map(&:strip).reject(&:blank?) if p.key?(:recipients)
        p
      end

      def serialize(s)
        { id: s.id, branch_id: s.branch_id, name: s.name, kind: s.kind, cadence: s.cadence, hour: s.hour, weekday: s.weekday, day_of_month: s.day_of_month, channel: s.channel, recipients: s.recipients,
          active: s.active, last_run_at: s.last_run_at, next_run_at: s.next_run_at, last_error: s.last_error }
      end
    end
  end
end
