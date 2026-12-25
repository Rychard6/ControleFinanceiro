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
    PostgrestVersion: "17.2"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      accounts: {
        Row: {
          counts_towards_free_cash: boolean
          created_at: string
          created_by: string
          household_id: string
          id: string
          initial_balance_cents: number
          initial_benefit_balance_cents: number
          initial_va_balance_cents: number
          initial_vr_balance_cents: number
          is_archived: boolean
          name: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          counts_towards_free_cash?: boolean
          created_at?: string
          created_by?: string
          household_id: string
          id?: string
          initial_balance_cents?: number
          initial_benefit_balance_cents?: number
          initial_va_balance_cents?: number
          initial_vr_balance_cents?: number
          is_archived?: boolean
          name: string
          type: string
          updated_at?: string
        }
        Update: {
          counts_towards_free_cash?: boolean
          created_at?: string
          created_by?: string
          household_id?: string
          id?: string
          initial_balance_cents?: number
          initial_benefit_balance_cents?: number
          initial_va_balance_cents?: number
          initial_vr_balance_cents?: number
          is_archived?: boolean
          name?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "accounts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          allowed_wallets: string[]
          color: string
          created_at: string
          created_by: string
          household_id: string
          icon: string
          id: string
          is_archived: boolean
          name: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed_wallets?: string[]
          color?: string
          created_at?: string
          created_by?: string
          household_id: string
          icon?: string
          id?: string
          is_archived?: boolean
          name: string
          type: string
          updated_at?: string
        }
        Update: {
          allowed_wallets?: string[]
          color?: string
          created_at?: string
          created_by?: string
          household_id?: string
          icon?: string
          id?: string
          is_archived?: boolean
          name?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "categories_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      goal_contributions: {
        Row: {
          amount_cents: number
          created_at: string
          created_by: string
          goal_id: string
          household_id: string
          id: string
          note: string
          occurred_on: string
          wallet_type: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          created_by?: string
          goal_id: string
          household_id: string
          id?: string
          note?: string
          occurred_on?: string
          wallet_type?: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          created_by?: string
          goal_id?: string
          household_id?: string
          id?: string
          note?: string
          occurred_on?: string
          wallet_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "goal_contributions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goal_contributions_goal_household_fkey"
            columns: ["goal_id", "household_id"]
            isOneToOne: false
            referencedRelation: "goals"
            referencedColumns: ["id", "household_id"]
          },
          {
            foreignKeyName: "goal_contributions_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      goals: {
        Row: {
          color: string
          created_at: string
          created_by: string
          household_id: string
          icon: string
          id: string
          is_completed: boolean
          monthly_target_cents: number | null
          target_amount_cents: number
          target_date: string | null
          title: string
          updated_at: string
          wallet_type: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          created_by?: string
          household_id: string
          icon?: string
          id?: string
          is_completed?: boolean
          monthly_target_cents?: number | null
          target_amount_cents: number
          target_date?: string | null
          title: string
          updated_at?: string
          wallet_type?: string
        }
        Update: {
          color?: string
          created_at?: string
          created_by?: string
          household_id?: string
          icon?: string
          id?: string
          is_completed?: boolean
          monthly_target_cents?: number | null
          target_amount_cents?: number
          target_date?: string | null
          title?: string
          updated_at?: string
          wallet_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "goals_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goals_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      household_invites: {
        Row: {
          accepted_at: string | null
          created_at: string
          created_by: string
          expires_at: string
          household_id: string
          id: string
          invited_email: string
          revoked_at: string | null
          revoked_by: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          created_by: string
          expires_at?: string
          household_id: string
          id?: string
          invited_email: string
          revoked_at?: string | null
          revoked_by?: string | null
          token_hash: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          created_by?: string
          expires_at?: string
          household_id?: string
          id?: string
          invited_email?: string
          revoked_at?: string | null
          revoked_by?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_invites_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "household_invites_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "household_invites_revoked_by_fkey"
            columns: ["revoked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      household_members: {
        Row: {
          can_create_transactions: boolean
          can_edit_transactions: boolean
          can_manage_balance: boolean
          can_manage_categories: boolean
          household_id: string
          joined_at: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          can_create_transactions?: boolean
          can_edit_transactions?: boolean
          can_manage_balance?: boolean
          can_manage_categories?: boolean
          household_id: string
          joined_at?: string
          role?: string
          user_id: string
        }
        Update: {
          can_create_transactions?: boolean
          can_edit_transactions?: boolean
          can_manage_balance?: boolean
          can_manage_categories?: boolean
          household_id?: string
          joined_at?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_members_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "household_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      households: {
        Row: {
          created_at: string
          created_by: string
          currency: string
          id: string
          name: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          currency?: string
          id?: string
          name: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          currency?: string
          id?: string
          name?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "households_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      recurring_items: {
        Row: {
          amount_cents: number
          category_id: string | null
          created_at: string
          created_by: string
          description: string
          due_day: number
          duration_months: number | null
          ends_on: string | null
          household_id: string
          id: string
          is_paused: boolean
          kind: string
          series_id: string
          starts_on: string
          updated_at: string
          wallet_type: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          category_id?: string | null
          created_at?: string
          created_by?: string
          description: string
          due_day: number
          duration_months?: number | null
          ends_on?: string | null
          household_id: string
          id?: string
          is_paused?: boolean
          kind: string
          series_id?: string
          starts_on: string
          updated_at?: string
          wallet_type?: string
        }
        Update: {
          amount_cents?: number
          category_id?: string | null
          created_at?: string
          created_by?: string
          description?: string
          due_day?: number
          duration_months?: number | null
          ends_on?: string | null
          household_id?: string
          id?: string
          is_paused?: boolean
          kind?: string
          series_id?: string
          starts_on?: string
          updated_at?: string
          wallet_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_items_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_occurrences: {
        Row: {
          competence_month: string
          created_at: string
          due_on: string
          household_id: string
          id: string
          recurring_item_id: string
          status: string
          transaction_id: string | null
        }
        ComputedFields: never
        Insert: {
          competence_month: string
          created_at?: string
          due_on: string
          household_id: string
          id?: string
          recurring_item_id: string
          status?: string
          transaction_id?: string | null
        }
        Update: {
          competence_month?: string
          created_at?: string
          due_on?: string
          household_id?: string
          id?: string
          recurring_item_id?: string
          status?: string
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recurring_occurrences_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_occurrences_recurring_item_id_fkey"
            columns: ["recurring_item_id"]
            isOneToOne: false
            referencedRelation: "recurring_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_occurrences_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: true
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      spending_limits: {
        Row: {
          amount_cents: number
          category_id: string | null
          created_at: string
          created_by: string
          household_id: string
          id: string
          is_active: boolean
          updated_at: string
          wallet_type: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          category_id?: string | null
          created_at?: string
          created_by?: string
          household_id: string
          id?: string
          is_active?: boolean
          updated_at?: string
          wallet_type: string
        }
        Update: {
          amount_cents?: number
          category_id?: string | null
          created_at?: string
          created_by?: string
          household_id?: string
          id?: string
          is_active?: boolean
          updated_at?: string
          wallet_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "spending_limits_category_household_fkey"
            columns: ["category_id", "household_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id", "household_id"]
          },
          {
            foreignKeyName: "spending_limits_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spending_limits_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      transaction_splits: {
        Row: {
          created_at: string
          household_id: string
          id: string
          share_cents: number
          transaction_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          household_id: string
          id?: string
          share_cents: number
          transaction_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          household_id?: string
          id?: string
          share_cents?: number
          transaction_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_splits_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_splits_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_splits_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          account_id: string
          amount_cents: number
          category_id: string | null
          created_at: string
          created_by: string
          description: string
          destination_account_id: string | null
          household_id: string
          id: string
          idempotency_key: string | null
          occurred_on: string
          ownership_type: string
          paid_by: string
          status: string
          type: string
          updated_at: string
          wallet_type: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount_cents: number
          category_id?: string | null
          created_at?: string
          created_by?: string
          description?: string
          destination_account_id?: string | null
          household_id: string
          id?: string
          idempotency_key?: string | null
          occurred_on?: string
          ownership_type?: string
          paid_by?: string
          status?: string
          type: string
          updated_at?: string
          wallet_type?: string
        }
        Update: {
          account_id?: string
          amount_cents?: number
          category_id?: string | null
          created_at?: string
          created_by?: string
          description?: string
          destination_account_id?: string | null
          household_id?: string
          id?: string
          idempotency_key?: string | null
          occurred_on?: string
          ownership_type?: string
          paid_by?: string
          status?: string
          type?: string
          updated_at?: string
          wallet_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_destination_account_id_fkey"
            columns: ["destination_account_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_destination_account_id_fkey"
            columns: ["destination_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      account_balances: {
        Row: {
          counts_towards_free_cash: boolean | null
          current_balance_cents: number | null
          current_benefit_balance_cents: number | null
          current_va_balance_cents: number | null
          current_vr_balance_cents: number | null
          household_id: string | null
          id: string | null
          initial_balance_cents: number | null
          initial_benefit_balance_cents: number | null
          initial_va_balance_cents: number | null
          initial_vr_balance_cents: number | null
          is_archived: boolean | null
          name: string | null
          type: string | null
        }
        ComputedFields: never
        Insert: {
          counts_towards_free_cash?: boolean | null
          current_balance_cents?: never
          current_benefit_balance_cents?: never
          current_va_balance_cents?: never
          current_vr_balance_cents?: never
          household_id?: string | null
          id?: string | null
          initial_balance_cents?: number | null
          initial_benefit_balance_cents?: number | null
          initial_va_balance_cents?: number | null
          initial_vr_balance_cents?: number | null
          is_archived?: boolean | null
          name?: string | null
          type?: string | null
        }
        Update: {
          counts_towards_free_cash?: boolean | null
          current_balance_cents?: never
          current_benefit_balance_cents?: never
          current_va_balance_cents?: never
          current_vr_balance_cents?: never
          household_id?: string | null
          id?: string | null
          initial_balance_cents?: number | null
          initial_benefit_balance_cents?: number | null
          initial_va_balance_cents?: number | null
          initial_vr_balance_cents?: number | null
          is_archived?: boolean | null
          name?: string | null
          type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "accounts_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      accept_household_invite: { Args: { p_token: string }; Returns: string }
      create_household: { Args: { p_name: string }; Returns: string }
      create_household_invite: {
        Args: { p_email: string; p_household_id: string }
        Returns: string
      }
      create_transaction: {
        Args: {
          p_account_id: string
          p_amount_cents: number
          p_category_id?: string
          p_description?: string
          p_destination_account_id?: string
          p_household_id: string
          p_idempotency_key?: string
          p_occurred_on?: string
          p_ownership_type?: string
          p_paid_by?: string
          p_splits?: Json
          p_status?: string
          p_type: string
        }
        Returns: string
      }
      create_transaction_with_wallet: {
        Args: {
          p_account_id: string
          p_amount_cents: number
          p_category_id: string
          p_description: string
          p_destination_account_id: string
          p_household_id: string
          p_idempotency_key: string
          p_occurred_on: string
          p_ownership_type: string
          p_paid_by: string
          p_splits: Json
          p_status: string
          p_type: string
          p_wallet_type: string
        }
        Returns: string
      }
      create_wallet_transaction: {
        Args: {
          p_account_id: string
          p_amount_cents: number
          p_category_id?: string
          p_description?: string
          p_destination_account_id?: string
          p_household_id: string
          p_idempotency_key?: string
          p_occurred_on?: string
          p_ownership_type?: string
          p_paid_by?: string
          p_splits?: Json
          p_status?: string
          p_type: string
          p_wallet_type: string
        }
        Returns: string
      }
      ensure_household_setup: {
        Args: { p_household_id: string }
        Returns: string
      }
      has_household_permission: {
        Args: { p_household_id: string; p_permission: string }
        Returns: boolean
      }
      is_household_admin: { Args: { p_household_id: string }; Returns: boolean }
      is_household_member: {
        Args: { p_household_id: string }
        Returns: boolean
      }
      materialize_recurring_occurrences: {
        Args: { p_competence_month: string; p_household_id: string }
        Returns: number
      }
      restore_household_backup: {
        Args: { p_household_id: string; p_payload: Json }
        Returns: number
      }
      revoke_household_invite: {
        Args: { p_invite_id: string }
        Returns: undefined
      }
      save_recurring_item: {
        Args: {
          p_amount_cents: number
          p_category_id: string | null
          p_description: string
          p_due_day: number
          p_duration_months: number | null
          p_effective_month: string
          p_household_id: string
          p_item_id: string | null
          p_kind: string
        }
        Returns: string
      }
      save_wallet_recurring_item: {
        Args: {
          p_amount_cents: number
          p_category_id: string | null
          p_description: string
          p_due_day: number
          p_duration_months: number | null
          p_effective_month: string
          p_household_id: string
          p_item_id: string | null
          p_kind: string
          p_wallet_type: string
        }
        Returns: string
      }
      seed_default_categories: {
        Args: { p_household_id: string }
        Returns: undefined
      }
      set_recurring_item_paused: {
        Args: { p_item_id: string; p_paused: boolean }
        Returns: undefined
      }
      shares_household_with: {
        Args: { p_other_user_id: string }
        Returns: boolean
      }
      stop_recurring_item: {
        Args: { p_effective_month: string; p_item_id: string }
        Returns: undefined
      }
      update_member_permissions: {
        Args: {
          p_can_create_transactions: boolean
          p_can_edit_transactions: boolean
          p_can_manage_balance: boolean
          p_can_manage_categories: boolean
          p_household_id: string
          p_target_user_id: string
        }
        Returns: undefined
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
