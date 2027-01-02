Owner (profiles.is_owner = Abhijeet Mohite) needs no approval. Migration "owner_no_approval" NOT applied yet
(Supabase apply_migration asked a permission question on 2027-01-02 that got no answer).

Plan (all in one migration):
1. is_owner_id(uuid) helper (sql stable security definer).
2. expense_before INSERT: owner -> status approved, reviewed_by = self. expense_notify INSERT: owner -> FYI to admins "खर्च नोंद ... (मंजुरीची गरज नाही)".
3. leave_before INSERT: owner -> alternate/pending work optional; status approved, handover accepted, final_approved_at now, approve_note 'Owner: मंजुरीची गरज नाही'.
   New AFTER INSERT trigger leave_owner_after: mark attendance paid_leave/unpaid_leave/half_day per day (skip weekly off), set paid/unpaid days.
   leave_notify INSERT: owner -> FYI to admins + note to alternate if given.
4. att_out_review_request: owner -> set out_review approved directly, no notify.
5. att_fix_decide: allow self-approve when owner; att_fix_request: owner -> call att_fix_decide(nid,true,...) and return (replace() on function source).
6. ep_change_request: owner -> call ep_change_decide(nid,true,null) and return.
7. request_weekly_off: owner -> set weekly_off directly.
8. profiles no_late_from = 2026-01-01 for owner.
App side (after DB): skip far-Out reason box + review call for owner; leave form alt/work optional for owner;
reportDue and handover pills exclude rows with final_approved_at.
