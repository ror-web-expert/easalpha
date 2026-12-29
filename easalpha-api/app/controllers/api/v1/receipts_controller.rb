module Api
  module V1
    class ReceiptsController < BaseController
      include OrderBranchGuard # a receipt is read, reprinted and sent only for an order of a branch the member works at

      before_action :authenticate!

      def show
        order = find_order!(params[:id], Order.includes(items: :modifiers))
        render json: Receipts::Builder.build(order)
      end

      # POST /orders/:order_id/receipt/reprint  marks the receipt DUPLICATE and logs it
      def reprint
        require_permission!("receipts.reprint")
        order = find_order!(params[:id], Order.includes(items: :modifiers))
        ReceiptEvent.create!(order: order, kind: "reprint", membership_id: current_membership.id, device_id: current_device&.id, channel: "print")
        audit!("update", record: order, after: { reprint: true })
        render json: Receipts::Builder.build(order, duplicate: true)
      end

      def printed
        order = find_order!(params[:id])
        ReceiptEvent.create!(order: order, kind: "print", membership_id: current_membership.id, device_id: current_device&.id, channel: "print")
        head :no_content
      end

      # POST /orders/:order_id/receipt/send  phone?  sends the digital receipt by WhatsApp
      def send_receipt
        require_permission!("orders.create", "payments.take", "receipts.reprint")
        order = find_order!(params[:id], Order.includes(:customer))
        phone = User.normalize_phone(params[:phone].presence || order.customer&.phone)
        raise Api::Errors::BadRequest.new("receipt.no_phone", "No phone number for this order") if phone.blank?
        msg = Whatsapp::Sender.deliver(phone: phone, template: "digital_receipt", customer_id: order.customer_id,
                                       variables: { business_name: current_business.name, order_label: order.label, total: order.total_minor / 100, receipt_number: order.receipt_number, link: "https://#{current_business.slug}.easalpha.com/r/#{order.id}" })
        ReceiptEvent.create!(order: order, kind: "whatsapp", membership_id: current_membership.id, device_id: current_device&.id, channel: "whatsapp")
        # sent: a provider will carry it. Without one the message is only stored, and the till must not say "sent"
        # (it did until 29 Dec 2026, for receipts that never left).
        render json: { sent: msg.status == "queued", status: msg.status, to: phone }
      end
    end
  end
end
