module Api
  module V1
    class WhatsappController < BaseController
      before_action -> { require_permission!("settings.manage") }, except: :status
      before_action :authenticate!, only: :status
      before_action :read_only_guard!, only: %i[send_one bulk create_template update_template destroy_template start_connection]
      # Linking a phone as the business's WhatsApp outlives a support session: support never does it.
      before_action :refuse_support!, only: %i[start_connection logout_connection]

      # for_customers: false marks EasAlpha's notices to owners and staff, which Manual Send and Bulk Send leave out.
      def templates
        render json: { data: WhatsappTemplate.where(business_id: [ nil, current_business.id ]).order(:name, :language).map { |t| template_json(t) } }
      end

      # The green dot on the till's dashboard: whether messages can go out now, and nothing else (no number, no QR code),
      # so any signed-in member may ask.
      def status = render(json: { connected: Whatsapp::Provider.live?(current_business) })

      # Link a phone by QR (WhatsApp Web style): GET /whatsapp/connection, POST /whatsapp/connection/start, POST /whatsapp/connection/logout
      def connection = render(json: connection_payload(Whatsapp::Gateway.status(current_business)))
      def start_connection = render(json: connection_payload(Whatsapp::Gateway.start!(current_business)), status: :accepted)
      def logout_connection
        r = Whatsapp::Gateway.logout!(current_business)
        # The gateway is down or restarting: the phone is still linked and will send again when it is back, so the
        # owner is not told it was disconnected.
        raise Api::Errors::Conflict.new("whatsapp.gateway_unreachable", "The WhatsApp server could not be reached, so the phone is still linked. Try again in a minute.") unless Whatsapp::Gateway.reached?(r)
        audit!("settings_change", record: current_business, after: { whatsapp_phone_unlinked: true })
        render json: connection_payload(r)
      end

      def connection_payload(r)
        # linked: a phone was scanned; with a status other than "connected" the gateway is reconnecting it by itself.
        { provider: Whatsapp::Provider.mode(current_business), status: r[:status] || "disconnected", qr: r[:qr], phone: r[:phone], connected_at: r[:connected_at], last_error: r[:last_error],
          linked: r[:linked] == true, gateway_configured: Whatsapp::Gateway.configured?, cloud_configured: Whatsapp::Provider.cloud? }
      end

      # SPEC Templates: built from the account variables; a business template with the same name overrides the shared one.
      # bulk: the variables a bulk send can fill (it has no order); order: what Manual Send adds when it is given an
      # order. The screens offer only the templates these can fill.
      def variables
        render json: { data: Whatsapp::Account::VARIABLES, bulk: Whatsapp::Account::BASE_VARIABLES, order: Whatsapp::Account::ORDER_VARIABLES, master_enabled: Whatsapp::Account.master_enabled? }
      end

      def create_template
        t = WhatsappTemplate.create!(params.permit(:name, :language, :category, :body).to_h.merge(business_id: current_business.id, variables: Whatsapp::Account::VARIABLES, approval_status: "approved"))
        audit!("create", record: t, after: { name: t.name })
        render json: template_json(t), status: :created
      end

      def update_template
        t = WhatsappTemplate.where(business_id: current_business.id).find(params[:id])
        t.update!(params.permit(:name, :language, :category, :body))
        audit!("update", record: t, after: { name: t.name })
        render json: template_json(t)
      end

      def destroy_template
        WhatsappTemplate.where(business_id: current_business.id).find(params[:id]).destroy!
        head :no_content
      end

      # POST /whatsapp/send { customer_id, template, order_id?, variables?: {} }  Manual Send
      def send_one
        c = Customer.active.find(params.require(:customer_id))
        order = params[:order_id].present? ? Order.find(params[:order_id]) : nil
        extra = params[:variables].respond_to?(:to_unsafe_h) ? params[:variables].to_unsafe_h : {}
        msg = Whatsapp::Account.send!(customer: c, template_name: params.require(:template), order: order, extra: extra, actor: current_membership)
        render json: { id: msg.id, status: msg.status, to: msg.to_phone, text: msg.variables["text"] }, status: :created
      end

      # POST /whatsapp/bulk { template, customer_ids?: [], segment?: with_balance|opted_in }  Bulk Send
      def bulk
        r = Whatsapp::Account.bulk!(customer_ids: params[:customer_ids].presence, segment: params[:segment].presence, template_name: params.require(:template), actor: current_membership)
        audit!("bulk_update", record: current_business, after: { whatsapp_bulk: params[:template], sent: r[:sent], skipped: r[:skipped] })
        render json: r, status: :created
      end

      def template_json(t)
        { id: t.id, name: t.name, language: t.language, category: t.category, body: t.body, variables: t.variables, approval_status: t.approval_status, shared: t.business_id.nil?, for_customers: t.for_customers? }
      end

      def messages
        scope = WhatsappMessage.where(business_id: current_business.id).order(created_at: :desc)
        scope = scope.where(status: params[:status]) if params[:status].present?
        rows, cursor = Paginator.call(scope, cursor: params[:cursor], limit: params[:limit])
        render_page(rows, cursor) { |m| { id: m.id, to_phone: m.to_phone, template_name: m.template_name, kind: m.kind, status: m.status, error: m.error, sent_at: m.sent_at, delivered_at: m.delivered_at, read_at: m.read_at, created_at: m.created_at } }
      end

      def usage
        render json: Billing::Lifecycle.usage(current_business)[:whatsapp_utility]
      end
    end
  end
end
