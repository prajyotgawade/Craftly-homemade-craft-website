-- ===========================================================================
-- Craftly — Migration 006: real gateway payments (Phase 8D)
-- ===========================================================================
-- Principles (mirrors 003/004):
--   * Payment status is decided ONLY by this SECURITY DEFINER engine, after
--     the server has verified a Razorpay/Cashfree signature or re-fetched the
--     gateway order. No client role can write payments or payment_events.
--   * The charged amount always comes from the order row (total_payable,
--     rupees -> paise computed here). A gateway amount that disagrees with the
--     stored attempt is ignored, never applied.
--   * Status never downgrades: a paid attempt can only become refunded.
--   * One order may have several attempts, but only one can ever be 'paid'
--     (partial unique index below).
--   * Webhooks are idempotent through payment_events (provider, event_id).
--   * sellers.razorpay_linked_account_id exists for the optional Razorpay
--     Route split (payouts.mode = 'razorpay_route'); it is never required.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 0. Enums
-- ---------------------------------------------------------------------------
do $$
begin
  create type public.gateway_provider as enum ('razorpay', 'cashfree', 'manual_upi');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.gateway_payment_status as enum
    ('created', 'pending', 'paid', 'failed', 'refunded', 'partially_refunded');
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- 1. payments: one row per gateway attempt against an order
-- ---------------------------------------------------------------------------
-- amount is in the smallest currency unit (paise). Currency is pinned to INR.
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  provider public.gateway_provider not null,
  provider_order_id text not null,
  provider_payment_id text,
  amount integer not null check (amount > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  status public.gateway_payment_status not null default 'created',
  method text,
  failure_reason text,
  raw_status text,
  refund_id text,
  refunded_amount integer not null default 0 check (refunded_amount >= 0),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create unique index if not exists payments_single_paid_per_order
  on public.payments (order_id)
  where status = 'paid';

create unique index if not exists payments_provider_order_unique
  on public.payments (provider, provider_order_id);

create index if not exists payments_order_id_idx
  on public.payments (order_id);

create index if not exists payments_status_idx
  on public.payments (status);

-- ---------------------------------------------------------------------------
-- 2. payment_events: webhook / verification audit log + idempotency key
-- ---------------------------------------------------------------------------
create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider public.gateway_provider not null,
  event_id text not null,
  payload jsonb not null default '{}'::jsonb,
  processed_at timestamptz not null default now(),
  unique (provider, event_id)
);

create index if not exists payment_events_processed_at_idx
  on public.payment_events (processed_at);

-- ---------------------------------------------------------------------------
-- 3. sellers: optional Razorpay Route linked account (split payouts)
-- ---------------------------------------------------------------------------
alter table public.sellers
  add column if not exists razorpay_linked_account_id text;

-- ---------------------------------------------------------------------------
-- 4. RLS
-- ---------------------------------------------------------------------------
-- payments: customers read their own attempts, admins read everything,
-- nobody writes from a client session (all writes go through the functions
-- in section 5).
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;

revoke all on public.payments from anon, authenticated;
revoke all on public.payment_events from anon, authenticated;

grant select on public.payments to authenticated;

drop policy if exists "payments_select_own" on public.payments;
create policy "payments_select_own"
  on public.payments
  for select
  to authenticated
  using (public.is_order_owner(order_id));

drop policy if exists "payments_admin_all" on public.payments;
create policy "payments_admin_all"
  on public.payments
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Admin read surfaces, following the admin_* view pattern from migration 004.
create or replace view public.admin_payments
with (security_invoker = false) as
  select p.*
    from public.payments p
   where public.is_admin();

create or replace view public.admin_payment_events
with (security_invoker = false) as
  select e.*
    from public.payment_events e
   where public.is_admin();

grant select on public.admin_payments to authenticated;
grant select on public.admin_payment_events to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Helper predicates
-- ---------------------------------------------------------------------------
create or replace function public.is_order_owner(target_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.orders o
     where o.id = target_order_id
       and o.user_id = auth.uid()
  );
$$;

revoke execute on function public.is_order_owner(uuid) from public, anon;
grant execute on function public.is_order_owner(uuid) to authenticated;

-- True only when the request carries a service_role JWT (webhooks, cron).
create or replace function public.is_service_role()
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_claims text;
begin
  v_claims := current_setting('request.jwt.claims', true);
  if v_claims is null or btrim(v_claims) = '' then
    return false;
  end if;
  return coalesce((v_claims::jsonb ->> 'role'), '') = 'service_role';
exception when others then
  return false;
end;
$$;

revoke execute on function public.is_service_role() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. create_payment_attempt
-- ---------------------------------------------------------------------------
-- Records a new gateway attempt for an order the caller owns. The amount is
-- read from orders.total_payable (rupees) and converted to paise here; the
-- caller can never supply it.
create or replace function public.create_payment_attempt(
  p_order_id uuid,
  p_provider public.payment_method,
  p_provider_order_id text
)
returns public.payments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_provider_order_id text := nullif(btrim(coalesce(p_provider_order_id, '')), '');
  v_amount_paise integer;
begin
  if p_provider is null
     or p_provider not in ('razorpay'::public.payment_method, 'cashfree'::public.payment_method) then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = '22023';
  end if;

  if v_provider_order_id is null then
    raise exception 'PROVIDER_ORDER_REQUIRED' using errcode = '22023';
  end if;

  select * into v_order
    from public.orders
   where id = p_order_id
   for update;

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if not (
    (v_uid is not null and v_uid = v_order.user_id)
    or public.is_admin()
    or public.is_service_role()
  ) then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_order.order_status <> 'pending_payment' then
    raise exception 'INVALID_TRANSITION'
      using errcode = 'P0001',
            hint = 'This order is not awaiting a payment.';
  end if;

  if v_order.payment_status in ('paid'::public.payment_status, 'refunded'::public.payment_status) then
    raise exception 'ALREADY_PAID'
      using errcode = 'P0001',
            hint = 'This order has already been paid for.';
  end if;

  -- Server-side amount: rupees -> paise, never caller supplied.
  v_amount_paise := (v_order.total_payable * 100)::integer;

  if v_amount_paise <= 0 then
    raise exception 'INVALID_AMOUNT' using errcode = '22023';
  end if;

  insert into public.payments (order_id, provider, provider_order_id, amount, status)
  values (
    v_order.id,
    p_provider::text::public.gateway_provider,
    v_provider_order_id,
    v_amount_paise,
    'created'::public.gateway_payment_status
  )
  returning * into v_payment;

  return v_payment;
end;
$$;

revoke execute on function public.create_payment_attempt(uuid, public.payment_method, text)
  from public, anon;
grant execute on function public.create_payment_attempt(uuid, public.payment_method, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. apply_gateway_payment — the single status function
-- ---------------------------------------------------------------------------
-- Used by: webhook routes (service_role), server-side checkout verification
-- (order owner), admin reconciliation (is_admin) and the admin refund flow.
--
-- p_outcome: 'paid' | 'failed' | 'refunded' | 'pending'
-- Returns {applied, reason, order_id, order_status, payment_status, payment_id}
create or replace function public.apply_gateway_payment(
  p_provider public.payment_method,
  p_event_id text default null,
  p_event_type text default null,
  p_payload jsonb default null,
  p_provider_order_id text default null,
  p_provider_payment_id text default null,
  p_gateway_amount_paise bigint default null,
  p_outcome text default null,
  p_method text default null,
  p_failure_reason text default null,
  p_refund_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_provider public.gateway_provider;
  v_provider_order_id text := nullif(btrim(coalesce(p_provider_order_id, '')), '');
  v_provider_payment_id text := nullif(btrim(coalesce(p_provider_payment_id, '')), '');
  v_outcome text := lower(nullif(btrim(coalesce(p_outcome, '')), ''));
  v_event_id text := nullif(btrim(coalesce(p_event_id, '')), '');
  v_payment public.payments%rowtype;
  v_order public.orders%rowtype;
  v_event_uuid uuid;
  v_current_rank integer;
  v_new_rank integer;
  v_old_order_status public.order_status;
  v_new_order_status public.order_status;
  v_failure text;
  v_reason text;
begin
  if p_provider is null
     or p_provider not in ('razorpay'::public.payment_method, 'cashfree'::public.payment_method) then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = '22023';
  end if;

  if v_outcome is null
     or v_outcome not in ('paid', 'failed', 'refunded', 'pending') then
    raise exception 'INVALID_OUTCOME' using errcode = '22023';
  end if;

  if v_provider_order_id is null then
    raise exception 'PROVIDER_ORDER_REQUIRED' using errcode = '22023';
  end if;

  v_provider := p_provider::text::public.gateway_provider;

  -- Deterministic fallback so repeated verifications of the same outcome
  -- collide on the unique (provider, event_id) index even without a webhook.
  if v_event_id is null then
    v_event_id := v_outcome || ':' || coalesce(
      v_provider_payment_id,
      v_provider_order_id || ':' || md5(coalesce(p_payload::text, ''))
    );
  end if;

  -- Locate the attempt (latest first when several exist for one gateway order).
  select * into v_payment
    from public.payments
   where provider = v_provider
     and (
       (v_provider_payment_id is not null and provider_payment_id = v_provider_payment_id)
       or provider_order_id = v_provider_order_id
     )
   order by (provider_payment_id = v_provider_payment_id) desc nulls last,
            created_at desc
   limit 1;

  if not found then
    -- Only trusted server contexts may record events for unknown attempts.
    if not (public.is_service_role() or public.is_admin()) then
      raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
    end if;

    insert into public.payment_events (provider, event_id, payload)
    values (v_provider, v_event_id, coalesce(p_payload, '{}'::jsonb))
    on conflict (provider, event_id) do nothing
    returning id into v_event_uuid;

    return jsonb_build_object(
      'applied', false,
      'reason', case when v_event_uuid is null then 'duplicate_event' else 'unknown_payment_attempt' end,
      'order_id', null,
      'order_status', null,
      'payment_status', null,
      'payment_id', null
    );
  end if;

  select * into v_order
    from public.orders
   where id = v_payment.order_id
   for update;

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  v_old_order_status := v_order.order_status;

  if not (
    (v_uid is not null and v_uid = v_order.user_id)
    or public.is_admin()
    or public.is_service_role()
  ) then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- Lock the attempt after the order lock (consistent lock order).
  select * into v_payment
    from public.payments
   where id = v_payment.id
   for update;

  -- Idempotency: the first delivery of an event wins; replays are no-ops.
  insert into public.payment_events (provider, event_id, payload)
  values (v_provider, v_event_id, coalesce(p_payload, '{}'::jsonb))
  on conflict (provider, event_id) do nothing
  returning id into v_event_uuid;

  if v_event_uuid is null then
    return jsonb_build_object(
      'applied', false,
      'reason', 'duplicate_event',
      'order_id', v_order.id,
      'order_status', v_order.order_status,
      'payment_status', v_order.payment_status,
      'payment_id', v_payment.id
    );
  end if;

  -- Amount guard: the gateway must report exactly what the order row says.
  if p_gateway_amount_paise is not null
     and p_gateway_amount_paise <> v_payment.amount::bigint then
    return jsonb_build_object(
      'applied', false,
      'reason', 'amount_mismatch',
      'order_id', v_order.id,
      'order_status', v_order.order_status,
      'payment_status', v_order.payment_status,
      'payment_id', v_payment.id
    );
  end if;

  -- Only one attempt per order may ever be paid.
  if v_outcome = 'paid'
     and exists (
       select 1
         from public.payments p
        where p.order_id = v_payment.order_id
          and p.id <> v_payment.id
          and p.status = 'paid'::public.gateway_payment_status
     ) then
    return jsonb_build_object(
      'applied', false,
      'reason', 'order_already_paid',
      'order_id', v_order.id,
      'order_status', v_order.order_status,
      'payment_status', v_order.payment_status,
      'payment_id', v_payment.id
    );
  end if;

  if v_outcome = 'refunded'
     and v_payment.status not in ('paid'::public.gateway_payment_status,
                                  'partially_refunded'::public.gateway_payment_status) then
    return jsonb_build_object(
      'applied', false,
      'reason', 'refund_requires_paid',
      'order_id', v_order.id,
      'order_status', v_order.order_status,
      'payment_status', v_order.payment_status,
      'payment_id', v_payment.id
    );
  end if;

  -- Status ranking: never downgrade (paid can only become refunded).
  v_current_rank := case v_payment.status
    when 'created'::public.gateway_payment_status then 0
    when 'pending'::public.gateway_payment_status then 1
    when 'failed'::public.gateway_payment_status then 2
    when 'paid'::public.gateway_payment_status then 3
    when 'partially_refunded'::public.gateway_payment_status then 4
    when 'refunded'::public.gateway_payment_status then 5
    else 0
  end;

  v_new_rank := case v_outcome
    when 'pending' then 1
    when 'failed' then 2
    when 'paid' then 3
    when 'refunded' then 5
    else 0
  end;

  if v_new_rank <= v_current_rank then
    return jsonb_build_object(
      'applied', false,
      'reason', 'status_not_advanced',
      'order_id', v_order.id,
      'order_status', v_order.order_status,
      'payment_status', v_order.payment_status,
      'payment_id', v_payment.id
    );
  end if;

  v_failure := nullif(btrim(coalesce(p_failure_reason, '')), '');

  if v_outcome = 'paid' then
    update public.payments
       set status = 'paid'::public.gateway_payment_status,
           provider_payment_id = coalesce(v_provider_payment_id, provider_payment_id),
           method = coalesce(nullif(btrim(coalesce(p_method, '')), ''), method),
           raw_status = coalesce(nullif(btrim(coalesce(p_event_type, '')), ''), raw_status),
           failure_reason = null,
           paid_at = coalesce(paid_at, now())
     where id = v_payment.id;

    v_new_order_status := v_order.order_status;
    if v_order.order_status in ('pending_payment'::public.order_status,
                                'payment_verification'::public.order_status) then
      v_new_order_status := 'confirmed'::public.order_status;
    end if;

    update public.orders
       set payment_status = 'paid'::public.payment_status,
           payment_method = p_provider::text::public.payment_method,
           payment_reference = coalesce(v_provider_payment_id, payment_reference),
           order_status = v_new_order_status,
           updated_at = now()
     where id = v_order.id
     returning * into v_order;

    if v_old_order_status in ('pending_payment'::public.order_status,
                              'payment_verification'::public.order_status) then
      insert into public.order_status_history (order_id, status, note, actor_id, created_at)
      values (
        v_order.id,
        'confirmed',
        'Payment confirmed via ' || p_provider::text ||
          case when v_failure is not null then ' (' || v_failure || ')' else '' end,
        null,
        now()
      );

      perform public.insert_order_notification(v_order, 'confirmed');
    end if;

    v_reason := 'paid';

  elsif v_outcome = 'failed' then
    update public.payments
       set status = 'failed'::public.gateway_payment_status,
           provider_payment_id = coalesce(v_provider_payment_id, provider_payment_id),
           method = coalesce(nullif(btrim(coalesce(p_method, '')), ''), method),
           raw_status = coalesce(nullif(btrim(coalesce(p_event_type, '')), ''), raw_status),
           failure_reason = v_failure
     where id = v_payment.id;

    -- The order keeps waiting: cart intact, retry allowed. Never touch an
    -- order that is already paid or refunded.
    update public.orders
       set payment_status = case
             when payment_status in ('pending'::public.payment_status,
                                     'failed'::public.payment_status)
               then 'failed'::public.payment_status
             else payment_status
           end,
           updated_at = now()
     where id = v_order.id
     returning * into v_order;

    v_reason := 'failed';

  elsif v_outcome = 'refunded' then
    update public.payments
       set status = 'refunded'::public.gateway_payment_status,
           refund_id = coalesce(nullif(btrim(coalesce(p_refund_id, '')), ''), refund_id),
           refunded_amount = amount,
           raw_status = coalesce(nullif(btrim(coalesce(p_event_type, '')), ''), raw_status)
     where id = v_payment.id;

    update public.orders
       set payment_status = case
             when payment_status in ('paid'::public.payment_status,
                                     'refund_pending'::public.payment_status)
               then 'refunded'::public.payment_status
             else payment_status
           end,
           updated_at = now()
     where id = v_order.id
     returning * into v_order;

    insert into public.order_status_history (order_id, status, note, actor_id, created_at)
    values (
      v_order.id,
      v_order.order_status,
      'Refund processed via ' || p_provider::text ||
        case when v_failure is not null then ' (' || v_failure || ')' else '' end,
      v_uid,
      now()
    );

    insert into public.notifications (user_id, type, title, message, order_id)
    values (
      v_order.user_id,
      'refund_initiated',
      'Refund initiated',
      'Refund initiated for order #' || v_order.order_number ||
        '. It will be processed within 5–7 business days.',
      v_order.id
    );

    v_reason := 'refunded';

  else -- pending: record progress only, the order keeps waiting.
    update public.payments
       set status = 'pending'::public.gateway_payment_status,
           provider_payment_id = coalesce(v_provider_payment_id, provider_payment_id),
           method = coalesce(nullif(btrim(coalesce(p_method, '')), ''), method),
           raw_status = coalesce(nullif(btrim(coalesce(p_event_type, '')), ''), raw_status)
     where id = v_payment.id;

    v_reason := 'pending';
  end if;

  return jsonb_build_object(
    'applied', true,
    'reason', v_reason,
    'order_id', v_order.id,
    'order_status', v_order.order_status,
    'payment_status', v_order.payment_status,
    'payment_id', v_payment.id
  );
end;
$$;

revoke execute on function public.apply_gateway_payment(
  public.payment_method, text, text, jsonb, text, text, bigint, text, text, text, text
) from public, anon;
grant execute on function public.apply_gateway_payment(
  public.payment_method, text, text, jsonb, text, text, bigint, text, text, text, text
) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8. expire_pending_payment_orders — cron-driven order expiry
-- ---------------------------------------------------------------------------
-- Cancels the listed pending_payment orders (stock restored, history and
-- notification written) exactly like the admin/customer cancel path. Paid
-- orders are never touched. The caller must have checked the gateway first.
create or replace function public.expire_pending_payment_orders(
  p_order_ids uuid[],
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order_id uuid;
  v_order public.orders%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, 'Payment window expired')), '');
  v_cancelled uuid[] := '{}';
  v_skipped uuid[] := '{}';
begin
  if not (public.is_service_role() or public.is_admin()) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if p_order_ids is null then
    return jsonb_build_object('cancelled', '[]'::jsonb, 'skipped', '[]'::jsonb);
  end if;

  foreach v_order_id in array p_order_ids
  loop
    select * into v_order
      from public.orders
     where id = v_order_id
     for update;

    if not found
       or v_order.order_status <> 'pending_payment'::public.order_status
       or v_order.payment_status = 'paid'::public.payment_status
       or exists (
         select 1
           from public.payments p
          where p.order_id = v_order.id
            and p.status in ('paid'::public.gateway_payment_status,
                             'pending'::public.gateway_payment_status)
       ) then
      v_skipped := array_append(v_skipped, v_order_id);
      continue;
    end if;

    update public.orders
       set order_status = 'cancelled'::public.order_status,
           cancellation_reason = coalesce(v_reason, cancellation_reason),
           updated_at = now()
     where id = v_order.id
     returning * into v_order;

    -- Cancel releases reserved stock exactly once (same as update_order_status).
    update public.products p
       set stock = p.stock + oi.quantity
      from public.order_items oi
     where oi.order_id = v_order.id
       and p.id = oi.product_id;

    -- Open attempts are closed so a late capture can still be detected and
    -- refunded, never silently re-marked as pending.
    update public.payments
       set status = 'failed'::public.gateway_payment_status,
           failure_reason = coalesce(failure_reason, v_reason)
     where order_id = v_order.id
       and status in ('created'::public.gateway_payment_status,
                      'pending'::public.gateway_payment_status);

    insert into public.order_status_history (order_id, status, note, actor_id, created_at)
    values (v_order.id, 'cancelled', v_reason, null, now());

    perform public.insert_order_notification(v_order, 'cancelled', v_reason);

    v_cancelled := array_append(v_cancelled, v_order.id);
  end loop;

  return jsonb_build_object(
    'cancelled', to_jsonb(v_cancelled),
    'skipped', to_jsonb(v_skipped)
  );
end;
$$;

revoke execute on function public.expire_pending_payment_orders(uuid[], text)
  from public, anon, authenticated;
grant execute on function public.expire_pending_payment_orders(uuid[], text)
  to service_role;
