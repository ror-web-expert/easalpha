class SupportSession < ApplicationRecord
  include Tenanted
  # A store a super admin opened from the owner panel, with no request to its owner (POST /super/businesses/:id/open).
  DIRECT_REASON = "Opened from the owner panel".freeze
  DIRECT_TTL = 4.hours
  scope :asked, -> { where.not("approved_by_membership_id IS NULL AND status IN ('approved', 'ended')") }
  STATUSES = %w[requested approved denied ended expired].freeze
  validates :reason, presence: true
  validates :status, inclusion: { in: STATUSES }
  def active? = status == "approved" && expires_at && expires_at > Time.current && ended_at.nil?
end
