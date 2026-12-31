require "prawn"
require "prawn/table"

module Customers
  # The customer bill as an A4 PDF: business header, customer box, period summary, every entry with a running balance,
  # the amount due and the due date. Several bills render into one document, one customer per page (Print all bills).
  class BillPdf
    FONT_DIR = Rails.root.join("vendor/fonts")
    NAVY = "0B1F3A".freeze
    ORANGE = "FF7A1A".freeze
    MUTED = "5F6B7A".freeze
    LINE = "D9DEE5".freeze

    KIND_LABEL = { "charge" => "Purchase", "payment" => "Payment", "refund" => "Refund", "paid_out" => "Paid to customer",
                   "opening" => "Old balance", "adjustment" => "Adjustment", "reversal" => "Reversal" }.freeze

    def self.render(bills) = new(Array(bills)).render

    # The summary tiles, one per kind as the web bill's billLines has them: refunds and money paid to the customer were
    # folded into Adjustments. Each is shown when it has an amount; the last tile is the amount due.
    def self.summary_tiles(b)
      t = b[:totals]
      opening = b[:entries].any? { |e| e[:kind] == "opening" }
      tiles = [ [ "Previous balance", b[:brought_forward_minor] ], [ "Purchases", t[:charges_minor] ], [ "Payments", t[:payments_minor] ] ]
      tiles << [ "Refunds", t[:refunds_minor] ] if t[:refunds_minor].to_i.nonzero?
      tiles << [ "Paid to you", t[:paid_out_minor] ] if t[:paid_out_minor].to_i.nonzero?
      tiles << [ opening ? "Opening & adjustments" : "Adjustments", t[:adjustments_minor] ] if t[:adjustments_minor].to_i.nonzero? || tiles.size == 3
      tiles << [ b.key?(:balance_now_minor) && b[:balance_now_minor] != b[:closing_balance_minor] ? "Closing balance" : "Amount due", [ b[:closing_balance_minor], 0 ].max ]
    end

    # A purchase line charges only what went on the account; when the order was part paid another way, it says so
    # (it listed the whole order beside a smaller charge).
    # A correction reads by its direction: "Debit added" when the customer owes more, "Credit given" when less.
    def self.kind_label(e)
      return e[:amount_minor].to_i.negative? ? "Credit given" : "Debit added" if e[:kind] == "adjustment"
      KIND_LABEL.fetch(e[:kind], e[:kind].to_s.humanize)
    end

    def self.charge_details(e)
      total = e[:order_total_minor].to_i
      other = total - e[:amount_minor].to_i
      note = other.positive? && total.positive? ? "(order #{money(total)}, #{money(other)} paid at the till)" : nil
      [ [ "Order #{e[:order_label]}", note ].compact.join(" "), e[:items].presence ].compact.join(": ")
    end

    # What to pay is today's balance, not the closing balance of a period that has since been paid or added to.
    def self.pay_message(b)
      now = b.fetch(:balance_now_minor, b[:closing_balance_minor])
      changed = now != b[:closing_balance_minor]
      return "You have #{money(-now)} in advance on your account#{' today' if changed}. Thank you." if now.negative?
      return changed ? "Nothing is due today. This bill has been settled. Thank you." : "Nothing is due. Thank you." if now.zero?
      since = changed ? "Your balance today is #{money(now)}, after purchases and payments since this bill. " : ""
      "#{since}Please pay #{money(now)}#{b[:due_on] ? " by #{b[:due_on].strftime('%-d %b %Y')}" : ''}. Quote khata no. #{b[:customer][:khata_no]} when you pay."
    end

    def self.money(minor) = "#{'-' if minor.to_i.negative?}Rs #{ActiveSupport::NumberHelper.number_to_delimited(format('%.2f', minor.to_i.abs / 100.0))}"

    def initialize(bills)
      @bills = bills
    end

    def render
      pdf = Prawn::Document.new(page_size: "A4", margin: [ 36, 36, 48, 36 ], info: { Title: @bills.size == 1 ? @bills.first[:number] : "Customer bills", Creator: "EasAlpha" })
      pdf.font_families.update("DejaVu" => { normal: FONT_DIR.join("DejaVuSans.ttf").to_s, bold: FONT_DIR.join("DejaVuSans-Bold.ttf").to_s })
      pdf.font("DejaVu")
      pdf.font_size(9)
      ranges = @bills.each_with_index.map do |bill, i|
        pdf.start_new_page if i.positive?
        first = pdf.page_number
        draw(pdf, bill)
        [ bill, first..pdf.page_number ]
      end
      # Page numbers count within each customer's bill, so a page handed to one customer never says "page 3 of 40".
      ranges.each do |bill, pages|
        pages.each_with_index do |page, i|
          pdf.go_to_page(page)
          pdf.fill_color MUTED
          pdf.draw_text "#{bill[:number]} · page #{i + 1} of #{pages.count}", at: [ pdf.bounds.right - 160, -20 ], size: 7
        end
      end
      pdf.fill_color "000000"
      pdf.render
    end

    private

    def money(minor) = self.class.money(minor)
    def date(d) = d ? d.strftime("%-d %b %Y") : "-"

    def draw(pdf, b)
      biz = b[:business]
      cust = b[:customer]
      # Header band: at least 58pt, taller when a long name or address wraps, so no white text runs past the navy
      # band onto the white page. The address is held to three lines.
      left_w = pdf.bounds.width * 0.6 - 12
      contact = [ biz[:address], biz[:phone] ].compact_blank.join("  ·  ")
      contact = clip(pdf, contact, left_w, 8, 3)
      left_h = pdf.height_of(biz[:name].to_s, size: 16, style: :bold, width: left_w) + (contact.present? ? pdf.height_of(contact, size: 8, width: left_w) : 0)
      right_h = pdf.height_of("ACCOUNT BILL", size: 12, style: :bold) + pdf.height_of(b[:number].to_s, size: 8, width: pdf.bounds.width * 0.4 - 12) + pdf.height_of(b[:period_label].to_s, size: 8, width: pdf.bounds.width * 0.4 - 12)
      band = [ 58, [ left_h, right_h ].max + 20 ].max
      pdf.fill_color NAVY
      pdf.fill_rectangle [ 0, pdf.cursor ], pdf.bounds.width, band
      pdf.fill_color "FFFFFF"
      top = pdf.cursor
      pdf.bounding_box([ 12, top - 10 ], width: left_w) do
        pdf.text biz[:name].to_s, size: 16, style: :bold
        pdf.text contact, size: 8 if contact.present?
      end
      pdf.bounding_box([ pdf.bounds.width * 0.6, top - 10 ], width: pdf.bounds.width * 0.4 - 12) do
        pdf.text "ACCOUNT BILL", size: 12, style: :bold, align: :right
        pdf.text b[:number].to_s, size: 8, align: :right
        pdf.text b[:period_label].to_s, size: 8, align: :right
      end
      pdf.move_cursor_to top - band
      pdf.fill_color "000000"
      pdf.move_down 14

      # Customer and dates
      left = [ [ "Customer", cust[:name] ], [ "Khata no.", cust[:khata_no].to_s ], [ "Roll / ID no.", cust[:member_no] ], [ "Room / unit", cust[:room] ],
               [ "Phone", cust[:phone] ], [ "Guardian", [ cust[:guardian_name], cust[:guardian_phone] ].compact_blank.join(", ").presence ] ].reject { |_, v| v.blank? }
      right = [ [ "Bill date", date(b[:bill_date]) ], [ "Period", "#{date(b[:from])} to #{date(b[:to])}" ], [ "Due date", date(b[:due_on]) ] ]
      y = pdf.cursor
      pdf.bounding_box([ 0, y ], width: pdf.bounds.width / 2 - 8) { kv(pdf, left) }
      h1 = y - pdf.cursor
      pdf.bounding_box([ pdf.bounds.width / 2 + 8, y ], width: pdf.bounds.width / 2 - 8) { kv(pdf, right) }
      h2 = y - pdf.cursor
      pdf.move_cursor_to y - [ h1, h2 ].max
      pdf.move_down 12

      # Summary tiles
      tiles = self.class.summary_tiles(b)
      w = pdf.bounds.width / tiles.size
      figure = tiles.size > 5 ? 9 : 11
      y = pdf.cursor
      tiles.each_with_index do |(label, v), i|
        last = i == tiles.size - 1
        pdf.fill_color(last ? ORANGE : "F3F5F8")
        pdf.fill_rounded_rectangle [ i * w + 2, y ], w - 4, 40, 4
        pdf.fill_color(last ? "FFFFFF" : MUTED)
        pdf.text_box label, at: [ i * w + 8, y - 6 ], width: w - 16, height: 10, size: 7, overflow: :shrink_to_fit, single_line: true
        pdf.fill_color(last ? "FFFFFF" : NAVY)
        pdf.text_box money(v), at: [ i * w + 8, y - 19 ], width: w - 16, size: figure, style: :bold, overflow: :shrink_to_fit
      end
      pdf.fill_color "000000"
      pdf.move_cursor_to y - 52

      # Entries
      rows = [ [ "Date", "Details", "Charges", "Credits", "Balance" ] ]
      rows << [ date(b[:from]), "Balance brought forward", "", "", money(b[:brought_forward_minor]) ]
      b[:entries].each do |e|
        debit = e[:amount_minor].positive? ? money(e[:amount_minor]) : ""
        credit = e[:amount_minor].negative? ? money(-e[:amount_minor]) : ""
        rows << [ date(e[:date]), details(e), debit, credit, money(e[:balance_minor]) ]
      end
      rows << [ "", "No purchases or payments in this period", "", "", "" ] if b[:entries].empty?
      rows << [ "", "Closing balance", "", "", money(b[:closing_balance_minor]) ]
      pdf.table(rows, header: true, width: pdf.bounds.width, column_widths: { 0 => 62, 2 => 72, 3 => 72, 4 => 78 },
                      cell_style: { size: 8, padding: [ 5, 5 ], border_width: 0.5, border_color: LINE, inline_format: false }) do |tbl|
        tbl.row(0).font_style = :bold
        tbl.row(0).background_color = "EEF1F5"
        tbl.row(0).text_color = NAVY
        tbl.columns(2..4).align = :right
        tbl.row(1).text_color = MUTED
        tbl.row(-1).font_style = :bold
      end
      pdf.move_down 14

      msg = self.class.pay_message(b)
      pdf.fill_color NAVY
      pdf.text msg, size: 10, style: :bold
      pdf.fill_color MUTED
      pdf.text biz[:footer].to_s, size: 8 if biz[:footer].present?
      pdf.text "If anything on this bill looks wrong, tell us within 7 days and we will check it against your orders.", size: 7
      pdf.fill_color "000000"
    end

    def details(e)
      case e[:kind]
      when "charge" then self.class.charge_details(e)
      when "payment" then [ "Payment", e[:method_name], e[:reference].presence ].compact.join(", ")
      when "refund" then [ "Refund #{e[:order_label]}", e[:reason].presence ].compact.join(": ")
      when "reversal" then [ "Reversal of #{e[:reverses_label]}", e[:reason].presence ].compact.join(": ")
      else [ self.class.kind_label(e), e[:reason].presence ].compact.join(": ")
      end
    end

    # Text cut to `lines` lines at this size and width, ending in "..." when it was longer.
    def clip(pdf, text, width, size, lines)
      return text if text.blank? || pdf.height_of(text, size: size, width: width) <= lines * pdf.font.height_at(size) + 0.5
      cut = text
      cut = cut[0...-1] while cut.length > 1 && pdf.height_of("#{cut}...", size: size, width: width) > lines * pdf.font.height_at(size) + 0.5
      "#{cut.rstrip}..."
    end

    def kv(pdf, pairs)
      pairs.each do |k, v|
        pdf.fill_color MUTED
        pdf.text_box k, at: [ 0, pdf.cursor ], width: 80, size: 8
        pdf.fill_color "000000"
        pdf.text_box v.to_s, at: [ 82, pdf.cursor ], width: pdf.bounds.width - 82, size: 9, style: k == "Customer" ? :bold : :normal
        pdf.move_down 14
      end
    end
  end
end
