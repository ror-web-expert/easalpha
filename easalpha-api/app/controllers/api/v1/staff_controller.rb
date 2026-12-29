module Api
  module V1
    class StaffController < BaseController
      # A role that adds riders (RIDER_CREATE) without managing staff sees, resends and cancels the rider invitations
      # its adds become, and no other (L2 of 7 Nov 2026 left it with a toast and nothing on the Riders page).
      INVITATION_ACTIONS = %i[invitations resend_invitation cancel_invitation].freeze

      before_action :authenticate!
      before_action -> { require_permission!("staff.manage") }, except: [ :index, :show, :permissions, :sessions, *INVITATION_ACTIONS ]
      before_action -> { require_permission!("staff.manage", "RIDER_CREATE") }, only: INVITATION_ACTIONS
      before_action :refuse_support!, except: [ :index, :show, :permissions, :sessions ]

      def index
        scope = Membership.includes(:user, :role).order(:created_at)
        scope = scope.where(status: params[:status]) if params[:status].present?
        scope = scope.of_type(params[:staff_type]) if params[:staff_type].present?
        scope = scope.where(cashier_role: params[:cashier_role]) if params[:cashier_role].present?
        render json: { data: scope.map { |m| member_json(m) } }
      end

      def show
        render json: member_json(Membership.includes(:user, :role).find(params[:id]))
      end

      # POST /staff  name, phone|email, role_id, branch_ids|all_branches, pin, [password]
      # A phone or email that already has an EasAlpha account links that account as it is: its holder's name and
      # password stay, and a password sent here is not used. Only a brand-new login gets the name and password the
      # owner typed. The answer says linked_existing_user so the screen can tell the owner (review of 6 Nov 2026, R8).
      # An account is linked only by a phone or email it proved, or when that is its only way in; any other match waits
      # as an invitation the person accepts by proving the phone or email: 202 { invited: true, invitation } (QA of 6 Nov
      # 2026, P1: a stranger who had signed up with a cashier's phone was linked in her place).
      def create
        read_only_guard!
        role = Role.active.find(params.require(:role_id))
        raise Api::Errors::Forbidden.new("staff.owner_role", "Use the owner transfer to add another owner") if role.owner?
        guard_escalation!(role.permission_codes) # a copy of the Owner role passed the line above (29 Dec 2026 review)
        limit = current_business.plan_limit("staff")
        raise Api::Errors::Forbidden.new("plan.limit", "Your plan allows #{limit} staff. Upgrade to add more.") if limit && Membership.active.count >= limit
        raise Membership::PinTaken if params[:pin].present? && Membership.new(business: current_business).pin_taken?(params[:pin].to_s)
        phone = User.normalize_phone(params[:phone])
        email = params[:email].to_s.strip.downcase.presence
        holder = Staff::Linking.any_holder(phone: phone, email: email)
        raise Api::Errors::Conflict.new("staff.exists", "This person is already a member") if holder && Membership.exists?(user_id: holder.id)
        staff_type = params[:staff_type].presence || Membership.staff_type_for(role)
        cashier_role = params[:cashier_role].presence || Membership.cashier_role_for(role)
        all_branches = params[:all_branches].nil? ? params[:branch_ids].blank? : ActiveModel::Type::Boolean.new.cast(params[:all_branches])
        branch_ids = open_branch_ids(params[:branch_ids])
        no_branch! if !all_branches && branch_ids.empty?
        guard_branches!(all_branches, branch_ids)
        link = Staff::Linking.resolve(phone: phone, email: email)
        if link.invite
          inv = StaffInvitation.invite!(role: role, name: params.require(:name), phone: phone, email: email, staff_type: staff_type, cashier_role: cashier_role,
                                        all_branches: all_branches, branch_ids: branch_ids, pin: params[:pin])
          return render json: { invited: true, invitation: Serializers.staff_invitation(inv) }, status: :accepted
        end
        existing = link.user
        m = Membership.transaction do
          user = existing || User.create!(name: params.require(:name), phone: phone, email: email, password: params[:password].presence)
          created = Membership.create!(user: user, role: role, status: "active", all_branches: all_branches,
                                       branch_ids: branch_ids, invited_via: phone ? "whatsapp" : "email", staff_type: staff_type, cashier_role: cashier_role)
          created.set_pin!(params[:pin]) if params[:pin].present?
          Riders::Profile.ensure_for!(created) # on the Rider role: the rider app needs the profile POST /riders makes
          created
        end
        user = m.user
        Whatsapp::Sender.deliver(phone: phone, template: "staff_invite", variables: { business: current_business.name, role: role.name }) if phone
        audit!("create", record: m, after: { user_id: user.id, role: role.name, linked_existing_user: existing.present? })
        SetupChecklistItem.complete!("staff")
        render json: Serializers.membership(m).merge(linked_existing_user: existing.present?), status: :created
      end

      def update
        read_only_guard!
        m = Membership.includes(:user, :role).find(params[:id])
        guard_member!(m)
        before = Serializers.membership(m, include_user: false)
        rename = params[:name].present? && params[:name] != m.user.name
        raise Api::Errors::Forbidden.new("staff.linked_user", "#{m.user.name} signs in with their own EasAlpha account; only they can change its name") if rename && !own_login?(m)
        if params[:role_id].present?
          role = Role.active.find(params[:role_id])
          raise Api::Errors::Forbidden.new("staff.last_owner", "The last owner cannot lose the owner role") if m.owner? && !role.owner? && Membership.active.joins(:role).where(roles: { system_key: "owner" }).count <= 1
          guard_role!(role) if role.id != m.role_id # the Edit dialog sends the role with every save; only a new one is given
          m.role = role
        end
        was_all = m.all_branches
        was_ids = m.branch_ids.dup
        m.all_branches = ActiveModel::Type::Boolean.new.cast(params[:all_branches]) unless params[:all_branches].nil?
        m.branch_ids = open_branch_ids(params[:branch_ids]) if params.key?(:branch_ids)
        # Only when this save changes the branches: a member already left with none still takes other edits.
        if m.all_branches_changed? || m.branch_ids_changed?
          no_branch! if !m.all_branches && m.branch_ids.empty?
          guard_branches!(m.all_branches, m.branch_ids, was_all: was_all, was_ids: was_ids)
        end
        m.staff_type = params[:staff_type] if params[:staff_type].present?
        m.cashier_role = params[:cashier_role] if params.key?(:cashier_role)
        role_changed = m.role_id_changed?
        Membership.transaction do
          m.save!
          Riders::Profile.ensure_for!(m) if role_changed # moved onto the Rider role: their rider profile
        end
        m.user.update!(name: params[:name]) if rename
        audit!("permission_change", record: m, before: before, after: Serializers.membership(m, include_user: false))
        render json: Serializers.membership(m)
      end

      def set_pin
        read_only_guard!
        m = Membership.find(params[:id])
        guard_member!(m) # a PIN signs in as its holder on any till, and approves as them
        m.set_pin!(params.require(:pin))
        audit!("update", record: m, after: { pin: "changed" })
        render json: Serializers.membership(m)
      end

      def deactivate
        m = Membership.includes(:role).find(params[:id])
        guard_member!(m)
        raise Api::Errors::Forbidden.new("staff.last_owner", "The last owner cannot be deactivated") if m.owner? && Membership.active.joins(:role).where(roles: { system_key: "owner" }).count <= 1
        raise Api::Errors::Forbidden.new("staff.self", "You cannot deactivate yourself") if m.id == current_membership.id
        m.deactivate!
        audit!("permission_change", record: m, after: { status: "deactivated" })
        render json: Serializers.membership(m)
      end

      # GET /staff/sessions  [active=true] [membership_id]  SPEC User Sessions screen
      def sessions
        raise Api::Errors::Forbidden.new("permission.denied", "Missing permission: staff.manage") unless current_membership.can?("staff.manage") || params[:membership_id] == current_membership.id
        members = Membership.includes(:user).index_by(&:id)
        scope = RefreshToken.where(membership_id: members.keys).includes(:device).order(created_at: :desc)
        scope = scope.where(membership_id: params[:membership_id]) if params[:membership_id].present?
        scope = scope.valid if ActiveModel::Type::Boolean.new.cast(params[:active])
        rows, cursor = Paginator.call(scope, cursor: params[:cursor], limit: params[:limit])
        render_page(rows, cursor) { |rt| Serializers.user_session(rt, membership: members[rt.membership_id]) }
      end

      # POST /staff/sessions/:id/revoke  signs that session out everywhere it is used
      def revoke_session
        rt = RefreshToken.where(membership_id: Membership.select(:id)).find(params[:id])
        guard_member!(Membership.includes(:user, :role).find(rt.membership_id)) # a manager signed the owner out (29 Dec 2026 check)
        rt.revoke! unless rt.revoked_at
        audit!("logout", table_name: "refresh_tokens", record_id: rt.id, after: { revoked_by: current_user.id, membership_id: rt.membership_id })
        render json: Serializers.user_session(rt)
      end

      # GET /staff/:id/permissions  the editor's data: mode, granted codes, effective codes, granted-of-total per module
      def permissions
        m = Membership.includes(:role).find(params[:id])
        raise Api::Errors::Forbidden.new("permission.denied", "Missing permission: staff.manage") unless m.id == current_membership.id || current_membership.can?("staff.manage")
        render json: permissions_payload(m)
      end

      # PUT /staff/:id/permissions  codes: [..] | preset: cashier|supervisor|manager | select_all: true | reset: true
      def set_permissions
        read_only_guard!
        m = Membership.includes(:role, :user).find(params[:id])
        guard_member!(m)
        before = permissions_payload(m)
        if ActiveModel::Type::Boolean.new.cast(params[:reset])
          guard_escalation!(m.role.permission_codes) # back to the role is giving what the role holds
          m.reset_permissions_to_role!
        else
          codes = if ActiveModel::Type::Boolean.new.cast(params[:select_all]) then Permission.spec_codes
          elsif params[:preset].present? then PermissionPreset.codes_for(params[:preset])
          else Array(params.require(:codes))
          end
          guard_escalation!(codes)
          m.set_permissions!(codes, granted_by: current_user)
        end
        after = permissions_payload(m.reload)
        audit!("permission_change", record: m, before: before.slice(:mode, :granted), after: after.slice(:mode, :granted))
        render json: after
      end

      # GET /staff/invitations  people added by a phone or email they have not proved yet, until they join
      def invitations
        render json: { data: invitation_scope.pending.order(created_at: :desc).map { |i| Serializers.staff_invitation(i) } }
      end

      # POST /staff/invitations/:id/resend  the message again, and two more weeks to accept
      def resend_invitation
        inv = invitation_scope.pending.find(params[:id])
        inv.update!(expires_at: StaffInvitation::TTL.from_now)
        inv.deliver!
        render json: Serializers.staff_invitation(inv)
      end

      def cancel_invitation
        inv = invitation_scope.where(status: "pending").find(params[:id])
        inv.update!(status: "cancelled")
        head :no_content
      end

      def reactivate
        read_only_guard!
        m = Membership.find(params[:id])
        guard_member!(m) # bringing a member back gives them their access again
        raise Api::Errors::Conflict.new("pin.taken", "#{m.user.name}'s PIN is now used by another active member. Set a new PIN for #{m.user.name} first.") if m.pin_clashes?
        m.update!(status: "active", deactivated_at: nil)
        audit!("permission_change", record: m, after: { status: "active" })
        render json: Serializers.membership(m)
      end

      private

      # 29 Dec 2026 review: staff.manage alone (the default Manager) was enough to become Owner. PATCH /staff/:id took
      # the Owner role or a copy of it, POST /staff/:id/set_pin set the owner's PIN (which then signed in as the owner
      # on a till), and PATCH /staff/<owner> with no branches locked the owner out. Two rules close it, as PUT
      # /staff/:id/permissions already had for its codes. Giving a role is giving what it holds:
      def guard_role!(role)
        raise Api::Errors::Forbidden.new("staff.owner_role", "Only an owner can make someone an owner") if role.owner? && !current_membership.role.owner?
        guard_escalation!(role.permission_codes)
      end

      # ... and a member who holds more than you is not yours to change: guard_member! in the base controller, which
      # the sign-out actions use too.

      # 29 Dec 2026 check: the two rules above compare permissions only. A Manager limited to Branch Two sent PATCH
      # /staff/<himself> { all_branches: true } and worked at every branch, or placed a cashier at branches he may not
      # work at: the branch limit that the order, purchasing and stock guards hold him to was his own to lift. Branches
      # are given like permissions, only the ones the giver works at. What the member already has stays (the Edit
      # dialog sends the branches with every save) and taking a branch away is not giving. An owner, and a member who
      # works at every branch, place anyone anywhere.
      def guard_branches!(all, ids, was_all: false, was_ids: [])
        me = current_membership
        return if me.role.owner? || me.all_branches || was_all
        raise Api::Errors::Forbidden.new("staff.branch_not_yours", "You work at some branches only, so you cannot give All branches. Choose from your own branches, or ask an owner.") if all
        extra = ids - was_ids - me.branch_ids
        return if extra.empty?
        names = Branch.where(id: extra).order(:created_at).pluck(:name).to_sentence
        raise Api::Errors::Forbidden.new("staff.branch_not_yours", "You do not work at #{names}, so you cannot place staff there. Ask an owner to make this change.")
      end

      # "All branches" off with no branch ticked made a member who could work nowhere: every request of theirs answered
      # 403 "You cannot work at this branch" (29 Dec 2026 review).
      def no_branch! = raise(Api::Errors::Unprocessable.new("staff.no_branch", "Tick at least one branch, or All branches."))

      # The branches a request names that are open branches of this business, in the order given. An id that is no
      # branch, or a branch closed since, was saved as it came: a member limited to it could work nowhere.
      def open_branch_ids(raw)
        ids = Array(raw).map { |id| id.to_s.strip.downcase }.uniq
        ids & Branch.active.where(id: ids).pluck(:id)
      end

      # Every invitation for staff.manage; for a rider adder without it, only the invitations for the Rider role.
      def invitation_scope
        scope = StaffInvitation.includes(:role)
        return scope if current_membership.can?("staff.manage")
        scope.left_joins(:role).where("staff_invitations.rider_id IS NOT NULL OR staff_invitations.staff_type = 'rider' OR roles.system_key = 'rider'")
      end

      def member_json(m)
        current_membership.can?("staff.manage") || m.id == current_membership.id ? Serializers.membership(m) : Serializers.membership_listing(m)
      end

      # A login this business made: the user was created with this membership (POST /staff for a new person) and no
      # other business has them. The owner may correct its name; an account that was linked, or that works elsewhere
      # too, keeps the name its holder gave it (R8). Under row-level security the other businesses are not visible
      # here, so the creation time is what tells a linked account apart.
      def own_login?(m)
        made_here = m.user.created_at <= m.created_at && m.user.created_at > m.created_at - 1.minute
        made_here && !Membership.unscoped.where(user_id: m.user_id).where.not(business_id: m.business_id).exists?
      end

      # apps: what the set opens, so the editor can say when a save leaves someone unable to sign in where they work
      # (QA of 6 Nov 2026, S4: "Access saved", then "You don't have access to this app").
      def permissions_payload(m)
        granted = m.granted_codes
        effective = Permission.expand(granted)
        { membership_id: m.id, mode: m.permissions_mode, owner: m.owner?, granted: granted, effective: effective,
          modules: Permission.module_counts(effective), apps: Auth::SessionIssuer::APPS.select { |a| effective.include?("app.#{a}") }, takes_effect: "next sign-in" }
      end
    end
  end
end
