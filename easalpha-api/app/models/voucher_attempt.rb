# A voucher code the till tried and the API refused (unknown, used, expired, exhausted, wrong customer): kept so the
# Voucher Performance report can show redeemed against failed attempts and why they failed.
class VoucherAttempt < ApplicationRecord
  include Tenanted
end
