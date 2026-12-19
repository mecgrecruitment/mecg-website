CREATE OR REPLACE FUNCTION rush.seed_cycle_questions (
  target_cycle_id text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  insert into rush.application_questions
    (cycle_id, key, prompt, input_type, required, sort_order, word_limit)
  values
    (
      target_cycle_id,
      'why_mecg',
      'MECG emphasizes professional development, education, project experience and community experiences. Why do you feel you are a strong fit for this environment, and what motivates you to join?',
      'long_text', true, 0, 300
    ),
    (
      target_cycle_id,
      'community_improvement',
      'Identify a problem or opportunity for improvement in your local community. How would you approach addressing it, and what specific changes would you recommend?',
      'long_text', true, 1, 250
    ),
    (
      target_cycle_id,
      'unrelated_expertise',
      'If you could instantly become an expert in something completely unrelated to your major, what would you choose and why?',
      'long_text', true, 2, 50
    )
  on conflict (cycle_id, key) do update set
    prompt = excluded.prompt,
    input_type = excluded.input_type,
    required = excluded.required,
    sort_order = excluded.sort_order,
    word_limit = excluded.word_limit;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."seed_cycle_questions"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."seed_cycle_questions"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.seed_cycle_questions(text) FROM authenticated;
