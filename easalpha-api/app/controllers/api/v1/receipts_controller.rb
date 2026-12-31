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
        Orders::Story.record!(order, "printed", actor: current_membership, device: current_device, note: "Receipt reprinted")
        render json: Receipts::Builder.build(order, duplicate: true)
      end

      PAPERS = { "bill" => "Bill printed", "token" => "Kitchen token printed", "update" => "Kitchen update printed", "receipt" => "Receipt printed" }.freeze

      # POST /orders/:id/receipt/printed  paper?: bill, token, update or receipt (the default); a till says what left its printer
      def printed
        order = find_order!(params[:id])
        paper = PAPERS.key?(params[:paper].to_s) ? params[:paper].to_s : "receipt"
        ReceiptEvent.create!(order: order, kind: "print", membership_id: current_membership.id, device_id: current_device&.id, channel: "print") if paper == "receipt"
        Orders::Story.record!(order, "printed", actor: current_membership, device: current_device, note: PAPERS[paper])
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
