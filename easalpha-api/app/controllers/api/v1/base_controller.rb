module Api
  module V1
    class BaseController < ActionController::API
      include ActionController::HttpAuthentication::Token::ControllerMethods

      around_action :tenant_scope
      before_action :set_request_context
      before_action :read_only_default!
      around_action :pin_setting_throttle

      rescue_from Api::Errors::ApiError, with: :render_api_error
      rescue_from ActiveRecord::RecordNotFound do |_e| render_error("not_found", "Not found", 404) end
      rescue_from ActiveRecord::RecordInvalid do |e| render_error("validation_failed", e.record.errors.full_messages.to_sentence, 422, e.record.errors.to_hash) end
      rescue_from ActiveRecord::RecordNotUnique do |_e| render_error("conflict", "A record with this id already exists", 409) end
      rescue_from ActionController::ParameterMissing do |e| render_error("missing_parameter", e.message, 400) end
      rescue_from ArgumentError do |e| render_error("bad_request", e.message, 400) end
      rescue_from Membership::PinTaken do |e| render_error("pin.taken", e.message, 409) end
      rescue_from Tenanted::NoTenantError do |e| render_error("no_tenant", e.message, 500) end

      private

      # Every request runs either inside a business (after a valid token) or unscoped (public and platform endpoints).
      def tenant_scope
        Tenancy::Context.unscoped do
          @claims = decode_token
          load_principal_from_claims if @claims
          if @business
            Tenancy::Context.with(@business, branch: @branch, user: @user, membership: @membership, device: @device, app: @claims[:app]) do
              Current.ip = request.remote_ip
              Current.request_id = request.request_id
              Current.support_session = @support_session
              yield
            end
          else
            Current.ip = request.remote_ip
            yield
          end
        end
      end

      def set_request_context
        response.set_header("X-Request-Id", request.request_id)
      end

      def decode_token
        header = request.authorization.to_s
        return nil unless header.start_with?("Bearer ")
        Auth::TokenService.decode(header.delete_prefix("Bearer ").strip)
      end

      def load_principal_from_claims
        case @claims[:typ]
        when "access"
          @membership = Membership.includes(:role, :user, :business).find_by(id: @claims[:mid])
          raise Api::Errors::Unauthorized.new("session.invalid", "Session is no longer valid") unless @membership&.active?
          @user = @membership.user
          @business = @membership.business
          @membership.permission_codes = Array(@claims[:perms]).map(&:to_s) if @claims[:perms].is_a?(Array)
          raise Api::Errors::Unauthorized.new("business.deleted", "This business was deleted") if @business.status == "deleted"
          if @claims[:sup].present?
            # A support token works only while its session does: the owner ending or the hour running out stops it now.
            @support_session = SupportSession.unscoped.find_by(id: @claims[:sup], business_id: @business.id)
            raise Api::Errors::Unauthorized.new("support.ended", "This support session has ended") unless @support_session&.active?
          end
          @device = @claims[:did] && Device.find_by(id: @claims[:did])
          raise Api::Errors::Unauthorized.new("device.revoked", "This device was removed") if @claims[:did] && (@device.nil? || @device.revoked_at)
          @branch = resolve_branch
        when "device"
          @device = Device.find_by(id: @claims[:did])
          raise Api::Errors::Unauthorized.new("device.revoked", "This device was removed") unless @device&.paired?
          @business = @device.business
          @branch = @device.branch
        when "super"
          @super_admin = SuperAdmin.find_by(id: @claims[:sub])
        end
      end

      # The branch a request works at: the one it names (X-Branch-Id, the admin's branch picker), else the session's.
      # A branch the request names is refused when it is not the member's. A session's own branch that is not the
      # member's (issued before 29 Dec 2026, when every sign-in started at the main branch, or before the owner changed
      # the member's branches) moves to one that is, so the member is not locked out until they sign in again. A till
      # never moves: it sells at the branch it stands in.
      # The refusal says which branch it is about (details.branch_id: the one the request named, else the session's).
      # The admin lets go of the branch picked in the top bar only when that is the branch refused (lib/api.ts): an
      # order or a purchase order of another branch is refused with the same code and no branch_id, and that must not
      # move the member to another branch (29 Dec 2026 check).
      def resolve_branch
        named = request.headers["X-Branch-Id"].presence
        wanted = named || @claims[:brid].presence
        branches = Branch.unscoped.where(business_id: @business.id, archived_at: nil)
        branch = wanted ? branches.find_by(id: wanted) : nil
        branch ||= @device&.branch || branches.find_by(is_main: true) || branches.first
        branch = @membership.home_branch if branch && !@membership.branch_allowed?(branch.id) && named.nil? && @device.nil?
        if branch && !@membership.branch_allowed?(branch.id)
          raise Api::Errors::Forbidden.new("branch.not_allowed", "You cannot work at this branch", details: { branch_id: named || branch.id })
        end
        branch
      end

      # --- guards -------------------------------------------------------------------------

      def authenticate!
        raise Api::Errors::Unauthorized unless @membership&.active?
      end

      def authenticate_device!
        raise Api::Errors::Unauthorized.new("device.required", "A paired device is required") unless @device&.paired?
      end

      def authenticate_super!
        raise Api::Errors::Unauthorized.new("super.required", "Super admin login required") unless @super_admin
      end

      def require_permission!(*codes)
        authenticate!
        return if codes.any? { |c| @membership.can?(c, surface: current_surface) }
        raise Api::Errors::Forbidden.new("permission.denied", "Missing permission: #{codes.join(' or ')}")
      end

      # SPEC surface: the desktop POS is "software", a device paired as a tablet is "app"; the admin panel ignores it.
      def current_surface
        return nil unless @claims && @claims[:app].to_s == "pos"
        @device&.kind == "tablet" ? "app" : "software"
      end

      # Customer accounts and payroll are modules the owner switches on (BusinessModules).
      def require_module!(name) = BusinessModules.require!(current_business, name)

      # Pay (salaries, wage rates and salary components) is for payroll.manage or the SPEC code PAYROLL, which implies
      # it; staff.manage alone keeps the HR side of an employee (leftovers of 7 Nov 2026, L2).
      def payroll_access? = !!(current_membership&.can?("payroll.manage") || current_membership&.can?("PAYROLL"))

      def require_app!(app)
        raise Api::Errors::Forbidden.new("app.denied", "You don't have access to this app") unless @membership&.can?("app.#{app}")
      end

      def read_only_guard!
        raise Api::Errors::ReadOnly if @business&.read_only? && !request.get?
      end

      # A read-only business (its subscription lapsed) can look but not sell or change anything. 29 Dec 2026 review:
      # the guard was a line each controller had to remember, and about a dozen that write never had it (payment
      # methods, customer groups, stations, delivery zones, stock sections, units, overheads, commission rules, report
      # schedules, packaging rules, checklists, inventory settings, the kitchen's start and bump), so a lapsed business
      # kept changing its set-up. Every write is now refused unless it is named here. What stays open: signing in and
      # out, the person's own login, paying and choosing a plan, answering EasAlpha support, push and alerts, taking a
      # person's or a device's access away, a copy of a receipt or ticket that exists, a sale already made going to
      # the tax authority, and the POSTs that only read. A controller's own read_only_guard! line still runs.
      READ_ONLY_OPEN = {
        "auth" => :all, "me" => :all, "invitations" => :all, "billing" => :all, "push" => :all, "support_sessions" => :all,
        "notifications" => %w[read], "notification_feed" => %w[destroy clear_all],
        "devices" => %w[pair pin_login heartbeat destroy], "staff" => %w[deactivate revoke_session cancel_invitation],
        "whatsapp" => %w[logout_connection], "receipts" => %w[reprint printed], "kitchen" => %w[ticket_printed],
        "tax_invoices" => %w[retry], "sync" => %w[resolve check], "customer_accounts" => %w[preview_charge],
        "inventory_reports" => %w[ai_stock_forecast]
      }.freeze

      def read_only_default!
        return if request.get? || request.head?
        open = READ_ONLY_OPEN[controller_path.delete_prefix("api/v1/")]
        read_only_guard! unless open == :all || open&.include?(action_name)
      end

      # EasAlpha support may look and fix, never change how anyone signs in: no profile, staff, role, PIN, device or
      # billing change, so nothing it does outlives the approved hour (QA of 6 Nov 2026, P3: a support login moved the
      # owner's phone to its own and kept owner access by OTP).
      def refuse_support!
        raise Api::Errors::Forbidden.new("support.denied", "EasAlpha support cannot change sign-in details, staff access, devices or billing. Ask the owner.") if support_session?
      end

      # What the admin's support banner shows: who, why, and until when (GET /me and the support token's answer).
      def support_info(session)
        admin = SuperAdmin.find_by(id: session.super_admin_id)
        { session_id: session.id, reason: session.reason, expires_at: session.expires_at, by: admin && { name: admin.name, email: admin.email } }
      end

      def current_membership = @membership
      # An EasAlpha support login into this business (POST /super/support_sessions/:id/token), not the owner themself.
      def support_session? = @claims.is_a?(Hash) && @claims[:sup].present?
      def current_user = @user
      def current_business = @business
      def current_branch = @branch
      def current_device = @device
      # The shift whose drawer cash moved at this till lands in (Shift.for_till): the one open on the till, so a manager
      # or a second cashier signed in there moves that drawer's money, not their own shift's (QA T4, B1).
      def current_shift = @membership && Shift.for_till(device: @device, membership: @membership, branch: @branch)

      # SPEC business day: "today" is the branch's business day (06:01 to 02:01 by default), never the UTC calendar date.
      def today = current_branch ? current_branch.business_day_for(Time.current) : Date.current
      alias business_today today # for controllers whose own action is named today

      # from..to from the query, defaulting to the current month (shared by the money and report controllers). The
      # alias, not today: in a controller whose action is named today (canteen) that ran the action and answered 500.
      def range
        from = params[:from].present? ? Date.parse(params[:from]) : business_today.beginning_of_month
        to = params[:to].present? ? Date.parse(params[:to]) : business_today
        from..to
      rescue Date::Error
        raise Api::Errors::BadRequest.new("report.range", "Dates must be YYYY-MM-DD")
      end

      def day_lock_guard!(day)
        raise Api::Errors::Conflict.new("day.locked", "#{day} is locked. A manager must reopen it first.") if day && DayClose.locked?(current_branch.id, day)
      end

      # Nobody hands out a permission they do not hold themselves; the owner holds them all. A restriction
      # (REQUIRE_PIN_FOR_ORDER_UPDATE) adds a step instead of opening anything, so it is not counted: a manager may put
      # it on a cashier, and may give a role that carries it.
      def guard_escalation!(codes)
        return if current_membership.role.owner?
        extra = Permission.expand(codes.map(&:to_s)) - current_membership.permission_codes - Permission.restriction_codes
        raise Api::Errors::Forbidden.new("permission.escalation", "You cannot grant permissions you do not hold: #{extra.first(5).join(', ')}") if extra.any?
      end

      # A member who holds more than you is not yours to change: their role, access, branches, PIN, sessions, or whether
      # they are active (29 Dec 2026 review: a Manager set the owner's PIN and signed in as the owner on a till). An
      # owner changes anyone; everyone keeps their own PIN and details. Restrictions are not access.
      def guard_member!(m)
        return if current_membership.role.owner? || m.id == current_membership.id
        raise Api::Errors::Forbidden.new("staff.higher_access", "Only an owner can change an owner. Ask an owner to make this change.") if m.owner?
        extra = m.permission_codes - current_membership.permission_codes - Permission.restriction_codes
        return if extra.empty?
        raise Api::Errors::Forbidden.new("staff.higher_access", "#{m.user.name} holds access you do not hold (#{extra.first(5).join(', ')}). Ask an owner to make this change.")
      end

      # 29 Dec 2026 check: "this PIN is already in use" is an answer about somebody else's PIN. A Manager sent POST
      # /staff with one PIN after another and no name, so nothing was saved, and read which PINs were in use: all
      # 10,000 in about 17 minutes, the owner's among them, and then signed in as the owner on a till. No wrong PIN was
      # counted anywhere, and the guard on setting the owner's PIN was never asked. A PIN that is free tells as much as
      # one that is taken (a small business has a handful of PINs, so counting only the taken ones would stop nobody),
      # so every PIN a member tries to set is counted against that member (Auth::PinThrottle, "Setting a PIN"), and a
      # taken one is a strike like a wrong PIN at a till. An owner is not counted: he may set anyone's PIN as it is.
      # The actions that take a new PIN are named here; a taken PIN is a strike wherever it is answered.
      PIN_SETTING = { "staff" => %w[create set_pin], "riders" => %w[create] }.freeze

      def pin_setting_throttle
        scope = "pinset:#{@membership.id}" if @membership && !@membership.role.owner?
        if scope && params[:pin].present? && PIN_SETTING[controller_path.delete_prefix("api/v1/")]&.include?(action_name)
          raise Api::Errors::ApiError.new("pin.set_locked", "Too many PINs tried. Wait 15 minutes, or ask an owner to set this PIN.", status: 429) if Auth::PinThrottle.locked?(scope)
          audit!("pin_set_refused", after: { reason: "too_many_tries", at: "#{controller_name}##{action_name}" }) if Auth::PinThrottle.set_tried!(scope)
        end
        yield
      rescue Membership::PinTaken
        if scope
          Auth::PinThrottle.failed!(scope)
          audit!("pin_set_refused", after: { reason: "in_use", at: "#{controller_name}##{action_name}", locked: Auth::PinThrottle.locked?(scope) })
        end
        raise
      end

      # Manager approval by PIN for a sensitive action. Returns the approving membership. A permission the till's
      # dialog did not show the manager (not in approval_codes) is not approved by that PIN: the answer names it, and
      # the dialog asks again with it listed.
      def require_approval!(permission, pin: params[:approver_pin])
        return current_membership if current_membership.can?(permission)
        codes = approval_codes
        approver = Auth::PinApproval.find_approver(pin: pin, permission: permission, exclude_membership: current_membership) if codes.nil? || codes.include?(permission)
        raise Api::Errors.approval_required([ permission ]) unless approver
        log_legacy_approval("approves #{permission}") if codes.nil?
        approver
      end

      # The permission codes the manager approved in the till's PIN dialog (approval_codes), unknown codes dropped; nil
      # when the request sent none (a till from before 6 Nov 2026, R6).
      def approval_codes
        return nil unless params.key?(:approval_codes)
        Array(params[:approval_codes]).map(&:to_s) & Permission.codes
      end

      # Tills that send a PIN without approval_codes keep working for one release; this line shows when none are left.
      def log_legacy_approval(what)
        return if @legacy_approval_logged
        @legacy_approval_logged = true
        Rails.logger.warn("[approval.legacy] #{controller_path}##{action_name}: approver_pin without approval_codes #{what} (business #{current_business&.id}, device #{current_device&.id || '-'})")
      end

      # --- responses ----------------------------------------------------------------------

      # Messages come back in Urdu when the client sends Accept-Language: ur (or X-Locale: ur); unknown codes keep the English text.
      def render_error(code, message, status, details = nil)
        render json: { error: { code: code, message: localized_message(code, message), details: details }.compact }, status: status
      end

      def localized_message(code, message)
        return message if request_locale == :en
        I18n.t("errors", locale: request_locale, default: {}).fetch(code.to_s.to_sym, message)
      end

      def request_locale
        @request_locale ||= begin
          raw = request.headers["X-Locale"].presence || request.headers["Accept-Language"].to_s.split(",").first.to_s
          raw.to_s.downcase.start_with?("ur") ? :ur : :en
        end
      end

      def render_api_error(e) = render_error(e.code, e.message, e.status, e.details)

      def render_page(rows, next_cursor, &serializer)
        render json: { data: rows.map(&serializer), next_cursor: next_cursor }
      end

      def paginate(scope)
        Paginator.call(scope, cursor: params[:cursor], limit: params[:limit])
      end

      def audit!(action, record: nil, before: nil, after: nil, approved_by: nil, table_name: nil, record_id: nil)
        AuditLog.record(action: action, record: record, before: before, after: after, approved_by: approved_by, table_name: table_name, record_id: record_id)
      end
    end
  end
end
