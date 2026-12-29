class TaxRate < ApplicationRecord
  include Tenanted
  AUTHORITIES = %w[none fbr pra srb kpra bra vat].freeze
  belongs_to :payment_account, optional: true # SPEC: a tax rate per finance account (16% cash, a reduced card rate)
  validates :name, presence: true
  validates :rate, numericality: { greater_than_or_equal_to: 0, less_than: 100 }
  validates :authority, inclusion: { in: AUTHORITIES }
  # No authority is the word "none". The tax rate form sent its None as a blank and was refused with "Authority is not
  # included in the list" (29 Dec 2026 review); the form now sends "none", and a blank from a page loaded before that
  # means the same.
  before_validation { self.authority = "none" if authority.blank? }
  scope :active, -> { where(active: true) }

  # Settings, Charges & Tax, Tax: the owner can stop charging tax without deleting the rates.
  def self.enabled?(business) = business.setting("tax.enabled") != false

  # The rate a line is sold at: none while tax is switched off; the item's own rate while it is active (a rate marked
  # inactive is no longer charged, as the till already did); otherwise the default rate.
  def self.for_sale(own, business)
    return nil unless enabled?(business)
    (own if own&.active) || active.find_by(is_default: true)
  end

  # The rate that stops being the default is stamped as changed: the change feed picks rows by updated_at, and without
  # the stamp it sent a till the new default alone, so the till kept two and went on charging the old one (29 Dec 2026
  # check, sync-offline-till-5). Only a rate that was the default is touched, so saving the default again sends no other.
  after_save { TaxRate.where.not(id: id).where(is_default: true).update_all(is_default: false, updated_at: Time.current) if is_default }

  # Tax on a price in minor units. Inclusive prices already contain the tax.
  def tax_on(amount_minor)
    r = rate.to_d / 100
    inclusive ? (amount_minor - (amount_minor / (1 + r))).round : (amount_minor * r).round
  end
end
