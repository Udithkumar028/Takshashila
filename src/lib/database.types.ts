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
      application_documents: {
        Row: {
          application_id: string
          byte_size: number | null
          consent_id: string | null
          content_type: string | null
          doc_type: Database["public"]["Enums"]["doc_type"]
          doc_key: string | null
          file_sha256: string | null
          id: string
          original_name: string | null
          reviewer_comment: string | null
          status: Database["public"]["Enums"]["doc_status"]
          storage_path: string
          updated_at: string
          uploaded_at: string
        }
        Insert: {
          application_id: string
          byte_size?: number | null
          consent_id?: string | null
          content_type?: string | null
          doc_type: Database["public"]["Enums"]["doc_type"]
          doc_key?: string | null
          file_sha256?: string | null
          id?: string
          original_name?: string | null
          reviewer_comment?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          storage_path: string
          updated_at?: string
          uploaded_at?: string
        }
        Update: {
          application_id?: string
          byte_size?: number | null
          consent_id?: string | null
          content_type?: string | null
          doc_type?: Database["public"]["Enums"]["doc_type"]
          doc_key?: string | null
          file_sha256?: string | null
          id?: string
          original_name?: string | null
          reviewer_comment?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          storage_path?: string
          updated_at?: string
          uploaded_at?: string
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
            foreignKeyName: "application_documents_consent_fk"
            columns: ["consent_id"]
            isOneToOne: false
            referencedRelation: "consents"
            referencedColumns: ["id"]
          },
        ]
      }
      applications: {
        Row: {
          aadhaar_encrypted: string | null
          aadhaar_last4: string | null
          address: Json
          applicant_id: string
          bank_account_encrypted: string | null
          bank_ifsc: string | null
          bank_last4: string | null
          close_reason: string | null
          closed_at: string | null
          created_at: string
          dob: string
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          full_name: string
          gender: string | null
          id: string
          pan_encrypted: string | null
          pan_last4: string | null
          passport_encrypted: string | null
          passport_expiry: string | null
          passport_last4: string | null
          photo_path: string | null
          progress: Json
          status: Database["public"]["Enums"]["application_status"]
          submitted_at: string | null
          updated_at: string
        }
        Insert: {
          aadhaar_encrypted?: string | null
          aadhaar_last4?: string | null
          address: Json
          applicant_id: string
          bank_account_encrypted?: string | null
          bank_ifsc?: string | null
          bank_last4?: string | null
          close_reason?: string | null
          closed_at?: string | null
          created_at?: string
          dob: string
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          full_name: string
          gender?: string | null
          id?: string
          pan_encrypted?: string | null
          pan_last4?: string | null
          passport_encrypted?: string | null
          passport_expiry?: string | null
          passport_last4?: string | null
          photo_path?: string | null
          progress?: Json
          status?: Database["public"]["Enums"]["application_status"]
          submitted_at?: string | null
          updated_at?: string
        }
        Update: {
          aadhaar_encrypted?: string | null
          aadhaar_last4?: string | null
          address?: Json
          applicant_id?: string
          bank_account_encrypted?: string | null
          bank_ifsc?: string | null
          bank_last4?: string | null
          close_reason?: string | null
          closed_at?: string | null
          created_at?: string
          dob?: string
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          full_name?: string
          gender?: string | null
          id?: string
          pan_encrypted?: string | null
          pan_last4?: string | null
          passport_encrypted?: string | null
          passport_expiry?: string | null
          passport_last4?: string | null
          photo_path?: string | null
          progress?: Json
          status?: Database["public"]["Enums"]["application_status"]
          submitted_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "applications_applicant_id_fkey"
            columns: ["applicant_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      application_education: {
        Row: {
          application_id: string
          completion_year: number
          created_at: string
          id: string
          institution: string
          percentage: number | null
          qualification: string
          updated_at: string
        }
        Insert: {
          application_id: string
          completion_year: number
          created_at?: string
          id?: string
          institution: string
          percentage?: number | null
          qualification: string
          updated_at?: string
        }
        Update: {
          application_id?: string
          completion_year?: number
          created_at?: string
          id?: string
          institution?: string
          percentage?: number | null
          qualification?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_education_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      application_skills: {
        Row: {
          application_id: string
          created_at: string
          id: string
          skill: string
        }
        Insert: {
          application_id: string
          created_at?: string
          id?: string
          skill: string
        }
        Update: {
          application_id?: string
          created_at?: string
          id?: string
          skill?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_skills_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      application_corrections: {
        Row: {
          applicant_comment: string
          application_id: string
          created_at: string
          id: string
          item_key: string
          resolved_at: string | null
          reviewer_id: string
        }
        Insert: {
          applicant_comment: string
          application_id: string
          created_at?: string
          id?: string
          item_key: string
          resolved_at?: string | null
          reviewer_id: string
        }
        Update: {
          applicant_comment?: string
          application_id?: string
          created_at?: string
          id?: string
          item_key?: string
          resolved_at?: string | null
          reviewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_corrections_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_corrections_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_records: {
        Row: {
          id: string
          member_id: string
          method: string
          scanned_at: string
          session_id: string
          updated_at: string
        }
        Insert: {
          id?: string
          member_id: string
          method?: string
          scanned_at?: string
          session_id: string
          updated_at?: string
        }
        Update: {
          id?: string
          member_id?: string
          method?: string
          scanned_at?: string
          session_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_records_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_records_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "attendance_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_sessions: {
        Row: {
          batch_id: string
          created_at: string
          id: string
          opened_by: string
          session_date: string
          updated_at: string
        }
        Insert: {
          batch_id: string
          created_at?: string
          id?: string
          opened_by: string
          session_date: string
          updated_at?: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          id?: string
          opened_by?: string
          session_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_sessions_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_sessions_opened_by_fkey"
            columns: ["opened_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity: string
          entity_id: string | null
          id: number
          metadata: Json
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity: string
          entity_id?: string | null
          id?: never
          metadata?: Json
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: never
          metadata?: Json
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_members: {
        Row: {
          assigned_at: string
          batch_id: string
          member_id: string
        }
        Insert: {
          assigned_at?: string
          batch_id: string
          member_id: string
        }
        Update: {
          assigned_at?: string
          batch_id?: string
          member_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_members_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_members_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      batches: {
        Row: {
          capacity: number | null
          created_at: string
          id: string
          name: string
          sequence: number
          starts_on: string | null
          status: Database["public"]["Enums"]["batch_status"]
          updated_at: string
        }
        Insert: {
          capacity?: number | null
          created_at?: string
          id?: string
          name: string
          sequence: number
          starts_on?: string | null
          status?: Database["public"]["Enums"]["batch_status"]
          updated_at?: string
        }
        Update: {
          capacity?: number | null
          created_at?: string
          id?: string
          name?: string
          sequence?: number
          starts_on?: string | null
          status?: Database["public"]["Enums"]["batch_status"]
          updated_at?: string
        }
        Relationships: []
      }
      companies: {
        Row: {
          contact_email: string | null
          contact_phone: string | null
          created_at: string
          id: string
          name: string
          notes: string | null
          updated_at: string
        }
        Insert: {
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      consents: {
        Row: {
          accepted_at: string
          application_id: string | null
          consent_text: string
          consent_text_version: string
          doc_type: Database["public"]["Enums"]["doc_type"] | null
          id: string
          ip_capture_status: string
          ip_address: unknown
          updated_at: string
          user_id: string
        }
        Insert: {
          accepted_at?: string
          application_id?: string | null
          consent_text: string
          consent_text_version: string
          doc_type?: Database["public"]["Enums"]["doc_type"] | null
          id?: string
          ip_capture_status?: string
          ip_address?: unknown
          updated_at?: string
          user_id: string
        }
        Update: {
          accepted_at?: string
          application_id?: string | null
          consent_text?: string
          consent_text_version?: string
          doc_type?: Database["public"]["Enums"]["doc_type"] | null
          id?: string
          ip_capture_status?: string
          ip_address?: unknown
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "consents_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      consultant_links: {
        Row: {
          company_id: string | null
          consent_id: string
          consultant_id: string
          created_at: string
          id: string
          member_id: string
          updated_at: string
        }
        Insert: {
          company_id?: string | null
          consent_id: string
          consultant_id: string
          created_at?: string
          id?: string
          member_id: string
          updated_at?: string
        }
        Update: {
          company_id?: string | null
          consent_id?: string
          consultant_id?: string
          created_at?: string
          id?: string
          member_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "consultant_links_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consultant_links_consent_id_fkey"
            columns: ["consent_id"]
            isOneToOne: false
            referencedRelation: "consents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consultant_links_consultant_id_fkey"
            columns: ["consultant_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consultant_links_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      data_requests: {
        Row: {
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["data_request_kind"]
          payload: Json
          resolved_at: string | null
          resolved_by: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind: Database["public"]["Enums"]["data_request_kind"]
          payload?: Json
          resolved_at?: string | null
          resolved_by?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["data_request_kind"]
          payload?: Json
          resolved_at?: string | null
          resolved_by?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "data_requests_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "data_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      enrollments: {
        Row: {
          application_id: string
          enrolled_at: string
          enrolled_by: string
          id: string
          member_id: string
          updated_at: string
        }
        Insert: {
          application_id: string
          enrolled_at?: string
          enrolled_by: string
          id?: string
          member_id: string
          updated_at?: string
        }
        Update: {
          application_id?: string
          enrolled_at?: string
          enrolled_by?: string
          id?: string
          member_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "enrollments_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: true
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_enrolled_by_fkey"
            columns: ["enrolled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_flags: {
        Row: {
          enabled: boolean
          key: string
          updated_at: string
        }
        Insert: {
          enabled?: boolean
          key: string
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          key?: string
          updated_at?: string
        }
        Relationships: []
      }
      id_cards: {
        Row: {
          created_at: string
          enrollment_id: string
          id: string
          id_number: string
          issued_at: string
          issued_by: string
          member_id: string
          pdf_path: string | null
          qr_token: string
          replaced_by: string | null
          revoked_at: string | null
          status: Database["public"]["Enums"]["id_card_status"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          enrollment_id: string
          id?: string
          id_number: string
          issued_at?: string
          issued_by: string
          member_id: string
          pdf_path?: string | null
          qr_token?: string
          replaced_by?: string | null
          revoked_at?: string | null
          status?: Database["public"]["Enums"]["id_card_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          enrollment_id?: string
          id?: string
          id_number?: string
          issued_at?: string
          issued_by?: string
          member_id?: string
          pdf_path?: string | null
          qr_token?: string
          replaced_by?: string | null
          revoked_at?: string | null
          status?: Database["public"]["Enums"]["id_card_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "id_cards_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "id_cards_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "id_cards_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "id_cards_replaced_by_fkey"
            columns: ["replaced_by"]
            isOneToOne: false
            referencedRelation: "id_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_notes: {
        Row: {
          application_id: string
          author_id: string
          body: string
          created_at: string
          id: string
          updated_at: string
        }
        Insert: {
          application_id: string
          author_id: string
          body: string
          created_at?: string
          id?: string
          updated_at?: string
        }
        Update: {
          application_id?: string
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "internal_notes_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_notes_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_requests: {
        Row: {
          assigned_to: string | null
          category: string
          created_at: string
          description: string
          id: string
          photo_path: string | null
          raised_by: string
          status: Database["public"]["Enums"]["maintenance_status"]
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          category: string
          created_at?: string
          description: string
          id?: string
          photo_path?: string | null
          raised_by: string
          status?: Database["public"]["Enums"]["maintenance_status"]
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          category?: string
          created_at?: string
          description?: string
          id?: string
          photo_path?: string | null
          raised_by?: string
          status?: Database["public"]["Enums"]["maintenance_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_requests_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_requests_raised_by_fkey"
            columns: ["raised_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_entries: {
        Row: {
          amount: number
          approved_by: string | null
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["payroll_kind"]
          payee_id: string
          period: unknown
          status: Database["public"]["Enums"]["payroll_status"]
          updated_at: string
        }
        Insert: {
          amount: number
          approved_by?: string | null
          created_at?: string
          id?: string
          kind: Database["public"]["Enums"]["payroll_kind"]
          payee_id: string
          period: unknown
          status?: Database["public"]["Enums"]["payroll_status"]
          updated_at?: string
        }
        Update: {
          amount?: number
          approved_by?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["payroll_kind"]
          payee_id?: string
          period?: unknown
          status?: Database["public"]["Enums"]["payroll_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_entries_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_entries_payee_id_fkey"
            columns: ["payee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      physical_verifications: {
        Row: {
          enrollment_id: string
          file_paths: string[]
          id: string
          photo_path: string
          sets_checklist: Json
          updated_at: string
          verified_at: string
          verified_by: string
        }
        Insert: {
          enrollment_id: string
          file_paths?: string[]
          id?: string
          photo_path: string
          sets_checklist: Json
          updated_at?: string
          verified_at?: string
          verified_by: string
        }
        Update: {
          enrollment_id?: string
          file_paths?: string[]
          id?: string
          photo_path?: string
          sets_checklist?: Json
          updated_at?: string
          verified_at?: string
          verified_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "physical_verifications_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: true
            referencedRelation: "enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "physical_verifications_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_path: string | null
          created_at: string
          full_name: string
          id: string
          phone: string | null
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
        }
        Insert: {
          avatar_path?: string | null
          created_at?: string
          full_name: string
          id: string
          phone?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Update: {
          avatar_path?: string | null
          created_at?: string
          full_name?: string
          id?: string
          phone?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Relationships: []
      }
      required_identity_fields: {
        Row: {
          field_key: string
          required: boolean
          updated_at: string
        }
        Insert: {
          field_key: string
          required?: boolean
          updated_at?: string
        }
        Update: {
          field_key?: string
          required?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      required_documents: {
        Row: {
          accepted_types: string[]
          key: string
          label: string
          max_size_bytes: number
          required: boolean
          sort_order: number
        }
        Insert: {
          accepted_types: string[]
          key: string
          label: string
          max_size_bytes?: number
          required?: boolean
          sort_order: number
        }
        Update: {
          accepted_types?: string[]
          key?: string
          label?: string
          max_size_bytes?: number
          required?: boolean
          sort_order?: number
        }
        Relationships: []
      }
      room_assignments: {
        Row: {
          created_at: string
          from_date: string
          id: string
          member_id: string
          room_id: string
          to_date: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          from_date: string
          id?: string
          member_id: string
          room_id: string
          to_date?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          from_date?: string
          id?: string
          member_id?: string
          room_id?: string
          to_date?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_assignments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_assignments_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      rooms: {
        Row: {
          capacity: number
          created_at: string
          id: string
          label: string
          status: Database["public"]["Enums"]["room_status"]
          updated_at: string
        }
        Insert: {
          capacity?: number
          created_at?: string
          id?: string
          label: string
          status?: Database["public"]["Enums"]["room_status"]
          updated_at?: string
        }
        Update: {
          capacity?: number
          created_at?: string
          id?: string
          label?: string
          status?: Database["public"]["Enums"]["room_status"]
          updated_at?: string
        }
        Relationships: []
      }
      skill_profiles: {
        Row: {
          member_id: string
          resume_path: string | null
          skills: string[]
          updated_at: string
        }
        Insert: {
          member_id: string
          resume_path?: string | null
          skills?: string[]
          updated_at?: string
        }
        Update: {
          member_id?: string
          resume_path?: string | null
          skills?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "skill_profiles_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_profiles: {
        Row: {
          designation: string
          id: string
          joined_on: string
          updated_at: string
        }
        Insert: {
          designation: string
          id: string
          joined_on?: string
          updated_at?: string
        }
        Update: {
          designation?: string
          id?: string
          joined_on?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_profiles_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      status_transitions: {
        Row: {
          actor_id: string
          created_at: string
          entity: string
          entity_id: string
          from_status: Database["public"]["Enums"]["application_status"] | null
          id: number
          note: string | null
          to_status: Database["public"]["Enums"]["application_status"]
        }
        Insert: {
          actor_id: string
          created_at?: string
          entity?: string
          entity_id: string
          from_status?: Database["public"]["Enums"]["application_status"] | null
          id?: never
          note?: string | null
          to_status: Database["public"]["Enums"]["application_status"]
        }
        Update: {
          actor_id?: string
          created_at?: string
          entity?: string
          entity_id?: string
          from_status?: Database["public"]["Enums"]["application_status"] | null
          id?: never
          note?: string | null
          to_status?: Database["public"]["Enums"]["application_status"]
        }
        Relationships: [
          {
            foreignKeyName: "status_transitions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      verification_reviews: {
        Row: {
          application_id: string
          checklist: Json
          checklist_reasons: Json
          checklist_results: Json
          created_at: string
          correction_items: Json
          decision: Database["public"]["Enums"]["review_decision"]
          id: string
          is_draft: boolean
          notes: string | null
          reviewer_id: string
          updated_at: string
        }
        Insert: {
          application_id: string
          checklist?: Json
          checklist_reasons?: Json
          checklist_results?: Json
          created_at?: string
          correction_items?: Json
          decision: Database["public"]["Enums"]["review_decision"]
          id?: string
          is_draft?: boolean
          notes?: string | null
          reviewer_id: string
          updated_at?: string
        }
        Update: {
          application_id?: string
          checklist?: Json
          checklist_reasons?: Json
          checklist_results?: Json
          created_at?: string
          correction_items?: Json
          decision?: Database["public"]["Enums"]["review_decision"]
          id?: string
          is_draft?: boolean
          notes?: string | null
          reviewer_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "verification_reviews_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verification_reviews_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      verification_set_labels: {
        Row: {
          label: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          label: string
          sort_order: number
          updated_at?: string
        }
        Update: {
          label?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      consume_auth_rate_limit: {
        Args: {
          p_scope: string
          p_subject_hash: string
          p_limit: number
          p_window_seconds: number
        }
        Returns: {
          allowed: boolean
          retry_after_seconds: number
        }[]
      }
      audit_application_document_view: { Args: { document_id: string }; Returns: undefined }
      audit_id_card_download: { Args: { p_card_id: string }; Returns: undefined }
      audit_sensitive_reveal: { Args: { application_id: string }; Returns: undefined }
      application_duplicate_signals: { Args: { p_application_id: string }; Returns: Json }
      admin_assign_application_batch_with_pdf: {
        Args: { p_application_id: string; p_batch_id: string; p_pdf_path: string; p_override_reason: string }
        Returns: undefined
      }
      admin_assign_application_batch: {
        Args: { p_application_id: string; p_batch_id: string }
        Returns: undefined
      }
      admin_enroll_application: {
        Args: { p_application_id: string; p_member_role: Database["public"]["Enums"]["app_role"] }
        Returns: string
      }
      admin_generate_application_id: { Args: { p_application_id: string }; Returns: string }
      admin_issue_application_id: {
        Args: {
          p_application_id: string
          p_card_id: string
          p_id_number: string
          p_qr_token: string
          p_pdf_path: string
          p_reissue?: boolean
        }
        Returns: string
      }
      admin_record_physical_verification: {
        Args: { p_application_id: string; p_sets_checklist: Json }
        Returns: string
      }
      current_role: {
        Args: never
        Returns: Database["public"]["Enums"]["app_role"]
      }
      generate_id_number: { Args: never; Returns: string }
      is_staff_like: { Args: never; Returns: boolean }
      is_verifier: { Args: never; Returns: boolean }
      review_application_document: {
        Args: {
          p_document_id: string
          p_result: Database["public"]["Enums"]["doc_status"]
          p_comment: string
        }
        Returns: undefined
      }
      register_application_document: {
        Args: {
          p_application_id: string
          p_document_key: string
          p_object_path: string
          p_upload_name: string
          p_upload_type: string
          p_upload_size: number
          p_upload_sha256: string
        }
        Returns: string
      }
      supersede_application_document: { Args: { document_id: string }; Returns: string }
      transition_application_status: {
        Args: {
          app: string
          note: string
          target: Database["public"]["Enums"]["application_status"]
        }
        Returns: Database["public"]["Enums"]["application_status"]
      }
      resolve_application_correction: {
        Args: { p_application_id: string; p_item_key: string }
        Returns: undefined
      }
      replace_application_skills: {
        Args: { p_application_id: string; p_skills: string[] }
        Returns: undefined
      }
    }
    Enums: {
      app_role:
        | "applicant"
        | "student"
        | "intern"
        | "contract_member"
        | "staff"
        | "verification_officer"
        | "admin"
        | "super_admin"
        | "consultant"
      application_status:
        | "registered"
        | "application_submitted"
        | "under_review"
        | "waiting"
        | "needs_correction"
        | "manually_verified"
        | "enrolled"
        | "physically_verified"
        | "id_generated"
        | "active_in_batch"
        | "rejected"
        | "closed"
      batch_status: "forming" | "active" | "completed" | "archived"
      data_request_kind: "correction" | "deletion" | "export"
      doc_status: "pending" | "verified" | "rejected" | "superseded"
      doc_type:
        | "photo"
        | "pan"
        | "bank_proof"
        | "address_proof"
        | "education"
        | "aadhaar"
        | "passport"
        | "other"
      id_card_status: "active" | "replaced" | "revoked"
      maintenance_status: "open" | "in_progress" | "resolved" | "closed"
      payroll_kind: "staff_salary" | "contract_stipend" | "intern_stipend"
      payroll_status: "draft" | "approved" | "paid" | "void"
      review_decision: "approved" | "rejected" | "needs_correction"
      room_status: "available" | "occupied" | "maintenance"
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
      app_role: [
        "applicant",
        "student",
        "intern",
        "contract_member",
        "staff",
        "verification_officer",
        "admin",
        "super_admin",
        "consultant",
      ],
      application_status: [
        "registered",
        "application_submitted",
        "under_review",
        "waiting",
        "needs_correction",
        "manually_verified",
        "enrolled",
        "physically_verified",
        "id_generated",
        "active_in_batch",
        "rejected",
        "closed",
      ],
      batch_status: ["forming", "active", "completed", "archived"],
      data_request_kind: ["correction", "deletion", "export"],
      doc_status: ["pending", "verified", "rejected", "superseded"],
      doc_type: [
        "photo",
        "pan",
        "bank_proof",
        "address_proof",
        "education",
        "aadhaar",
        "passport",
        "other",
      ],
      id_card_status: ["active", "replaced", "revoked"],
      maintenance_status: ["open", "in_progress", "resolved", "closed"],
      payroll_kind: ["staff_salary", "contract_stipend", "intern_stipend"],
      payroll_status: ["draft", "approved", "paid", "void"],
      review_decision: ["approved", "rejected", "needs_correction"],
      room_status: ["available", "occupied", "maintenance"],
    },
  },
} as const
