CREATE OR REPLACE FUNCTION rush.budget_request_json (
  r rush.budget_requests
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select jsonb_build_object(
  'id',r.id,'kind',r.kind,'title',r.title,'category',r.category,'amountCents',r.amount_cents,
  'spentOn',r.spent_on::text,'receiptUrl',r.receipt_url,'notes',r.notes,'status',r.status,
  'isMine',r.requester_id is not distinct from rush.actor_id(),
  'requesterName',(select p.display_name from rush.profiles p where p.id=r.requester_id),
  'decisionNote',r.decision_note,'decidedAt',r.decided_at,
  'decidedByName',(select p.display_name from rush.profiles p where p.id=r.decided_by),
  'paidOn',r.paid_on::text,'paymentNote',r.payment_note,
  'paidRecordedByName',(select p.display_name from rush.profiles p where p.id=r.paid_recorded_by),
  'revision',r.revision,'createdAt',r.created_at,'updatedAt',r.updated_at);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."budget_request_json"(rush.budget_requests) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."budget_request_json"(rush.budget_requests) FROM PUBLIC;

REVOKE ALL ON FUNCTION "rush"."budget_request_json"(rush.budget_requests) FROM "authenticated";
