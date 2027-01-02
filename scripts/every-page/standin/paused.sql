-- One made-up person (Ruth) with a monthly plan whose billing is paused with no end. Only where the server can keep a pause (PAUSE-TRUE); else nothing.
do $$ begin
  if not exists (select 1 from information_schema.columns where table_name = 'ClientPurchase' and column_name = 'billing_paused_until') then
    raise notice 'this server keeps no pause: no paused plan in this world'; return;
  end if;
  insert into "ClientPurchase" (id, client_user_id, coach_user_id, package_id, amount_cents, billing_type, stripe_checkout_session_id, stripe_subscription_id, status,
    entitlement_active, current_period_end, access_expires_at, idempotency_key, checkout_terms, billing_paused_until, created_at, updated_at)
  select '5d0c1f6e-0000-4000-8000-00000000a001', c.id, k."coach_id", k.id, k.amount_cents, 'recurring', 'made-up-paused', 'made-up-paused-plan', 'active',
    true, now() + interval '12 days', now() + interval '13 days', 'made-up-paused',
    jsonb_build_object('v', 1, 'recurring_price_id', 'made-up', 'one_time_price_id', null, 'amount_cents', k.amount_cents, 'one_time_cents', 0, 'currency', 'usd', 'interval', 'month', 'interval_count', 1, 'trial_days', 0),
    timestamp '9999-12-31', now() - interval '1 hour', now()
  from "User" c, "CoachPackage" k where c.email = 'ruth@rig.test' and k.id = '0c19d598-d634-420c-998b-21344779f3f5'
  on conflict do nothing;
end $$;
