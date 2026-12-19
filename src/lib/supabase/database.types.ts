export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  rush: {
    Tables: {
      application_documents: {
        Row: {
          application_id: string | null
          created_at: string
          cycle_id: string
          declared_size: number
          deleted_at: string | null
          id: string
          kind: string
          object_path: string
          original_filename: string
          owner_user_id: string
          page_count: number | null
          ready_at: string | null
          rejection_reason: string | null
          sha256: string | null
          status: string
          superseded_at: string | null
          verified_size: number | null
        }
        Insert: {
          application_id?: string | null
          created_at?: string
          cycle_id: string
          declared_size: number
          deleted_at?: string | null
          id?: string
          kind?: string
          object_path: string
          original_filename: string
          owner_user_id: string
          page_count?: number | null
          ready_at?: string | null
          rejection_reason?: string | null
          sha256?: string | null
          status?: string
          superseded_at?: string | null
          verified_size?: number | null
        }
        Update: {
          application_id?: string | null
          created_at?: string
          cycle_id?: string
          declared_size?: number
          deleted_at?: string | null
          id?: string
          kind?: string
          object_path?: string
          original_filename?: string
          owner_user_id?: string
          page_count?: number | null
          ready_at?: string | null
          rejection_reason?: string | null
          sha256?: string | null
          status?: string
          superseded_at?: string | null
          verified_size?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "application_documents_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_documents_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_documents_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      application_portal_allowlist: {
        Row: {
          created_at: string
          email: string
          note: string | null
        }
        Insert: {
          created_at?: string
          email: string
          note?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          note?: string | null
        }
        Relationships: []
      }
      application_questions: {
        Row: {
          cycle_id: string
          id: string
          input_type: string
          key: string
          options: Json
          prompt: string
          required: boolean
          sort_order: number
          word_limit: number | null
        }
        Insert: {
          cycle_id: string
          id?: string
          input_type?: string
          key: string
          options?: Json
          prompt: string
          required?: boolean
          sort_order?: number
          word_limit?: number | null
        }
        Update: {
          cycle_id?: string
          id?: string
          input_type?: string
          key?: string
          options?: Json
          prompt?: string
          required?: boolean
          sort_order?: number
          word_limit?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "application_questions_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      application_responses: {
        Row: {
          application_id: string
          created_at: string
          id: string
          question_key: string
          question_text: string
          question_word_limit: number | null
          response_text: string
        }
        Insert: {
          application_id: string
          created_at?: string
          id?: string
          question_key: string
          question_text: string
          question_word_limit?: number | null
          response_text: string
        }
        Update: {
          application_id?: string
          created_at?: string
          id?: string
          question_key?: string
          question_text?: string
          question_word_limit?: number | null
          response_text?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_responses_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      applications: {
        Row: {
          created_at: string
          cycle_id: string
          draft_payload: Json | null
          headshot_storage_path: string | null
          id: string
          offer_expires_at: string | null
          offer_responded_at: string | null
          offer_response: string | null
          pnm_id: string
          process_survey_submitted_at: string | null
          resume_storage_path: string | null
          status: Database["rush"]["Enums"]["application_status"]
          submitted_at: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          cycle_id: string
          draft_payload?: Json | null
          headshot_storage_path?: string | null
          id?: string
          offer_expires_at?: string | null
          offer_responded_at?: string | null
          offer_response?: string | null
          pnm_id: string
          process_survey_submitted_at?: string | null
          resume_storage_path?: string | null
          status?: Database["rush"]["Enums"]["application_status"]
          submitted_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          cycle_id?: string
          draft_payload?: Json | null
          headshot_storage_path?: string | null
          id?: string
          offer_expires_at?: string | null
          offer_responded_at?: string | null
          offer_response?: string | null
          pnm_id?: string
          process_survey_submitted_at?: string | null
          resume_storage_path?: string | null
          status?: Database["rush"]["Enums"]["application_status"]
          submitted_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "applications_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_pnm_id_fkey"
            columns: ["pnm_id"]
            isOneToOne: false
            referencedRelation: "pnms"
            referencedColumns: ["id"]
          },
        ]
      }
      assessments: {
        Row: {
          application_id: string
          assignment_id: string
          confirmed_result: Json | null
          created_at: string
          cycle_id: string
          evidence: string | null
          mutation_id: string | null
          mutation_payload: Json | null
          ratings: Json
          recommendation: string | null
          reviewer_id: string
          revision: string | null
          round_id: string
          rubric_id: string
          score: number | null
          session: number | null
          source: string
          source_id: string
          status: Database["rush"]["Enums"]["evaluation_status"]
          submitted_at: string | null
          supersedes_id: string | null
          updated_at: string
          version: number | null
          voided_at: string | null
        }
        Insert: {
          application_id: string
          assignment_id: string
          confirmed_result?: Json | null
          created_at: string
          cycle_id: string
          evidence?: string | null
          mutation_id?: string | null
          mutation_payload?: Json | null
          ratings: Json
          recommendation?: string | null
          reviewer_id: string
          revision?: string | null
          round_id: string
          rubric_id: string
          score?: number | null
          session?: number | null
          source: string
          source_id: string
          status: Database["rush"]["Enums"]["evaluation_status"]
          submitted_at?: string | null
          supersedes_id?: string | null
          updated_at: string
          version?: number | null
          voided_at?: string | null
        }
        Update: {
          application_id?: string
          assignment_id?: string
          confirmed_result?: Json | null
          created_at?: string
          cycle_id?: string
          evidence?: string | null
          mutation_id?: string | null
          mutation_payload?: Json | null
          ratings?: Json
          recommendation?: string | null
          reviewer_id?: string
          revision?: string | null
          round_id?: string
          rubric_id?: string
          score?: number | null
          session?: number | null
          source?: string
          source_id?: string
          status?: Database["rush"]["Enums"]["evaluation_status"]
          submitted_at?: string | null
          supersedes_id?: string | null
          updated_at?: string
          version?: number | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assessments_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_rubric_id_fkey"
            columns: ["rubric_id"]
            isOneToOne: false
            referencedRelation: "rubrics"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_events: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          cycle_id: string | null
          id: number
          metadata: Json
          resource: string
          resource_id: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          cycle_id?: string | null
          id?: never
          metadata?: Json
          resource: string
          resource_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          cycle_id?: string | null
          id?: never
          metadata?: Json
          resource?: string
          resource_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_events_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      auth_identities: {
        Row: {
          app_user_id: string
          created_at: string
          disabled_at: string | null
          issuer: string
          subject: string
          updated_at: string
        }
        Insert: {
          app_user_id: string
          created_at?: string
          disabled_at?: string | null
          issuer: string
          subject: string
          updated_at?: string
        }
        Update: {
          app_user_id?: string
          created_at?: string
          disabled_at?: string | null
          issuer?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "auth_identities_app_user_id_fkey"
            columns: ["app_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      auth_migration_ledger: {
        Row: {
          expected_email: string
          linked_at: string | null
          prepared_at: string
          provider_subject: string | null
          source_user_id: string
          status: string
          updated_at: string
        }
        Insert: {
          expected_email: string
          linked_at?: string | null
          prepared_at?: string
          provider_subject?: string | null
          source_user_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          expected_email?: string
          linked_at?: string | null
          prepared_at?: string
          provider_subject?: string | null
          source_user_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "auth_migration_ledger_source_user_id_fkey"
            columns: ["source_user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      authz_capability: {
        Row: {
          blocked_when_cycle_closed: boolean
          capability: string
          role: Database["rush"]["Enums"]["member_role"]
        }
        Insert: {
          blocked_when_cycle_closed?: boolean
          capability: string
          role: Database["rush"]["Enums"]["member_role"]
        }
        Update: {
          blocked_when_cycle_closed?: boolean
          capability?: string
          role?: Database["rush"]["Enums"]["member_role"]
        }
        Relationships: []
      }
      clerk_webhook_events: {
        Row: {
          event_id: string
          event_type: string
          issuer: string
          occurred_at: string
          outcome: string
          processed_at: string
          subject: string
        }
        Insert: {
          event_id: string
          event_type: string
          issuer: string
          occurred_at: string
          outcome: string
          processed_at?: string
          subject: string
        }
        Update: {
          event_id?: string
          event_type?: string
          issuer?: string
          occurred_at?: string
          outcome?: string
          processed_at?: string
          subject?: string
        }
        Relationships: []
      }
      coffee_chat_requests: {
        Row: {
          availability: string | null
          created_at: string
          cycle_id: string
          email: string
          id: string
          major: string | null
          matched_with: string | null
          name: string
          status: string
          topics: string | null
          uniqname: string | null
          updated_at: string
        }
        Insert: {
          availability?: string | null
          created_at?: string
          cycle_id: string
          email: string
          id?: string
          major?: string | null
          matched_with?: string | null
          name: string
          status?: string
          topics?: string | null
          uniqname?: string | null
          updated_at?: string
        }
        Update: {
          availability?: string | null
          created_at?: string
          cycle_id?: string
          email?: string
          id?: string
          major?: string | null
          matched_with?: string | null
          name?: string
          status?: string
          topics?: string | null
          uniqname?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      clerk_webhook_identity_state: {
        Row: {
          issuer: string
          last_event_at: string
          last_event_id: string
          last_event_type: string
          subject: string
          updated_at: string
        }
        Insert: {
          issuer: string
          last_event_at: string
          last_event_id: string
          last_event_type: string
          subject: string
          updated_at?: string
        }
        Update: {
          issuer?: string
          last_event_at?: string
          last_event_id?: string
          last_event_type?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "clerk_webhook_identity_state_last_event_id_fkey"
            columns: ["last_event_id"]
            isOneToOne: false
            referencedRelation: "clerk_webhook_events"
            referencedColumns: ["event_id"]
          },
        ]
      }
      buddy_bookings: {
        Row: {
          application_id: string
          created_at: string
          id: string
          slot_id: string
        }
        Insert: {
          application_id: string
          created_at?: string
          id?: string
          slot_id: string
        }
        Update: {
          application_id?: string
          created_at?: string
          id?: string
          slot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "buddy_bookings_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "buddy_bookings_slot_id_fkey"
            columns: ["slot_id"]
            isOneToOne: true
            referencedRelation: "buddy_slots"
            referencedColumns: ["id"]
          },
        ]
      }
      buddy_slots: {
        Row: {
          created_at: string
          cycle_id: string
          ends_at: string
          id: string
          member_id: string
          starts_at: string
        }
        Insert: {
          created_at?: string
          cycle_id: string
          ends_at: string
          id?: string
          member_id: string
          starts_at: string
        }
        Update: {
          created_at?: string
          cycle_id?: string
          ends_at?: string
          id?: string
          member_id?: string
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "buddy_slots_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "buddy_slots_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      case_group_members: {
        Row: {
          application_id: string
          group_id: string
        }
        Insert: {
          application_id: string
          group_id: string
        }
        Update: {
          application_id?: string
          group_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_group_members_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "case_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      case_groups: {
        Row: {
          created_at: string
          cycle_id: string
          id: string
          name: string
          prompt: string
        }
        Insert: {
          created_at?: string
          cycle_id: string
          id?: string
          name: string
          prompt?: string
        }
        Update: {
          created_at?: string
          cycle_id?: string
          id?: string
          name?: string
          prompt?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_groups_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      checkins: {
        Row: {
          checked_in_by: string | null
          checked_in_at: string
          checkin_method: string
          event_id: string
          id: string
          pnm_id: string
          reason_code: string | null
        }
        Insert: {
          checked_in_by?: string | null
          checked_in_at?: string
          checkin_method?: string
          event_id: string
          id?: string
          pnm_id: string
          reason_code?: string | null
        }
        Update: {
          checked_in_by?: string | null
          checked_in_at?: string
          checkin_method?: string
          event_id?: string
          id?: string
          pnm_id?: string
          reason_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "checkins_checked_in_by_fkey"
            columns: ["checked_in_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkins_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkins_pnm_id_fkey"
            columns: ["pnm_id"]
            isOneToOne: false
            referencedRelation: "pnms"
            referencedColumns: ["id"]
          },
        ]
      }
      command_receipts: {
        Row: {
          actor_id: string
          command: string
          command_id: string
          created_at: string
          result: Json
        }
        Insert: {
          actor_id: string
          command: string
          command_id: string
          created_at?: string
          result?: Json
        }
        Update: {
          actor_id?: string
          command?: string
          command_id?: string
          created_at?: string
          result?: Json
        }
        Relationships: []
      }
      conflict_declarations: {
        Row: {
          application_id: string
          created_at: string
          declarer_id: string
          id: string
          reason: string
        }
        Insert: {
          application_id: string
          created_at?: string
          declarer_id: string
          id?: string
          reason: string
        }
        Update: {
          application_id?: string
          created_at?: string
          declarer_id?: string
          id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "conflict_declarations_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conflict_declarations_declarer_id_fkey"
            columns: ["declarer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_approvals: {
        Row: {
          approver_id: string
          created_at: string
          decision_id: string
          id: string
        }
        Insert: {
          approver_id: string
          created_at?: string
          decision_id: string
          id?: string
        }
        Update: {
          approver_id?: string
          created_at?: string
          decision_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_approvals_approver_id_fkey"
            columns: ["approver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_approvals_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
        ]
      }
      decisions: {
        Row: {
          application_id: string
          communication_preview: string | null
          created_at: string
          created_by_id: string
          cycle_id: string
          id: string
          hash_derived: boolean
          locked_at: string | null
          outcome: Database["rush"]["Enums"]["decision_outcome"]
          reason: string
          released_at: string | null
          status: Database["rush"]["Enums"]["decision_status"]
          supersedes_id: string | null
        }
        Insert: {
          application_id: string
          communication_preview?: string | null
          created_at?: string
          created_by_id: string
          cycle_id: string
          id?: string
          hash_derived?: boolean
          locked_at?: string | null
          outcome: Database["rush"]["Enums"]["decision_outcome"]
          reason: string
          released_at?: string | null
          status?: Database["rush"]["Enums"]["decision_status"]
          supersedes_id?: string | null
        }
        Update: {
          application_id?: string
          communication_preview?: string | null
          created_at?: string
          created_by_id?: string
          cycle_id?: string
          id?: string
          hash_derived?: boolean
          locked_at?: string | null
          outcome?: Database["rush"]["Enums"]["decision_outcome"]
          reason?: string
          released_at?: string | null
          status?: Database["rush"]["Enums"]["decision_status"]
          supersedes_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "decisions_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisions_created_by_id_fkey"
            columns: ["created_by_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisions_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisions_supersedes_id_fkey"
            columns: ["supersedes_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
        ]
      }
      evaluation_assignments: {
        Row: {
          application_id: string
          created_at: string
          evaluator_id: string
          id: string
          round_id: string
          status: Database["rush"]["Enums"]["assignment_status"]
          updated_at: string
        }
        Insert: {
          application_id: string
          created_at?: string
          evaluator_id: string
          id?: string
          round_id: string
          status?: Database["rush"]["Enums"]["assignment_status"]
          updated_at?: string
        }
        Update: {
          application_id?: string
          created_at?: string
          evaluator_id?: string
          id?: string
          round_id?: string
          status?: Database["rush"]["Enums"]["assignment_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "evaluation_assignments_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evaluation_assignments_evaluator_id_fkey"
            columns: ["evaluator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evaluation_assignments_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      event_impressions: {
        Row: {
          application_id: string
          created_at: string
          event_id: string
          id: string
          member_id: string
          note: string
          score: number
          tags: string[]
          updated_at: string
        }
        Insert: {
          application_id: string
          created_at?: string
          event_id: string
          id?: string
          member_id: string
          note?: string
          score: number
          tags?: string[]
          updated_at?: string
        }
        Update: {
          application_id?: string
          created_at?: string
          event_id?: string
          id?: string
          member_id?: string
          note?: string
          score?: number
          tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_impressions_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_impressions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_impressions_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          application_id: string | null
          bucket: string | null
          cycle_id: string
          file_name: string | null
          id: string
          kind: string
          object_path: string
          stage_enrollment_id: string | null
          state: string
          uploader_id: string | null
          upload_started_at: string | null
        }
        Insert: {
          application_id?: string | null
          bucket?: never
          cycle_id: string
          file_name?: string | null
          id: string
          kind: string
          object_path: string
          stage_enrollment_id?: string | null
          state: string
          uploader_id?: string | null
          upload_started_at?: string | null
        }
        Update: {
          application_id?: string | null
          bucket?: never
          cycle_id?: string
          file_name?: string | null
          id?: string
          kind?: string
          object_path?: string
          stage_enrollment_id?: string | null
          state?: string
          uploader_id?: string | null
          upload_started_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_stage_enrollment_id_fkey"
            columns: ["stage_enrollment_id"]
            isOneToOne: false
            referencedRelation: "round_participations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_uploader_id_fkey"
            columns: ["uploader_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_log: {
        Row: {
          actor_id: string | null
          aggregate_id: string
          aggregate_type: string
          command: string | null
          command_id: string | null
          cycle_id: string | null
          data: Json
          event_type: string
          id: number
          occurred_at: string
          request_id: string | null
        }
        Insert: {
          actor_id?: string | null
          aggregate_id: string
          aggregate_type: string
          command?: string | null
          command_id?: string | null
          cycle_id?: string | null
          data?: Json
          event_type: string
          id?: never
          occurred_at?: string
          request_id?: string | null
        }
        Update: {
          actor_id?: string | null
          aggregate_id?: string
          aggregate_type?: string
          command?: string | null
          command_id?: string | null
          cycle_id?: string | null
          data?: Json
          event_type?: string
          id?: never
          occurred_at?: string
          request_id?: string | null
        }
        Relationships: []
      }
      event_slots: {
        Row: {
          capacity: number
          ends_at: string
          event_id: string
          id: string
          starts_at: string
        }
        Insert: {
          capacity?: number
          ends_at: string
          event_id: string
          id?: string
          starts_at: string
        }
        Update: {
          capacity?: number
          ends_at?: string
          event_id?: string
          id?: string
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_slots_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          checkin_closes_at: string
          checkin_opens_at: string
          checkin_token_digest: string
          created_at: string
          cycle_id: string | null
          ends_at: string | null
          id: string
          kind: string
          location: string | null
          member_grading: boolean
          name: string
          starts_at: string
          status: Database["rush"]["Enums"]["event_status"]
          updated_at: string
          visibility: string
        }
        Insert: {
          checkin_closes_at: string
          checkin_opens_at: string
          checkin_token_digest: string
          created_at?: string
          cycle_id?: string | null
          ends_at?: string | null
          id?: string
          kind?: string
          location?: string | null
          member_grading?: boolean
          name: string
          starts_at: string
          status?: Database["rush"]["Enums"]["event_status"]
          updated_at?: string
          visibility?: string
        }
        Update: {
          checkin_closes_at?: string
          checkin_opens_at?: string
          checkin_token_digest?: string
          created_at?: string
          cycle_id?: string | null
          ends_at?: string | null
          id?: string
          kind?: string
          location?: string | null
          member_grading?: boolean
          name?: string
          starts_at?: string
          status?: Database["rush"]["Enums"]["event_status"]
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      hash_live_observers: {
        Row: { seat: number; email_sha256: string; observer_id: string | null }
        Insert: { seat: number; email_sha256: string; observer_id?: string | null }
        Update: { seat?: number; email_sha256?: string; observer_id?: string | null }
        Relationships: [
          {
            foreignKeyName: "hash_live_observers_observer_id_fkey"
            columns: ["observer_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      hash_ballot_openings: {
        Row: { application_id: string; stage: string }
        Insert: { application_id: string; stage: string }
        Update: { application_id?: string; stage?: string }
        Relationships: [
          {
            foreignKeyName: "hash_ballot_openings_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      hash_ballot_seals: {
        Row: {
          application_id: string
          no_count: number
          quorum: number
          revealed_at: string | null
          stage: string
          unsure_count: number
          yes_count: number
        }
        Insert: {
          application_id: string
          no_count: number
          quorum: number
          revealed_at?: string | null
          stage: string
          unsure_count: number
          yes_count: number
        }
        Update: {
          application_id?: string
          no_count?: number
          quorum?: number
          revealed_at?: string | null
          stage?: string
          unsure_count?: number
          yes_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "hash_ballot_seals_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hash_ballot_seals_application_id_stage_fkey"
            columns: ["application_id", "stage"]
            isOneToOne: true
            referencedRelation: "hash_ballot_openings"
            referencedColumns: ["application_id", "stage"]
          },
        ]
      }
      hash_pending_presenters: {
        Row: { application_id: string; cycle_id: string }
        Insert: { application_id: string; cycle_id: string }
        Update: { application_id?: string; cycle_id?: string }
        Relationships: [
          {
            foreignKeyName: "hash_pending_presenters_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hash_pending_presenters_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: true
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      hash_votes: {
        Row: {
          application_id: string
          created_at: string
          cycle_id: string
          id: string
          note: string
          stage: string
          updated_at: string
          vote: string
          voter_id: string
        }
        Insert: {
          application_id: string
          created_at?: string
          cycle_id: string
          id?: string
          note?: string
          stage?: string
          updated_at?: string
          vote: string
          voter_id: string
        }
        Update: {
          application_id?: string
          created_at?: string
          cycle_id?: string
          id?: string
          note?: string
          stage?: string
          updated_at?: string
          vote?: string
          voter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hash_votes_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hash_votes_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hash_votes_voter_id_fkey"
            columns: ["voter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      interest_signups: {
        Row: {
          class_year: string | null
          created_at: string
          cycle_id: string
          email: string
          how_heard: string | null
          id: string
          name: string
          uniqname: string | null
        }
        Insert: {
          class_year?: string | null
          created_at?: string
          cycle_id: string
          email: string
          how_heard?: string | null
          id?: string
          name: string
          uniqname?: string | null
        }
        Update: {
          class_year?: string | null
          created_at?: string
          cycle_id?: string
          email?: string
          how_heard?: string | null
          id?: string
          name?: string
          uniqname?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "interest_signups_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      job: {
        Row: {
          attempts: number
          created_at: string
          finished_at: string | null
          id: string
          idempotency_key: string | null
          kind: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          max_attempts: number
          payload: Json
          run_at: string
          source_event_id: number | null
          status: Database["rush"]["Enums"]["job_status"]
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          finished_at?: string | null
          id?: string
          idempotency_key?: string | null
          kind: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          max_attempts?: number
          payload?: Json
          run_at?: string
          source_event_id?: number | null
          status?: Database["rush"]["Enums"]["job_status"]
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          finished_at?: string | null
          id?: string
          idempotency_key?: string | null
          kind?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          max_attempts?: number
          payload?: Json
          run_at?: string
          source_event_id?: number | null
          status?: Database["rush"]["Enums"]["job_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_source_event_id_fkey"
            columns: ["source_event_id"]
            isOneToOne: false
            referencedRelation: "event_log"
            referencedColumns: ["id"]
          },
        ]
      }
      link_visits: {
        Row: {
          day: string
          source: string
          visits: number
        }
        Insert: {
          day: string
          source: string
          visits?: number
        }
        Update: {
          day?: string
          source?: string
          visits?: number
        }
        Relationships: []
      }
      member_checkins: {
        Row: {
          checked_in_at: string
          event_id: string
          id: string
          member_id: string
        }
        Insert: {
          checked_in_at?: string
          event_id: string
          id?: string
          member_id: string
        }
        Update: {
          checked_in_at?: string
          event_id?: string
          id?: string
          member_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_checkins_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_checkins_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          active: boolean
          created_at: string
          cycle_id: string
          id: string
          revoked_at: string | null
          role: Database["rush"]["Enums"]["member_role"]
          user_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          cycle_id: string
          id?: string
          revoked_at?: string | null
          role: Database["rush"]["Enums"]["member_role"]
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          cycle_id?: string
          id?: string
          revoked_at?: string | null
          role?: Database["rush"]["Enums"]["member_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memberships_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          application_id: string | null
          created_at: string
          cycle_id: string | null
          delivered: boolean
          id: string
          kind: string
          recipient: string
          source_job_id: string | null
          subject: string
        }
        Insert: {
          application_id?: string | null
          created_at?: string
          cycle_id?: string | null
          delivered?: boolean
          id?: string
          kind: string
          recipient: string
          source_job_id?: string | null
          subject: string
        }
        Update: {
          application_id?: string | null
          created_at?: string
          cycle_id?: string | null
          delivered?: boolean
          id?: string
          kind?: string
          recipient?: string
          source_job_id?: string | null
          subject?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      mutation_receipts: {
        Row: {
          actor_id: string
          created_at: string
          mutation_key: string
          operation: string
          result: Json
        }
        Insert: {
          actor_id: string
          created_at?: string
          mutation_key: string
          operation: string
          result?: Json
        }
        Update: {
          actor_id?: string
          created_at?: string
          mutation_key?: string
          operation?: string
          result?: Json
        }
        Relationships: [
          {
            foreignKeyName: "mutation_receipts_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_outbox: {
        Row: {
          application_id: string
          attempt_count: number
          created_at: string
          cycle_id: string
          decision_id: string | null
          event_id: string | null
          id: string
          idempotency_key: string
          last_attempt_at: string | null
          last_error_category: string | null
          max_attempts: number
          next_attempt_at: string
          provider_message_id: string | null
          recipient: string
          sent_at: string | null
          status: string
          template_key: string
          template_version: number
        }
        Insert: {
          application_id: string
          attempt_count?: number
          created_at?: string
          cycle_id: string
          decision_id?: string | null
          event_id?: string | null
          id?: string
          idempotency_key: string
          last_attempt_at?: string | null
          last_error_category?: string | null
          max_attempts?: number
          next_attempt_at?: string
          provider_message_id?: string | null
          recipient: string
          sent_at?: string | null
          status?: string
          template_key: string
          template_version?: number
        }
        Update: {
          application_id?: string
          attempt_count?: number
          created_at?: string
          cycle_id?: string
          decision_id?: string | null
          event_id?: string | null
          id?: string
          idempotency_key?: string
          last_attempt_at?: string | null
          last_error_category?: string | null
          max_attempts?: number
          next_attempt_at?: string
          provider_message_id?: string | null
          recipient?: string
          sent_at?: string | null
          status?: string
          template_key?: string
          template_version?: number
        }
        Relationships: [
          {
            foreignKeyName: "notification_outbox_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_outbox_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_outbox_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_outbox_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      org_roles: {
        Row: {
          created_at: string
          granted_by: string | null
          id: string
          person_id: string
          role: string
          source: string
          term_end: string | null
          term_start: string
        }
        Insert: {
          created_at?: string
          granted_by?: string | null
          id?: string
          person_id: string
          role: string
          source?: string
          term_end?: string | null
          term_start?: string
        }
        Update: {
          created_at?: string
          granted_by?: string | null
          id?: string
          person_id?: string
          role?: string
          source?: string
          term_end?: string | null
          term_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_roles_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_roles_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pnms: {
        Row: {
          accessibility_notes: string | null
          auth_user_id: string | null
          class_year: string | null
          college: string | null
          contact: string
          created_at: string
          grad_term: string | null
          id: string
          linkedin_url: string | null
          major: string | null
          name: string
          normalized_contact: string
          phone: string | null
          preferred_name: string | null
          uniqname: string | null
          updated_at: string
        }
        Insert: {
          accessibility_notes?: string | null
          auth_user_id?: string | null
          class_year?: string | null
          college?: string | null
          contact: string
          created_at?: string
          grad_term?: string | null
          id?: string
          linkedin_url?: string | null
          major?: string | null
          name: string
          normalized_contact: string
          phone?: string | null
          preferred_name?: string | null
          uniqname?: string | null
          updated_at?: string
        }
        Update: {
          accessibility_notes?: string | null
          auth_user_id?: string | null
          class_year?: string | null
          college?: string | null
          contact?: string
          created_at?: string
          grad_term?: string | null
          id?: string
          linkedin_url?: string | null
          major?: string | null
          name?: string
          normalized_contact?: string
          phone?: string | null
          preferred_name?: string | null
          uniqname?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pnms_auth_user_id_fkey"
            columns: ["auth_user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      process_surveys: {
        Row: {
          created_at: string
          cycle_id: string
          id: string
          note: string | null
          rating: number
        }
        Insert: {
          created_at?: string
          cycle_id: string
          id?: string
          note?: string | null
          rating: number
        }
        Update: {
          created_at?: string
          cycle_id?: string
          id?: string
          note?: string | null
          rating?: number
        }
        Relationships: [
          {
            foreignKeyName: "process_surveys_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      provisioning_incidents: {
        Row: {
          id: string
          cycle_id: string
          requested_by: string
          email: string
          clerk_user_id: string | null
          app_user_id: string | null
          phase: string
          clerk_cleanup_failed: boolean
          profile_cleanup_failed: boolean
          created_at: string
          resolved_at: string | null
          resolved_by: string | null
        }
        Insert: {
          id: string
          cycle_id: string
          requested_by: string
          email: string
          clerk_user_id?: string | null
          app_user_id?: string | null
          phase: string
          clerk_cleanup_failed: boolean
          profile_cleanup_failed: boolean
          created_at?: string
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Update: {
          id?: string
          cycle_id?: string
          requested_by?: string
          email?: string
          clerk_user_id?: string | null
          app_user_id?: string | null
          phase?: string
          clerk_cleanup_failed?: boolean
          profile_cleanup_failed?: boolean
          created_at?: string
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Relationships: [
          { foreignKeyName: "provisioning_incidents_cycle_id_fkey"; columns: ["cycle_id"]; isOneToOne: false; referencedRelation: "rush_cycles"; referencedColumns: ["id"] },
          { foreignKeyName: "provisioning_incidents_requested_by_fkey"; columns: ["requested_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "provisioning_incidents_resolved_by_fkey"; columns: ["resolved_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] }
        ]
      }
      profiles: {
        Row: {
          active: boolean
          bio: string | null
          created_at: string
          display_name: string
          grad_term: string | null
          id: string
          major: string | null
          position_title: string | null
          primary_email: string | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          bio?: string | null
          created_at?: string
          display_name: string
          grad_term?: string | null
          id: string
          major?: string | null
          position_title?: string | null
          primary_email?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          bio?: string | null
          created_at?: string
          display_name?: string
          grad_term?: string | null
          id?: string
          major?: string | null
          position_title?: string | null
          primary_email?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      project_members: {
        Row: {
          project_id: string
          role_label: string
          user_id: string
        }
        Insert: {
          project_id: string
          role_label?: string
          user_id: string
        }
        Update: {
          project_id?: string
          role_label?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          client_label: string
          constraints: Json
          context: string
          created_at: string
          decision: string
          deliverables: Json
          handoff: string
          id: string
          industry: string
          is_public: boolean
          member_work: Json
          methods: Json
          semester: string
          slug: string
          sort_order: number
          title: string
          updated_at: string
        }
        Insert: {
          client_label?: string
          constraints?: Json
          context?: string
          created_at?: string
          decision?: string
          deliverables?: Json
          handoff?: string
          id?: string
          industry?: string
          is_public?: boolean
          member_work?: Json
          methods?: Json
          semester?: string
          slug: string
          sort_order?: number
          title: string
          updated_at?: string
        }
        Update: {
          client_label?: string
          constraints?: Json
          context?: string
          created_at?: string
          decision?: string
          deliverables?: Json
          handoff?: string
          id?: string
          industry?: string
          is_public?: boolean
          member_work?: Json
          methods?: Json
          semester?: string
          slug?: string
          sort_order?: number
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          bucket: string
          count: number
          window_start: string
        }
        Insert: {
          bucket: string
          count?: number
          window_start?: string
        }
        Update: {
          bucket?: string
          count?: number
          window_start?: string
        }
        Relationships: []
      }
      referrals: {
        Row: {
          created_at: string
          cycle_id: string
          email: string
          id: string
          name: string
          normalized_email: string
          reason: string
          referrer_id: string
          status: string
          updated_at: string
          year_major: string
        }
        Insert: {
          created_at?: string
          cycle_id: string
          email: string
          id?: string
          name: string
          normalized_email: string
          reason: string
          referrer_id: string
          status?: string
          updated_at?: string
          year_major?: string
        }
        Update: {
          created_at?: string
          cycle_id?: string
          email?: string
          id?: string
          name?: string
          normalized_email?: string
          reason?: string
          referrer_id?: string
          status?: string
          updated_at?: string
          year_major?: string
        }
        Relationships: [
          {
            foreignKeyName: "referrals_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      reminders_sent: {
        Row: {
          id: string
          kind: string
          recipient_id: string
          sent_at: string
          subject_id: string
        }
        Insert: {
          id?: string
          kind: string
          recipient_id: string
          sent_at?: string
          subject_id: string
        }
        Update: {
          id?: string
          kind?: string
          recipient_id?: string
          sent_at?: string
          subject_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reminders_sent_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rounds: {
        Row: {
          closes_at: string | null
          created_at: string
          cycle_id: string
          id: string
          kind: string
          name: string
          opens_at: string | null
          status: Database["rush"]["Enums"]["round_status"]
          updated_at: string
          weight: number
        }
        Insert: {
          closes_at?: string | null
          created_at?: string
          cycle_id: string
          id?: string
          kind: string
          name: string
          opens_at?: string | null
          status?: Database["rush"]["Enums"]["round_status"]
          updated_at?: string
          weight: number
        }
        Update: {
          closes_at?: string | null
          created_at?: string
          cycle_id?: string
          id?: string
          kind?: string
          name?: string
          opens_at?: string | null
          status?: Database["rush"]["Enums"]["round_status"]
          updated_at?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "rounds_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      rubric_criteria: {
        Row: {
          description: string
          id: string
          key: string
          name: string
          position: number
          required: boolean
          rubric_id: string
          weight: number
        }
        Insert: {
          description?: string
          id?: string
          key: string
          name: string
          position: number
          required?: boolean
          rubric_id: string
          weight: number
        }
        Update: {
          description?: string
          id?: string
          key?: string
          name?: string
          position?: number
          required?: boolean
          rubric_id?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "rubric_criteria_rubric_id_fkey"
            columns: ["rubric_id"]
            isOneToOne: false
            referencedRelation: "rubrics"
            referencedColumns: ["id"]
          },
        ]
      }
      rubrics: {
        Row: {
          created_at: string
          frozen_at: string | null
          id: string
          minimum_observed_criteria: number
          round_id: string
          version: number
        }
        Insert: {
          created_at?: string
          frozen_at?: string | null
          id?: string
          minimum_observed_criteria?: number
          round_id: string
          version: number
        }
        Update: {
          created_at?: string
          frozen_at?: string | null
          id?: string
          minimum_observed_criteria?: number
          round_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "rubrics_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      rush_cycles: {
        Row: {
          closes_at: string | null
          created_at: string
          hash_presenting_application_id: string | null
          hash_quorum: number
          hash_stage: string | null
          id: string
          name: string
          opens_at: string | null
          status: Database["rush"]["Enums"]["cycle_status"]
          updated_at: string
        }
        Insert: {
          closes_at?: string | null
          created_at?: string
          hash_presenting_application_id?: string | null
          hash_quorum?: number
          hash_stage?: string | null
          id?: string
          name: string
          opens_at?: string | null
          status?: Database["rush"]["Enums"]["cycle_status"]
          updated_at?: string
        }
        Update: {
          closes_at?: string | null
          created_at?: string
          hash_presenting_application_id?: string | null
          hash_quorum?: number
          hash_stage?: string | null
          id?: string
          name?: string
          opens_at?: string | null
          status?: Database["rush"]["Enums"]["cycle_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rush_cycles_hash_presenting_application_id_fkey"
            columns: ["hash_presenting_application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_assignments: {
        Row: {
          created_at: string
          id: string
          packet_id: string
          reviewer_id: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          packet_id: string
          reviewer_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          packet_id?: string
          reviewer_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "screening_assignments_packet_id_fkey"
            columns: ["packet_id"]
            isOneToOne: false
            referencedRelation: "screening_packets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "screening_assignments_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_batches: {
        Row: {
          created_at: string
          created_by: string
          cycle_id: string
          frozen_at: string | null
          id: string
          published_at: string | null
          reviews_per_application: number
          rubric_id: string
          seed_commitment: string | null
          status: string
        }
        Insert: {
          created_at?: string
          created_by: string
          cycle_id: string
          frozen_at?: string | null
          id?: string
          published_at?: string | null
          reviews_per_application?: number
          rubric_id: string
          seed_commitment?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          cycle_id?: string
          frozen_at?: string | null
          id?: string
          published_at?: string | null
          reviews_per_application?: number
          rubric_id?: string
          seed_commitment?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "screening_batches_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "screening_batches_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: true
            referencedRelation: "rush_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "screening_batches_rubric_id_fkey"
            columns: ["rubric_id"]
            isOneToOne: false
            referencedRelation: "rubrics"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_distribution_runs: {
        Row: {
          assignment_count: number
          batch_id: string
          created_at: string
          created_by: string
          id: string
          seed_commitment: string
          summary: Json
        }
        Insert: {
          assignment_count: number
          batch_id: string
          created_at?: string
          created_by: string
          id?: string
          seed_commitment: string
          summary: Json
        }
        Update: {
          assignment_count?: number
          batch_id?: string
          created_at?: string
          created_by?: string
          id?: string
          seed_commitment?: string
          summary?: Json
        }
        Relationships: [
          {
            foreignKeyName: "screening_distribution_runs_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "screening_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "screening_distribution_runs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_packets: {
        Row: {
          application_id: string
          approved_at: string | null
          approved_by: string | null
          batch_id: string
          candidate_code: string
          content: Json
          content_hash: string
          created_at: string
          id: string
          redaction_status: string
        }
        Insert: {
          application_id: string
          approved_at?: string | null
          approved_by?: string | null
          batch_id: string
          candidate_code: string
          content: Json
          content_hash: string
          created_at?: string
          id?: string
          redaction_status?: string
        }
        Update: {
          application_id?: string
          approved_at?: string | null
          approved_by?: string | null
          batch_id?: string
          candidate_code?: string
          content?: Json
          content_hash?: string
          created_at?: string
          id?: string
          redaction_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "screening_packets_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "screening_packets_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "screening_packets_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "screening_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_reviewers: {
        Row: {
          active: boolean
          batch_id: string
          capacity: number
          reviewer_id: string
        }
        Insert: {
          active?: boolean
          batch_id: string
          capacity?: number
          reviewer_id: string
        }
        Update: {
          active?: boolean
          batch_id?: string
          capacity?: number
          reviewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "screening_reviewers_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "screening_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "screening_reviewers_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      slot_rsvps: {
        Row: {
          application_id: string
          created_at: string
          id: string
          slot_id: string
        }
        Insert: {
          application_id: string
          created_at?: string
          id?: string
          slot_id: string
        }
        Update: {
          application_id?: string
          created_at?: string
          id?: string
          slot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "slot_rsvps_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "slot_rsvps_slot_id_fkey"
            columns: ["slot_id"]
            isOneToOne: false
            referencedRelation: "event_slots"
            referencedColumns: ["id"]
          },
        ]
      }
      speed_dating_pair_claims: {
        Row: {
          claimed_at: string
          evaluator_id: string
          pair_id: string
          submitted_at: string | null
        }
        Insert: {
          claimed_at?: string
          evaluator_id: string
          pair_id: string
          submitted_at?: string | null
        }
        Update: {
          claimed_at?: string
          evaluator_id?: string
          pair_id?: string
          submitted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "speed_dating_pair_claims_evaluator_id_fkey"
            columns: ["evaluator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "speed_dating_pair_claims_pair_id_fkey"
            columns: ["pair_id"]
            isOneToOne: false
            referencedRelation: "speed_dating_pairs"
            referencedColumns: ["id"]
          },
        ]
      }
      speed_dating_pair_members: {
        Row: {
          application_id: string
          pair_id: string
          position: number
          round_id: string
        }
        Insert: {
          application_id: string
          pair_id: string
          position: number
          round_id: string
        }
        Update: {
          application_id?: string
          pair_id?: string
          position?: number
          round_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "speed_dating_pair_members_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "speed_dating_pair_members_pair_id_round_id_fkey"
            columns: ["pair_id", "round_id"]
            isOneToOne: false
            referencedRelation: "speed_dating_pairs"
            referencedColumns: ["id", "round_id"]
          },
        ]
      }
      speed_dating_pairs: {
        Row: {
          created_at: string
          created_by: string
          id: string
          label: string
          published_at: string | null
          round_id: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          label: string
          published_at?: string | null
          round_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          label?: string
          published_at?: string | null
          round_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "speed_dating_pairs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "speed_dating_pairs_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      state_transitions: {
        Row: {
          capability: string
          from_state: string
          machine: string
          readiness_check: string | null
          to_state: string
        }
        Insert: {
          capability: string
          from_state: string
          machine: string
          readiness_check?: string | null
          to_state: string
        }
        Update: {
          capability?: string
          from_state?: string
          machine?: string
          readiness_check?: string | null
          to_state?: string
        }
        Relationships: []
      }
    }
    Views: {
      criterion_ratings: {
        Row: {
          criterion_id: string
          evaluation_id: string
          id: string
          note: string | null
          score: number | null
        }
        Relationships: []
      }
      evaluations: {
        Row: {
          assignment_id: string
          created_at: string
          evaluator_id: string
          evidence: string | null
          id: string
          rubric_id: string
          session: number | null
          status: Database["rush"]["Enums"]["evaluation_status"]
          submitted_at: string | null
          supersedes_id: string | null
          updated_at: string
          version: number
          voided_at: string | null
        }
        Insert: {
          assignment_id?: string | null
          created_at?: string | null
          evaluator_id?: string | null
          evidence?: string | null
          id?: string | null
          rubric_id?: string | null
          session?: number | null
          status?: Database["rush"]["Enums"]["evaluation_status"] | null
          submitted_at?: string | null
          supersedes_id?: string | null
          updated_at?: string | null
          version?: number | null
          voided_at?: string | null
        }
        Update: {
          assignment_id?: string | null
          created_at?: string | null
          evaluator_id?: string | null
          evidence?: string | null
          id?: string | null
          rubric_id?: string | null
          session?: number | null
          status?: Database["rush"]["Enums"]["evaluation_status"] | null
          submitted_at?: string | null
          supersedes_id?: string | null
          updated_at?: string | null
          version?: number | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assessments_reviewer_id_fkey"
            columns: ["evaluator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_rubric_id_fkey"
            columns: ["rubric_id"]
            isOneToOne: false
            referencedRelation: "rubrics"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_ratings: {
        Row: {
          criterion_id: string | null
          note: string | null
          review_id: string | null
          score: number | null
        }
        Relationships: []
      }
      screening_reviews: {
        Row: {
          assignment_id: string | null
          evidence: string | null
          id: string | null
          recommendation: string | null
          reviewer_id: string | null
          score: number | null
          submitted_at: string | null
        }
        Insert: {
          assignment_id?: string | null
          evidence?: string | null
          id?: string | null
          recommendation?: string | null
          reviewer_id?: string | null
          score?: number | null
          submitted_at?: string | null
        }
        Update: {
          assignment_id?: string | null
          evidence?: string | null
          id?: string | null
          recommendation?: string | null
          reviewer_id?: string | null
          score?: number | null
          submitted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assessments_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stage_enrollments: {
        Row: {
          application_id: string | null
          candidate_code: string | null
          cycle_id: string | null
          enrolled_at: string | null
          required_evaluators: number | null
          round_id: string | null
          rubric_id: string | null
          screening_batch_id: string | null
          screening_batch_status: string | null
          source: string | null
          source_id: string | null
        }
        Relationships: []
      }
      legacy_assessment_rows: {
        Row: {
          application_id: string | null
          assignment_id: string | null
          confirmed_result: Json | null
          created_at: string | null
          cycle_id: string | null
          evidence: string | null
          mutation_id: string | null
          mutation_payload: Json | null
          ratings: Json | null
          recommendation: string | null
          reviewer_id: string | null
          revision: string | null
          round_id: string | null
          rubric_id: string | null
          score: number | null
          session: number | null
          source: string | null
          source_id: string | null
          status: Database["rush"]["Enums"]["evaluation_status"] | null
          submitted_at: string | null
          supersedes_id: string | null
          updated_at: string | null
          version: number | null
          voided_at: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      criterion_ratings: {
        Args: { "": Database["rush"]["Views"]["evaluations"]["Row"] }
        Returns: {
          criterion_id: string
          evaluation_id: string
          id: string
          note: string | null
          score: number | null
        }[]
        SetofOptions: {
          from: "evaluations"
          to: "criterion_ratings"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      evaluations: {
        Args: {
          "": Database["rush"]["Tables"]["evaluation_assignments"]["Row"]
        }
        Returns: {
          assignment_id: string
          created_at: string
          evaluator_id: string
          evidence: string | null
          id: string
          rubric_id: string
          session: number | null
          status: Database["rush"]["Enums"]["evaluation_status"]
          submitted_at: string | null
          supersedes_id: string | null
          updated_at: string
          version: number
          voided_at: string | null
        }[]
        SetofOptions: {
          from: "evaluation_assignments"
          to: "evaluations"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      profiles: {
        Args: { "": Database["rush"]["Views"]["evaluations"]["Row"] }
        Returns: {
          active: boolean
          bio: string | null
          created_at: string
          display_name: string
          grad_term: string | null
          id: string
          major: string | null
          position_title: string | null
          primary_email: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "evaluations"
          to: "profiles"
          isOneToOne: true
          isSetofReturn: true
        }
      }
      authz_require: {
        Args: {
          p_capability: string
          p_resource_id: string
          p_resource_kind: string
        }
        Returns: string
      }
      authz_has_any: { Args: { p_capability: string }; Returns: boolean }
      authz_has: {
        Args: { p_capability: string; p_cycle: string }
        Returns: boolean
      }
      cycle_readiness: {
        Args: { p_cycle_id: string; p_to?: string }
        Returns: Json
      }
      job_health: {
        Args: { p_grace?: string }
        Returns: {
          dead: number
          last_drain_at: string | null
          last_drain_error: string | null
          last_success_age: string | null
          last_success_at: string | null
          oldest_overdue_age: string | null
          overdue: number
          queued: number
          running: number
        }[]
      }
      job_dead_list: {
        Args: { p_limit?: number }
        Returns: {
          attempts: number
          created_at: string
          cycle_id: string | null
          error_summary: string
          finished_at: string | null
          id: string
          kind: string
          max_attempts: number
        }[]
      }
      job_dead: {
        Args: { p_error: string; p_job_id: string; p_lease_token?: string }
        Returns: boolean
      }
      job_drain_record: {
        Args: {
          p_claimed?: number
          p_dead?: number
          p_done?: number
          p_error?: string
          p_lost?: number
          p_retried?: number
          p_started_at: string
        }
        Returns: undefined
      }
      cmd_job_retry: {
        Args: { p_command_id: string; p_job_id: string }
        Returns: Json
      }
      cmd_send_board_message: {
        Args: {
          p_body: string
          p_command_id: string
          p_cycle_id: string
          p_statuses: string[]
          p_subject: string
        }
        Returns: Json
      }
      cmd_submit_application: {
        Args: {
          p_accessibility_notes?: string
          p_answers?: Json
          p_applicant_contact: string
          p_applicant_name: string
          p_class_year?: string
          p_college?: string
          p_command_id: string
          p_consent?: boolean
          p_cycle_id: string
          p_expected_revision: string | null
          p_grad_term?: string
          p_linkedin_url?: string
          p_major?: string
          p_phone?: string
          p_preferred_name?: string
          p_resume_storage_path?: string
          p_uniqname?: string
        }
        Returns: Json
      }
      enqueue_reminders: { Args: never; Returns: number }
      notification_mail_context: {
        Args: { p_notification_id: string }
        Returns: Json
      }
      notification_record_sent: {
        Args: { p_notification_id: string; p_provider_id: string }
        Returns: undefined
      }
      message_mail_context: { Args: { p_application_id: string }; Returns: Json }
      message_record_sent: {
        Args: {
          p_application_id: string
          p_job_id: string
          p_kind: string
          p_recipient: string
          p_subject: string
        }
        Returns: undefined
      }
      job_fail: {
        Args: {
          p_error: string
          p_job_id: string
          p_lease_token?: string
          p_retry_after?: string
        }
        Returns: Database["rush"]["Enums"]["job_status"]
      }
      job_complete: {
        Args: { p_job_id: string; p_lease_token?: string }
        Returns: boolean
      }
      job_claim: {
        Args: {
          p_kind_filter?: string[]
          p_lease_seconds?: number
          p_limit?: number
        }
        Returns: {
          attempts: number
          created_at: string
          finished_at: string | null
          id: string
          idempotency_key: string | null
          kind: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          max_attempts: number
          payload: Json
          run_at: string
          source_event_id: number | null
          status: Database["rush"]["Enums"]["job_status"]
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "job"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      job_enqueue: {
        Args: {
          p_idempotency_key?: string
          p_kind: string
          p_max_attempts?: number
          p_payload?: Json
          p_run_at?: string
          p_source_event_id?: number
        }
        Returns: string
      }
      kernel_emit: {
        Args: {
          p_aggregate_id: string
          p_aggregate_type: string
          p_command: string
          p_command_id: string
          p_cycle_id?: string
          p_data?: Json
          p_event_type: string
          p_request_id?: string
        }
        Returns: number
      }
      kernel_finish: {
        Args: { p_command_id: string; p_result: Json }
        Returns: undefined
      }
      kernel_begin: {
        Args: { p_command: string; p_command_id: string; p_input_hash?: string }
        Returns: Json
      }
      member_tool_workspace: { Args: { c: string; k: string }; Returns: Json }
      my_capabilities: { Args: { p_cycle: string }; Returns: string[] }
      cmd_budget_submit: {
        Args: { p_command_id: string; p_expected_revision: number; p_request_id: string | null; p_payload: Json }
        Returns: Json
      }
      cmd_decision_record: {
        Args: { p_command_id: string; p_application_id: string; p_outcome: string; p_reason: string }
        Returns: Json
      }
      cmd_decision_approve: {
        Args: { p_command_id: string; p_decision_id: string; p_expected_status: string }
        Returns: Json
      }
      cmd_decision_release: {
        Args: { p_command_id: string; p_decision_id: string; p_expected_status?: string }
        Returns: Json
      }
      cmd_decision_release_batch: {
        Args: { p_command_id: string; p_cycle_id: string; p_items: Json }
        Returns: Json
      }
      cmd_offer_respond: {
        Args: { p_command_id: string; p_application_id: string; p_accept: boolean; p_expected_response?: string }
        Returns: Json
      }
      decision_release_readiness: {
        Args: { p_cycle_id: string; p_application_ids?: string[] }
        Returns: Json
      }
      q_hash_board: {
        Args: { p_cycle_id: string }
        Returns: Json
      }
      q_hash_deliberation: {
        Args: { p_cycle_id: string; p_stage: string }
        Returns: Json
      }
      cmd_budget_act: {
        Args: { p_command_id: string; p_expected_revision: number; p_request_id: string; p_action: string; p_payload: Json }
        Returns: Json
      }
      cmd_org_role_grant: {
        Args: { p_command_id: string; p_person_id: string; p_role: string; p_term_start?: string; p_term_end?: string }
        Returns: Json
      }
      cmd_org_role_end: {
        Args: { p_command_id: string; p_org_role_id: string; p_term_end?: string }
        Returns: Json
      }
      cmd_membership_grant: {
        Args: { p_command_id: string; p_cycle_id: string; p_user_id: string; p_role: string }
        Returns: Json
      }
      cmd_membership_set_role: {
        Args: { p_command_id: string; p_cycle_id: string; p_user_id: string; p_role: string }
        Returns: Json
      }
      cmd_membership_deactivate: {
        Args: { p_command_id: string; p_cycle_id: string; p_user_id: string; p_reason: string }
        Returns: Json
      }
      cmd_membership_restore: {
        Args: { p_command_id: string; p_cycle_id: string; p_user_id: string }
        Returns: Json
      }
      cmd_applicant_add: {
        Args: { p_command_id: string; p_cycle_id: string; p_name: string; p_contact: string }
        Returns: Json
      }
      cmd_application_set_status: {
        Args: { p_command_id: string; p_cycle_id: string; p_application_id: string; p_status: string }
        Returns: Json
      }
      cmd_application_advance_speed_dating: {
        Args: { p_command_id: string; p_cycle_id: string; p_application_ids: string[] }
        Returns: Json
      }
      cmd_assignment_assign: {
        Args: { p_command_id: string; p_cycle_id: string; p_round_id: string; p_application_id: string; p_evaluator_id: string }
        Returns: Json
      }
      cmd_assignment_unassign: {
        Args: { p_command_id: string; p_cycle_id: string; p_assignment_id: string }
        Returns: Json
      }
      cmd_assignment_reassign: {
        Args: { p_command_id: string; p_cycle_id: string; p_assignment_id: string; p_evaluator_id: string }
        Returns: Json
      }
      cmd_slot_create: {
        Args: { p_command_id: string; p_cycle_id: string; p_event_id: string; p_starts_at: string; p_ends_at: string; p_capacity: number }
        Returns: Json
      }
      cmd_event_set_grading: {
        Args: { p_command_id: string; p_cycle_id: string; p_event_id: string; p_enabled: boolean }
        Returns: Json
      }
      cmd_group_create: {
        Args: { p_command_id: string; p_cycle_id: string; p_name: string; p_prompt: string }
        Returns: Json
      }
      cmd_group_form: {
        Args: { p_command_id: string; p_cycle_id: string; p_group_size: number }
        Returns: Json
      }
      cmd_group_assign: {
        Args: { p_command_id: string; p_cycle_id: string; p_group_id: string; p_application_id: string }
        Returns: Json
      }
      cmd_group_unassign: {
        Args: { p_command_id: string; p_cycle_id: string; p_group_id: string; p_application_id: string }
        Returns: Json
      }
      cmd_group_delete: {
        Args: { p_command_id: string; p_cycle_id: string; p_group_id: string }
        Returns: Json
      }
      cmd_hash_set_stage: {
        Args: { p_command_id: string; p_cycle_id: string; p_stage: string | null; p_quorum: number | null }
        Returns: Json
      }
      cmd_hash_ballot: {
        Args: { p_command_id: string; p_operation: string; p_cycle_id: string; p_application_id: string; p_stage: string }
        Returns: Json
      }
      cmd_hash_apply_stage: {
        Args: { p_command_id: string; p_cycle_id: string; p_stage: string; p_application_id: string | null }
        Returns: Json
      }
      cmd_hash_set_presenting: {
        Args: { p_command_id: string; p_cycle_id: string; p_application_id: string | null }
        Returns: Json
      }
      cmd_cycle_set_window: {
        Args: { p_command_id: string; p_cycle_id: string; p_opens_at: string; p_closes_at: string }
        Returns: Json
      }
      cmd_cycle_set_questions: {
        Args: { p_command_id: string; p_cycle_id: string; p_questions: Json }
        Returns: Json
      }
      cmd_rubric_set_criteria: {
        Args: { p_command_id: string; p_cycle_id: string; p_round_id: string; p_criteria: Json }
        Returns: Json
      }
      cmd_cycle_clone: {
        Args: { p_command_id: string; p_cycle_id: string; p_name: string }
        Returns: Json
      }
      org_role_has: { Args: { p_roles: string[] }; Returns: boolean }
      request_coffee_chat: {
        Args: {
          availability?: string
          email: string
          full_name: string
          major?: string
          topics?: string
          uniqname?: string
        }
        Returns: string
      }
      round_readiness: {
        Args: { p_round_id: string; p_to?: string }
        Returns: Json
      }
      save_member_tool: { Args: { c: string; k: string; record_id: string; expected_revision: number; payload: Json }; Returns: Json }
      board_decision_log: { Args: never; Returns: Json }
      save_board_decision: { Args: { target_id: string | null; expected_revision: number; payload: Json }; Returns: Json }
      officer_handoffs: { Args: never; Returns: Json }
      save_officer_handoff: { Args: { target_id: string | null; expected_revision: number; payload: Json }; Returns: Json }
      my_budget_requests: { Args: never; Returns: Json }
      budget_request_log: { Args: never; Returns: Json }
      save_budget_request: { Args: { target_id: string | null; expected_revision: number; payload: Json }; Returns: Json }
      act_on_budget_request: { Args: { target_id: string; expected_revision: number; action: string; payload: Json }; Returns: Json }
      alumni_directory: { Args: never; Returns: Json }
      save_alumni_listing: { Args: { expected_revision: number; payload: Json }; Returns: Json }
      remove_alumni_listing: { Args: { target_id: string | null }; Returns: boolean }
      placements_map: { Args: never; Returns: Json }
      save_placement: { Args: { target_id: string | null; expected_revision: number; payload: Json }; Returns: Json }
      remove_placement: { Args: { target_id: string }; Returns: boolean }
      review_member_tool: { Args: { c: string; k: string; record_id: string; expected_revision: number; payload: Json }; Returns: Json }
      set_member_tool_reviewer: { Args: { c: string; k: string; target_user: string; enabled: boolean }; Returns: boolean }
      engagement_tracker: { Args: never; Returns: Json }
      engagement_leads_any: { Args: never; Returns: boolean }
      save_project_delivery: { Args: { target_project_id: string; expected_revision: number; payload: Json }; Returns: Json }
      set_project_health: { Args: { target_project_id: string; flag: string; note: string }; Returns: Json }
      set_project_lead: { Args: { target_project_id: string; expected_revision: number; target_user: string | null }; Returns: Json }
      client_closeout_overview: { Args: never; Returns: Json }
      create_client_feedback_link: { Args: { target_project_id: string; target_cycle_id: string }; Returns: Json }
      revoke_client_feedback_link: { Args: { target_project_id: string }; Returns: Json }
      client_feedback_form: { Args: { raw_token: string }; Returns: Json }
      submit_client_feedback: { Args: { raw_token: string; payload: Json }; Returns: boolean }
      member_standing: { Args: { target_cycle_id: string }; Returns: Json }
      member_standing_thresholds: { Args: { target_cycle_id: string }; Returns: Json }
      save_member_standing_thresholds: { Args: { target_cycle_id: string; expected_revision: number; min_attendance_pct: number; min_projects: number; require_onboarding: boolean }; Returns: Json }
      my_staffing_availability: { Args: { target_cycle_id: string }; Returns: Json }
      save_my_staffing_availability: { Args: { target_cycle_id: string; expected_revision: number; weekly_hours: number; skills: Json; preferred_project_ids: Json; notes: string }; Returns: Json }
      staffing_plan: { Args: { target_cycle_id: string }; Returns: Json }
      pipeline_rollup: { Args: { target_cycle_id: string }; Returns: Json }
      cycle_records_overview: { Args: { c: string }; Returns: Json }
      export_cycle_records: { Args: { c: string; section: string }; Returns: Json }
      archive_cycle_records: { Args: { c: string }; Returns: Json }
      retention_report: { Args: never; Returns: Json }
      save_retention_policy: { Args: { target_category: string; months: number | null; expected_revision: number }; Returns: Json }

      actor_can_read_colleague_profile: {
        Args: { target_user_id: string }
        Returns: boolean
      }
      actor_has_application_conflict: {
        Args: { target_application_id: string }
        Returns: boolean
      }
      actor_has_application_in_cycle: {
        Args: { target_cycle_id: string }
        Returns: boolean
      }
      actor_id: { Args: never; Returns: string }
      actor_is_assigned_evaluator: {
        Args: { target_application_id: string }
        Returns: boolean
      }
      actor_manages_application_cycle: {
        Args: { target_application_id: string }
        Returns: boolean
      }
      add_applicant: {
        Args: {
          applicant_contact: string
          applicant_name: string
          target_cycle_id: string
        }
        Returns: string
      }
      anonymize_archived_applicants: { Args: never; Returns: number }
      applicant_dashboard: {
        Args: never
        Returns: {
          applicant_name: string
          application_id: string
          cycle_name: string
          display_status: string
          has_resume: boolean
          offer_response: string
          released_at: string
          released_outcome: Database["rush"]["Enums"]["decision_outcome"]
          responses: Json
          survey_submitted: boolean
        }[]
      }
      applicant_prior_cycles: {
        Args: { target_application_id: string }
        Returns: Json
      }
      applicant_schedule: { Args: never; Returns: Json }
      application_portal_allows: { Args: { actor: string }; Returns: boolean }
      apply_hash_result: {
        Args: { target_application_id: string }
        Returns: string
      }
      apply_stage_hash_result:
        | { Args: { target_application_id: string }; Returns: string }
        | { Args: { expected_cycle_id: string; expected_stage: string; target_application_id: string }; Returns: string }
      apply_stage_hash_results:
        | { Args: { target_cycle_id: string }; Returns: number }
        | { Args: { expected_stage: string; target_cycle_id: string }; Returns: number }
      approve_decision: {
        Args: { target_decision_id: string }
        Returns: {
          approvals: number
          locked: boolean
        }[]
      }
      approve_screening_packet: {
        Args: { approved: boolean; target_packet_id: string }
        Returns: undefined
      }
      assign_case_group: {
        Args: { target_application_id: string; target_group_id: string }
        Returns: undefined
      }
      assign_evaluator: {
        Args: {
          target_application_id: string
          target_cycle_id: string
          target_evaluator_id: string
          target_round_id: string
        }
        Returns: string
      }
      attach_headshot: { Args: { target_path: string }; Returns: Json }
      attach_ready_resume: { Args: never; Returns: string }
      authorize_headshot_access: {
        Args: { target_application_id: string }
        Returns: string
      }
      authorize_resume_access: {
        Args: { target_application_id: string }
        Returns: string
      }
      authorize_take_home_review_file: {
        Args: { target_assignment_id: string; target_document_id: string }
        Returns: { object_path: string; file_name: string }[]
      }
      list_take_home_review_files: {
        Args: { target_assignment_id: string }
        Returns: { document_id: string; file_name: string }[]
      }
      begin_headshot_upload: { Args: { upload_extension?: string }; Returns: Json }
      begin_resume_upload: {
        Args: { upload_filename: string; upload_size: number }
        Returns: Json
      }
      board_can_view_resume: { Args: { target_path: string }; Returns: boolean }
      book_buddy_slot: { Args: { target_slot_id: string }; Returns: string }
      can_start_application: { Args: never; Returns: boolean }
      cancel_event: {
        Args: { cancellation_reason: string; target_event_id: string }
        Returns: undefined
      }
      cast_hash_vote:
        | { Args: { target_application_id: string; vote_note: string; vote_value: string | null }; Returns: boolean }
        | { Args: { expected_cycle_id: string; expected_stage: string; target_application_id: string; vote_note: string; vote_value: string | null }; Returns: boolean }
      check_in: { Args: { raw_token: string }; Returns: boolean }
      staff_assisted_check_in: {
        Args: {
          applicant_identifier: string
          reason_code: string
          target_event_id: string
        }
        Returns: Json
      }
      check_rate_limit: { Args: { p_bucket: string }; Returns: boolean }
      claim_reminder: {
        Args: {
          recipient_id: string
          reminder_kind: string
          subject_id: string
        }
        Returns: boolean
      }
      discard_speed_dating_group: {
        Args: { target_pair_id: string }
        Returns: Json
      }
      clone_cycle: {
        Args: { cycle_name: string; source_cycle_id: string }
        Returns: string
      }
      commit_screening_assignments: {
        Args: {
          commitment: string
          proposal: Json
          summary: Json
          target_batch_id: string
        }
        Returns: number
      }
      create_buddy_slot: {
        Args: {
          slot_ends_at: string
          slot_starts_at: string
          target_cycle_id: string
        }
        Returns: string
      }
      create_case_group: {
        Args: {
          group_name: string
          group_prompt?: string
          target_cycle_id: string
        }
        Returns: string
      }
      create_cycle: { Args: { cycle_name: string }; Returns: string }
      create_decision: {
        Args: {
          decision_reason: string
          target_application_id: string
          target_cycle_id: string
          target_outcome: Database["rush"]["Enums"]["decision_outcome"]
        }
        Returns: string
      }
      create_event: {
        Args: {
          closes_at: string
          event_ends_at?: string
          event_kind?: string
          event_location?: string
          event_name: string
          event_starts_at: string
          event_visibility?: string
          opens_at: string
          target_cycle_id: string
        }
        Returns: Json
      }
      create_event_slot: {
        Args: {
          slot_capacity?: number
          slot_ends_at: string
          slot_starts_at: string
          target_event_id: string
        }
        Returns: string
      }
      create_resume_upload: { Args: never; Returns: string }
      create_screening_batch: {
        Args: { reviewer_ids: string[]; target_cycle_id: string }
        Returns: string
      }
      cycle_application_questions: {
        Args: { target_cycle_id: string }
        Returns: Json
      }
      cycle_directory: { Args: { target_cycle_id: string }; Returns: Json }
      cycle_rubrics: { Args: { target_cycle_id: string }; Returns: Json }
      deactivate_cycle_membership: {
        Args: {
          revocation_reason: string
          target_cycle_id: string
          target_user_id: string
        }
        Returns: boolean
      }
      decision_notification_id: {
        Args: { target_decision_id: string }
        Returns: string
      }
      confirm_headshot_removal: {
        Args: { target_path: string }
        Returns: boolean
      }
      confirm_resume_removal: {
        Args: { target_path: string }
        Returns: boolean
      }
      declare_conflict: {
        Args: { conflict_reason: string; target_application_id: string }
        Returns: undefined
      }
      delete_case_group: {
        Args: { target_group_id: string }
        Returns: undefined
      }
      disable_external_identity: {
        Args: { identity_issuer: string; identity_subject: string }
        Returns: boolean
      }
      ensure_external_identity: {
        Args: {
          existing_app_user_id?: string
          identity_display_name: string
          identity_email: string
          identity_issuer: string
          identity_subject: string
        }
        Returns: string
      }
      reconcile_clerk_webhook: {
        Args: {
          existing_app_user_id?: string | null
          identity_display_name?: string | null
          identity_email?: string | null
          identity_issuer: string
          identity_subject: string
          webhook_event_id: string
          webhook_event_type: string
          webhook_occurred_at: string
        }
        Returns: string
      }
      event_cycle_id: { Args: { target_event_id: string }; Returns: string }
      event_for_token: {
        Args: { raw_token: string }
        Returns: {
          id: string
          is_open: boolean
          name: string
          starts_at: string
        }[]
      }
      event_grading_roster: {
        Args: { target_event_id: string }
        Returns: {
          applicant_name: string
          application_id: string
          impression_id: string
          note: string
          score: number
          tags: string[]
        }[]
      }
      export_attendance: {
        Args: { target_cycle_id: string }
        Returns: {
          applicant_code: string
          events_attended: number
          name: string
          status: Database["rush"]["Enums"]["application_status"]
        }[]
      }
      finalize_resume_upload: {
        Args: {
          actual_size: number
          content_sha256: string
          detected_page_count: number
          target_document_id: string
        }
        Returns: Json
      }
      form_case_groups: {
        Args: { group_size?: number; target_cycle_id: string }
        Returns: number
      }
      freeze_screening_batch: {
        Args: { target_batch_id: string }
        Returns: undefined
      }
      grant_membership: {
        Args: {
          target_cycle_id: string
          target_role: Database["rush"]["Enums"]["member_role"]
          target_user_id: string
        }
        Returns: string
      }
      has_cycle_capability: {
        Args: { capability: string; target_cycle_id: string }
        Returns: boolean
      }
      has_cycle_role: {
        Args: {
          allowed_roles: Database["rush"]["Enums"]["member_role"][]
          target_cycle_id: string
        }
        Returns: boolean
      }
      intake_schema: { Args: never; Returns: Json }
      open_hash_ballot: {
        Args: { expected_stage: string; target_application_id: string; target_cycle_id: string }
        Returns: boolean
      }
      seal_hash_ballot: {
        Args: { expected_stage: string; target_application_id: string; target_cycle_id: string }
        Returns: Json
      }
      reveal_hash_ballot: {
        Args: { expected_stage: string; target_application_id: string; target_cycle_id: string }
        Returns: Json
      }
      admin_hash_live: {
        Args: { target_cycle_id: string }
        Returns: Json
      }
      can_view_hash_live_split: {
        Args: { target_cycle_id: string }
        Returns: boolean
      }
      hash_live_split: {
        Args: { expected_stage: string; target_application_id: string; target_cycle_id: string }
        Returns: Json
      }
      pin_hash_live_observers: { Args: never; Returns: undefined }
      current_hash_stage: {
        Args: { target_cycle_id: string }
        Returns: string | null
      }
      hash_decision_readiness: {
        Args: { target_cycle_id: string }
        Returns: Json
      }
      hash_tally: {
        Args: { target_cycle_id: string }
        Returns: {
          application_id: string
          no_count: number
          outcome: string
          quorum: number
          total_votes: number
          unsure_count: number
          yes_count: number
        }[]
      }
      hash_ballot: {
        Args: { target_cycle_id: string }
        Returns: {
          class_year: string | null
          id: string
          major: string | null
          name: string
        }[]
      }
      hash_notes: {
        Args: { target_cycle_id: string }
        Returns: {
          application_id: string
          note: string
        }[]
      }
      hash_applicant_notes: {
        Args: { target_application_id: string }
        Returns: {
          note: string
          source: string
        }[]
      }
      is_active_screening_reviewer: {
        Args: { target_cycle_id: string }
        Returns: boolean
      }
      is_applicant: { Args: never; Returns: boolean }
      is_eligible_screening_reviewer: {
        Args: { target_cycle_id: string; target_user_id: string }
        Returns: boolean
      }
      log_message: {
        Args: {
          message_kind: string
          message_recipient: string
          message_subject: string
          target_application_id: string
          was_delivered: boolean
        }
        Returns: string
      }
      member_applicants: {
        Args: { target_cycle_id: string }
        Returns: {
          id: string
          name: string
        }[]
      }
      member_hash_live: {
        Args: { target_application_id: string; target_cycle_id: string | null }
        Returns: Json
      }
      my_grading_events: {
        Args: never
        Returns: {
          event_id: string
          event_name: string
          grading_open: boolean
          starts_at: string
        }[]
      }
      my_application_submission_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      my_headshot: { Args: Record<PropertyKey, never>; Returns: boolean }
      my_member_record: { Args: { target_cycle_id: string }; Returns: Json }
      my_offer_deadlines: { Args: never; Returns: Json }
      my_ready_resume: { Args: { target_path?: string }; Returns: Json }
      my_screening_queue: {
        Args: { target_cycle_id: string }
        Returns: {
          assignment_id: string
          assignment_status: string
          candidate_code: string
        }[]
      }
      my_speed_dating_pairs: {
        Args: { target_round_id: string }
        Returns: Json
      }
      my_speed_dating_roster: {
        Args: { target_round_id: string }
        Returns: Json
      }
      owns_application: {
        Args: { target_application_id: string }
        Returns: boolean
      }
      document_is_attached: { Args: { p_application_id: string; p_kind: string; p_path: string }; Returns: boolean }
      resume_catalog_state: { Args: { p_legacy_state: string }; Returns: string }
      peer_scores_released: { Args: { p_status: Database["rush"]["Enums"]["round_status"] }; Returns: boolean }
      pending_reminders: { Args: never; Returns: Json }
      pending_resume_upload: {
        Args: { target_document_id: string }
        Returns: Json
      }
      prepare_auth_migration: {
        Args: { expected_email: string; source_user_id: string }
        Returns: boolean
      }
      prepare_headshot_removal: {
        Args: { target_path: string }
        Returns: boolean
      }
      headshot_cleanup_target: {
        Args: { p_job_id: string; p_lease_token: string }
        Returns: string | null
      }
      resume_cleanup_target: {
        Args: { p_job_id: string; p_lease_token: string }
        Returns: string | null
      }
      prune_rate_limits: { Args: never; Returns: undefined }
      public_projects: { Args: never; Returns: Json }
      public_recruitment: { Args: never; Returns: Json }
      reassign_evaluator: {
        Args: { replacement_evaluator_id: string; target_assignment_id: string }
        Returns: string
      }
      rate_speed_dating_applicant: {
        Args: {
          note: string
          score: number | null
          target_application_id: string
          target_round_id: string
          target_session: number
        }
        Returns: Json
      }
      start_speed_dating_group: {
        Args: {
          target_application_ids: string[]
          target_round_id: string
          target_session?: number
          target_table?: number
        }
        Returns: Json
      }
      submit_speed_dating_pair: {
        Args: { submitted_members: Json; target_pair_id: string }
        Returns: Json
      }
      speed_dating_pair_setup: {
        Args: { target_round_id: string }
        Returns: Json
      }
      speed_dating_results: {
        Args: { target_round_id: string }
        Returns: Json
      }
      recuse_screening_assignment: {
        Args: { recusal_reason: string; target_assignment_id: string }
        Returns: undefined
      }
      reject_resume_upload: {
        Args: { rejection: string; target_document_id: string }
        Returns: string
      }
      release_decision: {
        Args: { target_decision_id: string }
        Returns: undefined
      }
      rate_group_case_applicant_v2: {
        Args: { target_round_id: string; target_application_id: string; scores: Json; note: string; expected_revision: string | null; mutation_id: string }
        Returns: Json
      }
      group_case_roster_v2: {
        Args: { target_round_id: string }
        Returns: Json
      }
      submit_evaluation_v2: {
        Args: { target_assignment_id: string; submitted_ratings: Json; submitted_evidence: string; expected_draft_revision: string | null }
        Returns: Json
      }
      get_screening_review_draft_v2: {
        Args: { target_assignment_id: string }
        Returns: Json
      }
      save_screening_review_draft_v2: {
        Args: { target_assignment_id: string; draft_ratings: Json; draft_evidence: string; draft_recommendation: string; expected_revision: string | null; mutation_id: string }
        Returns: Json
      }
      submit_screening_review_v2: {
        Args: { target_assignment_id: string; ratings: Json; review_evidence: string; review_recommendation: string; expected_draft_revision: string | null }
        Returns: Json
      }
      recuse_screening_assignment_v2: {
        Args: { target_assignment_id: string; recusal_reason: string }
        Returns: Json
      }
      get_evaluation_draft_v2: {
        Args: { target_assignment_id: string }
        Returns: Json
      }
      save_evaluation_draft_v2: {
        Args: { target_assignment_id: string; submitted_ratings: Json; submitted_evidence: string; expected_revision: string | null; mutation_id: string }
        Returns: Json
      }
      decision_evidence_diagnostics: {
        Args: { target_application_id: string }
        Returns: Json
      }
      decision_release_preflight: {
        Args: { target_cycle_id: string }
        Returns: Json
      }
      release_decision_batch: {
        Args: { target_cycle_id: string; expected_decisions: Json }
        Returns: Json
      }
      release_ready_decisions: {
        Args: { target_cycle_id: string }
        Returns: Json
      }
      recruitment_dashboard_summary: {
        Args: { target_cycle_id: string; upcoming_at: string }
        Returns: {
          rounds: Json
          next_event_id: string | null
          next_event_capacity: number
          next_event_rsvps: number
          referral_count: number
        }[]
      }
      release_reminder: {
        Args: {
          recipient_id: string
          reminder_kind: string
          subject_id: string
        }
        Returns: undefined
      }
      resolve_provisioning_incident: {
        Args: { target_incident_id: string }
        Returns: undefined
      }
      respond_to_offer: {
        Args: { accept: boolean; target_application_id: string }
        Returns: undefined
      }
      restore_cycle_membership: {
        Args: { target_cycle_id: string; target_user_id: string }
        Returns: boolean
      }
      retire_pending_resume_upload: {
        Args: { document_id: string }
        Returns: boolean
      }
      retry_notification: {
        Args: { target_notification_id: string }
        Returns: undefined
      }
      rotate_event_token: { Args: { target_event_id: string }; Returns: string }
      rsvp_slot: { Args: { target_slot_id: string }; Returns: string }
      save_application_draft: { Args: { payload: Json }; Returns: string }
      round_close_summary: {
        Args: { target_round_id: string }
        Returns: Json
      }
      screening_admin_overview: {
        Args: { target_cycle_id: string }
        Returns: Json
      }
      screening_assignment_detail: {
        Args: { target_assignment_id: string }
        Returns: Json
      }
      screening_assignment_inputs: {
        Args: { target_batch_id: string }
        Returns: Json
      }
      seed_cycle_questions: {
        Args: { target_cycle_id: string }
        Returns: undefined
      }
      set_applicant_profile: {
        Args: {
          accessibility_notes?: string
          college?: string
          grad_term?: string
          uniqname?: string
        }
        Returns: undefined
      }
      set_application_questions: {
        Args: { questions: Json; target_cycle_id: string }
        Returns: number
      }
      set_application_status: {
        Args: {
          next_status: Database["rush"]["Enums"]["application_status"]
          target_application_id: string
        }
        Returns: undefined
      }
      open_hash_stage: {
        Args: { quorum: number; stage: string; target_cycle_id: string }
        Returns: undefined
      }
      close_hash_stage: {
        Args: { target_cycle_id: string }
        Returns: undefined
      }
      set_hash_presenting: {
        Args: { target_application_id: string | null; target_cycle_id: string }
        Returns: undefined
      }
      set_coffee_chat_status: {
        Args: { matched_member?: string; new_status: string; request_id: string }
        Returns: undefined
      }
      set_cycle_status: {
        Args: {
          next_status: Database["rush"]["Enums"]["cycle_status"]
          target_cycle_id: string
        }
        Returns: undefined
      }
      set_cycle_application_window: {
        Args: {
          application_closes_at: string
          application_opens_at: string
          target_cycle_id: string
        }
        Returns: Json
      }
      set_decision_preview: {
        Args: { preview_text: string; target_decision_id: string }
        Returns: undefined
      }
      set_event_grading: {
        Args: { enabled: boolean; target_event_id: string }
        Returns: undefined
      }
      set_membership_role: {
        Args: {
          target_cycle_id: string
          target_role: Database["rush"]["Enums"]["member_role"]
          target_user_id: string
        }
        Returns: string
      }
      set_offer_deadline: {
        // The canonical RPC explicitly accepts null to clear the deadline.
        Args: { expires_at: string | null; target_application_id: string }
        Returns: boolean
      }
      set_project_staffing: {
        Args: { members: Json; target_project_id: string }
        Returns: number
      }
      set_referral_status: {
        Args: { next_status: string; target_referral_id: string }
        Returns: boolean
      }
      set_round_status: {
        Args: {
          next_status: Database["rush"]["Enums"]["round_status"]
          target_round_id: string
        }
        Returns: undefined
      }
      set_rubric_criteria: {
        Args: { criteria: Json; target_round_id: string }
        Returns: string
      }
      stale_pending_resume_uploads: {
        Args: { older_than?: string }
        Returns: {
          document_id: string
          object_path: string
        }[]
      }
      submit_application: {
        Args: {
          accessibility_notes?: string
          answers?: Json
          applicant_contact: string
          applicant_name: string
          class_year?: string
          college?: string
          consent?: boolean
          grad_term?: string
          linkedin_url?: string
          major?: string
          phone?: string
          preferred_name?: string
          resume_storage_path?: string
          uniqname?: string
        }
        Returns: Json
      }
      submit_application_reliable: {
        Args: {
          accessibility_notes?: string
          answers?: Json
          applicant_contact: string
          applicant_name: string
          class_year?: string
          college?: string
          consent?: boolean
          grad_term?: string
          linkedin_url?: string
          major?: string
          phone?: string
          preferred_name?: string
          resume_storage_path?: string
          uniqname?: string
        }
        Returns: Json
      }
      submit_application_v2: {
        Args: {
          expected_revision: string | null
          cycle_id: string
          accessibility_notes?: string
          answers?: Json
          applicant_contact: string
          applicant_name: string
          class_year?: string
          college?: string
          consent?: boolean
          grad_term?: string
          linkedin_url?: string
          major?: string
          phone?: string
          preferred_name?: string
          resume_storage_path?: string
          uniqname?: string
        }
        Returns: Json
      }
      submit_application_self_test: {
        Args: { applicant_contact: string; applicant_name: string }
        Returns: string
      }
      submit_evaluation: {
        Args: {
          submitted_evidence?: string
          submitted_ratings: Json
          target_assignment_id: string
        }
        Returns: {
          evaluation_id: string
          score: number
        }[]
      }
      submit_event_impression: {
        Args: {
          impression_note: string
          impression_score: number
          impression_tags: string[]
          target_application_id: string
          target_event_id: string
        }
        Returns: string
      }
      submit_interest: {
        Args: {
          class_year?: string
          email: string
          full_name: string
          how_heard?: string
          uniqname?: string
        }
        Returns: string
      }
      submit_process_survey: {
        Args: {
          score: number
          survey_note?: string
          target_application_id: string
        }
        Returns: undefined
      }
      submit_referral: {
        Args: {
          referral_email: string
          referral_name: string
          referral_reason: string
          referral_year_major: string
          target_cycle_id: string
        }
        Returns: string
      }
      submit_screening_review: {
        Args: {
          ratings: Json
          review_evidence: string
          review_recommendation: string
          target_assignment_id: string
        }
        Returns: number
      }
      transition_cycle: {
        Args: {
          p_command_id: string
          p_cycle_id: string
          p_expected_status: string
          p_override_reason?: string
          p_to: string
        }
        Returns: Json
      }
      transition_round: {
        Args: {
          p_command_id: string
          p_expected_status: string
          p_override_reason?: string
          p_round_id: string
          p_to: string
        }
        Returns: Json
      }
      unassign_case_group: {
        Args: { target_application_id: string; target_group_id: string }
        Returns: undefined
      }
      unassign_evaluator: {
        Args: { target_assignment_id: string }
        Returns: boolean
      }
      update_event: {
        Args: {
          closes_at: string
          event_ends_at: string
          event_kind: string
          event_location: string
          event_name: string
          event_starts_at: string
          event_visibility: string
          opens_at: string
          target_event_id: string
        }
        Returns: undefined
      }
      update_my_profile: {
        Args: {
          bio: string
          display_name: string
          grad_term: string
          major: string
          position_title: string
        }
        Returns: boolean
      }
      update_screening_packet_content: {
        Args: { revised_content: Json; target_packet_id: string }
        Returns: undefined
      }
      upsert_project: { Args: { project: Json }; Returns: string }
      verify_full_workflow: {
        Args: { applicant_id: string; owner_id: string; panel_id: string }
        Returns: undefined
      }
      withdraw_application: {
        Args: { target_application_id: string }
        Returns: boolean
      }
    }
    Enums: {
      application_status:
        | "DRAFT"
        | "SUBMITTED"
        | "NEEDS_INFO"
        | "ELIGIBLE"
        | "INVITED"
        | "GROUP_CASE"
        | "IN_PROCESS"
        | "FINAL_REVIEW"
        | "OFFERED"
        | "WAITLISTED"
        | "REJECTED"
        | "WITHDRAWN"
      assignment_status:
        | "ASSIGNED"
        | "IN_PROGRESS"
        | "SUBMITTED"
        | "LOCKED"
        | "RECUSED"
        | "MISSED"
      cycle_status:
        | "DRAFT"
        | "OPEN"
        | "IN_PROCESS"
        | "DECISION_LOCK"
        | "CLOSED"
        | "ARCHIVED"
      decision_outcome: "OFFER" | "WAITLIST" | "REJECT" | "PROCEDURAL_REVIEW"
      decision_status:
        | "PENDING"
        | "APPROVED"
        | "LOCKED"
        | "RELEASED"
        | "SUPERSEDED"
      evaluation_status:
        | "DRAFT"
        | "SUBMITTED"
        | "LOCKED"
        | "SUPERSEDED"
        | "VOID"
      event_status: "DRAFT" | "PUBLISHED" | "CLOSED" | "CANCELLED"
      job_status: "QUEUED" | "RUNNING" | "DONE" | "DEAD"
      member_role:
        | "MEMBER"
        | "BOARD"
        | "PANEL"
        | "OWNER"
        | "RECRUITMENT_COMMITTEE"
      round_status:
        | "DRAFT"
        | "PUBLISHED"
        | "ACTIVE"
        | "FROZEN"
        | "FINALIZED"
        | "ARCHIVED"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  rush: {
    Enums: {
      application_status: [
        "DRAFT",
        "SUBMITTED",
        "NEEDS_INFO",
        "ELIGIBLE",
        "INVITED",
        "GROUP_CASE",
        "IN_PROCESS",
        "FINAL_REVIEW",
        "OFFERED",
        "WAITLISTED",
        "REJECTED",
        "WITHDRAWN",
      ],
      assignment_status: [
        "ASSIGNED",
        "IN_PROGRESS",
        "SUBMITTED",
        "LOCKED",
        "RECUSED",
        "MISSED",
      ],
      cycle_status: [
        "DRAFT",
        "OPEN",
        "IN_PROCESS",
        "DECISION_LOCK",
        "CLOSED",
        "ARCHIVED",
      ],
      decision_outcome: ["OFFER", "WAITLIST", "REJECT", "PROCEDURAL_REVIEW"],
      decision_status: [
        "PENDING",
        "APPROVED",
        "LOCKED",
        "RELEASED",
        "SUPERSEDED",
      ],
      evaluation_status: ["DRAFT", "SUBMITTED", "LOCKED", "SUPERSEDED", "VOID"],
      event_status: ["DRAFT", "PUBLISHED", "CLOSED", "CANCELLED"],
      job_status: ["QUEUED", "RUNNING", "DONE", "DEAD"],
      member_role: [
        "MEMBER",
        "BOARD",
        "PANEL",
        "OWNER",
        "RECRUITMENT_COMMITTEE",
      ],
      round_status: [
        "DRAFT",
        "PUBLISHED",
        "ACTIVE",
        "FROZEN",
        "FINALIZED",
        "ARCHIVED",
      ],
    },
  },
} as const
