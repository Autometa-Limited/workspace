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
      _backup_dedup_block_comments_2026_05_15: {
        Row: {
          attachments: Json | null
          author_id: string | null
          block_id: string | null
          content: Json | null
          created_at: string | null
          end_offset: number | null
          id: string | null
          org_id: string | null
          page_id: string | null
          parent_comment_id: string | null
          quoted_text: string | null
          resolved: boolean | null
          resolved_at: string | null
          resolved_by: string | null
          start_offset: number | null
          updated_at: string | null
        }
        Insert: {
          attachments?: Json | null
          author_id?: string | null
          block_id?: string | null
          content?: Json | null
          created_at?: string | null
          end_offset?: number | null
          id?: string | null
          org_id?: string | null
          page_id?: string | null
          parent_comment_id?: string | null
          quoted_text?: string | null
          resolved?: boolean | null
          resolved_at?: string | null
          resolved_by?: string | null
          start_offset?: number | null
          updated_at?: string | null
        }
        Update: {
          attachments?: Json | null
          author_id?: string | null
          block_id?: string | null
          content?: Json | null
          created_at?: string | null
          end_offset?: number | null
          id?: string | null
          org_id?: string | null
          page_id?: string | null
          parent_comment_id?: string | null
          quoted_text?: string | null
          resolved?: boolean | null
          resolved_at?: string | null
          resolved_by?: string | null
          start_offset?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      _migrations: {
        Row: {
          applied_at: string | null
          checksum: string | null
          execution_time_ms: number | null
          id: number
          name: string
        }
        Insert: {
          applied_at?: string | null
          checksum?: string | null
          execution_time_ms?: number | null
          id?: number
          name: string
        }
        Update: {
          applied_at?: string | null
          checksum?: string | null
          execution_time_ms?: number | null
          id?: number
          name?: string
        }
        Relationships: []
      }
      activity_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string | null
          entity_id: string
          entity_type: string
          id: string
          metadata: Json | null
          new_value: Json | null
          old_value: Json | null
          org_id: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string | null
          entity_id: string
          entity_type: string
          id?: string
          metadata?: Json | null
          new_value?: Json | null
          old_value?: Json | null
          org_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string | null
          entity_id?: string
          entity_type?: string
          id?: string
          metadata?: Json | null
          new_value?: Json | null
          old_value?: Json | null
          org_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "activity_log_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_conversations: {
        Row: {
          archived_at: string | null
          created_at: string | null
          id: string
          org_id: string
          person_id: string
          title: string | null
          updated_at: string | null
        }
        Insert: {
          archived_at?: string | null
          created_at?: string | null
          id?: string
          org_id: string
          person_id: string
          title?: string | null
          updated_at?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string | null
          id?: string
          org_id?: string
          person_id?: string
          title?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_conversations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_conversations_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_conversations_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
        ]
      }
      agent_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string | null
          id: string
          provider: string | null
          role: string
          tool_calls: Json | null
        }
        Insert: {
          content?: string
          conversation_id: string
          created_at?: string | null
          id?: string
          provider?: string | null
          role: string
          tool_calls?: Json | null
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string | null
          id?: string
          provider?: string | null
          role?: string
          tool_calls?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "agent_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      api_keys: {
        Row: {
          auth_user_id: string | null
          created_at: string
          expires_at: string | null
          id: string
          is_active: boolean
          is_personal: boolean
          key_hash: string
          key_prefix: string
          last_used_at: string | null
          name: string
          org_id: string | null
          person_id: string | null
          scope_level: string
          scoped_org_ids: string[] | null
        }
        Insert: {
          auth_user_id?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          is_active?: boolean
          is_personal?: boolean
          key_hash: string
          key_prefix: string
          last_used_at?: string | null
          name?: string
          org_id?: string | null
          person_id?: string | null
          scope_level?: string
          scoped_org_ids?: string[] | null
        }
        Update: {
          auth_user_id?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          is_active?: boolean
          is_personal?: boolean
          key_hash?: string
          key_prefix?: string
          last_used_at?: string | null
          name?: string
          org_id?: string | null
          person_id?: string | null
          scope_level?: string
          scoped_org_ids?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "api_keys_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "api_keys_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "api_keys_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
        ]
      }
      backup_2026_05_04_database_properties_legacy_db_id: {
        Row: {
          database_id: string | null
          id: string | null
        }
        Insert: {
          database_id?: string | null
          id?: string | null
        }
        Update: {
          database_id?: string | null
          id?: string | null
        }
        Relationships: []
      }
      backup_2026_05_04_database_properties_legacy_fk: {
        Row: {
          id: string | null
          legacy_database_id: string | null
          workspace_database_id: string | null
        }
        Insert: {
          id?: string | null
          legacy_database_id?: string | null
          workspace_database_id?: string | null
        }
        Update: {
          id?: string | null
          legacy_database_id?: string | null
          workspace_database_id?: string | null
        }
        Relationships: []
      }
      backup_2026_05_04_database_row_values: {
        Row: {
          id: string | null
          property_id: string | null
          row_id: string | null
          value: Json | null
        }
        Insert: {
          id?: string | null
          property_id?: string | null
          row_id?: string | null
          value?: Json | null
        }
        Update: {
          id?: string | null
          property_id?: string | null
          row_id?: string | null
          value?: Json | null
        }
        Relationships: []
      }
      backup_2026_05_04_database_views_legacy_db_id: {
        Row: {
          database_id: string | null
          id: string | null
        }
        Insert: {
          database_id?: string | null
          id?: string | null
        }
        Update: {
          database_id?: string | null
          id?: string | null
        }
        Relationships: []
      }
      backup_2026_05_04_database_views_legacy_fk: {
        Row: {
          id: string | null
          legacy_database_id: string | null
          workspace_database_id: string | null
        }
        Insert: {
          id?: string | null
          legacy_database_id?: string | null
          workspace_database_id?: string | null
        }
        Update: {
          id?: string | null
          legacy_database_id?: string | null
          workspace_database_id?: string | null
        }
        Relationships: []
      }
      backup_pre_migration_database_properties: {
        Row: {
          created_at: string | null
          database_id: string | null
          id: string | null
          name: string | null
          options: Json | null
          position: number | null
          type: string | null
        }
        Insert: {
          created_at?: string | null
          database_id?: string | null
          id?: string | null
          name?: string | null
          options?: Json | null
          position?: number | null
          type?: string | null
        }
        Update: {
          created_at?: string | null
          database_id?: string | null
          id?: string | null
          name?: string | null
          options?: Json | null
          position?: number | null
          type?: string | null
        }
        Relationships: []
      }
      backup_pre_migration_database_row_values: {
        Row: {
          id: string | null
          property_id: string | null
          row_id: string | null
          value: Json | null
        }
        Insert: {
          id?: string | null
          property_id?: string | null
          row_id?: string | null
          value?: Json | null
        }
        Update: {
          id?: string | null
          property_id?: string | null
          row_id?: string | null
          value?: Json | null
        }
        Relationships: []
      }
      backup_pre_migration_database_views: {
        Row: {
          config: Json | null
          created_at: string | null
          database_id: string | null
          id: string | null
          name: string | null
          position: number | null
          type: string | null
        }
        Insert: {
          config?: Json | null
          created_at?: string | null
          database_id?: string | null
          id?: string | null
          name?: string | null
          position?: number | null
          type?: string | null
        }
        Update: {
          config?: Json | null
          created_at?: string | null
          database_id?: string | null
          id?: string | null
          name?: string | null
          position?: number | null
          type?: string | null
        }
        Relationships: []
      }
      backup_pre_migration_page_comments: {
        Row: {
          attachments: Json | null
          author_id: string | null
          content: string | null
          created_at: string | null
          id: string | null
          page_id: string | null
          parent_comment_id: string | null
          quoted_text: string | null
          resolved: boolean | null
          updated_at: string | null
        }
        Insert: {
          attachments?: Json | null
          author_id?: string | null
          content?: string | null
          created_at?: string | null
          id?: string | null
          page_id?: string | null
          parent_comment_id?: string | null
          quoted_text?: string | null
          resolved?: boolean | null
          updated_at?: string | null
        }
        Update: {
          attachments?: Json | null
          author_id?: string | null
          content?: string | null
          created_at?: string | null
          id?: string | null
          page_id?: string | null
          parent_comment_id?: string | null
          quoted_text?: string | null
          resolved?: boolean | null
          updated_at?: string | null
        }
        Relationships: []
      }
      backup_pre_migration_workspace_pages: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          content: Json | null
          content_after: Json | null
          cover_url: string | null
          created_at: string | null
          created_by: string | null
          icon: string | null
          id: string | null
          is_archived: boolean | null
          org_id: string | null
          page_type: string | null
          parent_id: string | null
          position: number | null
          teamspace_id: string | null
          threads_yjs_state: string | null
          title: string | null
          updated_at: string | null
        }
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          content?: Json | null
          content_after?: Json | null
          cover_url?: string | null
          created_at?: string | null
          created_by?: string | null
          icon?: string | null
          id?: string | null
          is_archived?: boolean | null
          org_id?: string | null
          page_type?: string | null
          parent_id?: string | null
          position?: number | null
          teamspace_id?: string | null
          threads_yjs_state?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          content?: Json | null
          content_after?: Json | null
          cover_url?: string | null
          created_at?: string | null
          created_by?: string | null
          icon?: string | null
          id?: string | null
          is_archived?: boolean | null
          org_id?: string | null
          page_type?: string | null
          parent_id?: string | null
          position?: number | null
          teamspace_id?: string | null
          threads_yjs_state?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      backup_pre_migration_workspace_teamspaces: {
        Row: {
          created_at: string | null
          created_by: string | null
          description: string | null
          icon: string | null
          id: string | null
          name: string | null
          org_id: string | null
          position: number | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string | null
          name?: string | null
          org_id?: string | null
          position?: number | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string | null
          name?: string | null
          org_id?: string | null
          position?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      block_comments: {
        Row: {
          attachments: Json
          author_id: string
          block_id: string | null
          content: Json
          created_at: string
          end_offset: number | null
          id: string
          org_id: string
          page_id: string
          parent_comment_id: string | null
          quoted_text: string | null
          resolved: boolean
          resolved_at: string | null
          resolved_by: string | null
          start_offset: number | null
          updated_at: string
        }
        Insert: {
          attachments?: Json
          author_id: string
          block_id?: string | null
          content: Json
          created_at?: string
          end_offset?: number | null
          id?: string
          org_id: string
          page_id: string
          parent_comment_id?: string | null
          quoted_text?: string | null
          resolved?: boolean
          resolved_at?: string | null
          resolved_by?: string | null
          start_offset?: number | null
          updated_at?: string
        }
        Update: {
          attachments?: Json
          author_id?: string
          block_id?: string | null
          content?: Json
          created_at?: string
          end_offset?: number | null
          id?: string
          org_id?: string
          page_id?: string
          parent_comment_id?: string | null
          quoted_text?: string | null
          resolved?: boolean
          resolved_at?: string | null
          resolved_by?: string | null
          start_offset?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "block_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "block_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "block_comments_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "block_comments_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "block_comments_parent_comment_id_fkey"
            columns: ["parent_comment_id"]
            isOneToOne: false
            referencedRelation: "block_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "block_comments_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "block_comments_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
        ]
      }
      block_permissions: {
        Row: {
          access: Database["public"]["Enums"]["access_level"]
          block_id: string
          created_at: string
          expires_at: string | null
          granted_by: string | null
          id: string
          org_id: string
          principal_id: string | null
          principal_type: Database["public"]["Enums"]["principal_type"]
        }
        Insert: {
          access: Database["public"]["Enums"]["access_level"]
          block_id: string
          created_at?: string
          expires_at?: string | null
          granted_by?: string | null
          id?: string
          org_id: string
          principal_id?: string | null
          principal_type: Database["public"]["Enums"]["principal_type"]
        }
        Update: {
          access?: Database["public"]["Enums"]["access_level"]
          block_id?: string
          created_at?: string
          expires_at?: string | null
          granted_by?: string | null
          id?: string
          org_id?: string
          principal_id?: string | null
          principal_type?: Database["public"]["Enums"]["principal_type"]
        }
        Relationships: [
          {
            foreignKeyName: "block_permissions_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "workspace_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "block_permissions_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "block_permissions_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "block_permissions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      block_reactions: {
        Row: {
          block_id: string | null
          comment_id: string | null
          created_at: string
          emoji: string
          id: string
          org_id: string
          user_id: string
        }
        Insert: {
          block_id?: string | null
          comment_id?: string | null
          created_at?: string
          emoji: string
          id?: string
          org_id: string
          user_id: string
        }
        Update: {
          block_id?: string | null
          comment_id?: string | null
          created_at?: string
          emoji?: string
          id?: string
          org_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "block_reactions_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "workspace_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "block_reactions_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "block_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "block_reactions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "block_reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "block_reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
        ]
      }
      block_references: {
        Row: {
          created_at: string
          id: string
          org_id: string
          ref_type: Database["public"]["Enums"]["reference_type"]
          source_block_id: string
          target_block_id: string | null
          target_database_id: string | null
          target_page_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          ref_type: Database["public"]["Enums"]["reference_type"]
          source_block_id: string
          target_block_id?: string | null
          target_database_id?: string | null
          target_page_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          ref_type?: Database["public"]["Enums"]["reference_type"]
          source_block_id?: string
          target_block_id?: string | null
          target_database_id?: string | null
          target_page_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "block_references_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "block_references_source_block_id_fkey"
            columns: ["source_block_id"]
            isOneToOne: false
            referencedRelation: "workspace_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "block_references_target_block_id_fkey"
            columns: ["target_block_id"]
            isOneToOne: false
            referencedRelation: "workspace_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "block_references_target_database_id_fkey"
            columns: ["target_database_id"]
            isOneToOne: false
            referencedRelation: "workspace_databases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "block_references_target_page_id_fkey"
            columns: ["target_page_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      blockers: {
        Row: {
          archived_at: string | null
          blocked_team_id: string | null
          blocking_person_id: string | null
          blocking_team_id: string | null
          created_at: string | null
          description: string | null
          id: string
          impacted_company_kr_id: string | null
          impacted_company_okr_id: string | null
          impacted_team_kr_id: string | null
          impacted_team_okr_id: string | null
          org_id: string | null
          owner_id: string | null
          previous_task_status: string | null
          priority: Database["public"]["Enums"]["blocker_priority"] | null
          reporter_id: string | null
          resolution_notes: string | null
          resolved_at: string | null
          status: Database["public"]["Enums"]["blocker_status"] | null
          target_resolution_date: string | null
          task_id: string | null
          title: string
          updated_at: string | null
        }
        Insert: {
          archived_at?: string | null
          blocked_team_id?: string | null
          blocking_person_id?: string | null
          blocking_team_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          impacted_company_kr_id?: string | null
          impacted_company_okr_id?: string | null
          impacted_team_kr_id?: string | null
          impacted_team_okr_id?: string | null
          org_id?: string | null
          owner_id?: string | null
          previous_task_status?: string | null
          priority?: Database["public"]["Enums"]["blocker_priority"] | null
          reporter_id?: string | null
          resolution_notes?: string | null
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["blocker_status"] | null
          target_resolution_date?: string | null
          task_id?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          archived_at?: string | null
          blocked_team_id?: string | null
          blocking_person_id?: string | null
          blocking_team_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          impacted_company_kr_id?: string | null
          impacted_company_okr_id?: string | null
          impacted_team_kr_id?: string | null
          impacted_team_okr_id?: string | null
          org_id?: string | null
          owner_id?: string | null
          previous_task_status?: string | null
          priority?: Database["public"]["Enums"]["blocker_priority"] | null
          reporter_id?: string | null
          resolution_notes?: string | null
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["blocker_status"] | null
          target_resolution_date?: string | null
          task_id?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "blockers_blocked_team_id_fkey"
            columns: ["blocked_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_blocked_team_id_fkey"
            columns: ["blocked_team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
          {
            foreignKeyName: "blockers_blocking_person_id_fkey"
            columns: ["blocking_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_blocking_person_id_fkey"
            columns: ["blocking_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "blockers_blocking_team_id_fkey"
            columns: ["blocking_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_blocking_team_id_fkey"
            columns: ["blocking_team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
          {
            foreignKeyName: "blockers_impacted_company_kr_id_fkey"
            columns: ["impacted_company_kr_id"]
            isOneToOne: false
            referencedRelation: "company_key_results"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_impacted_company_okr_id_fkey"
            columns: ["impacted_company_okr_id"]
            isOneToOne: false
            referencedRelation: "company_okrs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_impacted_team_kr_id_fkey"
            columns: ["impacted_team_kr_id"]
            isOneToOne: false
            referencedRelation: "team_key_results"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_impacted_team_okr_id_fkey"
            columns: ["impacted_team_okr_id"]
            isOneToOne: false
            referencedRelation: "team_okrs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "blockers_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "blockers_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      company_key_results: {
        Row: {
          archived_at: string | null
          created_at: string | null
          current_value: number | null
          display_order: number | null
          due_date: string | null
          id: string
          notes: string | null
          okr_id: string | null
          org_id: string | null
          owner_id: string | null
          period_id: string | null
          start_value: number | null
          status: Database["public"]["Enums"]["okr_status"] | null
          target_value: number
          title: string
          unit: string | null
          updated_at: string | null
        }
        Insert: {
          archived_at?: string | null
          created_at?: string | null
          current_value?: number | null
          display_order?: number | null
          due_date?: string | null
          id?: string
          notes?: string | null
          okr_id?: string | null
          org_id?: string | null
          owner_id?: string | null
          period_id?: string | null
          start_value?: number | null
          status?: Database["public"]["Enums"]["okr_status"] | null
          target_value: number
          title: string
          unit?: string | null
          updated_at?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string | null
          current_value?: number | null
          display_order?: number | null
          due_date?: string | null
          id?: string
          notes?: string | null
          okr_id?: string | null
          org_id?: string | null
          owner_id?: string | null
          period_id?: string | null
          start_value?: number | null
          status?: Database["public"]["Enums"]["okr_status"] | null
          target_value?: number
          title?: string
          unit?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_key_results_okr_id_fkey"
            columns: ["okr_id"]
            isOneToOne: false
            referencedRelation: "company_okrs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_key_results_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_key_results_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_key_results_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "company_key_results_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "periods"
            referencedColumns: ["id"]
          },
        ]
      }
      company_okrs: {
        Row: {
          archived_at: string | null
          closed_at: string | null
          closing_remarks: string | null
          created_at: string | null
          description: string | null
          display_order: number | null
          id: string
          objective: string
          org_id: string | null
          owner_id: string | null
          period_id: string | null
          progress_percent: number | null
          status: Database["public"]["Enums"]["okr_status"] | null
          updated_at: string | null
        }
        Insert: {
          archived_at?: string | null
          closed_at?: string | null
          closing_remarks?: string | null
          created_at?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          objective: string
          org_id?: string | null
          owner_id?: string | null
          period_id?: string | null
          progress_percent?: number | null
          status?: Database["public"]["Enums"]["okr_status"] | null
          updated_at?: string | null
        }
        Update: {
          archived_at?: string | null
          closed_at?: string | null
          closing_remarks?: string | null
          created_at?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          objective?: string
          org_id?: string | null
          owner_id?: string | null
          period_id?: string | null
          progress_percent?: number | null
          status?: Database["public"]["Enums"]["okr_status"] | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_okrs_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_okrs_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_okrs_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "company_okrs_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "periods"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_field_definitions: {
        Row: {
          created_at: string
          field_type: string
          id: string
          is_required: boolean
          name: string
          options: Json | null
          org_id: string
          pipeline_id: string | null
          position: number
          show_on_card: boolean
          slug: string
          team_id: string
        }
        Insert: {
          created_at?: string
          field_type: string
          id?: string
          is_required?: boolean
          name: string
          options?: Json | null
          org_id: string
          pipeline_id?: string | null
          position: number
          show_on_card?: boolean
          slug: string
          team_id: string
        }
        Update: {
          created_at?: string
          field_type?: string
          id?: string
          is_required?: boolean
          name?: string
          options?: Json | null
          org_id?: string
          pipeline_id?: string | null
          position?: number
          show_on_card?: boolean
          slug?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_field_definitions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_field_definitions_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_field_definitions_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
        ]
      }
      dashboards: {
        Row: {
          created_at: string
          id: string
          lens: string
          name: string
          org_id: string
          position: number
          role: string | null
          team_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          lens?: string
          name: string
          org_id: string
          position?: number
          role?: string | null
          team_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          lens?: string
          name?: string
          org_id?: string
          position?: number
          role?: string | null
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dashboards_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dashboards_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dashboards_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
        ]
      }
      database_properties: {
        Row: {
          created_at: string
          database_id: string
          id: string
          name: string
          options: Json | null
          position: number
          type: string
          workspace_database_id: string
        }
        Insert: {
          created_at?: string
          database_id: string
          id?: string
          name: string
          options?: Json | null
          position?: number
          type: string
          workspace_database_id: string
        }
        Update: {
          created_at?: string
          database_id?: string
          id?: string
          name?: string
          options?: Json | null
          position?: number
          type?: string
          workspace_database_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "database_properties_database_id_fkey"
            columns: ["database_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "database_properties_workspace_database_id_fkey"
            columns: ["workspace_database_id"]
            isOneToOne: false
            referencedRelation: "workspace_databases"
            referencedColumns: ["id"]
          },
        ]
      }
      database_row_values: {
        Row: {
          id: string
          property_id: string
          row_id: string
          value: Json | null
        }
        Insert: {
          id?: string
          property_id: string
          row_id: string
          value?: Json | null
        }
        Update: {
          id?: string
          property_id?: string
          row_id?: string
          value?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "database_row_values_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "database_properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "database_row_values_row_id_fkey"
            columns: ["row_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      database_rows: {
        Row: {
          calendar_event_id: string | null
          cover_url: string | null
          created_at: string
          created_by: string | null
          database_id: string
          has_page_content: boolean
          icon: string | null
          id: string
          is_archived: boolean
          last_edited_by: string | null
          org_id: string
          position: number
          properties: Json
          title: string
          updated_at: string
        }
        Insert: {
          calendar_event_id?: string | null
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          database_id: string
          has_page_content?: boolean
          icon?: string | null
          id?: string
          is_archived?: boolean
          last_edited_by?: string | null
          org_id: string
          position?: number
          properties?: Json
          title?: string
          updated_at?: string
        }
        Update: {
          calendar_event_id?: string | null
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          database_id?: string
          has_page_content?: boolean
          icon?: string | null
          id?: string
          is_archived?: boolean
          last_edited_by?: string | null
          org_id?: string
          position?: number
          properties?: Json
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "database_rows_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "database_rows_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "database_rows_database_id_fkey"
            columns: ["database_id"]
            isOneToOne: false
            referencedRelation: "workspace_databases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "database_rows_last_edited_by_fkey"
            columns: ["last_edited_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "database_rows_last_edited_by_fkey"
            columns: ["last_edited_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "database_rows_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      database_views: {
        Row: {
          config: Json | null
          created_at: string
          database_id: string
          id: string
          name: string
          position: number
          type: string
          workspace_database_id: string
        }
        Insert: {
          config?: Json | null
          created_at?: string
          database_id: string
          id?: string
          name: string
          position?: number
          type?: string
          workspace_database_id: string
        }
        Update: {
          config?: Json | null
          created_at?: string
          database_id?: string
          id?: string
          name?: string
          position?: number
          type?: string
          workspace_database_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "database_views_database_id_fkey"
            columns: ["database_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "database_views_workspace_database_id_fkey"
            columns: ["workspace_database_id"]
            isOneToOne: false
            referencedRelation: "workspace_databases"
            referencedColumns: ["id"]
          },
        ]
      }
      google_calendar_events: {
        Row: {
          calendar_id: string
          created_at: string
          google_event_id: string
          last_synced_at: string
          org_id: string
          person_id: string
          row_id: string
        }
        Insert: {
          calendar_id?: string
          created_at?: string
          google_event_id: string
          last_synced_at?: string
          org_id: string
          person_id: string
          row_id: string
        }
        Update: {
          calendar_id?: string
          created_at?: string
          google_event_id?: string
          last_synced_at?: string
          org_id?: string
          person_id?: string
          row_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "google_calendar_events_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "google_calendar_events_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "google_calendar_events_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "google_calendar_events_row_id_fkey"
            columns: ["row_id"]
            isOneToOne: false
            referencedRelation: "database_rows"
            referencedColumns: ["id"]
          },
        ]
      }
      google_calendar_tokens: {
        Row: {
          access_token: string
          calendar_id: string
          connected_at: string
          expires_at: string
          google_email: string | null
          last_sync_error: string | null
          last_used_at: string | null
          org_id: string
          person_id: string
          refresh_token: string
          scope: string
          updated_at: string
        }
        Insert: {
          access_token: string
          calendar_id?: string
          connected_at?: string
          expires_at: string
          google_email?: string | null
          last_sync_error?: string | null
          last_used_at?: string | null
          org_id: string
          person_id: string
          refresh_token: string
          scope: string
          updated_at?: string
        }
        Update: {
          access_token?: string
          calendar_id?: string
          connected_at?: string
          expires_at?: string
          google_email?: string | null
          last_sync_error?: string | null
          last_used_at?: string | null
          org_id?: string
          person_id?: string
          refresh_token?: string
          scope?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "google_calendar_tokens_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "google_calendar_tokens_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "google_calendar_tokens_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
        ]
      }
      kpi_measurements: {
        Row: {
          archived_at: string | null
          created_at: string | null
          date: string
          id: string
          kpi_id: string | null
          notes: string | null
          org_id: string | null
          recorded_by: string | null
          source: Database["public"]["Enums"]["kpi_source"] | null
          value: number
        }
        Insert: {
          archived_at?: string | null
          created_at?: string | null
          date: string
          id?: string
          kpi_id?: string | null
          notes?: string | null
          org_id?: string | null
          recorded_by?: string | null
          source?: Database["public"]["Enums"]["kpi_source"] | null
          value: number
        }
        Update: {
          archived_at?: string | null
          created_at?: string | null
          date?: string
          id?: string
          kpi_id?: string | null
          notes?: string | null
          org_id?: string | null
          recorded_by?: string | null
          source?: Database["public"]["Enums"]["kpi_source"] | null
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "kpi_measurements_kpi_id_fkey"
            columns: ["kpi_id"]
            isOneToOne: false
            referencedRelation: "kpis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_measurements_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_measurements_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_measurements_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
        ]
      }
      kpis: {
        Row: {
          archived_at: string | null
          calculation_key: string | null
          created_at: string | null
          description: string | null
          direction: Database["public"]["Enums"]["kpi_direction"] | null
          frequency: Database["public"]["Enums"]["kpi_frequency"] | null
          id: string
          integration_config: Json | null
          integration_type: string | null
          is_active: boolean | null
          name: string
          org_id: string | null
          owner_id: string | null
          source: Database["public"]["Enums"]["kpi_source"] | null
          target_value: number
          team_id: string | null
          unit: string | null
          updated_at: string | null
        }
        Insert: {
          archived_at?: string | null
          calculation_key?: string | null
          created_at?: string | null
          description?: string | null
          direction?: Database["public"]["Enums"]["kpi_direction"] | null
          frequency?: Database["public"]["Enums"]["kpi_frequency"] | null
          id?: string
          integration_config?: Json | null
          integration_type?: string | null
          is_active?: boolean | null
          name: string
          org_id?: string | null
          owner_id?: string | null
          source?: Database["public"]["Enums"]["kpi_source"] | null
          target_value: number
          team_id?: string | null
          unit?: string | null
          updated_at?: string | null
        }
        Update: {
          archived_at?: string | null
          calculation_key?: string | null
          created_at?: string | null
          description?: string | null
          direction?: Database["public"]["Enums"]["kpi_direction"] | null
          frequency?: Database["public"]["Enums"]["kpi_frequency"] | null
          id?: string
          integration_config?: Json | null
          integration_type?: string | null
          is_active?: boolean | null
          name?: string
          org_id?: string | null
          owner_id?: string | null
          source?: Database["public"]["Enums"]["kpi_source"] | null
          target_value?: number
          team_id?: string | null
          unit?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kpis_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpis_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpis_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "kpis_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpis_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
        ]
      }
      linked_teams: {
        Row: {
          created_at: string
          id: string
          source_org_id: string
          source_team_id: string
          target_org_id: string
          target_team_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          source_org_id: string
          source_team_id: string
          target_org_id: string
          target_team_id: string
        }
        Update: {
          created_at?: string
          id?: string
          source_org_id?: string
          source_team_id?: string
          target_org_id?: string
          target_team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "linked_teams_source_org_id_fkey"
            columns: ["source_org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linked_teams_source_team_id_fkey"
            columns: ["source_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linked_teams_source_team_id_fkey"
            columns: ["source_team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
          {
            foreignKeyName: "linked_teams_target_org_id_fkey"
            columns: ["target_org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linked_teams_target_team_id_fkey"
            columns: ["target_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linked_teams_target_team_id_fkey"
            columns: ["target_team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
        ]
      }
      mcp_call_log: {
        Row: {
          actor_person_id: string | null
          api_key_id: string | null
          args: Json | null
          created_at: string
          duration_ms: number | null
          error: string | null
          http_status: number | null
          id: string
          ip_address: string | null
          org_id: string
          response: Json | null
          tool_name: string
          user_agent: string | null
        }
        Insert: {
          actor_person_id?: string | null
          api_key_id?: string | null
          args?: Json | null
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          http_status?: number | null
          id?: string
          ip_address?: string | null
          org_id: string
          response?: Json | null
          tool_name: string
          user_agent?: string | null
        }
        Update: {
          actor_person_id?: string | null
          api_key_id?: string | null
          args?: Json | null
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          http_status?: number | null
          id?: string
          ip_address?: string | null
          org_id?: string
          response?: Json | null
          tool_name?: string
          user_agent?: string | null
        }
        Relationships: []
      }
      migration_audit: {
        Row: {
          error: string | null
          id: string
          metadata: Json | null
          migrated_at: string
          phase: string
          source_id: string
          source_table: string
          status: string
          target_id: string | null
          target_table: string | null
        }
        Insert: {
          error?: string | null
          id?: string
          metadata?: Json | null
          migrated_at?: string
          phase: string
          source_id: string
          source_table: string
          status: string
          target_id?: string | null
          target_table?: string | null
        }
        Update: {
          error?: string | null
          id?: string
          metadata?: Json | null
          migrated_at?: string
          phase?: string
          source_id?: string
          source_table?: string
          status?: string
          target_id?: string | null
          target_table?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          is_read: boolean
          link: string | null
          org_id: string
          person_id: string
          title: string
          type: string
          updated_at: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          org_id: string
          person_id: string
          title: string
          type: string
          updated_at?: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          org_id?: string
          person_id?: string
          title?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string | null
          domain: string | null
          id: string
          is_active: boolean | null
          logo_url: string | null
          name: string
          plan: string | null
          settings: Json | null
          slug: string
          updated_at: string | null
          workspace_calendar_id: string | null
        }
        Insert: {
          created_at?: string | null
          domain?: string | null
          id?: string
          is_active?: boolean | null
          logo_url?: string | null
          name: string
          plan?: string | null
          settings?: Json | null
          slug: string
          updated_at?: string | null
          workspace_calendar_id?: string | null
        }
        Update: {
          created_at?: string | null
          domain?: string | null
          id?: string
          is_active?: boolean | null
          logo_url?: string | null
          name?: string
          plan?: string | null
          settings?: Json | null
          slug?: string
          updated_at?: string | null
          workspace_calendar_id?: string | null
        }
        Relationships: []
      }
      page_comments: {
        Row: {
          attachments: Json | null
          author_id: string
          content: string
          created_at: string
          id: string
          page_id: string
          parent_comment_id: string | null
          quoted_text: string | null
          resolved: boolean
          updated_at: string
        }
        Insert: {
          attachments?: Json | null
          author_id: string
          content: string
          created_at?: string
          id?: string
          page_id: string
          parent_comment_id?: string | null
          quoted_text?: string | null
          resolved?: boolean
          updated_at?: string
        }
        Update: {
          attachments?: Json | null
          author_id?: string
          content?: string
          created_at?: string
          id?: string
          page_id?: string
          parent_comment_id?: string | null
          quoted_text?: string | null
          resolved?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "page_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "page_comments_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_comments_parent_comment_id_fkey"
            columns: ["parent_comment_id"]
            isOneToOne: false
            referencedRelation: "page_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      page_permissions: {
        Row: {
          access: Database["public"]["Enums"]["access_level"]
          created_at: string
          expires_at: string | null
          granted_by: string | null
          id: string
          org_id: string
          page_id: string
          principal_id: string | null
          principal_type: Database["public"]["Enums"]["principal_type"]
        }
        Insert: {
          access: Database["public"]["Enums"]["access_level"]
          created_at?: string
          expires_at?: string | null
          granted_by?: string | null
          id?: string
          org_id: string
          page_id: string
          principal_id?: string | null
          principal_type: Database["public"]["Enums"]["principal_type"]
        }
        Update: {
          access?: Database["public"]["Enums"]["access_level"]
          created_at?: string
          expires_at?: string | null
          granted_by?: string | null
          id?: string
          org_id?: string
          page_id?: string
          principal_id?: string | null
          principal_type?: Database["public"]["Enums"]["principal_type"]
        }
        Relationships: [
          {
            foreignKeyName: "page_permissions_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_permissions_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "page_permissions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_permissions_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      page_references: {
        Row: {
          created_at: string
          org_id: string
          source_page_id: string
          target_page_id: string
        }
        Insert: {
          created_at?: string
          org_id: string
          source_page_id: string
          target_page_id: string
        }
        Update: {
          created_at?: string
          org_id?: string
          source_page_id?: string
          target_page_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "page_references_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_references_source_page_id_fkey"
            columns: ["source_page_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_references_target_page_id_fkey"
            columns: ["target_page_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      page_share_links: {
        Row: {
          access: Database["public"]["Enums"]["access_level"]
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          org_id: string
          page_id: string
          password_hash: string | null
          password_salt: string | null
          token: string
        }
        Insert: {
          access?: Database["public"]["Enums"]["access_level"]
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          org_id: string
          page_id: string
          password_hash?: string | null
          password_salt?: string | null
          token: string
        }
        Update: {
          access?: Database["public"]["Enums"]["access_level"]
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          org_id?: string
          page_id?: string
          password_hash?: string | null
          password_salt?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "page_share_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_share_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "page_share_links_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_share_links_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      page_versions: {
        Row: {
          content: Json
          created_at: string
          edited_by: string | null
          id: string
          org_id: string
          page_id: string
          title: string
        }
        Insert: {
          content?: Json
          created_at?: string
          edited_by?: string | null
          id?: string
          org_id: string
          page_id: string
          title?: string
        }
        Update: {
          content?: Json
          created_at?: string
          edited_by?: string | null
          id?: string
          org_id?: string
          page_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "page_versions_edited_by_fkey"
            columns: ["edited_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_versions_edited_by_fkey"
            columns: ["edited_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "page_versions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "page_versions_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      people: {
        Row: {
          auth_user_id: string | null
          avatar_url: string | null
          chat_webhook_url: string | null
          created_at: string | null
          email: string
          google_chat_id: string | null
          id: string
          include_in_standup: boolean
          is_active: boolean | null
          is_on_leave: boolean
          job_title: string | null
          joined_at: string | null
          leave_until: string | null
          name: string
          notification_preferences: Json | null
          notion_user_id: string | null
          org_id: string | null
          reports_to: string | null
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string | null
          working_hours: Json | null
        }
        Insert: {
          auth_user_id?: string | null
          avatar_url?: string | null
          chat_webhook_url?: string | null
          created_at?: string | null
          email: string
          google_chat_id?: string | null
          id?: string
          include_in_standup?: boolean
          is_active?: boolean | null
          is_on_leave?: boolean
          job_title?: string | null
          joined_at?: string | null
          leave_until?: string | null
          name: string
          notification_preferences?: Json | null
          notion_user_id?: string | null
          org_id?: string | null
          reports_to?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string | null
          working_hours?: Json | null
        }
        Update: {
          auth_user_id?: string | null
          avatar_url?: string | null
          chat_webhook_url?: string | null
          created_at?: string | null
          email?: string
          google_chat_id?: string | null
          id?: string
          include_in_standup?: boolean
          is_active?: boolean | null
          is_on_leave?: boolean
          job_title?: string | null
          joined_at?: string | null
          leave_until?: string | null
          name?: string
          notification_preferences?: Json | null
          notion_user_id?: string | null
          org_id?: string | null
          reports_to?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string | null
          working_hours?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "people_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_reports_to_fkey"
            columns: ["reports_to"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "people_reports_to_fkey"
            columns: ["reports_to"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
        ]
      }
      periods: {
        Row: {
          archived_at: string | null
          created_at: string | null
          end_date: string | null
          goals: string | null
          id: string
          name: string
          org_id: string | null
          parent_period_id: string | null
          start_date: string | null
          status: string | null
          type: Database["public"]["Enums"]["period_type"]
          updated_at: string | null
        }
        Insert: {
          archived_at?: string | null
          created_at?: string | null
          end_date?: string | null
          goals?: string | null
          id?: string
          name: string
          org_id?: string | null
          parent_period_id?: string | null
          start_date?: string | null
          status?: string | null
          type: Database["public"]["Enums"]["period_type"]
          updated_at?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string | null
          end_date?: string | null
          goals?: string | null
          id?: string
          name?: string
          org_id?: string | null
          parent_period_id?: string | null
          start_date?: string | null
          status?: string | null
          type?: Database["public"]["Enums"]["period_type"]
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "periods_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "periods_parent_period_id_fkey"
            columns: ["parent_period_id"]
            isOneToOne: false
            referencedRelation: "periods"
            referencedColumns: ["id"]
          },
        ]
      }
      person_teams: {
        Row: {
          allocation_percent: number | null
          created_at: string | null
          id: string
          is_primary: boolean | null
          joined_team_at: string | null
          left_team_at: string | null
          org_id: string | null
          person_id: string | null
          role_in_team: string | null
          team_id: string | null
        }
        Insert: {
          allocation_percent?: number | null
          created_at?: string | null
          id?: string
          is_primary?: boolean | null
          joined_team_at?: string | null
          left_team_at?: string | null
          org_id?: string | null
          person_id?: string | null
          role_in_team?: string | null
          team_id?: string | null
        }
        Update: {
          allocation_percent?: number | null
          created_at?: string | null
          id?: string
          is_primary?: boolean | null
          joined_team_at?: string | null
          left_team_at?: string | null
          org_id?: string | null
          person_id?: string | null
          role_in_team?: string | null
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "person_teams_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_teams_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_teams_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_teams_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_teams_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
        ]
      }
      pipeline_stages: {
        Row: {
          color: string
          created_at: string
          id: string
          is_cancelled: boolean
          is_done: boolean
          maps_to_status: string | null
          name: string
          org_id: string
          pipeline_id: string
          position: number
          slug: string
          team_id: string
          updated_at: string
        }
        Insert: {
          color?: string
          created_at?: string
          id?: string
          is_cancelled?: boolean
          is_done?: boolean
          maps_to_status?: string | null
          name: string
          org_id: string
          pipeline_id: string
          position: number
          slug: string
          team_id: string
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          is_cancelled?: boolean
          is_done?: boolean
          maps_to_status?: string | null
          name?: string
          org_id?: string
          pipeline_id?: string
          position?: number
          slug?: string
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_stages_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pipeline_stages_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pipeline_stages_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pipeline_stages_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
        ]
      }
      pipelines: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          org_id: string
          position: number
          slug: string
          team_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          org_id: string
          position?: number
          slug: string
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          org_id?: string
          position?: number
          slug?: string
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipelines_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pipelines_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pipelines_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
        ]
      }
      sprint_retros: {
        Row: {
          action_items: string[] | null
          archived_at: string | null
          created_at: string | null
          facilitator_id: string | null
          id: string
          lead_accuracy_score: number | null
          org_id: string | null
          participants: string[] | null
          sprint_id: string | null
          team_health_score: number | null
          team_id: string | null
          updated_at: string | null
          what_didnt_go_well: string[] | null
          what_went_well: string[] | null
        }
        Insert: {
          action_items?: string[] | null
          archived_at?: string | null
          created_at?: string | null
          facilitator_id?: string | null
          id?: string
          lead_accuracy_score?: number | null
          org_id?: string | null
          participants?: string[] | null
          sprint_id?: string | null
          team_health_score?: number | null
          team_id?: string | null
          updated_at?: string | null
          what_didnt_go_well?: string[] | null
          what_went_well?: string[] | null
        }
        Update: {
          action_items?: string[] | null
          archived_at?: string | null
          created_at?: string | null
          facilitator_id?: string | null
          id?: string
          lead_accuracy_score?: number | null
          org_id?: string | null
          participants?: string[] | null
          sprint_id?: string | null
          team_health_score?: number | null
          team_id?: string | null
          updated_at?: string | null
          what_didnt_go_well?: string[] | null
          what_went_well?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "sprint_retros_facilitator_id_fkey"
            columns: ["facilitator_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sprint_retros_facilitator_id_fkey"
            columns: ["facilitator_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "sprint_retros_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sprint_retros_sprint_id_fkey"
            columns: ["sprint_id"]
            isOneToOne: false
            referencedRelation: "sprints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sprint_retros_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sprint_retros_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
        ]
      }
      sprints: {
        Row: {
          archived_at: string | null
          created_at: string | null
          end_date: string
          goals: string | null
          id: string
          name: string | null
          number: number | null
          org_id: string | null
          start_date: string
          status: string | null
          team_id: string
          updated_at: string | null
        }
        Insert: {
          archived_at?: string | null
          created_at?: string | null
          end_date: string
          goals?: string | null
          id?: string
          name?: string | null
          number?: number | null
          org_id?: string | null
          start_date: string
          status?: string | null
          team_id: string
          updated_at?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string | null
          end_date?: string
          goals?: string | null
          id?: string
          name?: string | null
          number?: number | null
          org_id?: string | null
          start_date?: string
          status?: string | null
          team_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sprints_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sprints_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sprints_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
        ]
      }
      standup_blockers: {
        Row: {
          blocker_id: string | null
          created_at: string | null
          id: string
          org_id: string | null
          standup_id: string | null
        }
        Insert: {
          blocker_id?: string | null
          created_at?: string | null
          id?: string
          org_id?: string | null
          standup_id?: string | null
        }
        Update: {
          blocker_id?: string | null
          created_at?: string | null
          id?: string
          org_id?: string | null
          standup_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "standup_blockers_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "blockers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "standup_blockers_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "v_active_blockers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "standup_blockers_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "standup_blockers_standup_id_fkey"
            columns: ["standup_id"]
            isOneToOne: false
            referencedRelation: "standups"
            referencedColumns: ["id"]
          },
        ]
      }
      standup_kpi_measurements: {
        Row: {
          created_at: string | null
          id: string
          kpi_measurement_id: string
          standup_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          kpi_measurement_id: string
          standup_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          kpi_measurement_id?: string
          standup_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "standup_kpi_measurements_kpi_measurement_id_fkey"
            columns: ["kpi_measurement_id"]
            isOneToOne: false
            referencedRelation: "kpi_measurements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "standup_kpi_measurements_standup_id_fkey"
            columns: ["standup_id"]
            isOneToOne: false
            referencedRelation: "standups"
            referencedColumns: ["id"]
          },
        ]
      }
      standup_tasks: {
        Row: {
          blocker_id: string | null
          comment: string | null
          created_at: string | null
          id: string
          org_id: string | null
          standup_id: string
          status_after: Database["public"]["Enums"]["task_status"] | null
          status_before: Database["public"]["Enums"]["task_status"] | null
          task_id: string
          updated_at: string | null
          worked_yesterday: boolean | null
          working_today: boolean | null
        }
        Insert: {
          blocker_id?: string | null
          comment?: string | null
          created_at?: string | null
          id?: string
          org_id?: string | null
          standup_id: string
          status_after?: Database["public"]["Enums"]["task_status"] | null
          status_before?: Database["public"]["Enums"]["task_status"] | null
          task_id: string
          updated_at?: string | null
          worked_yesterday?: boolean | null
          working_today?: boolean | null
        }
        Update: {
          blocker_id?: string | null
          comment?: string | null
          created_at?: string | null
          id?: string
          org_id?: string | null
          standup_id?: string
          status_after?: Database["public"]["Enums"]["task_status"] | null
          status_before?: Database["public"]["Enums"]["task_status"] | null
          task_id?: string
          updated_at?: string | null
          worked_yesterday?: boolean | null
          working_today?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "standup_tasks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "blockers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "standup_tasks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "v_active_blockers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "standup_tasks_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "standup_tasks_standup_id_fkey"
            columns: ["standup_id"]
            isOneToOne: false
            referencedRelation: "standups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "standup_tasks_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      standups: {
        Row: {
          archived_at: string | null
          date: string
          id: string
          mood: number | null
          notes: string | null
          org_id: string | null
          person_id: string | null
          submitted_at: string | null
          today: string | null
          yesterday: string | null
        }
        Insert: {
          archived_at?: string | null
          date: string
          id?: string
          mood?: number | null
          notes?: string | null
          org_id?: string | null
          person_id?: string | null
          submitted_at?: string | null
          today?: string | null
          yesterday?: string | null
        }
        Update: {
          archived_at?: string | null
          date?: string
          id?: string
          mood?: number | null
          notes?: string | null
          org_id?: string | null
          person_id?: string | null
          submitted_at?: string | null
          today?: string | null
          yesterday?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "standups_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "standups_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "standups_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
        ]
      }
      system_events: {
        Row: {
          category: string
          duration_ms: number | null
          id: string
          message: string
          occurred_at: string
          org_id: string | null
          payload: Json
          person_id: string | null
          severity: string
          source: string
        }
        Insert: {
          category: string
          duration_ms?: number | null
          id?: string
          message: string
          occurred_at?: string
          org_id?: string | null
          payload?: Json
          person_id?: string | null
          severity: string
          source: string
        }
        Update: {
          category?: string
          duration_ms?: number | null
          id?: string
          message?: string
          occurred_at?: string
          org_id?: string | null
          payload?: Json
          person_id?: string | null
          severity?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "system_events_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "system_events_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "system_events_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
        ]
      }
      task_custom_field_values: {
        Row: {
          created_at: string
          field_id: string
          id: string
          task_id: string
          updated_at: string
          value: string | null
        }
        Insert: {
          created_at?: string
          field_id: string
          id?: string
          task_id: string
          updated_at?: string
          value?: string | null
        }
        Update: {
          created_at?: string
          field_id?: string
          id?: string
          task_id?: string
          updated_at?: string
          value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_custom_field_values_field_id_fkey"
            columns: ["field_id"]
            isOneToOne: false
            referencedRelation: "custom_field_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_custom_field_values_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_links: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: string
          link_type: Database["public"]["Enums"]["task_link_type"]
          source_task_id: string | null
          target_task_id: string | null
        }
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          link_type: Database["public"]["Enums"]["task_link_type"]
          source_task_id?: string | null
          target_task_id?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          link_type?: Database["public"]["Enums"]["task_link_type"]
          source_task_id?: string | null
          target_task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "task_links_source_task_id_fkey"
            columns: ["source_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_links_target_task_id_fkey"
            columns: ["target_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_references: {
        Row: {
          created_at: string | null
          id: string
          task_id: string | null
          title: string | null
          type: string
          url: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          task_id?: string | null
          title?: string | null
          type: string
          url: string
        }
        Update: {
          created_at?: string | null
          id?: string
          task_id?: string | null
          title?: string | null
          type?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_references_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_roles: {
        Row: {
          created_at: string
          id: string
          org_id: string
          person_id: string
          role: string
          task_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          person_id: string
          role: string
          task_id: string
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          person_id?: string
          role?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_roles_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_roles_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_roles_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "task_roles_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_sprint_history: {
        Row: {
          created_at: string | null
          entered_at: string
          id: string
          leave_reason: string | null
          left_at: string | null
          moved_to_sprint_id: string | null
          org_id: string | null
          sprint_id: string | null
          status_on_enter: Database["public"]["Enums"]["task_status"]
          status_on_leave: Database["public"]["Enums"]["task_status"] | null
          task_id: string | null
        }
        Insert: {
          created_at?: string | null
          entered_at?: string
          id?: string
          leave_reason?: string | null
          left_at?: string | null
          moved_to_sprint_id?: string | null
          org_id?: string | null
          sprint_id?: string | null
          status_on_enter: Database["public"]["Enums"]["task_status"]
          status_on_leave?: Database["public"]["Enums"]["task_status"] | null
          task_id?: string | null
        }
        Update: {
          created_at?: string | null
          entered_at?: string
          id?: string
          leave_reason?: string | null
          left_at?: string | null
          moved_to_sprint_id?: string | null
          org_id?: string | null
          sprint_id?: string | null
          status_on_enter?: Database["public"]["Enums"]["task_status"]
          status_on_leave?: Database["public"]["Enums"]["task_status"] | null
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_sprint_history_moved_to_sprint_id_fkey"
            columns: ["moved_to_sprint_id"]
            isOneToOne: false
            referencedRelation: "sprints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_sprint_history_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_sprint_history_sprint_id_fkey"
            columns: ["sprint_id"]
            isOneToOne: false
            referencedRelation: "sprints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_sprint_history_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_workspace_refs: {
        Row: {
          created_at: string
          database_page_id: string | null
          id: string
          org_id: string
          task_id: string
          workspace_page_id: string
        }
        Insert: {
          created_at?: string
          database_page_id?: string | null
          id?: string
          org_id: string
          task_id: string
          workspace_page_id: string
        }
        Update: {
          created_at?: string
          database_page_id?: string | null
          id?: string
          org_id?: string
          task_id?: string
          workspace_page_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_workspace_refs_database_page_id_fkey"
            columns: ["database_page_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_workspace_refs_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_workspace_refs_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_workspace_refs_workspace_page_id_fkey"
            columns: ["workspace_page_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          actual_hours: number | null
          archived_at: string | null
          assignee_id: string | null
          attachments: Json
          company_kr_id: string | null
          completed_at: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          document_md: string | null
          grooming: Json | null
          due_date: string | null
          estimated_hours: number | null
          id: string
          org_id: string | null
          parent_task_id: string | null
          pipeline_id: string | null
          pipeline_stage_id: string | null
          priority: Database["public"]["Enums"]["task_priority"] | null
          sprint_id: string | null
          start_date: string | null
          status: Database["public"]["Enums"]["task_status"] | null
          story_points: number | null
          tags: string[] | null
          team_id: string
          team_kr_id: string | null
          title: string
          updated_at: string | null
        }
        Insert: {
          actual_hours?: number | null
          archived_at?: string | null
          assignee_id?: string | null
          attachments?: Json
          company_kr_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          document_md?: string | null
          grooming?: Json | null
          due_date?: string | null
          estimated_hours?: number | null
          id?: string
          org_id?: string | null
          parent_task_id?: string | null
          pipeline_id?: string | null
          pipeline_stage_id?: string | null
          priority?: Database["public"]["Enums"]["task_priority"] | null
          sprint_id?: string | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["task_status"] | null
          story_points?: number | null
          tags?: string[] | null
          team_id: string
          team_kr_id?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          actual_hours?: number | null
          archived_at?: string | null
          assignee_id?: string | null
          attachments?: Json
          company_kr_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          document_md?: string | null
          grooming?: Json | null
          due_date?: string | null
          estimated_hours?: number | null
          id?: string
          org_id?: string | null
          parent_task_id?: string | null
          pipeline_id?: string | null
          pipeline_stage_id?: string | null
          priority?: Database["public"]["Enums"]["task_priority"] | null
          sprint_id?: string | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["task_status"] | null
          story_points?: number | null
          tags?: string[] | null
          team_id?: string
          team_kr_id?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "tasks_company_kr_id_fkey"
            columns: ["company_kr_id"]
            isOneToOne: false
            referencedRelation: "company_key_results"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "tasks_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_parent_task_id_fkey"
            columns: ["parent_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_pipeline_stage_id_fkey"
            columns: ["pipeline_stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_sprint_id_fkey"
            columns: ["sprint_id"]
            isOneToOne: false
            referencedRelation: "sprints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
          {
            foreignKeyName: "tasks_team_kr_id_fkey"
            columns: ["team_kr_id"]
            isOneToOne: false
            referencedRelation: "team_key_results"
            referencedColumns: ["id"]
          },
        ]
      }
      team_key_results: {
        Row: {
          archived_at: string | null
          created_at: string | null
          current_value: number | null
          display_order: number | null
          due_date: string | null
          id: string
          notes: string | null
          okr_id: string | null
          org_id: string | null
          owner_id: string | null
          period_id: string | null
          start_value: number | null
          status: Database["public"]["Enums"]["okr_status"] | null
          target_value: number
          title: string
          unit: string | null
          updated_at: string | null
        }
        Insert: {
          archived_at?: string | null
          created_at?: string | null
          current_value?: number | null
          display_order?: number | null
          due_date?: string | null
          id?: string
          notes?: string | null
          okr_id?: string | null
          org_id?: string | null
          owner_id?: string | null
          period_id?: string | null
          start_value?: number | null
          status?: Database["public"]["Enums"]["okr_status"] | null
          target_value: number
          title: string
          unit?: string | null
          updated_at?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string | null
          current_value?: number | null
          display_order?: number | null
          due_date?: string | null
          id?: string
          notes?: string | null
          okr_id?: string | null
          org_id?: string | null
          owner_id?: string | null
          period_id?: string | null
          start_value?: number | null
          status?: Database["public"]["Enums"]["okr_status"] | null
          target_value?: number
          title?: string
          unit?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "team_key_results_okr_id_fkey"
            columns: ["okr_id"]
            isOneToOne: false
            referencedRelation: "team_okrs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_key_results_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_key_results_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_key_results_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "team_key_results_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "periods"
            referencedColumns: ["id"]
          },
        ]
      }
      team_okrs: {
        Row: {
          archived_at: string | null
          closed_at: string | null
          closing_remarks: string | null
          created_at: string | null
          description: string | null
          display_order: number | null
          id: string
          objective: string
          org_id: string | null
          owner_id: string | null
          parent_okr_id: string | null
          period_id: string | null
          progress_percent: number | null
          status: Database["public"]["Enums"]["okr_status"] | null
          team_id: string | null
          updated_at: string | null
        }
        Insert: {
          archived_at?: string | null
          closed_at?: string | null
          closing_remarks?: string | null
          created_at?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          objective: string
          org_id?: string | null
          owner_id?: string | null
          parent_okr_id?: string | null
          period_id?: string | null
          progress_percent?: number | null
          status?: Database["public"]["Enums"]["okr_status"] | null
          team_id?: string | null
          updated_at?: string | null
        }
        Update: {
          archived_at?: string | null
          closed_at?: string | null
          closing_remarks?: string | null
          created_at?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          objective?: string
          org_id?: string | null
          owner_id?: string | null
          parent_okr_id?: string | null
          period_id?: string | null
          progress_percent?: number | null
          status?: Database["public"]["Enums"]["okr_status"] | null
          team_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "team_okrs_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_okrs_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_okrs_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "team_okrs_parent_okr_id_fkey"
            columns: ["parent_okr_id"]
            isOneToOne: false
            referencedRelation: "company_okrs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_okrs_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_okrs_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_okrs_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string | null
          department: string | null
          description: string | null
          experiment_budget: number | null
          experiment_deadline: string | null
          experiment_status: string | null
          id: string
          is_active: boolean | null
          lead_id: string | null
          name: string
          org_id: string | null
          slack_channel: string | null
          slug: string
          type: Database["public"]["Enums"]["team_type"] | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          department?: string | null
          description?: string | null
          experiment_budget?: number | null
          experiment_deadline?: string | null
          experiment_status?: string | null
          id?: string
          is_active?: boolean | null
          lead_id?: string | null
          name: string
          org_id?: string | null
          slack_channel?: string | null
          slug: string
          type?: Database["public"]["Enums"]["team_type"] | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          department?: string | null
          description?: string | null
          experiment_budget?: number | null
          experiment_deadline?: string | null
          experiment_status?: string | null
          id?: string
          is_active?: boolean | null
          lead_id?: string | null
          name?: string
          org_id?: string | null
          slack_channel?: string | null
          slug?: string
          type?: Database["public"]["Enums"]["team_type"] | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teams_lead_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_lead_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "teams_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_workspace_preferences: {
        Row: {
          created_at: string
          theme_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          theme_id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          theme_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      workflow_rules: {
        Row: {
          copy_assignee: boolean
          created_at: string
          id: string
          is_active: boolean
          link_type: Database["public"]["Enums"]["task_link_type"]
          name: string
          notify: boolean
          org_id: string
          target_pipeline_id: string
          target_stage_id: string | null
          team_id: string
          title_template: string
          trigger_stage_id: string
          updated_at: string
        }
        Insert: {
          copy_assignee?: boolean
          created_at?: string
          id?: string
          is_active?: boolean
          link_type?: Database["public"]["Enums"]["task_link_type"]
          name: string
          notify?: boolean
          org_id: string
          target_pipeline_id: string
          target_stage_id?: string | null
          team_id: string
          title_template?: string
          trigger_stage_id: string
          updated_at?: string
        }
        Update: {
          copy_assignee?: boolean
          created_at?: string
          id?: string
          is_active?: boolean
          link_type?: Database["public"]["Enums"]["task_link_type"]
          name?: string
          notify?: boolean
          org_id?: string
          target_pipeline_id?: string
          target_stage_id?: string | null
          team_id?: string
          title_template?: string
          trigger_stage_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workflow_rules_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflow_rules_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflow_rules_trigger_stage_id_fkey"
            columns: ["trigger_stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflow_rules_target_pipeline_id_fkey"
            columns: ["target_pipeline_id"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflow_rules_target_stage_id_fkey"
            columns: ["target_stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_blocks: {
        Row: {
          content: Json
          created_at: string
          created_by: string | null
          id: string
          is_archived: boolean
          lane: string
          last_edited_by: string | null
          org_id: string
          page_id: string | null
          parent_block_id: string | null
          position: number
          properties: Json
          row_id: string | null
          synced_from_block_id: string | null
          synced_from_id: string | null
          type: Database["public"]["Enums"]["block_type"]
          updated_at: string
        }
        Insert: {
          content?: Json
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          lane?: string
          last_edited_by?: string | null
          org_id: string
          page_id?: string | null
          parent_block_id?: string | null
          position?: number
          properties?: Json
          row_id?: string | null
          synced_from_block_id?: string | null
          synced_from_id?: string | null
          type: Database["public"]["Enums"]["block_type"]
          updated_at?: string
        }
        Update: {
          content?: Json
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          lane?: string
          last_edited_by?: string | null
          org_id?: string
          page_id?: string | null
          parent_block_id?: string | null
          position?: number
          properties?: Json
          row_id?: string | null
          synced_from_block_id?: string | null
          synced_from_id?: string | null
          type?: Database["public"]["Enums"]["block_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_blocks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_blocks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "workspace_blocks_last_edited_by_fkey"
            columns: ["last_edited_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_blocks_last_edited_by_fkey"
            columns: ["last_edited_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "workspace_blocks_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_blocks_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_blocks_parent_block_id_fkey"
            columns: ["parent_block_id"]
            isOneToOne: false
            referencedRelation: "workspace_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_blocks_row_id_fkey"
            columns: ["row_id"]
            isOneToOne: false
            referencedRelation: "database_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_blocks_synced_from_block_id_fkey"
            columns: ["synced_from_block_id"]
            isOneToOne: false
            referencedRelation: "workspace_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_blocks_synced_from_id_fkey"
            columns: ["synced_from_id"]
            isOneToOne: false
            referencedRelation: "workspace_blocks"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_databases: {
        Row: {
          cover_url: string | null
          created_at: string
          created_by: string | null
          description: string | null
          icon: string | null
          id: string
          is_archived: boolean
          is_inline: boolean
          org_id: string
          page_id: string | null
          title: string
          updated_at: string
        }
        Insert: {
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_archived?: boolean
          is_inline?: boolean
          org_id: string
          page_id?: string | null
          title?: string
          updated_at?: string
        }
        Update: {
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_archived?: boolean
          is_inline?: boolean
          org_id?: string
          page_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_databases_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_databases_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "workspace_databases_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_databases_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: true
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_favorites: {
        Row: {
          created_at: string
          id: string
          org_id: string
          page_id: string
          person_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          page_id: string
          person_id: string
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          page_id?: string
          person_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_favorites_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_favorites_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_favorites_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_favorites_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
        ]
      }
      workspace_feature_flags: {
        Row: {
          description: string | null
          enabled: boolean
          flag_name: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          description?: string | null
          enabled?: boolean
          flag_name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          description?: string | null
          enabled?: boolean
          flag_name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workspace_feature_flags_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_feature_flags_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
        ]
      }
      workspace_migration_metrics: {
        Row: {
          action_name: string
          created_at: string
          duration_ms: number
          error_message: string | null
          flag_name: string
          flag_value: boolean
          id: number
          org_id: string | null
          success: boolean
        }
        Insert: {
          action_name: string
          created_at?: string
          duration_ms: number
          error_message?: string | null
          flag_name: string
          flag_value: boolean
          id?: number
          org_id?: string | null
          success: boolean
        }
        Update: {
          action_name?: string
          created_at?: string
          duration_ms?: number
          error_message?: string | null
          flag_name?: string
          flag_value?: boolean
          id?: number
          org_id?: string | null
          success?: boolean
        }
        Relationships: []
      }
      workspace_page_favorites: {
        Row: {
          created_at: string
          id: string
          org_id: string
          page_id: string
          person_id: string
          position: number
        }
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          page_id: string
          person_id: string
          position?: number
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          page_id?: string
          person_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "workspace_page_favorites_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_page_favorites_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_page_favorites_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_page_favorites_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
        ]
      }
      workspace_pages: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          content: Json | null
          content_after: Json | null
          cover_url: string | null
          created_at: string
          created_by: string | null
          customize: Json
          icon: string | null
          id: string
          is_archived: boolean
          is_locked: boolean
          last_edited_by: string | null
          org_id: string
          page_type: string
          parent_id: string | null
          path: unknown
          position: number
          teamspace_id: string | null
          threads_yjs_state: string | null
          title: string
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          content?: Json | null
          content_after?: Json | null
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          customize?: Json
          icon?: string | null
          id?: string
          is_archived?: boolean
          is_locked?: boolean
          last_edited_by?: string | null
          org_id: string
          page_type?: string
          parent_id?: string | null
          path?: unknown
          position?: number
          teamspace_id?: string | null
          threads_yjs_state?: string | null
          title?: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          content?: Json | null
          content_after?: Json | null
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          customize?: Json
          icon?: string | null
          id?: string
          is_archived?: boolean
          is_locked?: boolean
          last_edited_by?: string | null
          org_id?: string
          page_type?: string
          parent_id?: string | null
          path?: unknown
          position?: number
          teamspace_id?: string | null
          threads_yjs_state?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_pages_archived_by_fkey"
            columns: ["archived_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_pages_archived_by_fkey"
            columns: ["archived_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "workspace_pages_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_pages_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "workspace_pages_last_edited_by_fkey"
            columns: ["last_edited_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_pages_last_edited_by_fkey"
            columns: ["last_edited_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "workspace_pages_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_pages_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_pages_teamspace_id_fkey"
            columns: ["teamspace_id"]
            isOneToOne: false
            referencedRelation: "workspace_teamspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_pages_content_snapshot_pre_pagelink: {
        Row: {
          content: Json | null
          page_id: string
          snapshotted_at: string
        }
        Insert: {
          content?: Json | null
          page_id: string
          snapshotted_at?: string
        }
        Update: {
          content?: Json | null
          page_id?: string
          snapshotted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_pages_content_snapshot_pre_pagelink_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: true
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_pages_row_content_snapshot_pre_script_cleanup: {
        Row: {
          content: Json | null
          page_id: string
          snapshotted_at: string
          stage: string | null
          title: string | null
        }
        Insert: {
          content?: Json | null
          page_id: string
          snapshotted_at?: string
          stage?: string | null
          title?: string | null
        }
        Update: {
          content?: Json | null
          page_id?: string
          snapshotted_at?: string
          stage?: string | null
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workspace_pages_row_content_snapshot_pre_script_cl_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: true
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_teamspace_members: {
        Row: {
          added_at: string
          added_by: string | null
          person_id: string
          teamspace_id: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          person_id: string
          teamspace_id: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          person_id?: string
          teamspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_teamspace_members_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_teamspace_members_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "workspace_teamspace_members_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_teamspace_members_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "workspace_teamspace_members_teamspace_id_fkey"
            columns: ["teamspace_id"]
            isOneToOne: false
            referencedRelation: "workspace_teamspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_teamspaces: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          icon: string | null
          id: string
          name: string
          org_id: string
          position: number
          team_id: string | null
          updated_at: string
          visibility: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          name: string
          org_id: string
          position?: number
          team_id?: string | null
          updated_at?: string
          visibility?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          name?: string
          org_id?: string
          position?: number
          team_id?: string | null
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_teamspaces_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_teamspaces_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "workspace_teamspaces_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_teamspaces_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_teamspaces_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
        ]
      }
      workspace_templates: {
        Row: {
          child_pages: Json | null
          content: Json | null
          created_at: string
          database_id: string | null
          default_properties: Json | null
          default_properties_backup: Json | null
          icon: string | null
          id: string
          is_default: boolean | null
          name: string
          org_id: string
          updated_at: string
        }
        Insert: {
          child_pages?: Json | null
          content?: Json | null
          created_at?: string
          database_id?: string | null
          default_properties?: Json | null
          default_properties_backup?: Json | null
          icon?: string | null
          id?: string
          is_default?: boolean | null
          name: string
          org_id: string
          updated_at?: string
        }
        Update: {
          child_pages?: Json | null
          content?: Json | null
          created_at?: string
          database_id?: string | null
          default_properties?: Json | null
          default_properties_backup?: Json | null
          icon?: string | null
          id?: string
          is_default?: boolean | null
          name?: string
          org_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_templates_database_id_fkey"
            columns: ["database_id"]
            isOneToOne: false
            referencedRelation: "workspace_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_templates_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      v_active_blockers: {
        Row: {
          age_status: string | null
          blocked_team_id: string | null
          blocked_team_name: string | null
          blocking_person_id: string | null
          blocking_team_id: string | null
          blocking_team_name: string | null
          created_at: string | null
          description: string | null
          id: string | null
          impacted_company_kr_id: string | null
          impacted_company_objective: string | null
          impacted_company_okr_id: string | null
          impacted_team_kr_id: string | null
          impacted_team_objective: string | null
          impacted_team_okr_id: string | null
          org_id: string | null
          owner_id: string | null
          owner_name: string | null
          priority: Database["public"]["Enums"]["blocker_priority"] | null
          reporter_id: string | null
          reporter_name: string | null
          resolution_notes: string | null
          resolved_at: string | null
          status: Database["public"]["Enums"]["blocker_status"] | null
          target_resolution_date: string | null
          title: string | null
          updated_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "blockers_blocked_team_id_fkey"
            columns: ["blocked_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_blocked_team_id_fkey"
            columns: ["blocked_team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
          {
            foreignKeyName: "blockers_blocking_person_id_fkey"
            columns: ["blocking_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_blocking_person_id_fkey"
            columns: ["blocking_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "blockers_blocking_team_id_fkey"
            columns: ["blocking_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_blocking_team_id_fkey"
            columns: ["blocking_team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
          {
            foreignKeyName: "blockers_impacted_company_kr_id_fkey"
            columns: ["impacted_company_kr_id"]
            isOneToOne: false
            referencedRelation: "company_key_results"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_impacted_company_okr_id_fkey"
            columns: ["impacted_company_okr_id"]
            isOneToOne: false
            referencedRelation: "company_okrs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_impacted_team_kr_id_fkey"
            columns: ["impacted_team_kr_id"]
            isOneToOne: false
            referencedRelation: "team_key_results"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_impacted_team_okr_id_fkey"
            columns: ["impacted_team_okr_id"]
            isOneToOne: false
            referencedRelation: "team_okrs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "blockers_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blockers_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "v_person_accountability"
            referencedColumns: ["person_id"]
          },
        ]
      }
      v_kr_ownership: {
        Row: {
          current_value: number | null
          description: string | null
          kr_id: string | null
          level: string | null
          org_id: string | null
          owner_id: string | null
          owner_name: string | null
          parent_objective: string | null
          progress_percent: number | null
          target_value: number | null
          team_name: string | null
          unit: string | null
        }
        Relationships: []
      }
      v_person_accountability: {
        Row: {
          company_krs_owned: number | null
          name: string | null
          open_blockers: number | null
          open_tasks: number | null
          org_id: string | null
          person_id: string | null
          team_id: string | null
          team_krs_owned: number | null
          team_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "people_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_teams_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_teams_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "v_team_health"
            referencedColumns: ["team_id"]
          },
        ]
      }
      v_team_health: {
        Row: {
          avg_okr_progress: number | null
          critical_blockers: number | null
          name: string | null
          open_blockers: number | null
          org_id: string | null
          standups_today: number | null
          tasks_in_progress: number | null
          team_id: string | null
          team_size: number | null
          team_type: Database["public"]["Enums"]["team_type"] | null
        }
        Relationships: [
          {
            foreignKeyName: "teams_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      append_pagementions_to_content: {
        Args: { existing: Json; page_ids: string[] }
        Returns: Json
      }
      calculate_kpi_average_mood: {
        Args: { p_days_back?: number; p_org_id: string; p_team_id?: string }
        Returns: number
      }
      calculate_kpi_blocker_count: {
        Args: {
          p_org_id: string
          p_priority?: Database["public"]["Enums"]["blocker_priority"]
          p_team_id?: string
        }
        Returns: number
      }
      calculate_kpi_blocker_resolution_time: {
        Args: { p_days_back?: number; p_org_id: string; p_team_id?: string }
        Returns: number
      }
      calculate_kpi_standup_completion: {
        Args: { p_date?: string; p_org_id: string; p_team_id?: string }
        Returns: number
      }
      calculate_kpi_task_completion_rate: {
        Args: { p_org_id: string; p_sprint_id?: string; p_team_id?: string }
        Returns: number
      }
      can_manage_team: { Args: { team_id_param: string }; Returns: boolean }
      cleanup_relation_refs_to_row: {
        Args: { p_dead_row_id: string }
        Returns: number
      }
      get_current_person_id: { Args: never; Returns: string }
      get_page_ancestors: {
        Args: { p_org_id: string; p_page_id: string }
        Returns: {
          created_by: string
          depth: number
          icon: string
          id: string
          parent_id: string
          teamspace_id: string
          title: string
        }[]
      }
      get_user_org_id: { Args: never; Returns: string }
      get_user_team_ids: { Args: never; Returns: string[] }
      insert_workspace_blocks_recursive: {
        Args: {
          p_blocks: Json
          p_is_row: boolean
          p_lane: string
          p_org_id: string
          p_parent_block_id: string
          p_position_start: number
          p_target_id: string
        }
        Returns: undefined
      }
      is_director_or_owner: { Args: never; Returns: boolean }
      is_member_of_team: { Args: { team_id_param: string }; Returns: boolean }
      is_org_owner: { Args: never; Returns: boolean }
      load_block_subtree: {
        Args: { p_root_block_id: string }
        Returns: {
          content: Json
          id: string
          parent_block_id: string
          position: number
          properties: Json
          synced_from_block_id: string
          type: string
        }[]
      }
      migration_applied: { Args: { migration_name: string }; Returns: boolean }
      migration_drift_counts: { Args: never; Returns: Json }
      mirror_page_content_to_blocks: {
        Args: { p_content: Json; p_lane?: string; p_page_id: string }
        Returns: undefined
      }
      patch_database_row_property: {
        Args: { p_property_id: string; p_row_id: string; p_value: Json }
        Returns: undefined
      }
      record_migration: {
        Args: { exec_time_ms?: number; migration_name: string }
        Returns: undefined
      }
      relation_add_id: {
        Args: { p_id_to_add: string; p_property_id: string; p_row_id: string }
        Returns: undefined
      }
      relation_remove_id: {
        Args: {
          p_id_to_remove: string
          p_property_id: string
          p_row_id: string
        }
        Returns: undefined
      }
      resolve_page_access: {
        Args: { p_page_id: string; p_person_id: string }
        Returns: Database["public"]["Enums"]["access_level"]
      }
      resolve_page_share_token: {
        Args: { p_token: string }
        Returns: {
          access: Database["public"]["Enums"]["access_level"]
          expired: boolean
          org_id: string
          page_id: string
          password_protected: boolean
        }[]
      }
      search_workspace: {
        Args: { p_limit?: number; p_org_id: string; p_query: string }
        Returns: {
          last_edited_by: string
          page_icon: string
          page_id: string
          page_title: string
          page_type: string
          result_type: string
          snippet: string
          teamspace_id: string
          updated_at: string
        }[]
      }
      set_audit_actor: { Args: { person_id: string }; Returns: undefined }
      split_multi_mention_paragraphs: { Args: { doc: Json }; Returns: Json }
      strip_trailing_orphan_pagementions: { Args: { doc: Json }; Returns: Json }
      strip_trailing_orphan_pagementions_v2: {
        Args: { doc: Json }
        Returns: Json
      }
      text2ltree: { Args: { "": string }; Returns: unknown }
      uuid_to_ltree_label: { Args: { p_uuid: string }; Returns: string }
      verify_page_share_token_hash: {
        Args: { p_hash: string; p_token: string }
        Returns: boolean
      }
    }
    Enums: {
      access_level: "none" | "read" | "comment" | "edit" | "admin"
      block_type:
        | "paragraph"
        | "heading_1"
        | "heading_2"
        | "heading_3"
        | "bulleted_list_item"
        | "numbered_list_item"
        | "to_do"
        | "toggle"
        | "quote"
        | "callout"
        | "code"
        | "divider"
        | "image"
        | "video"
        | "audio"
        | "file"
        | "pdf"
        | "bookmark"
        | "embed"
        | "equation"
        | "mermaid"
        | "column_list"
        | "column"
        | "database_inline"
        | "database_link"
        | "page_link"
        | "synced_block"
        | "table_of_contents"
        | "breadcrumb"
        | "button"
        | "table"
      blocker_priority: "critical" | "high" | "medium" | "low"
      blocker_status: "open" | "in_progress" | "resolved" | "cancelled"
      kpi_direction: "higher_is_better" | "lower_is_better" | "target_is_best"
      kpi_frequency: "daily" | "weekly" | "monthly" | "quarterly"
      kpi_source: "manual" | "calculated" | "integration"
      okr_status:
        | "draft"
        | "active"
        | "on_track"
        | "at_risk"
        | "behind"
        | "achieved"
        | "cancelled"
        | "closed"
        | "paused"
        | "frozen"
      page_kind: "document" | "database" | "wiki"
      period_type: "annual" | "quarter" | "month" | "custom" | "ongoing"
      principal_type: "user" | "team" | "public" | "guest"
      property_type_v2:
        | "title"
        | "text"
        | "number"
        | "select"
        | "multi_select"
        | "status"
        | "date"
        | "person"
        | "url"
        | "email"
        | "phone"
        | "file"
        | "checkbox"
        | "relation"
        | "rollup"
        | "created_time"
        | "created_by"
        | "last_edited_time"
        | "last_edited_by"
      reference_type: "mention" | "link" | "embed" | "sync" | "rollup_source"
      task_link_type:
        | "blocks"
        | "is_blocked_by"
        | "relates_to"
        | "duplicates"
        | "is_duplicated_by"
        | "causes"
        | "is_caused_by"
        | "parent_of"
        | "child_of"
      task_priority: "p0" | "p1" | "p2" | "p3"
      task_status:
        | "backlog"
        | "todo"
        | "in_progress"
        | "blocked"
        | "in_review"
        | "done"
        | "cancelled"
      team_type: "revenue_center" | "shared_service" | "experiment"
      user_role: "org_owner" | "member"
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
  public: {
    Enums: {
      access_level: ["none", "read", "comment", "edit", "admin"],
      block_type: [
        "paragraph",
        "heading_1",
        "heading_2",
        "heading_3",
        "bulleted_list_item",
        "numbered_list_item",
        "to_do",
        "toggle",
        "quote",
        "callout",
        "code",
        "divider",
        "image",
        "video",
        "audio",
        "file",
        "pdf",
        "bookmark",
        "embed",
        "equation",
        "mermaid",
        "column_list",
        "column",
        "database_inline",
        "database_link",
        "page_link",
        "synced_block",
        "table_of_contents",
        "breadcrumb",
        "button",
        "table",
      ],
      blocker_priority: ["critical", "high", "medium", "low"],
      blocker_status: ["open", "in_progress", "resolved", "cancelled"],
      kpi_direction: ["higher_is_better", "lower_is_better", "target_is_best"],
      kpi_frequency: ["daily", "weekly", "monthly", "quarterly"],
      kpi_source: ["manual", "calculated", "integration"],
      okr_status: [
        "draft",
        "active",
        "on_track",
        "at_risk",
        "behind",
        "achieved",
        "cancelled",
        "closed",
        "paused",
        "frozen",
      ],
      page_kind: ["document", "database", "wiki"],
      period_type: ["annual", "quarter", "month", "custom", "ongoing"],
      principal_type: ["user", "team", "public", "guest"],
      property_type_v2: [
        "title",
        "text",
        "number",
        "select",
        "multi_select",
        "status",
        "date",
        "person",
        "url",
        "email",
        "phone",
        "file",
        "checkbox",
        "relation",
        "rollup",
        "created_time",
        "created_by",
        "last_edited_time",
        "last_edited_by",
      ],
      reference_type: ["mention", "link", "embed", "sync", "rollup_source"],
      task_link_type: [
        "blocks",
        "is_blocked_by",
        "relates_to",
        "duplicates",
        "is_duplicated_by",
        "causes",
        "is_caused_by",
        "parent_of",
        "child_of",
      ],
      task_priority: ["p0", "p1", "p2", "p3"],
      task_status: [
        "backlog",
        "todo",
        "in_progress",
        "blocked",
        "in_review",
        "done",
        "cancelled",
      ],
      team_type: ["revenue_center", "shared_service", "experiment"],
      user_role: ["org_owner", "member"],
    },
  },
} as const
