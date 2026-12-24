module Api
  module V1
    # The page behind the Customer Feedback QR (/feedback/:slug on the web). Public, no login: it says whether the scan goes
    # to Google or to the simple form, and takes the form. Rate limited by the web's proxy like the storefront.
    class PublicFeedbackController < ActionController::API
      rescue_from ActiveRecord::RecordNotFound do
        render json: { error: { code: "not_found", message: "Not found" } }, status: :not_found
      end
      rescue_from ActiveRecord::RecordInvalid do |e|
        render json: { error: { code: "validation_failed", message: e.record.errors.full_messages.to_sentence } }, status: :unprocessable_content
      end

      # GET /public/feedback/:slug
      def show
        business = Business.find_by!(slug: params[:slug])
        Tenancy::Context.with(business) do
          render json: Feedback.settings(business).merge(business_name: business.name, logo_key: business.logo_key, theme_color: WebsiteConfig.find_by(business_id: business.id)&.sections&.dig("identity", "theme_color"))
        end
      end

      # POST /public/feedback/:slug { kind: complaint|suggestion|compliment, message, name, phone, table, rating }
      def create
        business = Business.find_by!(slug: params[:slug])
        Tenancy::Context.with(business) do
          raise ActiveRecord::RecordNotFound unless Feedback.settings(business)["mode"] == "simple"
          r = Reviews.create!({ rating: params[:rating], comment: Feedback.compose(params), source: "qr" }, order: nil)
          render json: { id: r.id }, status: :created
        end
      end
    end
  end
end
