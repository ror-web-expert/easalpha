module Api
  module V1
    # Numbered stock documents: receive, transfer, waste, adjustment, count, production, supplier return. Draft, then post, or cancel.
    class StockDocumentsController < BaseController
      before_action :authenticate!
      before_action :read_only_guard!, except: %i[index show]
      before_action :permission_for_kind!, except: %i[index show]

      # Written by Purchasing (a purchase order's Receive, Purchase Returns) and by the Production screen, which book
      # the supplier, the voucher and the ingredients with the stock. 29 Dec 2026 review: written by hand here, they
      # moved stock and its value with no voucher, no supplier and no goods receipt, so the Inventory account stopped
      # matching the stock valuation.
      NOT_BY_HAND = {
        "po_receipt" => "A PO Receipt is written when a purchase order is received: open the order in Purchasing, Purchase Orders and press Receive. For goods without an order, choose Goods Receipt.",
        "supplier_return" => "A Supplier Return is written by Purchasing, Purchase Returns, which also takes the amount off what the supplier is owed. Make the return there.",
        "production" => "A Production document is written when a batch is produced. Use Inventory, Production."
      }.freeze

      # GET /stock_documents?kind=&status=&from=&to=&section_id=
      def index
        require_permission!("stock.view", "stock.actions", "stock.waste", "stock.count")
        # A document belongs to the branch that wrote it, but a transfer is also listed at the branch it is going to,
        # so the receiving side sees what is in transit and can receive it.
        mine = StockDocument.where(branch_id: current_branch.id)
        addressed = StockDocument.where(to_section_id: StockSection.where(branch_id: current_branch.id).select(:id))
        scope = StockDocument.includes(:lines).merge(mine.or(addressed)).order(created_at: :desc)
        scope = scope.where(kind: params[:kind]) if params[:kind].present?
        scope = scope.where(status: params[:status]) if params[:status].present?
        if params[:q].present? # SPEC Stock Actions search: the number, the reason, the invoice reference or the note
          text = scope.where("stock_documents.reason ILIKE :q OR stock_documents.invoice_ref ILIKE :q OR stock_documents.note ILIKE :q", q: ApplicationRecord.contains_pattern(params[:q]))
          digits = params[:q].to_s.gsub(/\D/, "")
          scope = digits.present? ? text.or(scope.where("CAST(stock_documents.number AS TEXT) LIKE ?", "%#{digits}%")) : text
        end
        scope = dated(scope) if params[:from].present? || params[:to].present?
        scope = scope.where("from_section_id = :s OR to_section_id = :s", s: params[:section_id]) if params[:section_id].present?
        rows, cursor = paginate(scope)
        render_page(rows, cursor) { |d| StockSerializers.document(d) }
      end

      def show
        render json: StockSerializers.document(document(incoming: true), full: true)
      end

      # POST /stock_documents { kind, from_section_id, to_section_id, reason, invoice_ref, note, client_id, lines: [{stock_item_id, unit_id, quantity, unit_cost_minor, batch_no, expires_on, counted_qty}], post: true }
      def create
        refuse_by_hand!(kind_param)
        # 29 Dec 2026 review: the draft was saved before the post was tried, each in its own transaction, so a refused
        # post (a locked day, a level below zero, a date after today) left a draft nobody asked for, and the corrected
        # retry from the same form found that draft by its client_id and posted its first figures. In one transaction
        # a refusal leaves nothing behind and takes no number; Posting.create! covers a draft the form did save.
        doc = StockDocument.transaction do
          d = Stock::Posting.create!(doc_params, lines: lines_param, actor: current_membership, branch: current_branch)
          branch_guard!(d)
          own_sections!(d)
          Stock::Posting.post!(d, actor: current_membership, posting_date: params[:posting_date].presence) if posting_now? && d.draft?
          Stock::Posting.submit!(d, actor: current_membership) if ActiveModel::Type::Boolean.new.cast(params[:submit]) && d.draft?
          d
        end
        render json: StockSerializers.document(doc.reload, full: true), status: :created
      end

      def update
        doc = document
        raise Api::Errors::Conflict.new("stock.document_posted", "Only a draft can be edited") unless doc.draft?
        StockDocument.transaction do
          doc.update!(doc_params.except(:kind, :client_id))
          branch_guard!(doc) # the sections it was moved to
          own_sections!(doc)
          Stock::Posting.replace_lines!(doc, lines_param) if params.key?(:lines)
        end
        render json: StockSerializers.document(doc.reload, full: true)
      end

      def post
        doc = document
        refuse_by_hand!(doc.kind, doc)
        Stock::Posting.post!(doc, actor: current_membership, posting_date: params[:posting_date].presence)
        render json: StockSerializers.document(doc.reload, full: true)
      end

      # SPEC statuses: submit (Awaiting approval), approve, dispatch (In transit) and receive a transfer
      def submit
        doc = document
        refuse_by_hand!(doc.kind, doc)
        Stock::Posting.submit!(doc, actor: current_membership)
        render json: StockSerializers.document(doc.reload, full: true)
      end

      def approve
        require_permission!("stock.actions")
        doc = document
        refuse_by_hand!(doc.kind, doc)
        Stock::Posting.approve!(doc, actor: current_membership, posting_date: params[:posting_date].presence)
        audit!("approve", record: doc, after: { status: doc.status })
        render json: StockSerializers.document(doc.reload, full: true)
      end

      def dispatch_transfer # `dispatch` is reserved by ActionController
        doc = document
        Stock::Posting.dispatch!(doc, actor: current_membership, posting_date: params[:posting_date].presence)
        render json: StockSerializers.document(doc.reload, full: true)
      end

      def receive
        doc = document(incoming: true)
        raise Api::Errors::Conflict.new("stock.document_status", "Document is #{doc.status}") unless doc.in_transit?
        Stock::Posting.post!(doc, actor: current_membership, posting_date: params[:posting_date].presence)
        render json: StockSerializers.document(doc.reload, full: true)
      end

      def cancel
        doc = document
        refuse_owned!(doc)
        # Stock has moved for a posted document and for a transfer in transit: both need a manager to undo.
        approver = doc.posted? || doc.in_transit? ? require_approval!("stock.actions") : current_membership
        Stock::Posting.cancel!(doc, actor: current_membership, reason: params[:reason])
        audit!("stock_cancel", record: doc, approved_by: approver&.user)
        render json: StockSerializers.document(doc.reload, full: true)
      end

      def destroy
        doc = document
        raise Api::Errors::Conflict.new("stock.document_posted", "Posted documents are cancelled, not deleted") unless doc.draft?
        doc.destroy!
        head :no_content
      end

      private

      # A saved document is judged by its own kind. 29 Dec 2026 review: a kind sent in the request was believed first,
      # so kitchen staff (stock.waste) changed and posted someone's draft goods receipt by adding kind=waste, and a
      # cashier posted a draft adjustment as a "count" while counting was open.
      # The saved document is the one the address names (/stock_documents/:id/...), never an id sent beside it: read
      # from params, an id in the body or the query string of a create had the new document judged by another
      # document's kind, so a cook who named their own waste draft posted an adjustment, and a PO Receipt or a
      # Production document was written by hand again.
      def kind_param
        id = request.path_parameters[:id]
        (id.present? ? StockDocument.find_by(id: id)&.kind : params[:kind]).to_s
      end

      def posting_now? = ActiveModel::Type::Boolean.new.cast(params[:post])

      def permission_for_kind!
        case kind_param
        when "waste" then require_permission!("stock.actions", "stock.waste")
        when "count" then require_permission!("stock.actions", "stock.count") unless InventorySetting.current.counting_open && current_membership.can?("app.pos")
        else
          # Anyone who may view stock can draft and submit for approval; posting needs stock.actions. A create that
          # posts in the same request is a posting: it was checked as a draft, so a stock viewer posted (same review).
          drafting = action_name.in?(%w[update submit destroy]) || (action_name == "create" && !posting_now?)
          drafting ? require_permission!("stock.actions", "stock.view", "PURCHASE_ORDERS") : require_permission!("stock.actions")
        end
      end

      # The document, for a member who works where its stock is (branch_guard!).
      def document(incoming: false)
        doc = StockDocument.includes(lines: %i[stock_item unit]).find(params[:id])
        branch_guard!(doc, incoming: incoming)
        doc
      end

      # 29 Dec 2026 review: a member limited to some branches wrote, posted, changed and voided documents on another
      # branch's stock by sending a section id or a document id from there. A document is for the branches the member
      # works at: its own branch and the sections it takes from or puts into. Only the far end of a transfer may be
      # elsewhere, and whoever works at that end may read the transfer and receive it (incoming).
      def branch_guard!(doc, incoming: false)
        return if current_membership.all_branches
        transfer = doc.kind == "transfer"
        near = [ doc.branch_id, doc.from_section&.branch_id, (doc.to_section&.branch_id unless transfer) ].compact.uniq
        return if near.all? { |id| current_membership.branch_allowed?(id) }
        return if incoming && transfer && doc.to_section && current_membership.branch_allowed?(doc.to_section.branch_id)
        # Not branch.not_allowed: that code is for the branch the request works at (resolve_branch), which the admin
        # answers by letting go of the branch picked in the top bar (lib/api.ts). With the same code, a refused
        # document moved the member to another of their branches without a word. A record of another branch says so.
        raise Api::Errors::Forbidden.new("branch.record_not_allowed", "This document moves stock at a branch you do not work at")
      end

      # A document is written at the branch whose stock it moves: its sections are that branch's own, and only a
      # transfer arrives at another. A section id of any branch was taken before (same review), so a document was
      # filed, and its day lock checked, at one branch while the stock moved at another.
      def own_sections!(doc)
        own = doc.kind == "transfer" ? [ doc.from_section ] : [ doc.from_section, doc.to_section ]
        other = own.compact.find { |s| s.branch_id != doc.branch_id } or return
        raise Api::Errors::Unprocessable.new("stock_section.other_branch", "#{other.name} is a section of another branch. Choose a section of #{doc.branch.name}, or switch to the other branch to write this document.")
      end

      # draft: one of these kinds saved before the rule, which is not posted either: it is deleted or voided.
      def refuse_by_hand!(kind, draft = nil)
        how = NOT_BY_HAND[kind] or return
        raise Api::Errors::Conflict.new("stock.kind_not_manual", draft ? "#{draft.label} was written by hand and cannot be posted. #{how}" : how)
      end

      # 29 Dec 2026 review: voiding the stock document of a goods receipt or a purchase return here took the stock out
      # (or put it back) and nothing else: the receipt or return stayed posted, the supplier's balance and the voucher
      # stood, and the supplier could be paid for goods no longer in stock. Purchasing undoes the whole of it.
      def refuse_owned!(doc)
        case (owner = Stock::Posting.owner_of(doc))
        when GoodsReceipt
          raise Api::Errors::Conflict.new("stock.belongs_to_receipt", "#{doc.label} is the stock of goods receipt #{owner.label} from #{owner.supplier.name}. Cancel that receipt in Purchasing, Goods received: " \
                                                                      "it takes the stock out and also takes the amount off what the supplier is owed.")
        when PurchaseReturn
          raise Api::Errors::Conflict.new("stock.belongs_to_return", "#{doc.label} is the stock of purchase return #{owner.label} to #{owner.supplier.name}, which has also credited the supplier, so it cannot be voided here. " \
                                                                     "If the goods came back in, receive them again in Purchasing, Goods received.")
        end
      end

      # 29 Dec 2026 review: the range was applied to business_day alone, which a document only gets when it posts or
      # is dispatched, and the page always sends a range (today to today when it opens): a draft and a document
      # awaiting approval were never listed, under any dates. Until it posts, a document is listed under the day it
      # was written (the branch's business day) and under the posting date it is written for.
      def dated(scope)
        from = params[:from].present? ? Date.parse(params[:from]) : Date.new(1900)
        to = params[:to].present? ? Date.parse(params[:to]) : Date.new(9999, 12, 31)
        written = "CAST((stock_documents.created_at AT TIME ZONE 'UTC' AT TIME ZONE :zone) - CAST(:day_end AS interval) AS date)"
        scope.where("stock_documents.business_day BETWEEN :from AND :to OR (stock_documents.business_day IS NULL AND (stock_documents.posting_date BETWEEN :from AND :to OR #{written} BETWEEN :from AND :to))",
                    from: from, to: to, zone: current_branch.time_zone, day_end: current_branch.day_end_time.utc.strftime("%H:%M"))
      end

      def doc_params
        params.permit(:kind, :from_section_id, :to_section_id, :supplier_id, :reason, :invoice_ref, :note, :client_id, :posting_date, :purchase_order_id).to_h.symbolize_keys
      end

      def lines_param
        Array(params[:lines]).map { |l| l.respond_to?(:to_unsafe_h) ? l.to_unsafe_h.symbolize_keys : l.to_h.symbolize_keys }
      end
    end
  end
end
