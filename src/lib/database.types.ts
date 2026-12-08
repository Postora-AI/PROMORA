// Generated from the read-only PROMORA Staging schema (project ref nppeoxaamraysxxrgiak).
// Snapshot only: regenerate and review whenever the canonical schema changes.
// Do not use this file as evidence that staging is production-ready.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      ai_credit_transactions: {
        Row: {
          balance_after: number | null
          created_at: string
          delta: number
          id: string
          reason: string | null
          request_id: string | null
          reverses_transaction_id: string | null
          subject_user_id: string | null
          usage_amount: number | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          balance_after?: number | null
          created_at?: string
          delta: number
          id?: string
          reason?: string | null
          request_id?: string | null
          reverses_transaction_id?: string | null
          subject_user_id?: string | null
          usage_amount?: number | null
          workspace_id: string
        }
        Update: {
          balance_after?: number | null
          created_at?: string
          delta?: number
          id?: string
          reason?: string | null
          request_id?: string | null
          reverses_transaction_id?: string | null
          subject_user_id?: string | null
          usage_amount?: number | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_credit_transactions_reverses_transaction_id_fkey"
            columns: ["reverses_transaction_id"]
            isOneToOne: false
            referencedRelation: "ai_credit_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_credit_transactions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_generation_requests: {
        Row: {
          actor_id: string
          created_at: string
          credit_transaction_id: string | null
          error_code: string | null
          id: string
          prompt_hash: string
          request_id: string
          result: Json | null
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          credit_transaction_id?: string | null
          error_code?: string | null
          id?: string
          prompt_hash: string
          request_id: string
          result?: Json | null
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          actor_id?: string
          created_at?: string
          credit_transaction_id?: string | null
          error_code?: string | null
          id?: string
          prompt_hash?: string
          request_id?: string
          result?: Json | null
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_generation_requests_credit_transaction_id_fkey"
            columns: ["credit_transaction_id"]
            isOneToOne: false
            referencedRelation: "ai_credit_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_generation_requests_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_tasks: {
        Row: {
          actor_id: string | null
          completed_at: string | null
          created_at: string
          credits_used: number | null
          daily_posts: number | null
          daily_videos: number | null
          end_date: string | null
          error_code: string | null
          id: string
          instruction: string
          plan: NonNullable<Json>
          platforms: string | null
          progress: number | null
          publishing_mode: string | null
          start_date: string | null
          status: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          completed_at?: string | null
          created_at?: string
          credits_used?: number | null
          daily_posts?: number | null
          daily_videos?: number | null
          end_date?: string | null
          error_code?: string | null
          id?: string
          instruction: string
          plan?: NonNullable<Json>
          platforms?: string | null
          progress?: number | null
          publishing_mode?: string | null
          start_date?: string | null
          status?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          actor_id?: string | null
          completed_at?: string | null
          created_at?: string
          credits_used?: number | null
          daily_posts?: number | null
          daily_videos?: number | null
          end_date?: string | null
          error_code?: string | null
          id?: string
          instruction?: string
          plan?: NonNullable<Json>
          platforms?: string | null
          progress?: number | null
          publishing_mode?: string | null
          start_date?: string | null
          status?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_tasks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          actor_role: string | null
          created_at: string
          id: string
          target: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_role?: string | null
          created_at?: string
          id?: string
          target?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_role?: string | null
          created_at?: string
          id?: string
          target?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      brand_profiles: {
        Row: {
          brand_colors: string | null
          brand_tone: string | null
          business_name: string | null
          content_preferences: string | null
          description: string | null
          industry: string | null
          location: string | null
          marketing_objectives: string | null
          preferred_language: string | null
          products_services: string | null
          target_audience: string | null
          updated_at: string
          website: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          brand_colors?: string | null
          brand_tone?: string | null
          business_name?: string | null
          content_preferences?: string | null
          description?: string | null
          industry?: string | null
          location?: string | null
          marketing_objectives?: string | null
          preferred_language?: string | null
          products_services?: string | null
          target_audience?: string | null
          updated_at?: string
          website?: string | null
          workspace_id: string
        }
        Update: {
          brand_colors?: string | null
          brand_tone?: string | null
          business_name?: string | null
          content_preferences?: string | null
          description?: string | null
          industry?: string | null
          location?: string | null
          marketing_objectives?: string | null
          preferred_language?: string | null
          products_services?: string | null
          target_audience?: string | null
          updated_at?: string
          website?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "brand_profiles_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      client_content_assignments: {
        Row: {
          assigned_by: string
          client_user_id: string
          content_item_id: string
          created_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string
          client_user_id: string
          content_item_id: string
          created_at?: string
          workspace_id: string
        }
        Update: {
          assigned_by?: string
          client_user_id?: string
          content_item_id?: string
          created_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_assignment_content_fk"
            columns: ["workspace_id", "content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "client_assignment_member_fk"
            columns: ["workspace_id", "client_user_id"]
            isOneToOne: false
            referencedRelation: "workspace_members"
            referencedColumns: ["workspace_id", "user_id"]
          },
        ]
      }
      content_items: {
        Row: {
          caption: string | null
          content_type: string
          created_at: string
          hashtags: string | null
          id: string
          media_asset_id: string | null
          platform: string
          publishing_mode: string
          scheduled_at: string | null
          status: string
          title: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          content_type?: string
          created_at?: string
          hashtags?: string | null
          id?: string
          media_asset_id?: string | null
          platform?: string
          publishing_mode?: string
          scheduled_at?: string | null
          status?: string
          title?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          caption?: string | null
          content_type?: string
          created_at?: string
          hashtags?: string | null
          id?: string
          media_asset_id?: string | null
          platform?: string
          publishing_mode?: string
          scheduled_at?: string | null
          status?: string
          title?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_items_media_fk"
            columns: ["media_asset_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      content_reviews: {
        Row: {
          client_user_id: string
          content_item_id: string
          created_at: string
          decision: string
          feedback: string | null
          id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          client_user_id: string
          content_item_id: string
          created_at?: string
          decision: string
          feedback?: string | null
          id?: string
          workspace_id: string
        }
        Update: {
          client_user_id?: string
          content_item_id?: string
          created_at?: string
          decision?: string
          feedback?: string | null
          id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_reviews_content_fk"
            columns: ["workspace_id", "content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "content_reviews_member_fk"
            columns: ["workspace_id", "client_user_id"]
            isOneToOne: false
            referencedRelation: "workspace_members"
            referencedColumns: ["workspace_id", "user_id"]
          },
        ]
      }
      media_asset_inspections: {
        Row: {
          actual_size_bytes: number | null
          created_at: string
          detected_content_type: string | null
          expected_content_type: string
          expected_size_bytes: number
          failure_reason: string | null
          media_id: string
          updated_at: string
          validated_at: string | null
          validation_status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actual_size_bytes?: number | null
          created_at?: string
          detected_content_type?: string | null
          expected_content_type: string
          expected_size_bytes: number
          failure_reason?: string | null
          media_id: string
          updated_at?: string
          validated_at?: string | null
          validation_status?: string
          workspace_id: string
        }
        Update: {
          actual_size_bytes?: number | null
          created_at?: string
          detected_content_type?: string | null
          expected_content_type?: string
          expected_size_bytes?: number
          failure_reason?: string | null
          media_id?: string
          updated_at?: string
          validated_at?: string | null
          validation_status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "media_asset_inspections_media_id_fkey"
            columns: ["media_id"]
            isOneToOne: true
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_asset_inspections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      media_assets: {
        Row: {
          created_at: string
          id: string
          kind: string
          prompt: string | null
          storage_key: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          prompt?: string | null
          storage_key?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          prompt?: string | null
          storage_key?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "media_assets_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_oauth_sessions: {
        Row: {
          actor_id: string
          candidates_ciphertext: string | null
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          platform: string
          selection_claimed_at: string | null
          state_hash: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          candidates_ciphertext?: string | null
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          platform: string
          selection_claimed_at?: string | null
          state_hash: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          actor_id?: string
          candidates_ciphertext?: string | null
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          platform?: string
          selection_claimed_at?: string | null
          state_hash?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meta_oauth_sessions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          is_read: boolean
          kind: string | null
          title: string | null
          user_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          kind?: string | null
          title?: string | null
          user_id?: string | null
          workspace_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          kind?: string | null
          title?: string | null
          user_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          role: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          role?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          role?: string
        }
        Relationships: []
      }
      publishing_jobs: {
        Row: {
          attempts: number
          completed_at: string | null
          content_id: string | null
          created_at: string
          error_detail: string | null
          id: string
          idempotency_key: string
          lease_expires_at: string | null
          lease_token: string | null
          provider_permalink: string | null
          provider_post_id: string | null
          published_at: string | null
          run_at: string | null
          social_account_id: string | null
          started_at: string | null
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          completed_at?: string | null
          content_id?: string | null
          created_at?: string
          error_detail?: string | null
          id?: string
          idempotency_key?: string
          lease_expires_at?: string | null
          lease_token?: string | null
          provider_permalink?: string | null
          provider_post_id?: string | null
          published_at?: string | null
          run_at?: string | null
          social_account_id?: string | null
          started_at?: string | null
          status?: string
          workspace_id: string
        }
        Update: {
          attempts?: number
          completed_at?: string | null
          content_id?: string | null
          created_at?: string
          error_detail?: string | null
          id?: string
          idempotency_key?: string
          lease_expires_at?: string | null
          lease_token?: string | null
          provider_permalink?: string | null
          provider_post_id?: string | null
          published_at?: string | null
          run_at?: string | null
          social_account_id?: string | null
          started_at?: string | null
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "publishing_jobs_content_id_fkey"
            columns: ["content_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "publishing_jobs_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: false
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "publishing_jobs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      social_accounts: {
        Row: {
          created_at: string
          display_name: string | null
          external_account_id: string
          id: string
          platform: string
          publishing_mode: string
          status: string
          token_expires_at: string | null
          token_ref: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          external_account_id: string
          id?: string
          platform: string
          publishing_mode?: string
          status?: string
          token_expires_at?: string | null
          token_ref?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          external_account_id?: string
          id?: string
          platform?: string
          publishing_mode?: string
          status?: string
          token_expires_at?: string | null
          token_ref?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_accounts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      social_token_vault: {
        Row: {
          created_at: string
          encrypted_token: string
          id: string
          social_account_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          encrypted_token: string
          id?: string
          social_account_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          encrypted_token?: string
          id?: string
          social_account_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_token_vault_social_account_id_fkey"
            columns: ["social_account_id"]
            isOneToOne: true
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_token_vault_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          current_period_end: string | null
          gateway_customer_ref: string | null
          plan: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          current_period_end?: string | null
          gateway_customer_ref?: string | null
          plan?: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          current_period_end?: string | null
          gateway_customer_ref?: string | null
          plan?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      user_entitlements: {
        Row: {
          feature_overrides: NonNullable<Json>
          unlimited_credits: boolean
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          feature_overrides?: NonNullable<Json>
          unlimited_credits?: boolean
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          feature_overrides?: NonNullable<Json>
          unlimited_credits?: boolean
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      workspace_entitlements: {
        Row: {
          feature_overrides: NonNullable<Json>
          unlimited_credits: boolean
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          feature_overrides?: NonNullable<Json>
          unlimited_credits?: boolean
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          feature_overrides?: NonNullable<Json>
          unlimited_credits?: boolean
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_entitlements_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_members: {
        Row: {
          created_at: string
          role: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          role?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          role?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          id: string
          name: string
          owner_id: string
          plan: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          owner_id: string
          plan?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          owner_id?: string
          plan?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_adjust_user_credits: {
        Args: {
          p_delta: number
          p_reason?: string
          p_user_id: string
          p_workspace_id: string
        }
        Returns: {
          new_balance: number
          transaction_id: string
        }[]
      }
      admin_adjust_workspace_credits: {
        Args: { p_delta: number; p_reason?: string; p_workspace_id: string }
        Returns: {
          new_balance: number
          transaction_id: string
        }[]
      }
      admin_find_user_by_email: {
        Args: { p_email: string }
        Returns: {
          email: string
          full_name: string
          primary_workspace_id: string
          user_id: string
        }[]
      }
      admin_get_user_credit_balance: {
        Args: { p_user_id: string; p_workspace_id: string }
        Returns: number
      }
      admin_get_workspace_entitlement_summary: {
        Args: { p_workspace_id: string }
        Returns: {
          credit_balance: number
          feature_overrides: Json
          unlimited_credits: boolean
        }[]
      }
      admin_set_user_entitlements: {
        Args: {
          p_feature_overrides: Json
          p_unlimited_credits: boolean
          p_user_id: string
        }
        Returns: undefined
      }
      admin_set_workspace_entitlements: {
        Args: {
          p_feature_overrides: Json
          p_unlimited_credits: boolean
          p_workspace_id: string
        }
        Returns: undefined
      }
      claim_due_publishing_jobs: {
        Args: { p_lease_seconds?: number; p_limit?: number }
        Returns: {
          attempts: number
          completed_at: string | null
          content_id: string | null
          created_at: string
          error_detail: string | null
          id: string
          idempotency_key: string
          lease_expires_at: string | null
          lease_token: string | null
          provider_permalink: string | null
          provider_post_id: string | null
          published_at: string | null
          run_at: string | null
          social_account_id: string | null
          started_at: string | null
          status: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "publishing_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      complete_publishing_job: {
        Args: {
          p_job_id: string
          p_lease_token: string
          p_provider_permalink?: string
          p_provider_post_id: string
          p_workspace_id: string
        }
        Returns: boolean
      }
      consume_workspace_ai_credits: {
        Args: {
          p_amount: number
          p_reason?: string
          p_request_id: string
          p_workspace_id: string
        }
        Returns: {
          balance_after: number
          transaction_id: string
        }[]
      }
      disconnect_meta_social_account: {
        Args: { p_social_account_id: string; p_workspace_id: string }
        Returns: boolean
      }
      fail_publishing_job: {
        Args: {
          p_error_code: string
          p_job_id: string
          p_lease_token: string
          p_retry_after_seconds?: number
          p_workspace_id: string
        }
        Returns: string
      }
      get_publishing_worker_secret: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_workspace_entitlements: {
        Args: { p_workspace_id: string }
        Returns: {
          feature_overrides: Json
          unlimited_credits: boolean
        }[]
      }
      recover_stale_ai_generation_request: {
        Args: { p_request_id: string; p_workspace_id: string }
        Returns: {
          outcome: string
          recovered: boolean
        }[]
      }
      refund_workspace_ai_credits: {
        Args: { p_debit_transaction_id: string; p_reason?: string }
        Returns: {
          balance_after: number
          transaction_id: string
        }[]
      }
      save_meta_social_account: {
        Args: {
          p_display_name: string
          p_encrypted_token: string
          p_external_account_id: string
          p_platform: string
          p_workspace_id: string
        }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
