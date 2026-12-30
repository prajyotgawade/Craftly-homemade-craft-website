/**
 * Supabase database types for Craftly.
 *
 * Generated-style, hand-maintained to match `supabase/migrations/*.sql`.
 * Regenerate after schema changes with:
 *   npx supabase gen types typescript --project-id <id> > src/types/database.ts
 *
 * Money convention: every *_inr / fee / threshold column is an INTEGER in
 * whole Indian rupees. commission_rate is a numeric ratio (0.10 = 10%).
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

/**
 * One entry of the `products.images` jsonb array (migration 005).
 * `fileId` is the ImageKit asset id used for verified server-side deletes.
 */
export interface ImageAssetRow {
  url: string;
  fileId?: string | null;
  alt?: string | null;
}

export type UserRole = "customer" | "seller" | "admin";
export type ProductStatus = "active" | "draft" | "archived";
export type AddressType = "home" | "work" | "other";
export type PaymentStatus =
  | "pending"
  | "verification"
  | "paid"
  | "failed"
  | "refund_pending"
  | "refunded";
export type PaymentMethod = "razorpay" | "cashfree" | "manual_upi" | "cod";
/** `gateway_provider` enum (migration 006). */
export type GatewayProviderDb = "razorpay" | "cashfree" | "manual_upi";
/** `gateway_payment_status` enum (migration 006). */
export type GatewayPaymentStatusDb =
  | "created"
  | "pending"
  | "paid"
  | "failed"
  | "refunded"
  | "partially_refunded";
export type OrderStatus =
  | "pending_payment"
  | "payment_verification"
  | "confirmed"
  | "packed"
  | "shipped"
  | "out_for_delivery"
  | "delivered"
  | "cancelled";
export type PayoutStatus = "pending" | "paid";
/** `shipments.mapped_status` (migration 007); mapper lives in statusMap.ts. */
export type ShipmentMappedStatusDb =
  | "booked"
  | "shipped"
  | "out_for_delivery"
  | "delivered"
  | "needs_attention"
  | "cancelled"
  | "unknown";
export type NotificationType =
  | "order_placed"
  | "payment_confirmed"
  | "payment_verification"
  | "order_packed"
  | "order_shipped"
  | "out_for_delivery"
  | "order_delivered"
  | "order_cancelled"
  | "refund_initiated";

export type OrderRow = {
  id: string;
  order_number: string;
  user_id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  shipping_address: Json;
  items_total: number;
  discount: number;
  delivery_fee: number;
  platform_fee: number;
  total_payable: number;
  commission_rate: number;
  commission_amount: number;
  seller_earning: number;
  payout_status: PayoutStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  payment_reference: string | null;
  order_status: OrderStatus;
  tracking: Json;
  cancellation_reason: string | null;
  idempotency_key: string;
  created_at: string;
  updated_at: string;
};

export type OrderItemRow = {
  id: string;
  order_id: string;
  product_id: string;
  seller_id: string;
  seller_name: string;
  title: string;
  image: string;
  unit_price: number;
  mrp: number;
  quantity: number;
  item_total: number;
  commission_rate: number;
  platform_commission: number;
  seller_earning: number;
  payout_status: PayoutStatus;
  payout_id: string | null;
  created_at: string;
};

export type CustomerOrderRow = Omit<
  OrderRow,
  "commission_rate" | "commission_amount" | "seller_earning"
>;

export type CustomerOrderItemRow = Omit<
  OrderItemRow,
  "commission_rate" | "platform_commission" | "seller_earning" | "payout_status" | "payout_id"
>;

export type SellerOrderRow = Omit<OrderRow, "idempotency_key" | "commission_rate">;
export type SellerOrderItemRow = OrderItemRow;

export type OrderHistoryRow = {
  id: number;
  order_id: string;
  status: OrderStatus;
  note: string | null;
  actor_id: string | null;
  created_at: string;
};

export type PublicOrderHistoryRow = Omit<OrderHistoryRow, "actor_id">;

export type PayoutRow = {
  id: string;
  seller_id: string;
  amount: number;
  order_ids: string[];
  reference: string;
  paid_at: string;
  created_by: string | null;
  created_at: string;
};

/** One gateway attempt against an order (migration 006). `amount` is paise. */
export type PaymentRow = {
  id: string;
  order_id: string;
  provider: GatewayProviderDb;
  provider_order_id: string;
  provider_payment_id: string | null;
  amount: number;
  currency: string;
  status: GatewayPaymentStatusDb;
  method: string | null;
  failure_reason: string | null;
  raw_status: string | null;
  refund_id: string | null;
  refunded_amount: number;
  created_at: string;
  paid_at: string | null;
};

/** Webhook / verification audit entry used as the idempotency key. */
export type PaymentEventRow = {
  id: string;
  provider: GatewayProviderDb;
  event_id: string;
  payload: Json;
  processed_at: string;
};

export type NotificationRow = {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  message: string;
  order_id: string | null;
  is_read: boolean;
  created_at: string;
};

export type SellerEarningsRow = {
  seller_id: string;
  seller_name: string;
  order_id: string;
  order_number: string;
  order_status: OrderStatus;
  order_created_at: string;
  delivered_at: string;
  eligible_on: string;
  eligible: boolean;
  product_title: string;
  item_ids: string[];
  gross_sales: number;
  commission: number;
  net_earnings: number;
  payout_status: PayoutStatus;
  payout_id: string | null;
};


export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          name: string;
          email: string;
          avatar_url: string | null;
          phone: string | null;
          role: UserRole;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          name?: string;
          email: string;
          avatar_url?: string | null;
          phone?: string | null;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          email?: string;
          avatar_url?: string | null;
          phone?: string | null;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      sellers: {
        Row: {
          id: string;
          profile_id: string | null;
          display_name: string;
          email: string;
          phone: string | null;
          business_name: string | null;
          city: string | null;
          state: string | null;
          payout_details: Json;
          is_active: boolean;
          razorpay_linked_account_id: string | null;
          pickup_location_name: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          profile_id?: string | null;
          display_name: string;
          email: string;
          phone?: string | null;
          business_name?: string | null;
          city?: string | null;
          state?: string | null;
          payout_details?: Json;
          is_active?: boolean;
          razorpay_linked_account_id?: string | null;
          pickup_location_name?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          profile_id?: string | null;
          display_name?: string;
          email?: string;
          phone?: string | null;
          business_name?: string | null;
          city?: string | null;
          state?: string | null;
          payout_details?: Json;
          is_active?: boolean;
          razorpay_linked_account_id?: string | null;
          pickup_location_name?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sellers_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      categories: {
        Row: {
          id: string;
          name: string;
          slug: string;
          description: string | null;
          icon_name: string | null;
          color_theme: string | null;
          image_url: string | null;
          image_file_id: string | null;
          sort_order: number;
          is_active: boolean;
          is_popular: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          description?: string | null;
          icon_name?: string | null;
          color_theme?: string | null;
          image_url?: string | null;
          image_file_id?: string | null;
          sort_order?: number;
          is_active?: boolean;
          is_popular?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          description?: string | null;
          icon_name?: string | null;
          color_theme?: string | null;
          image_url?: string | null;
          image_file_id?: string | null;
          sort_order?: number;
          is_active?: boolean;
          is_popular?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      products: {
        Row: {
          id: string;
          seller_id: string;
          category_id: string;
          title: string;
          slug: string;
          description: string;
          highlights: string[];
          specifications: Json;
          materials: string[];
          dimensions: string | null;
          shipping_note: string | null;
          return_note: string | null;
          weight_grams: number;
          length_cm: number;
          width_cm: number;
          height_cm: number;
          tags: string[];
          price_inr: number;
          mrp_inr: number;
          stock: number;
          low_stock_threshold: number;
          images: ImageAssetRow[];
          status: ProductStatus;
          is_new: boolean;
          is_bestseller: boolean;
          is_featured: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          seller_id: string;
          category_id: string;
          title: string;
          slug: string;
          description?: string;
          highlights?: string[];
          specifications?: Json;
          materials?: string[];
          dimensions?: string | null;
          shipping_note?: string | null;
          return_note?: string | null;
          weight_grams?: number;
          length_cm?: number;
          width_cm?: number;
          height_cm?: number;
          tags?: string[];
          price_inr: number;
          mrp_inr: number;
          stock?: number;
          low_stock_threshold?: number;
          images?: ImageAssetRow[];
          status?: ProductStatus;
          is_new?: boolean;
          is_bestseller?: boolean;
          is_featured?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          seller_id?: string;
          category_id?: string;
          title?: string;
          slug?: string;
          description?: string;
          highlights?: string[];
          specifications?: Json;
          materials?: string[];
          dimensions?: string | null;
          shipping_note?: string | null;
          return_note?: string | null;
          weight_grams?: number;
          length_cm?: number;
          width_cm?: number;
          height_cm?: number;
          tags?: string[];
          price_inr?: number;
          mrp_inr?: number;
          stock?: number;
          low_stock_threshold?: number;
          images?: ImageAssetRow[];
          status?: ProductStatus;
          is_new?: boolean;
          is_bestseller?: boolean;
          is_featured?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_seller_id_fkey";
            columns: ["seller_id"];
            isOneToOne: false;
            referencedRelation: "sellers";
            referencedColumns: ["id"];
          },
        ];
      };
      banners: {
        Row: {
          id: string;
          image_url: string | null;
          image_file_id: string | null;
          headline: string;
          subtext: string;
          button_label: string;
          link: string;
          badge: string | null;
          bg_gradient: string;
          pattern_type: string;
          sort_order: number;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          image_url?: string | null;
          image_file_id?: string | null;
          headline: string;
          subtext: string;
          button_label: string;
          link: string;
          badge?: string | null;
          bg_gradient?: string;
          pattern_type?: string;
          sort_order?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          image_url?: string | null;
          image_file_id?: string | null;
          headline?: string;
          subtext?: string;
          button_label?: string;
          link?: string;
          badge?: string | null;
          bg_gradient?: string;
          pattern_type?: string;
          sort_order?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      reviews: {
        Row: {
          id: string;
          product_id: string;
          user_id: string;
          author_name: string;
          author_avatar_url: string | null;
          order_id: string | null;
          rating: number;
          title: string;
          comment: string;
          is_verified_purchase: boolean;
          is_hidden: boolean;
          hidden_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          product_id: string;
          user_id: string;
          author_name?: string;
          author_avatar_url?: string | null;
          order_id?: string | null;
          rating: number;
          title?: string;
          comment?: string;
          is_verified_purchase?: boolean;
          is_hidden?: boolean;
          hidden_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          product_id?: string;
          user_id?: string;
          author_name?: string;
          author_avatar_url?: string | null;
          order_id?: string | null;
          rating?: number;
          title?: string;
          comment?: string;
          is_verified_purchase?: boolean;
          is_hidden?: boolean;
          hidden_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reviews_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      store_settings: {
        Row: {
          id: number;
          announcement_text: string;
          announcement_enabled: boolean;
          announcement_link: string | null;
          free_delivery_threshold: number;
          flat_delivery_fee: number;
          platform_fee: number;
          commission_rate: number;
          payout_hold_days: number;
          support_email: string;
          support_whatsapp: string;
          pickup_location_name: string;
          pickup_pincode: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: number;
          announcement_text: string;
          announcement_enabled?: boolean;
          announcement_link?: string | null;
          free_delivery_threshold?: number;
          flat_delivery_fee?: number;
          platform_fee?: number;
          commission_rate?: number;
          payout_hold_days?: number;
          support_email: string;
          support_whatsapp: string;
          pickup_location_name?: string;
          pickup_pincode?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: number;
          announcement_text?: string;
          announcement_enabled?: boolean;
          announcement_link?: string | null;
          free_delivery_threshold?: number;
          flat_delivery_fee?: number;
          platform_fee?: number;
          commission_rate?: number;
          payout_hold_days?: number;
          support_email?: string;
          support_whatsapp?: string;
          pickup_location_name?: string;
          pickup_pincode?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      admin_emails: {
        Row: {
          email: string;
          created_at: string;
        };
        Insert: {
          email: string;
          created_at?: string;
        };
        Update: {
          email?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      addresses: {
        Row: {
          id: string;
          user_id: string;
          full_name: string;
          phone: string;
          alternative_phone: string | null;
          pincode: string;
          address_line1: string;
          address_line2: string | null;
          landmark: string | null;
          city: string;
          state: string;
          type: AddressType;
          is_default: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          full_name: string;
          phone: string;
          alternative_phone?: string | null;
          pincode: string;
          address_line1: string;
          address_line2?: string | null;
          landmark?: string | null;
          city: string;
          state: string;
          type?: AddressType;
          is_default?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          full_name?: string;
          phone?: string;
          alternative_phone?: string | null;
          pincode?: string;
          address_line1?: string;
          address_line2?: string | null;
          landmark?: string | null;
          city?: string;
          state?: string;
          type?: AddressType;
          is_default?: boolean;
        };
        Relationships: [];
      };
      cart_items: {
        Row: {
          id: string;
          user_id: string;
          product_id: string;
          quantity: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          product_id: string;
          quantity?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          quantity?: number;
        };
        Relationships: [];
      };
      wishlist_items: {
        Row: {
          user_id: string;
          product_id: string;
          created_at: string;
        };
        Insert: {
          user_id: string;
          product_id: string;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          product_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      orders: {
        Row: OrderRow;
        Insert: {
          id?: string;
          order_number: string;
          user_id: string;
          customer_name: string;
          customer_email: string;
          customer_phone: string;
          shipping_address: Json;
          items_total: number;
          discount?: number;
          delivery_fee?: number;
          platform_fee?: number;
          total_payable: number;
          commission_rate: number;
          commission_amount: number;
          seller_earning: number;
          payout_status?: PayoutStatus;
          payment_method: PaymentMethod;
          payment_status?: PaymentStatus;
          payment_reference?: string | null;
          order_status?: OrderStatus;
          tracking?: Json;
          cancellation_reason?: string | null;
          idempotency_key: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          payment_status?: PaymentStatus;
          payment_reference?: string | null;
          order_status?: OrderStatus;
          tracking?: Json;
          cancellation_reason?: string | null;
          payout_status?: PayoutStatus;
        };
        Relationships: [];
      };
      order_items: {
        Row: OrderItemRow;
        Insert: {
          id?: string;
          order_id: string;
          product_id: string;
          seller_id: string;
          seller_name: string;
          title: string;
          image?: string;
          unit_price: number;
          mrp: number;
          quantity: number;
          item_total: number;
          commission_rate: number;
          platform_commission: number;
          seller_earning: number;
          payout_status?: PayoutStatus;
          payout_id?: string | null;
          created_at?: string;
        };
        Update: {
          payout_status?: PayoutStatus;
          payout_id?: string | null;
        };
        Relationships: [];
      };
      order_status_history: {
        Row: OrderHistoryRow;
        Insert: {
          id?: number;
          order_id: string;
          status: OrderStatus;
          note?: string | null;
          actor_id?: string | null;
          created_at?: string;
        };
        Update: {
          note?: string | null;
        };
        Relationships: [];
      };
      notifications: {
        Row: NotificationRow;
        Insert: {
          id?: string;
          user_id: string;
          type: NotificationType;
          title: string;
          message: string;
          order_id?: string | null;
          is_read?: boolean;
          created_at?: string;
        };
        Update: {
          is_read?: boolean;
        };
        Relationships: [];
      };
      payouts: {
        Row: PayoutRow;
        Insert: {
          id?: string;
          seller_id: string;
          amount: number;
          order_ids?: string[];
          reference: string;
          paid_at: string;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          reference?: string;
          paid_at?: string;
        };
        Relationships: [];
      };
      rate_limit_events: {
        Row: {
          id: number;
          user_id: string;
          action: string;
          created_at: string;
        };
        Insert: {
          id?: number;
          user_id: string;
          action: string;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          action?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      rate_limits: {
        Row: {
          key: string;
          window_start: string;
          hits: number;
        };
        Insert: {
          key: string;
          window_start: string;
          hits?: number;
        };
        Update: {
          key?: string;
          window_start?: string;
          hits?: number;
        };
        Relationships: [];
      };
      order_number_counters: {
        Row: {
          year: number;
          last_value: number;
          updated_at: string;
        };
        Insert: {
          year: number;
          last_value?: number;
          updated_at?: string;
        };
        Update: {
          last_value?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      payments: {
        Row: PaymentRow;
        Insert: {
          id?: string;
          order_id: string;
          provider: GatewayProviderDb;
          provider_order_id: string;
          provider_payment_id?: string | null;
          amount: number;
          currency?: string;
          status?: GatewayPaymentStatusDb;
          method?: string | null;
          failure_reason?: string | null;
          raw_status?: string | null;
          refund_id?: string | null;
          refunded_amount?: number;
          created_at?: string;
          paid_at?: string | null;
        };
        Update: {
          provider_payment_id?: string | null;
          status?: GatewayPaymentStatusDb;
          method?: string | null;
          failure_reason?: string | null;
          raw_status?: string | null;
          refund_id?: string | null;
          refunded_amount?: number;
          paid_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_events: {
        Row: PaymentEventRow;
        Insert: {
          id?: string;
          provider: GatewayProviderDb;
          event_id: string;
          payload?: Json;
          processed_at?: string;
        };
        Update: {
          payload?: Json;
        };
        Relationships: [];
      };
      shipments: {
        Row: {
          id: string;
          order_id: string;
          seller_id: string | null;
          shiprocket_order_id: string | null;
          shiprocket_shipment_id: string | null;
          awb_code: string | null;
          courier_name: string | null;
          courier_id: number | null;
          tracking_url: string | null;
          label_url: string | null;
          manifest_url: string | null;
          status: string;
          mapped_status: ShipmentMappedStatusDb;
          courier_charge: number | null;
          attention_note: string | null;
          last_activity: string | null;
          last_activity_at: string | null;
          pickup_scheduled_at: string | null;
          estimated_delivery: string | null;
          weight_grams: number;
          length_cm: number;
          width_cm: number;
          height_cm: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          seller_id?: string | null;
          shiprocket_order_id?: string | null;
          shiprocket_shipment_id?: string | null;
          awb_code?: string | null;
          courier_name?: string | null;
          courier_id?: number | null;
          tracking_url?: string | null;
          label_url?: string | null;
          manifest_url?: string | null;
          status?: string;
          mapped_status?: ShipmentMappedStatusDb;
          courier_charge?: number | null;
          attention_note?: string | null;
          last_activity?: string | null;
          last_activity_at?: string | null;
          pickup_scheduled_at?: string | null;
          estimated_delivery?: string | null;
          weight_grams?: number;
          length_cm?: number;
          width_cm?: number;
          height_cm?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          order_id?: string;
          seller_id?: string | null;
          shiprocket_order_id?: string | null;
          shiprocket_shipment_id?: string | null;
          awb_code?: string | null;
          courier_name?: string | null;
          courier_id?: number | null;
          tracking_url?: string | null;
          label_url?: string | null;
          manifest_url?: string | null;
          status?: string;
          mapped_status?: ShipmentMappedStatusDb;
          courier_charge?: number | null;
          attention_note?: string | null;
          last_activity?: string | null;
          last_activity_at?: string | null;
          pickup_scheduled_at?: string | null;
          estimated_delivery?: string | null;
          weight_grams?: number;
          length_cm?: number;
          width_cm?: number;
          height_cm?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shipments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shipments_seller_id_fkey";
            columns: ["seller_id"];
            isOneToOne: false;
            referencedRelation: "sellers";
            referencedColumns: ["id"];
          },
        ];
      };
      shipping_events: {
        Row: {
          id: string;
          provider: string;
          event_key: string;
          shipment_id: string | null;
          order_id: string | null;
          awb: string | null;
          raw_status: string | null;
          mapped_status: string | null;
          payload: Json;
          processed_at: string;
        };
        Insert: {
          id?: string;
          provider?: string;
          event_key: string;
          shipment_id?: string | null;
          order_id?: string | null;
          awb?: string | null;
          raw_status?: string | null;
          mapped_status?: string | null;
          payload?: Json;
          processed_at?: string;
        };
        Update: {
          payload?: Json;
        };
        Relationships: [];
      };
    };
    Views: {
      product_catalog: {
        Row: {
          id: string;
          seller_id: string;
          seller_name: string | null;
          category_id: string;
          category_name: string | null;
          category_slug: string | null;
          title: string;
          slug: string;
          description: string;
          highlights: string[];
          specifications: Json;
          materials: string[];
          dimensions: string | null;
          shipping_note: string | null;
          return_note: string | null;
          weight_grams: number;
          length_cm: number;
          width_cm: number;
          height_cm: number;
          tags: string[];
          price_inr: number;
          mrp_inr: number;
          stock: number;
          low_stock_threshold: number;
          images: ImageAssetRow[];
          status: ProductStatus;
          is_new: boolean;
          is_bestseller: boolean;
          is_featured: boolean;
          created_at: string;
          updated_at: string;
          rating_average: number | null;
          review_count: number;
          search_vector: string;
        };
        Relationships: [];
      };
      product_rating_summary: {
        Row: {
          product_id: string;
          average: number;
          total: number;
          distribution: Json;
        };
        Relationships: [];
      };
      seller_public_profiles: {
        Row: {
          id: string;
          display_name: string;
        };
        Relationships: [];
      };
      customer_orders: {
        Row: CustomerOrderRow;
        Relationships: [];
      };
      customer_order_items: {
        Row: CustomerOrderItemRow;
        Relationships: [];
      };
      customer_order_history: {
        Row: PublicOrderHistoryRow;
        Relationships: [];
      };
      seller_orders: {
        Row: SellerOrderRow;
        Relationships: [];
      };
      seller_order_items: {
        Row: SellerOrderItemRow;
        Relationships: [];
      };
      seller_order_history: {
        Row: PublicOrderHistoryRow;
        Relationships: [];
      };
      seller_payouts: {
        Row: Omit<PayoutRow, "created_by">;
        Relationships: [];
      };
      admin_orders: {
        Row: OrderRow;
        Relationships: [];
      };
      admin_order_items: {
        Row: OrderItemRow;
        Relationships: [];
      };
      admin_order_history: {
        Row: OrderHistoryRow;
        Relationships: [];
      };
      admin_payouts: {
        Row: PayoutRow;
        Relationships: [];
      };
      admin_payments: {
        Row: PaymentRow;
        Relationships: [];
      };
      admin_payment_events: {
        Row: PaymentEventRow;
        Relationships: [];
      };
      seller_earnings: {
        Row: SellerEarningsRow;
        Relationships: [];
      };
    };
    Functions: {
      is_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      is_seller_of: {
        Args: { target_seller_id: string };
        Returns: boolean;
      };
      is_seller_of_order: {
        Args: { target_order_id: string };
        Returns: boolean;
      };
      can_review_order_item: {
        Args: { p_product_id: string; p_order_id: string };
        Returns: boolean;
      };
      create_order: {
        Args: {
          p_items: Json;
          p_address_id: string;
          p_payment_method: PaymentMethod;
          p_idempotency_key: string;
        };
        Returns: OrderRow;
      };
      update_order_status: {
        Args: {
          p_order_id: string;
          p_new_status: OrderStatus;
          p_reason?: string | null;
          p_note?: string | null;
          p_courier?: string | null;
          p_tracking_id?: string | null;
          p_tracking_url?: string | null;
          p_payment_reference?: string | null;
        };
        Returns: OrderRow;
      };
      submit_payment_reference: {
        Args: { p_order_id: string; p_utr: string };
        Returns: OrderRow;
      };
      refund_order: {
        Args: { p_order_id: string; p_reason: string };
        Returns: OrderRow;
      };
      mark_payout: {
        Args: {
          p_seller_id: string;
          p_order_ids: string[];
          p_reference: string;
          p_paid_at: string;
        };
        Returns: PayoutRow;
      };
      confirm_simulated_gateway_payment: {
        Args: { p_order_id: string; p_provider: PaymentMethod };
        Returns: OrderRow;
      };
      record_simulated_gateway_failure: {
        Args: {
          p_order_id: string;
          p_provider: PaymentMethod;
          p_cancelled: boolean;
        };
        Returns: OrderRow;
      };
      sync_cart: {
        Args: { p_items: Json };
        Returns: number;
      };
      set_pending_order_payment_method: {
        Args: { p_order_id: string; p_payment_method: PaymentMethod };
        Returns: OrderRow;
      };
      admin_dashboard: {
        Args: { p_range?: string; p_seller_id?: string | null };
        Returns: Json;
      };
      admin_earnings: {
        Args: {
          p_seller_id?: string | null;
          p_status?: string;
          p_range?: string;
          p_page?: number;
          p_limit?: number;
        };
        Returns: Json;
      };
      imagekit_auth_guard: {
        Args: Record<never, never>;
        Returns: undefined;
      };
      rate_limit_hit: {
        Args: { p_key: string; p_limit: number; p_window_sec: number };
        Returns: number;
      };
      prepare_account_deletion: {
        Args: Record<never, never>;
        Returns: Json;
      };
      is_order_owner: {
        Args: { target_order_id: string };
        Returns: boolean;
      };
      create_payment_attempt: {
        Args: {
          p_order_id: string;
          p_provider: PaymentMethod;
          p_provider_order_id: string;
        };
        Returns: PaymentRow;
      };
      apply_gateway_payment: {
        Args: {
          p_provider: PaymentMethod;
          p_event_id?: string | null;
          p_event_type?: string | null;
          p_payload?: Json;
          p_provider_order_id: string;
          p_provider_payment_id?: string | null;
          p_gateway_amount_paise?: number | null;
          p_outcome: string;
          p_method?: string | null;
          p_failure_reason?: string | null;
          p_refund_id?: string | null;
        };
        Returns: Json;
      };
      expire_pending_payment_orders: {
        Args: { p_order_ids: string[]; p_reason?: string | null };
        Returns: Json;
      };
    };
    Enums: {
      user_role: UserRole;
      product_status: ProductStatus;
      address_type: AddressType;
      payment_status: PaymentStatus;
      payment_method: PaymentMethod;
      order_status: OrderStatus;
      payout_status: PayoutStatus;
      notification_type: NotificationType;
      gateway_provider: GatewayProviderDb;
      gateway_payment_status: GatewayPaymentStatusDb;
    };
    CompositeTypes: Record<PropertyKey, never>;
  };
}
