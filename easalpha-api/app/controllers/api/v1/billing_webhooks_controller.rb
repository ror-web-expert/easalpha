module Api
  module V1
    # Paddle webhooks for international subscriptions. Signature checked when PADDLE_WEBHOOK_SECRET is set.
    #
    # 29 Dec 2026 review: subscription.activated, subscription.updated and transaction.completed were all treated as a
    # fresh activation. One payment was applied twice (the second time after the trial, which lost the free month of a
    # yearly plan), an event delivered again applied it once more, an update that reported a failed renewal (past_due)
    # granted a new paid period, and the transaction's id replaced the subscription's as provider_ref. Now only a
    # payment grants a period, each payment once; a subscription event ties the two subscriptions together and starts
    # grace when Paddle could not collect.
    class BillingWebhooksController < ActionController::API
      # Completed transactions that pay no period: a one-time charge, the charge or credit of a change to the
      # subscription, and the (often zero) transaction of a new card. The others (a checkout, a renewal) pay one.
      NOT_A_PERIOD = %w[subscription_charge subscription_update subscription_payment_method_change].freeze

      def paddle
        secret = ENV["PADDLE_WEBHOOK_SECRET"].to_s
        # Fail closed: with no secret configured nobody can activate or cancel a subscription by posting here.
        return render(json: { error: { code: "webhook.unconfigured", message: "PADDLE_WEBHOOK_SECRET is not set" } }, status: :service_unavailable) if secret.blank?
        sig = request.headers["Paddle-Signature"].to_s
        ts = sig[/ts=(\d+)/, 1]
        h1 = sig[/h1=([a-f0-9]+)/, 1]
        # A signed event older than five minutes is a replay.
        return head :unauthorized unless ts && h1 && (Time.current.to_i - ts.to_i).abs <= 300
        expected = OpenSSL::HMAC.hexdigest("SHA256", secret, "#{ts}:#{request.raw_post}")
        return head :unauthorized unless ActiveSupport::SecurityUtils.secure_compare(expected, h1)
        body = JSON.parse(request.raw_post) rescue {}
        data = body["data"] || {}
        event = body["event_type"].to_s
        payment = event == "transaction.completed"
        business = paddle_business(data, payment ? data["subscription_id"] : data["id"])
        return head :ok unless business
        Tenancy::Context.with(business) do
          case event
          when "transaction.completed" then paddle_payment(business, data)
          when "subscription.created", "subscription.activated", "subscription.updated", "subscription.past_due" then paddle_subscription(business, data)
          when "subscription.canceled" then business.subscriptions.order(created_at: :desc).first&.update!(status: "cancelled", cancelled_at: Time.current)
          end
        end
        head :ok
      end

      private

      # The business an event is about: the one named in the custom data the checkout was opened with, else the one
      # whose subscription carries this Paddle subscription id (a renewal's transaction may carry no custom data).
      # No business is set here, where Row-Level Security hides every subscription, so that look-up lifts it itself.
      def paddle_business(data, subscription_id)
        id = data.dig("custom_data", "business_id")
        id ||= subscription_id.presence && Tenancy::Context.unscoped { Subscription.unscoped.where(provider: "paddle", provider_ref: subscription_id).order(created_at: :desc).pick(:business_id) }
        id && Business.find_by(id: id)
      end

      # One completed transaction pays one period, once (Billing::Issuer.paddle_paid!).
      def paddle_payment(business, data)
        transaction_id = data["id"].to_s
        return if transaction_id.blank? || NOT_A_PERIOD.include?(data["origin"].to_s)
        return if data["status"].present? && data["status"].to_s != "completed" # the event says completed; a body that says otherwise is not a payment
        plan = Plan.find_by(code: data.dig("custom_data", "plan_code")) || business.plan || Plan.find_by!(code: "pro")
        # A renewal with no custom data keeps the cycle the subscription is on.
        cycle = data.dig("custom_data", "cycle").presence_in(%w[monthly yearly]) || business.subscriptions.order(created_at: :desc).pick(:billing_cycle) || "monthly"
        Billing::Issuer.paddle_paid!(business, transaction_id: transaction_id, plan: plan, cycle: cycle, subscription_id: data["subscription_id"], amount_minor: data.dig("details", "totals", "grand_total").to_i)
      end

      # A subscription event never grants a period. It ties Paddle's subscription to ours, and a renewal Paddle could
      # not collect (past_due) starts the grace period.
      def paddle_subscription(business, data)
        sub = business.subscriptions.order(created_at: :desc).first or return
        sub.update!(provider: "paddle", provider_ref: data["id"]) if data["id"].present?
        Billing::Lifecycle.payment_failed!(business) if data["status"].to_s == "past_due"
      end
    end
  end
end
