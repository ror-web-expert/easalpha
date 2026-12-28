# Runs a block the way production runs code outside a request: as the easalpha_app role, which Row-Level Security
# binds, with no business set and without the specs' "unscoped" default. Specs otherwise run as the database owner,
# which ignores the policies, so only a block like this shows what a job worker really sees.
module RlsHelpers
  def as_app_role
    conn = ActiveRecord::Base.connection
    Tenancy::Context.default_allow_unscoped = false
    Current.reset
    EasAlpha::Rls.reset!(conn)
    conn.execute("SET ROLE easalpha_app")
    yield
  ensure
    begin
      conn.execute("RESET ROLE")
    rescue StandardError
      nil # the transaction is aborted: its rollback puts the role back
    end
    Tenancy::Context.default_allow_unscoped = nil
    Current.reset
    Current.allow_unscoped = true
  end
end

RSpec.configure { |config| config.include RlsHelpers }
