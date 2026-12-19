CREATE OR REPLACE FUNCTION rush.validate_member_tool_content (
  k       text,
  payload jsonb
)
  RETURNS void
  LANGUAGE plpgsql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
declare spec jsonb := '{"pipeline": [{"key": "title", "label": "Company or organization", "required": true}, {"key": "track", "label": "Opportunity type", "options": ["Client", "Sponsor"], "required": true}, {"key": "stage", "label": "Stage", "options": ["Research", "Qualified", "Conversation", "Proposal", "Agreed", "Dormant", "Closed"], "required": true}, {"key": "problem", "label": "Business problem or support ask", "type": "textarea", "required": true}, {"key": "source", "label": "Source link", "type": "url", "required": true}, {"key": "introduction", "label": "Contact or warm introduction route", "hint": "Record a route, not an assumed introduction or permission to send."}, {"key": "qualification", "label": "Qualification or stage evidence", "type": "textarea", "hint": "Required beyond Research. For Agreed, link the written agreement here."}, {"key": "lastConversation", "label": "Last meaningful conversation", "type": "date"}, {"key": "nextAction", "label": "Next action", "required": true}, {"key": "nextDate", "label": "Next-action date", "type": "date", "hint": "Leave blank unless agreed."}], "evidence": [{"key": "title", "label": "Project title", "required": true}, {"key": "problem", "label": "Problem and context", "type": "textarea", "required": true}, {"key": "approach", "label": "Approach and your contribution", "type": "textarea", "required": true}, {"key": "source", "label": "Original deliverable link", "type": "url", "required": true}, {"key": "result", "label": "Result or deliverable produced", "type": "textarea", "required": true, "hint": "Distinguish measured results, client reports and estimates. Unknown impact is acceptable."}, {"key": "measurement", "label": "Measurement method, baseline and limitations", "type": "textarea", "required": true}, {"key": "feedback", "label": "Client feedback source", "type": "url"}, {"key": "permission", "label": "Permission source", "type": "url", "hint": "Optional. Submission does not authorize sharing."}, {"key": "allowedUse", "label": "Requested or documented sharing scope", "type": "textarea", "hint": "Specify audience, channels, names, logos, quotes and restrictions."}], "lab": [{"key": "title", "label": "Demo title", "required": true}, {"key": "problem", "label": "User, decision and scope", "type": "textarea", "required": true}, {"key": "source", "label": "Demo or recorded fallback link", "type": "url", "required": true}, {"key": "setup", "label": "Reproduction steps and tool/model version", "type": "textarea", "required": true}, {"key": "evaluation", "label": "Evaluation report link", "type": "url", "required": true, "hint": "Question-by-question baseline, AI output, citation, expected result and observed error."}, {"key": "baseline", "label": "Manual baseline and observed comparison", "type": "textarea", "required": true}, {"key": "effort", "label": "Setup, verification effort and cost assumptions", "type": "textarea", "required": true}, {"key": "limits", "label": "Failures, risks and maintenance handoff", "type": "textarea", "required": true}, {"key": "recommendation", "label": "Recommendation", "options": ["Adopt", "Revise", "Do not adopt"], "required": true}]}'::jsonb; f jsonb; v text; key_name text;
begin
 if jsonb_typeof(payload) is distinct from 'object' or not spec ? k then raise exception 'Invalid form' using errcode='22023'; end if;
 for key_name in select jsonb_object_keys(payload) loop
  if not exists(select 1 from jsonb_array_elements(spec->k) field where field->>'key'=key_name) then raise exception 'Unknown field' using errcode='22023'; end if;
 end loop;
 for f in select * from jsonb_array_elements(spec->k) loop
  key_name:=f->>'key'; v:=coalesce(payload->>key_name,'');
  if (payload ? key_name and jsonb_typeof(payload->key_name)<>'string') or v<>trim(v)
   or (coalesce((f->>'required')::boolean,false) and v='')
   or length(v)>(case when f->>'type'='textarea' then 4000 else 1000 end)
   or (v<>'' and f ? 'options' and not (f->'options') ? v)
   or (v<>'' and f->>'type'='url' and (v !~ '^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?([/?#][^[:space:]]*)?$' or v ~ '^https://[^/]*@'))
  then raise exception 'Check %',f->>'label' using errcode='22023'; end if;
  if v<>'' and f->>'type'='date' then
   if v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid date' using errcode='22023'; end if;
   begin perform v::date; exception when others then raise exception 'Invalid date' using errcode='22023'; end;
  end if;
 end loop;
 if k='pipeline' and payload->>'stage'<>'Research' and coalesce(payload->>'qualification','')='' then raise exception 'Add evidence for this stage' using errcode='22023'; end if;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."validate_member_tool_content"(text, jsonb) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."validate_member_tool_content"(text, jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.validate_member_tool_content(text, jsonb) FROM authenticated;
