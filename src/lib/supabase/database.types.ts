import type { Database as GeneratedDatabase } from "./database.generated.ts";

export { Constants } from "./database.generated.ts";
export type { CompositeTypes, Enums, Json, Tables, TablesInsert, TablesUpdate } from "./database.generated.ts";

// PostgreSQL's argument metadata carries types and defaults, rather than the
// meaning of NULL. These RPC bodies explicitly accept it for the listed arguments.
type NullableArguments = {
  cast_hash_vote: "vote_value";
  cmd_budget_submit: "p_request_id";
  cmd_hash_apply_stage: "p_application_id";
  cmd_hash_set_presenting: "p_application_id";
  cmd_hash_set_stage: "p_quorum" | "p_stage";
  cmd_offer_respond: "p_expected_response";
  cmd_submit_application: "p_expected_revision";
  member_hash_live: "target_cycle_id";
  reconcile_clerk_webhook: "identity_email" | "identity_display_name" | "existing_app_user_id";
  remove_alumni_listing: "target_id";
  save_board_decision: "target_id";
  save_officer_handoff: "target_id";
  save_placement: "target_id";
  save_retention_policy: "months";
  set_offer_deadline: "expires_at";
  set_project_lead: "target_user";
  transition_cycle: "p_override_reason";
  transition_round: "p_override_reason";
};

type WithNullableArguments<Definition, Keys> = Definition extends { Args: infer Args }
  ? Omit<Definition, "Args"> & {
      Args: { [Key in keyof Args]: Key extends Keys ? Args[Key] | null : Args[Key] };
    }
  : Definition;

// postgrest-js matches embedded functions against unqualified relation names
// in one schema. postgres-meta emits a qualified source for these embeds.
type WithLocalRelationNames<Definition> = Definition extends { SetofOptions: infer Options }
  ? Omit<Definition, "SetofOptions"> & {
      SetofOptions: {
        [Key in keyof Options]: Key extends "from"
          ? Options[Key] extends `rush.${infer Relation}` ? Relation : Options[Key]
          : Options[Key];
      };
    }
  : Definition;

type Rush = GeneratedDatabase["rush"];
type Functions = Rush["Functions"];

export type Database = Omit<GeneratedDatabase, "rush"> & {
  rush: Omit<Rush, "Functions"> & {
    Functions: {
      [Name in keyof Functions]: WithLocalRelationNames<
        Name extends keyof NullableArguments
          ? WithNullableArguments<Functions[Name], NullableArguments[Name]>
          : Functions[Name]
      >;
    };
  };
};
