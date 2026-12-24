module Api
  module V1
    # ARFAPOS Customer Feedback (24 Dec 2026): a table QR that opens Google reviews or a private feedback form.
    # The mode and Google link live in the business settings (like Loyalty). Until a feedback table exists, a scan form
    # entry is kept as a Review with source "qr" and the kind in front of the comment: "[Complaint] ...".
    class FeedbackController < BaseController
      before_action :authenticate!
      before_action -> { require_permission!("settings.manage", "reports.view_all", "customers.view", "orders.create") }

      MODES = %w[off google simple].freeze
      KINDS = { "complaints" => "Complaint", "suggestions" => "Suggestion", "compliments" => "Compliment" }.freeze

      # GET /feedback/settings
      def settings = render(json: Feedback.settings(current_business).merge(slug: current_business.slug, business_name: current_business.name))

      # PATCH /feedback/settings { mode: off|google|simple, google_review_url }
      def update_settings
        require_permission!("settings.manage")
        read_only_guard!
        mode = params[:mode].to_s
        raise Api::Errors::BadRequest.new("feedback.mode", "Mode must be off, google or simple") unless MODES.include?(mode)
        values = { "feedback_mode" => mode, "feedback_google_review_url" => params[:google_review_url].to_s.strip.presence }
        current_business.update!(settings: current_business.settings.merge(values))
        audit!("settings_change", record: current_business, after: values)
        render json: Feedback.settings(current_business.reload).merge(slug: current_business.slug, business_name: current_business.name)
      end

      # GET /feedback?tab=all|new|complaints|suggestions|compliments|resolved  (resolved needs a status column; empty for now)
      def index
        scope = Review.where(source: "qr").includes(:customer)
        case params[:tab]
        when "new" then scope = scope.where(created_at: 7.days.ago..)
        when "resolved" then scope = scope.none
        when *KINDS.keys then scope = scope.where("reviews.comment LIKE ?", "[#{KINDS[params[:tab]]}]%")
        end
        rows, cursor = paginate(scope.order(created_at: :desc))
        counts = Review.where(source: "qr").group("CASE WHEN comment LIKE '[Complaint]%' THEN 'complaints' WHEN comment LIKE '[Suggestion]%' THEN 'suggestions' WHEN comment LIKE '[Compliment]%' THEN 'compliments' ELSE 'other' END").count
        render json: { data: rows.map { |r| Feedback.row(r) }, next_cursor: cursor,
                       counts: { all: Review.where(source: "qr").count, new: Review.where(source: "qr", created_at: 7.days.ago..).count, complaints: counts["complaints"] || 0, suggestions: counts["suggestions"] || 0, compliments: counts["compliments"] || 0, resolved: 0 } }
      end
    end
  end
end
