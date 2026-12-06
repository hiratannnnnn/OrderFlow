export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      admin_memberships: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          role: string;
          store_id: string;
          tenant_id: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          role: string;
          store_id: string;
          tenant_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          role?: string;
          store_id?: string;
          tenant_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "admin_memberships_tenant_id_store_id_fkey";
            columns: ["tenant_id", "store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["tenant_id", "id"];
          },
        ];
      };
      audit_logs: {
        Row: {
          action: string;
          actor_kind: string | null;
          actor_user_id: string | null;
          created_at: string;
          id: number;
          metadata: Json;
          request_id: string;
          resource_id: string | null;
          resource_type: string;
          store_id: string | null;
          system_actor: string | null;
          tenant_id: string | null;
        };
        Insert: {
          action: string;
          actor_kind?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          id?: never;
          metadata?: Json;
          request_id: string;
          resource_id?: string | null;
          resource_type: string;
          store_id?: string | null;
          system_actor?: string | null;
          tenant_id?: string | null;
        };
        Update: {
          action?: string;
          actor_kind?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          id?: never;
          metadata?: Json;
          request_id?: string;
          resource_id?: string | null;
          resource_type?: string;
          store_id?: string | null;
          system_actor?: string | null;
          tenant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "audit_logs_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "audit_logs_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "audit_logs_tenant_id_store_id_fkey";
            columns: ["tenant_id", "store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["tenant_id", "id"];
          },
        ];
      };
      deliveries: {
        Row: {
          created_at: string;
          currency: string;
          delivery_fee: number;
          estimated_dropoff_at: string | null;
          estimated_pickup_at: string | null;
          failure_code: string | null;
          failure_message: string | null;
          id: string;
          last_provider_event_id: string | null;
          last_synced_at: string | null;
          order_id: string;
          provider: string;
          provider_delivery_id: string | null;
          provider_quote_id: string | null;
          status: string;
          store_id: string;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          currency: string;
          delivery_fee: number;
          estimated_dropoff_at?: string | null;
          estimated_pickup_at?: string | null;
          failure_code?: string | null;
          failure_message?: string | null;
          id?: string;
          last_provider_event_id?: string | null;
          last_synced_at?: string | null;
          order_id: string;
          provider: string;
          provider_delivery_id?: string | null;
          provider_quote_id?: string | null;
          status?: string;
          store_id: string;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          currency?: string;
          delivery_fee?: number;
          estimated_dropoff_at?: string | null;
          estimated_pickup_at?: string | null;
          failure_code?: string | null;
          failure_message?: string | null;
          id?: string;
          last_provider_event_id?: string | null;
          last_synced_at?: string | null;
          order_id?: string;
          provider?: string;
          provider_delivery_id?: string | null;
          provider_quote_id?: string | null;
          status?: string;
          store_id?: string;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deliveries_tenant_id_store_id_order_id_fkey";
            columns: ["tenant_id", "store_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["tenant_id", "store_id", "id"];
          },
        ];
      };
      delivery_quotes: {
        Row: {
          address_fingerprint: string;
          amount: number;
          created_at: string;
          currency: string;
          expires_at: string;
          id: string;
          provider: string;
          provider_quote_id: string;
          quoted_at: string;
          requested_delivery_at: string;
          store_id: string;
          tenant_id: string;
          updated_at: string;
          used_at: string | null;
        };
        Insert: {
          address_fingerprint: string;
          amount: number;
          created_at?: string;
          currency: string;
          expires_at: string;
          id?: string;
          provider: string;
          provider_quote_id: string;
          quoted_at: string;
          requested_delivery_at: string;
          store_id: string;
          tenant_id: string;
          updated_at?: string;
          used_at?: string | null;
        };
        Update: {
          address_fingerprint?: string;
          amount?: number;
          created_at?: string;
          currency?: string;
          expires_at?: string;
          id?: string;
          provider?: string;
          provider_quote_id?: string;
          quoted_at?: string;
          requested_delivery_at?: string;
          store_id?: string;
          tenant_id?: string;
          updated_at?: string;
          used_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "delivery_quotes_tenant_id_store_id_fkey";
            columns: ["tenant_id", "store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["tenant_id", "id"];
          },
        ];
      };
      delivery_request_operations: {
        Row: {
          created_at: string;
          failure_code: string | null;
          id: string;
          idempotency_key: string;
          order_id: string;
          provider: string;
          provider_delivery_id: string | null;
          provider_quote_id: string | null;
          resolved_at: string | null;
          status: string;
          store_id: string;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          failure_code?: string | null;
          id?: string;
          idempotency_key: string;
          order_id: string;
          provider: string;
          provider_delivery_id?: string | null;
          provider_quote_id?: string | null;
          resolved_at?: string | null;
          status: string;
          store_id: string;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          failure_code?: string | null;
          id?: string;
          idempotency_key?: string;
          order_id?: string;
          provider?: string;
          provider_delivery_id?: string | null;
          provider_quote_id?: string | null;
          resolved_at?: string | null;
          status?: string;
          store_id?: string;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "delivery_request_operations_tenant_id_store_id_order_id_fkey";
            columns: ["tenant_id", "store_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["tenant_id", "store_id", "id"];
          },
        ];
      };
      idempotency_records: {
        Row: {
          completed_at: string | null;
          created_at: string;
          id: string;
          idempotency_key: string;
          locked_until: string;
          request_hash: string;
          response_body: Json | null;
          response_status: number | null;
          scope: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          idempotency_key: string;
          locked_until: string;
          request_hash: string;
          response_body?: Json | null;
          response_status?: number | null;
          scope: string;
          status: string;
          updated_at?: string;
        };
        Update: {
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          idempotency_key?: string;
          locked_until?: string;
          request_hash?: string;
          response_body?: Json | null;
          response_status?: number | null;
          scope?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      order_acceptance_rules: {
        Row: {
          created_at: string;
          effective_from: string;
          effective_period: unknown;
          effective_until: string | null;
          id: string;
          lead_time_max_minutes: number | null;
          lead_time_min_minutes: number;
          lead_time_range: unknown;
          max_total_quantity: number | null;
          store_id: string;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          effective_from: string;
          effective_period?: unknown;
          effective_until?: string | null;
          id?: string;
          lead_time_max_minutes?: number | null;
          lead_time_min_minutes: number;
          lead_time_range?: unknown;
          max_total_quantity?: number | null;
          store_id: string;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          effective_from?: string;
          effective_period?: unknown;
          effective_until?: string | null;
          id?: string;
          lead_time_max_minutes?: number | null;
          lead_time_min_minutes?: number;
          lead_time_range?: unknown;
          max_total_quantity?: number | null;
          store_id?: string;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_acceptance_rules_tenant_id_store_id_fkey";
            columns: ["tenant_id", "store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["tenant_id", "id"];
          },
        ];
      };
      order_access_tokens: {
        Row: {
          created_at: string;
          expires_at: string;
          id: string;
          order_id: string;
          purpose: string;
          revoked_at: string | null;
          store_id: string;
          tenant_id: string;
          token_hash: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          expires_at: string;
          id?: string;
          order_id: string;
          purpose?: string;
          revoked_at?: string | null;
          store_id: string;
          tenant_id: string;
          token_hash: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          id?: string;
          order_id?: string;
          purpose?: string;
          revoked_at?: string | null;
          store_id?: string;
          tenant_id?: string;
          token_hash?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_access_tokens_tenant_id_store_id_order_id_fkey";
            columns: ["tenant_id", "store_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["tenant_id", "store_id", "id"];
          },
        ];
      };
      order_items: {
        Row: {
          content_quantity_snapshot: number;
          created_at: string;
          id: string;
          line_total: number;
          options_snapshot: Json;
          order_id: string;
          product_id: string;
          product_name_snapshot: string;
          quantity: number;
          store_id: string;
          tax_amount_snapshot: number;
          tax_rate_basis_points_snapshot: number;
          tenant_id: string;
          unit_price_snapshot: number;
          updated_at: string;
        };
        Insert: {
          content_quantity_snapshot?: number;
          created_at?: string;
          id?: string;
          line_total: number;
          options_snapshot?: Json;
          order_id: string;
          product_id: string;
          product_name_snapshot: string;
          quantity: number;
          store_id: string;
          tax_amount_snapshot: number;
          tax_rate_basis_points_snapshot: number;
          tenant_id: string;
          unit_price_snapshot: number;
          updated_at?: string;
        };
        Update: {
          content_quantity_snapshot?: number;
          created_at?: string;
          id?: string;
          line_total?: number;
          options_snapshot?: Json;
          order_id?: string;
          product_id?: string;
          product_name_snapshot?: string;
          quantity?: number;
          store_id?: string;
          tax_amount_snapshot?: number;
          tax_rate_basis_points_snapshot?: number;
          tenant_id?: string;
          unit_price_snapshot?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_items_tenant_id_store_id_order_id_fkey";
            columns: ["tenant_id", "store_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["tenant_id", "store_id", "id"];
          },
          {
            foreignKeyName: "order_items_tenant_id_store_id_product_id_fkey";
            columns: ["tenant_id", "store_id", "product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["tenant_id", "store_id", "id"];
          },
        ];
      };
      orders: {
        Row: {
          acceptance_rule_snapshot: Json;
          calculation_version: string;
          created_at: string;
          currency: string;
          customer_delivery_fee: number;
          customer_email: string;
          customer_name: string;
          customer_phone: string;
          delivery_address: Json;
          delivery_address_fingerprint: string;
          delivery_quote_expires_at: string;
          delivery_quote_id: string;
          id: string;
          order_status: string;
          preparation_status: string;
          provider_delivery_quote_amount: number;
          public_reference: string;
          requested_delivery_at: string;
          store_id: string;
          subtotal: number;
          tax_total: number;
          tenant_id: string;
          total: number;
          total_quantity: number;
          updated_at: string;
        };
        Insert: {
          acceptance_rule_snapshot: Json;
          calculation_version: string;
          created_at?: string;
          currency: string;
          customer_delivery_fee: number;
          customer_email: string;
          customer_name: string;
          customer_phone: string;
          delivery_address: Json;
          delivery_address_fingerprint: string;
          delivery_quote_expires_at: string;
          delivery_quote_id: string;
          id?: string;
          order_status?: string;
          preparation_status?: string;
          provider_delivery_quote_amount: number;
          public_reference: string;
          requested_delivery_at: string;
          store_id: string;
          subtotal: number;
          tax_total: number;
          tenant_id: string;
          total: number;
          total_quantity: number;
          updated_at?: string;
        };
        Update: {
          acceptance_rule_snapshot?: Json;
          calculation_version?: string;
          created_at?: string;
          currency?: string;
          customer_delivery_fee?: number;
          customer_email?: string;
          customer_name?: string;
          customer_phone?: string;
          delivery_address?: Json;
          delivery_address_fingerprint?: string;
          delivery_quote_expires_at?: string;
          delivery_quote_id?: string;
          id?: string;
          order_status?: string;
          preparation_status?: string;
          provider_delivery_quote_amount?: number;
          public_reference?: string;
          requested_delivery_at?: string;
          store_id?: string;
          subtotal?: number;
          tax_total?: number;
          tenant_id?: string;
          total?: number;
          total_quantity?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "orders_tenant_id_store_id_delivery_quote_id_delivery_addre_fkey";
            columns: [
              "tenant_id",
              "store_id",
              "delivery_quote_id",
              "delivery_address_fingerprint",
              "requested_delivery_at",
              "delivery_quote_expires_at",
              "provider_delivery_quote_amount",
              "currency",
            ];
            isOneToOne: false;
            referencedRelation: "delivery_quotes";
            referencedColumns: [
              "tenant_id",
              "store_id",
              "id",
              "address_fingerprint",
              "requested_delivery_at",
              "expires_at",
              "amount",
              "currency",
            ];
          },
        ];
      };
      outbox_jobs: {
        Row: {
          attempt_count: number;
          available_at: string;
          completed_at: string | null;
          created_at: string;
          id: string;
          job_type: string;
          last_error_code: string | null;
          locked_by: string | null;
          locked_until: string | null;
          max_attempts: number;
          payload: Json;
          status: string;
          store_id: string;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          attempt_count?: number;
          available_at?: string;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          job_type: string;
          last_error_code?: string | null;
          locked_by?: string | null;
          locked_until?: string | null;
          max_attempts?: number;
          payload?: Json;
          status?: string;
          store_id: string;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          attempt_count?: number;
          available_at?: string;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          job_type?: string;
          last_error_code?: string | null;
          locked_by?: string | null;
          locked_until?: string | null;
          max_attempts?: number;
          payload?: Json;
          status?: string;
          store_id?: string;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "outbox_jobs_tenant_id_store_id_fkey";
            columns: ["tenant_id", "store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["tenant_id", "id"];
          },
        ];
      };
      payments: {
        Row: {
          amount: number;
          created_at: string;
          currency: string;
          id: string;
          last_provider_event_id: string | null;
          last_provider_event_occurred_at: string | null;
          order_id: string;
          provider: string;
          provider_checkout_id: string | null;
          provider_payment_id: string | null;
          status: string;
          store_id: string;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          amount: number;
          created_at?: string;
          currency: string;
          id?: string;
          last_provider_event_id?: string | null;
          last_provider_event_occurred_at?: string | null;
          order_id: string;
          provider: string;
          provider_checkout_id?: string | null;
          provider_payment_id?: string | null;
          status?: string;
          store_id: string;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          currency?: string;
          id?: string;
          last_provider_event_id?: string | null;
          last_provider_event_occurred_at?: string | null;
          order_id?: string;
          provider?: string;
          provider_checkout_id?: string | null;
          provider_payment_id?: string | null;
          status?: string;
          store_id?: string;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payments_tenant_id_store_id_order_id_amount_currency_fkey";
            columns: [
              "tenant_id",
              "store_id",
              "order_id",
              "amount",
              "currency",
            ];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: [
              "tenant_id",
              "store_id",
              "id",
              "total",
              "currency",
            ];
          },
        ];
      };
      product_prices: {
        Row: {
          amount: number;
          created_at: string;
          currency: string;
          effective_from: string;
          effective_period: unknown;
          effective_until: string | null;
          id: string;
          product_id: string;
          store_id: string;
          tax_rule_id: string;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          amount: number;
          created_at?: string;
          currency: string;
          effective_from: string;
          effective_period?: unknown;
          effective_until?: string | null;
          id?: string;
          product_id: string;
          store_id: string;
          tax_rule_id: string;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          currency?: string;
          effective_from?: string;
          effective_period?: unknown;
          effective_until?: string | null;
          id?: string;
          product_id?: string;
          store_id?: string;
          tax_rule_id?: string;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_prices_tenant_id_store_id_product_id_fkey";
            columns: ["tenant_id", "store_id", "product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["tenant_id", "store_id", "id"];
          },
          {
            foreignKeyName: "product_prices_tenant_id_store_id_tax_rule_id_fkey";
            columns: ["tenant_id", "store_id", "tax_rule_id"];
            isOneToOne: false;
            referencedRelation: "tax_rules";
            referencedColumns: ["tenant_id", "store_id", "id"];
          },
        ];
      };
      products: {
        Row: {
          availability_status: string;
          content_quantity: number;
          created_at: string;
          description: string;
          display_order: number;
          id: string;
          image_path: string | null;
          name: string;
          publication_status: string;
          store_id: string;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          availability_status?: string;
          content_quantity?: number;
          created_at?: string;
          description?: string;
          display_order?: number;
          id?: string;
          image_path?: string | null;
          name: string;
          publication_status?: string;
          store_id: string;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          availability_status?: string;
          content_quantity?: number;
          created_at?: string;
          description?: string;
          display_order?: number;
          id?: string;
          image_path?: string | null;
          name?: string;
          publication_status?: string;
          store_id?: string;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_tenant_id_store_id_fkey";
            columns: ["tenant_id", "store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["tenant_id", "id"];
          },
        ];
      };
      stores: {
        Row: {
          created_at: string;
          delivery_pickup_address: Json | null;
          delivery_pickup_latitude: number | null;
          delivery_pickup_longitude: number | null;
          delivery_provider_store_id: string | null;
          id: string;
          name: string;
          slug: string;
          tenant_id: string;
          time_zone: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          delivery_pickup_address?: Json | null;
          delivery_pickup_latitude?: number | null;
          delivery_pickup_longitude?: number | null;
          delivery_provider_store_id?: string | null;
          id?: string;
          name: string;
          slug: string;
          tenant_id: string;
          time_zone?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          delivery_pickup_address?: Json | null;
          delivery_pickup_latitude?: number | null;
          delivery_pickup_longitude?: number | null;
          delivery_provider_store_id?: string | null;
          id?: string;
          name?: string;
          slug?: string;
          tenant_id?: string;
          time_zone?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stores_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tax_rules: {
        Row: {
          code: string;
          created_at: string;
          effective_from: string;
          effective_period: unknown;
          effective_until: string | null;
          id: string;
          pricing_mode: string;
          rate_basis_points: number;
          store_id: string;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          effective_from: string;
          effective_period?: unknown;
          effective_until?: string | null;
          id?: string;
          pricing_mode: string;
          rate_basis_points: number;
          store_id: string;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          effective_from?: string;
          effective_period?: unknown;
          effective_until?: string | null;
          id?: string;
          pricing_mode?: string;
          rate_basis_points?: number;
          store_id?: string;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tax_rules_tenant_id_store_id_fkey";
            columns: ["tenant_id", "store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["tenant_id", "id"];
          },
        ];
      };
      tenants: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      uber_delivery_webhook_events: {
        Row: {
          created_at: string;
          external_id: string;
          is_returning: boolean;
          provider_delivery_id: string;
          provider_status: string;
          webhook_event_id: string;
        };
        Insert: {
          created_at?: string;
          external_id: string;
          is_returning: boolean;
          provider_delivery_id: string;
          provider_status: string;
          webhook_event_id: string;
        };
        Update: {
          created_at?: string;
          external_id?: string;
          is_returning?: boolean;
          provider_delivery_id?: string;
          provider_status?: string;
          webhook_event_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "uber_delivery_webhook_events_webhook_event_id_fkey";
            columns: ["webhook_event_id"];
            isOneToOne: true;
            referencedRelation: "webhook_events";
            referencedColumns: ["id"];
          },
        ];
      };
      webhook_events: {
        Row: {
          attempt_count: number;
          event_type: string;
          id: string;
          last_error_code: string | null;
          payload_hash: string;
          processed_at: string | null;
          provider: string;
          provider_event_id: string;
          provider_occurred_at: string;
          received_at: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          attempt_count?: number;
          event_type: string;
          id?: string;
          last_error_code?: string | null;
          payload_hash: string;
          processed_at?: string | null;
          provider: string;
          provider_event_id: string;
          provider_occurred_at: string;
          received_at?: string;
          status: string;
          updated_at?: string;
        };
        Update: {
          attempt_count?: number;
          event_type?: string;
          id?: string;
          last_error_code?: string | null;
          payload_hash?: string;
          processed_at?: string | null;
          provider?: string;
          provider_event_id?: string;
          provider_occurred_at?: string;
          received_at?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      activate_order_email_access_grant: {
        Args: { p_access_grant_id: string };
        Returns: boolean;
      };
      begin_checkout: {
        Args: {
          p_customer_email: string;
          p_customer_name: string;
          p_customer_phone: string;
          p_delivery_address: Json;
          p_delivery_address_fingerprint: string;
          p_delivery_quote_id: string;
          p_idempotency_key: string;
          p_items: Json;
          p_order_access_token_expires_at: string;
          p_order_access_token_hash: string;
          p_payment_provider: string;
          p_public_reference: string;
          p_request_hash: string;
          p_requested_delivery_at: string;
          p_store_slug: string;
        };
        Returns: Json;
      };
      claim_outbox_jobs: {
        Args: {
          p_job_types: string[];
          p_lease_seconds: number;
          p_limit: number;
          p_worker_id: string;
        };
        Returns: {
          attempt_count: number;
          id: string;
          job_type: string;
          locked_until: string;
          max_attempts: number;
          payload: Json;
          store_id: string;
          tenant_id: string;
        }[];
      };
      complete_checkout: {
        Args: {
          p_idempotency_key: string;
          p_payment_id: string;
          p_provider_checkout_id: string;
          p_redirect_url: string;
          p_request_hash: string;
          p_store_id: string;
        };
        Returns: Json;
      };
      complete_fake_payment: {
        Args: {
          p_provider_checkout_id: string;
          p_public_reference: string;
          p_request_id: string;
          p_token_hash: string;
        };
        Returns: Json;
      };
      complete_order: {
        Args: {
          p_order_id: string;
          p_request_id: string;
          p_store_id: string;
          p_system_actor: string;
        };
        Returns: string;
      };
      complete_outbox_job: {
        Args: { p_job_id: string; p_worker_id: string };
        Returns: boolean;
      };
      confirm_order: {
        Args: {
          p_order_id: string;
          p_request_id: string;
          p_store_id: string;
          p_system_actor: string;
        };
        Returns: string;
      };
      consume_public_rate_limit: {
        Args: {
          p_key_hash: string;
          p_limit: number;
          p_scope: string;
          p_window_seconds: number;
        };
        Returns: Json;
      };
      create_order: {
        Args: {
          p_customer_email: string;
          p_customer_name: string;
          p_customer_phone: string;
          p_delivery_address: Json;
          p_delivery_address_fingerprint: string;
          p_delivery_quote_id: string;
          p_items: Json;
          p_order_access_token_expires_at: string;
          p_order_access_token_hash: string;
          p_payment_provider: string;
          p_public_reference: string;
          p_requested_delivery_at: string;
          p_store_id: string;
        };
        Returns: {
          order_id: string;
          payment_id: string;
        }[];
      };
      enqueue_order_confirmation_resend: {
        Args: {
          p_actor_user_id: string;
          p_order_id: string;
          p_request_id: string;
          p_store_id: string;
        };
        Returns: Json;
      };
      fail_admin_delivery_request: {
        Args: {
          p_actor_user_id: string;
          p_failure_code: string;
          p_operation_id: string;
          p_outcome: string;
          p_request_id: string;
          p_store_id: string;
        };
        Returns: string;
      };
      fail_checkout: {
        Args: {
          p_error_code: string;
          p_idempotency_key: string;
          p_payment_id: string;
          p_request_hash: string;
          p_store_id: string;
        };
        Returns: undefined;
      };
      fail_outbox_job: {
        Args: { p_error_code: string; p_job_id: string; p_worker_id: string };
        Returns: Json;
      };
      get_admin_order: {
        Args: { p_order_id: string; p_store_id: string };
        Returns: Json;
      };
      get_delivery_quote_context: {
        Args: { p_store_slug: string };
        Returns: Json;
      };
      get_order_status: {
        Args: { p_public_reference: string; p_token_hash: string };
        Returns: Json;
      };
      get_public_menu: { Args: { p_store_slug: string }; Returns: Json };
      issue_order_email_access_grant: {
        Args: {
          p_access_grant_id: string;
          p_order_id: string;
          p_token_hash: string;
        };
        Returns: Json;
      };
      list_admin_orders: {
        Args: {
          p_before_created_at?: string;
          p_before_id?: string;
          p_limit?: number;
          p_order_status?: string;
          p_preparation_status?: string;
          p_store_id: string;
        };
        Returns: Json;
      };
      list_admin_products: { Args: { p_store_id: string }; Returns: Json };
      process_stripe_checkout_event: {
        Args: {
          p_amount: number;
          p_currency: string;
          p_event_id: string;
          p_event_type: string;
          p_occurred_at: string;
          p_order_id: string;
          p_outcome: string;
          p_payload_hash: string;
          p_payment_id: string;
          p_payment_status: string;
          p_provider_checkout_id: string;
          p_provider_payment_id: string;
          p_request_id: string;
        };
        Returns: Json;
      };
      receive_uber_delivery_event: {
        Args: {
          p_event_id: string;
          p_event_type: string;
          p_external_id: string;
          p_is_returning: boolean;
          p_occurred_at: string;
          p_payload_hash: string;
          p_provider_delivery_id: string;
          p_provider_status: string;
          p_request_id: string;
        };
        Returns: Json;
      };
      record_payment_outcome: {
        Args: {
          p_outcome: string;
          p_payment_id: string;
          p_provider_event_id: string;
          p_request_id: string;
          p_store_id: string;
          p_system_actor: string;
        };
        Returns: string;
      };
      renew_outbox_job_lease: {
        Args: {
          p_job_id: string;
          p_lease_seconds: number;
          p_worker_id: string;
        };
        Returns: string;
      };
      reorder_admin_products: {
        Args: {
          p_actor_user_id: string;
          p_product_ids: string[];
          p_request_hash: string;
          p_request_id: string;
          p_store_id: string;
        };
        Returns: Json;
      };
      reserve_admin_delivery_request: {
        Args: {
          p_actor_user_id: string;
          p_idempotency_key: string;
          p_order_id: string;
          p_provider: string;
          p_store_id: string;
        };
        Returns: Json;
      };
      save_admin_product: {
        Args: {
          p_actor_user_id: string;
          p_amount: number;
          p_availability_status: string;
          p_content_quantity: number;
          p_description: string;
          p_display_order: number;
          p_name: string;
          p_product_id: string;
          p_publication_status: string;
          p_request_hash: string;
          p_request_id: string;
          p_store_id: string;
          p_tax_rule_id: string;
        };
        Returns: Json;
      };
      save_delivery_quote: {
        Args: {
          p_address_fingerprint: string;
          p_amount: number;
          p_currency: string;
          p_expires_at: string;
          p_provider: string;
          p_provider_quote_id: string;
          p_quoted_at: string;
          p_requested_delivery_at: string;
          p_store_id: string;
        };
        Returns: string;
      };
      set_admin_product_image: {
        Args: {
          p_actor_user_id: string;
          p_image_path: string;
          p_product_id: string;
          p_request_id: string;
          p_store_id: string;
        };
        Returns: Json;
      };
      succeed_admin_delivery_request: {
        Args: {
          p_actor_user_id: string;
          p_currency: string;
          p_delivery_fee: number;
          p_estimated_dropoff_at: string;
          p_estimated_pickup_at: string;
          p_operation_id: string;
          p_provider_delivery_id: string;
          p_provider_quote_id: string;
          p_request_id: string;
          p_store_id: string;
        };
        Returns: string;
      };
      transition_admin_delivery: {
        Args: {
          p_actor_user_id: string;
          p_order_id: string;
          p_request_id: string;
          p_store_id: string;
          p_target_status: string;
        };
        Returns: string;
      };
      transition_order_preparation: {
        Args: {
          p_actor_user_id: string;
          p_order_id: string;
          p_request_id: string;
          p_store_id: string;
          p_target_status: string;
        };
        Returns: string;
      };
      validate_order_email_access_token: {
        Args: { p_public_reference: string; p_token_hash: string };
        Returns: string;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;
