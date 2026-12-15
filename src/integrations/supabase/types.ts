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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      app_config: {
        Row: {
          key: string
          value: string
        }
        Insert: {
          key: string
          value: string
        }
        Update: {
          key?: string
          value?: string
        }
        Relationships: []
      }
      blocked_users: {
        Row: {
          blocked_user_id: string
          created_at: string
          id: string
          user_id: string
        }
        Insert: {
          blocked_user_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          blocked_user_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocked_users_blocked_user_id_fkey"
            columns: ["blocked_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocked_users_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dictionary: {
        Row: {
          meaning: string
          word: string
        }
        Insert: {
          meaning: string
          word: string
        }
        Update: {
          meaning?: string
          word?: string
        }
        Relationships: []
      }
      emoji_reactions: {
        Row: {
          created_at: string
          emoji: string
          game_id: string
          id: string
          seen: boolean
          sender_id: string
        }
        Insert: {
          created_at?: string
          emoji: string
          game_id: string
          id?: string
          seen?: boolean
          sender_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          game_id?: string
          id?: string
          seen?: boolean
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "emoji_reactions_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      friendships: {
        Row: {
          created_at: string
          friend_id: string
          id: string
          status: string
          user_id: string
        }
        Insert: {
          created_at?: string
          friend_id: string
          id?: string
          status: string
          user_id: string
        }
        Update: {
          created_at?: string
          friend_id?: string
          id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "friendships_friend_id_fkey"
            columns: ["friend_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      game_chat_reads: {
        Row: {
          created_at: string
          game_id: string
          id: string
          last_read_at: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          game_id: string
          id?: string
          last_read_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          game_id?: string
          id?: string
          last_read_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_chat_reads_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      game_guesses: {
        Row: {
          created_at: string
          crossover_feedback: Json | null
          feedback: Json
          game_id: string
          guess: string
          id: string
          is_chain_solved: boolean
          is_correct: boolean
          points_awarded: number | null
          user_id: string
          word_id: string
        }
        Insert: {
          created_at?: string
          crossover_feedback?: Json | null
          feedback: Json
          game_id: string
          guess: string
          id?: string
          is_chain_solved?: boolean
          is_correct: boolean
          points_awarded?: number | null
          user_id: string
          word_id: string
        }
        Update: {
          created_at?: string
          crossover_feedback?: Json | null
          feedback?: Json
          game_id?: string
          guess?: string
          id?: string
          is_chain_solved?: boolean
          is_correct?: boolean
          points_awarded?: number | null
          user_id?: string
          word_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_guesses_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_guesses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_guesses_word_id_fkey"
            columns: ["word_id"]
            isOneToOne: false
            referencedRelation: "game_words"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_guesses_word_id_fkey"
            columns: ["word_id"]
            isOneToOne: false
            referencedRelation: "game_words_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      game_messages: {
        Row: {
          created_at: string
          game_id: string
          id: string
          message: string
          user_id: string
        }
        Insert: {
          created_at?: string
          game_id: string
          id?: string
          message: string
          user_id: string
        }
        Update: {
          created_at?: string
          game_id?: string
          id?: string
          message?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_messages_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_messages_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      game_participants: {
        Row: {
          game_id: string
          id: string
          joined_at: string
          resigned: boolean
          score: number
          status: string
          turn_order: number | null
          user_id: string
        }
        Insert: {
          game_id: string
          id?: string
          joined_at?: string
          resigned?: boolean
          score?: number
          status?: string
          turn_order?: number | null
          user_id: string
        }
        Update: {
          game_id?: string
          id?: string
          joined_at?: string
          resigned?: boolean
          score?: number
          status?: string
          turn_order?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_participants_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      game_themes: {
        Row: {
          badge_label: string | null
          banner_headline: string | null
          banner_image_path: string | null
          banner_subtext: string | null
          created_at: string
          created_by: string | null
          description: string | null
          end_date: string
          gameboard_banner_path: string | null
          id: string
          is_active: boolean
          start_date: string
          title: string
          updated_at: string
          words: string[]
        }
        Insert: {
          badge_label?: string | null
          banner_headline?: string | null
          banner_image_path?: string | null
          banner_subtext?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_date?: string
          gameboard_banner_path?: string | null
          id?: string
          is_active?: boolean
          start_date?: string
          title: string
          updated_at?: string
          words?: string[]
        }
        Update: {
          badge_label?: string | null
          banner_headline?: string | null
          banner_image_path?: string | null
          banner_subtext?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_date?: string
          gameboard_banner_path?: string | null
          id?: string
          is_active?: boolean
          start_date?: string
          title?: string
          updated_at?: string
          words?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "game_themes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      game_words: {
        Row: {
          created_at: string
          direction: string
          game_id: string
          id: string
          is_solved: boolean
          points: number
          solved_by_user_id: string | null
          start_col: number
          start_row: number
          word: string
        }
        Insert: {
          created_at?: string
          direction: string
          game_id: string
          id?: string
          is_solved?: boolean
          points: number
          solved_by_user_id?: string | null
          start_col: number
          start_row: number
          word: string
        }
        Update: {
          created_at?: string
          direction?: string
          game_id?: string
          id?: string
          is_solved?: boolean
          points?: number
          solved_by_user_id?: string | null
          start_col?: number
          start_row?: number
          word?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_words_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_words_solved_by_user_id_fkey"
            columns: ["solved_by_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      games: {
        Row: {
          board_seed: string
          created_at: string
          created_by: string | null
          current_turn_user_id: string | null
          dictionary: string
          evil_mode: boolean
          id: string
          last_expiry_warning_at: string | null
          max_players: number
          stats_recorded: boolean
          status: string
          theme_id: string | null
          updated_at: string
        }
        Insert: {
          board_seed: string
          created_at?: string
          created_by?: string | null
          current_turn_user_id?: string | null
          dictionary?: string
          evil_mode?: boolean
          id?: string
          last_expiry_warning_at?: string | null
          max_players?: number
          stats_recorded?: boolean
          status: string
          theme_id?: string | null
          updated_at?: string
        }
        Update: {
          board_seed?: string
          created_at?: string
          created_by?: string | null
          current_turn_user_id?: string | null
          dictionary?: string
          evil_mode?: boolean
          id?: string
          last_expiry_warning_at?: string | null
          max_players?: number
          stats_recorded?: boolean
          status?: string
          theme_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "games_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "games_current_turn_user_id_fkey"
            columns: ["current_turn_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "games_theme_id_fkey"
            columns: ["theme_id"]
            isOneToOne: false
            referencedRelation: "game_themes"
            referencedColumns: ["id"]
          },
        ]
      }
      invite_links: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          token: string
          used_at: string | null
          used_by: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          token: string
          used_at?: string | null
          used_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          token?: string
          used_at?: string | null
          used_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invite_links_used_by_fkey"
            columns: ["used_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invite_links_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      match_history: {
        Row: {
          created_at: string
          ended_at: string
          game_id: string | null
          id: string
          player_a_id: string
          player_a_score: number
          player_a_words: number
          player_b_id: string
          player_b_score: number
          player_b_words: number
          winner_id: string | null
        }
        Insert: {
          created_at?: string
          ended_at?: string
          game_id?: string | null
          id?: string
          player_a_id: string
          player_a_score?: number
          player_a_words?: number
          player_b_id: string
          player_b_score?: number
          player_b_words?: number
          winner_id?: string | null
        }
        Update: {
          created_at?: string
          ended_at?: string
          game_id?: string | null
          id?: string
          player_a_id?: string
          player_a_score?: number
          player_a_words?: number
          player_b_id?: string
          player_b_score?: number
          player_b_words?: number
          winner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "match_history_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: true
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_history_player_a_id_fkey"
            columns: ["player_a_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_history_player_b_id_fkey"
            columns: ["player_b_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          created_at: string
          id: string
          reminder_delay_minutes: number
          turn_notifications: boolean
          turn_reminders: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          reminder_delay_minutes?: number
          turn_notifications?: boolean
          turn_reminders?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          reminder_delay_minutes?: number
          turn_notifications?: boolean
          turn_reminders?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      player_stats: {
        Row: {
          best_score: number
          correct_guesses: number
          created_at: string
          draws: number
          games_played: number
          id: string
          losses: number
          total_points: number
          updated_at: string
          user_id: string
          wins: number
        }
        Insert: {
          best_score?: number
          correct_guesses?: number
          created_at?: string
          draws?: number
          games_played?: number
          id?: string
          losses?: number
          total_points?: number
          updated_at?: string
          user_id: string
          wins?: number
        }
        Update: {
          best_score?: number
          correct_guesses?: number
          created_at?: string
          draws?: number
          games_played?: number
          id?: string
          losses?: number
          total_points?: number
          updated_at?: string
          user_id?: string
          wins?: number
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          hide_from_search: boolean
          id: string
          updated_at: string
          username: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          hide_from_search?: boolean
          id: string
          updated_at?: string
          username: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          hide_from_search?: boolean
          id?: string
          updated_at?: string
          username?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          created_at: string
          device_label: string | null
          id: string
          subscription: Json
          user_id: string
        }
        Insert: {
          created_at?: string
          device_label?: string | null
          id?: string
          subscription: Json
          user_id: string
        }
        Update: {
          created_at?: string
          device_label?: string | null
          id?: string
          subscription?: Json
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_suspensions: {
        Row: {
          created_at: string
          reason: string
          suspended_by: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          reason: string
          suspended_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          reason?: string
          suspended_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_suspensions_suspended_by_fkey"
            columns: ["suspended_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_suspensions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      game_words_safe: {
        Row: {
          created_at: string | null
          direction: string | null
          game_id: string | null
          id: string | null
          is_solved: boolean | null
          points: number | null
          solved_by_user_id: string | null
          start_col: number | null
          start_row: number | null
          word: string | null
          word_length: number | null
        }
        Insert: {
          created_at?: string | null
          direction?: string | null
          game_id?: string | null
          id?: string | null
          is_solved?: boolean | null
          points?: number | null
          solved_by_user_id?: string | null
          start_col?: number | null
          start_row?: number | null
          word?: never
          word_length?: never
        }
        Update: {
          created_at?: string | null
          direction?: string | null
          game_id?: string | null
          id?: string | null
          is_solved?: boolean | null
          points?: number | null
          solved_by_user_id?: string | null
          start_col?: number | null
          start_row?: number | null
          word?: never
          word_length?: never
        }
        Relationships: [
          {
            foreignKeyName: "game_words_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_words_solved_by_user_id_fkey"
            columns: ["solved_by_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      unregister_native_push: {
        Args: {
          p_installation_id: string
          p_user_id: string
        }
        Returns: undefined
      }
      register_native_push: {
        Args: {
          p_provider: string
          p_device_token: string
          p_installation_id: string
          p_environment: string
        }
        Returns: undefined
      }
      _force_resign: {
        Args: { p_game_id: string; p_user_id: string }
        Returns: undefined
      }
      _get_notify_secret: { Args: never; Returns: string }
      _record_match_history: { Args: { p_game_id: string }; Returns: undefined }
      _submit_game_guess_core: {
        Args: { p_game_id: string; p_guess: string; p_word_id: string }
        Returns: Json
      }
      accept_game_invite: {
        Args: { p_participant_id: string }
        Returns: undefined
      }
      admin_set_suspension: {
        Args: { p_reason?: string; p_suspend: boolean; p_user_id: string }
        Returns: Json
      }
      claim_invite_token: { Args: { p_token: string }; Returns: Json }
      cleanup_expired_games: { Args: never; Returns: undefined }
      expire_stale_games: { Args: never; Returns: undefined }
      get_admin_dashboard_stats: { Args: never; Returns: Json }
      get_badge_count: { Args: { p_user_id: string }; Returns: number }
      get_game_letter_counts: { Args: { p_game_id: string }; Returns: Json }
      get_letter_multiplier: {
        Args: { p_col: number; p_row: number }
        Returns: number
      }
      get_scrabble_letter_value: { Args: { p_letter: string }; Returns: number }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_suspended: { Args: { _user_id: string }; Returns: boolean }
      is_user_in_game: {
        Args: { _game_id: string; _user_id: string }
        Returns: boolean
      }
      lookup_user_by_username: { Args: { p_username: string }; Returns: string }
      next_turn_user_id: {
        Args: { p_current: string; p_game_id: string }
        Returns: string
      }
      pass_turn: { Args: { p_game_id: string }; Returns: Json }
      record_game_stats: { Args: { p_game_id: string }; Returns: undefined }
      resign_game: { Args: { p_game_id: string }; Returns: Json }
      search_users_by_username: {
        Args: { p_query: string }
        Returns: {
          avatar_url: string
          display_name: string
          id: string
          username: string
        }[]
      }
      set_user_admin: {
        Args: { p_is_admin: boolean; p_user_id: string }
        Returns: Json
      }
      submit_game_guess: {
        Args: { p_game_id: string; p_guess: string; p_word_id: string }
        Returns: Json
      }
      theme_players_used: {
        Args: { p_theme_id: string; p_user_ids: string[] }
        Returns: string[]
      }
      warn_expiring_games: { Args: never; Returns: undefined }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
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
    Enums: {
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
