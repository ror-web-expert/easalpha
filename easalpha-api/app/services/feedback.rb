# ARFAPOS Customer Feedback (24 Dec 2026). Kept as reviews with source "qr" until a feedback table exists; the kind,
# who wrote and the table are folded into the comment and read back out here.
module Feedback
  module_function

  KINDS = %w[complaint suggestion compliment].freeze
  DEFAULTS = { "feedback_mode" => "off", "feedback_google_review_url" => nil }.freeze

  def settings(business)
    { "mode" => business.settings.fetch("feedback_mode", "off"), "google_review_url" => business.settings["feedback_google_review_url"] }
  end

  # "[Complaint] message\n— Name, 0300..., Table 4"
  def compose(params)
    kind = KINDS.include?(params[:kind].to_s) ? params[:kind].to_s.capitalize : "Suggestion"
    who = [ params[:name].to_s.strip.presence, params[:phone].to_s.strip.presence, params[:table].to_s.strip.presence&.then { |t| "Table #{t}" } ].compact.join(", ")
    body = params[:message].to_s.strip[0, 1000]
    who.present? ? "[#{kind}] #{body}\n— #{who}" : "[#{kind}] #{body}"
  end

  def row(r)
    kind, rest = parse(r.comment.to_s)
    message, who = rest.split("\n— ", 2)
    { id: r.id, kind: kind, message: message, who: who, rating: r.rating, customer_name: r.customer&.name, status: "new", created_at: r.created_at }
  end

  def parse(comment)
    m = comment.match(/\A\[(Complaint|Suggestion|Compliment)\]\s*/)
    m ? [ m[1].downcase, comment[m[0].length..] ] : [ "other", comment ]
  end
end
