require "rails_helper"

# 29 Dec 2026 review of what settles an overdue bill (Customers::Overdue.unpaid).
#   ledger-screens-5, ledger-server-4: a split-bill share refunded to the sharer's account was filed under the order's
#     customer, so the sharer's bill never counted as settled (and stayed held and reminded).
#   ledger-screens-4, ledger-server-5: an entry made by mistake after the bill and then reversed counted as a
#     write-off, or as a credit that was never undone, and lifted the hold on a bill nobody had paid.
RSpec.describe "What settles an overdue bill", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:today) { today_for(biz) }
  let(:last_month_end) { today.prev_month.end_of_month }

  before do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Setting.write!(biz, { "khata.credit_hold_days" => 2 })
    end
  end

  def customer!(name, phone)
    api_post "/api/v1/customers", { name: name, phone: phone }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def order!(cid, quantity = 1)
    api_post "/api/v1/orders", { order_type: "takeaway", customer_id: cid, lines: [ { product_id: m[:chai].id, quantity: quantity } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  # A chai (Rs 92.80) on the account, dated into last month so that it is on last month's bill.
  def billed_sale!(cust)
    o = order!(cust[:id])
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "khata", amount_minor: o[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    within(biz) { Payment.where(order_id: o[:id]).update_all(business_day: last_month_end) }
    o
  end

  # Last month's bill run as Customers::Bills records it, due five days ago: three days past the hold of two.
  def bill_run!(rows)
    within(biz) do
      BillRun.create!(period_from: last_month_end.beginning_of_month, period_to: last_month_end, due_on: today - 5, trigger: "manual", status: "done", customers_count: rows.size, sent_count: rows.size,
                      results: rows.map { |c, due| { customer_id: c[:id], name: c[:name], khata_no: c[:khata_no], due_minor: due, status: "sent", to: [ c[:phone] ] } })
    end
  end

  # The HTTP status of a new chai put on the customer's account.
  def try_khata(cid)
    o = order!(cid)
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "khata", amount_minor: o[:total_minor] } ] }, headers: headers
    response.status
  end

  def adjust!(cust, amount, on: nil)
    api_post "/api/v1/customers/#{cust[:id]}/adjustments", { kind: "adjustment", amount_minor: amount, reason: "Typed on the wrong customer", effective_on: on&.to_s }.compact, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:adjustment]
  end

  def reverse!(adj)
    api_post "/api/v1/customer_adjustments/#{adj[:id]}/reverse", { reason: "Wrong customer" }, headers: headers
    expect(response).to have_http_status(:created), response.body
  end

  def unpaid(*people) = within(biz) { Customers::Overdue.unpaid(people.map { |c| c[:id] }, after: last_month_end) }.values
  def balance(cust) = within(biz) { Customer.find(cust[:id]).balance_minor }

  describe "a split-bill share refunded to the sharer's account" do
    it "settles the sharer's bill, not the host's" do
      host = customer!("Host Ali", "03001000001")
      bilal = customer!("Bilal Ahmed", "03001000002")
      own = billed_sale!(host) # the host owes a bill of his own
      o = order!(host[:id], 2)
      share = o[:total_minor] / 2
      api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: share, tendered_minor: share }, { method_code: "khata", amount_minor: share, customer_id: bilal[:id] } ] }, headers: headers
      expect(response).to have_http_status(:created), response.body
      within(biz) { Payment.where(order_id: o[:id]).update_all(business_day: last_month_end) }
      bill_run!([ [ host, own[:total_minor] ], [ bilal, share ] ])
      expect(unpaid(host, bilal)).to eq([ own[:total_minor], share ])
      expect(try_khata(bilal[:id])).to eq(409)

      api_post "/api/v1/orders/#{o[:id]}/refunds", { amount_minor: share, method_code: "khata", reason: "Cold chai", customer_id: bilal[:id] }, headers: headers
      expect(response).to have_http_status(:created), response.body
      expect(json[:refund][:customer_id]).to eq(bilal[:id])
      expect(balance(bilal)).to eq(0)

      # Asked for one person (as the hold and the reminder ask) and for both at once: the refund is Bilal's alone.
      expect(unpaid(bilal)).to eq([ 0 ])
      expect(unpaid(host)).to eq([ own[:total_minor] ])
      expect(unpaid(host, bilal)).to eq([ own[:total_minor], 0 ])
      expect(try_khata(bilal[:id])).to eq(201) # he owes Rs 92.80 again, all of it bought today
      expect(try_khata(bilal[:id])).to eq(201) # and last month's bill, refunded in full, holds him no more
      expect(within(biz) { Customers::Overdue.position(Customer.find(bilal[:id]), today: today) }).to be_nil
      expect(try_khata(host[:id])).to eq(409)  # the host's own bill is still unpaid
    end
  end

  describe "an entry made by mistake after the bill, and reversed" do
    it "does not settle the bill: a credit typed on the wrong account and taken back" do
      ali = customer!("Ali Raza", "03001000001")
      o = billed_sale!(ali)
      bill_run!([ [ ali, o[:total_minor] ] ])
      expect(try_khata(ali[:id])).to eq(409)

      reverse!(adjust!(ali, -o[:total_minor]))
      expect(balance(ali)).to eq(o[:total_minor])
      expect(unpaid(ali)).to eq([ o[:total_minor] ])
      expect(try_khata(ali[:id])).to eq(409)

      adjust!(ali, -o[:total_minor]) # a write-off that stands does settle it
      expect(unpaid(ali)).to eq([ 0 ])
      expect(try_khata(ali[:id])).to eq(201)
    end

    it "does not settle the bill: a debit typed on the wrong account and taken back" do
      sana = customer!("Sana Khan", "03001000003")
      o = billed_sale!(sana)
      bill_run!([ [ sana, o[:total_minor] ] ])
      expect(try_khata(sana[:id])).to eq(409)

      reverse!(adjust!(sana, 500_000))
      expect(balance(sana)).to eq(o[:total_minor])
      expect(unpaid(sana)).to eq([ o[:total_minor] ])
      expect(try_khata(sana[:id])).to eq(409)
    end

    # The reminder job runs as the easalpha_app role, which Row-Level Security binds, inside the business.
    it "is judged the same way by the job worker's view of the database" do
      ali = customer!("Ali Raza", "03001000001")
      o = billed_sale!(ali)
      bill_run!([ [ ali, o[:total_minor] ] ])
      reverse!(adjust!(ali, -o[:total_minor]))
      reverse!(adjust!(ali, 500_000))
      business = biz
      figure = as_app_role { Tenancy::Context.with(business) { Customers::Overdue.unpaid([ ali[:id] ], after: last_month_end) } }
      expect(figure).to eq(ali[:id] => o[:total_minor])
    end

    it "still takes off the bill a wrong debit that was on it, once that debit is reversed" do
      dua = customer!("Dua Malik", "03001000004")
      o = billed_sale!(dua)
      wrong = adjust!(dua, 50_000, on: last_month_end) # on last month's bill by mistake
      bill_run!([ [ dua, o[:total_minor] + 50_000 ] ])
      expect(unpaid(dua)).to eq([ o[:total_minor] + 50_000 ])

      reverse!(wrong)
      expect(unpaid(dua)).to eq([ o[:total_minor] ])
      api_post "/api/v1/customers/#{dua[:id]}/payments", { amount_minor: o[:total_minor], method_code: "cash" }, headers: headers
      expect(response).to have_http_status(:created), response.body
      expect(unpaid(dua)).to eq([ 0 ])
    end
  end
end
