-- ===========================================================================
-- Craftly — RLS audit (Phase 8F)
-- ===========================================================================
-- Run in the Supabase SQL editor (or `psql`) against the target project:
--
--     psql "$DATABASE_URL" -f supabase/checks/rls_check.sql
--
-- RESULT MUST BE EMPTY. Every base table in the public schema must have row
-- level security enabled; anything listed here has no RLS and is readable by
-- any role with table grants (fix: `alter table public.<name> enable row
-- level security;` plus explicit policies).
--
-- Views are excluded on purpose: they run with the privileges of their
-- defining table (security_invoker for the storefront views) and are covered
-- by the table checks below.
-- ===========================================================================

select c.relname as table_name,
       'RLS DISABLED' as problem
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'          -- base tables only (no views, no sequences)
  and not c.relrowsecurity
order by c.relname;

-- Companion expectation (optional manual check): every table above must also
-- have at least one policy, otherwise RLS is on but nothing is permitted —
-- which is safe (fail closed) but likely a mistake for storefront tables:
--
-- select c.relname as table_name, count(p.polname) as policy_count
-- from pg_class c
-- join pg_namespace n on n.oid = c.relnamespace
-- left join pg_policy p on p.polrelid = c.oid
-- where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
-- group by c.relname
-- having count(p.polname) = 0
-- order by c.relname;
