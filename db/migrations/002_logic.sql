-- 002_logic.sql — triggers, functions and computed views

-- ───────────── updated_at ─────────────
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables tb on tb.table_name = c.table_name and tb.table_schema = c.table_schema
    where c.table_schema = 'public' and c.column_name = 'updated_at' and tb.table_type = 'BASE TABLE'
  loop
    execute format('create trigger %I before update on %I for each row execute function set_updated_at()', t || '_updated_at', t);
  end loop;
end $$;

-- ───────────── Audit trail ─────────────
create or replace function current_actor() returns text language sql stable as $$
  select coalesce(nullif(current_setting('app.user', true), ''), 'system')
$$;

create or replace function audit_row() returns trigger language plpgsql as $$
declare
  secret_keys text[] := array['secret_enc','api_key_enc','password_hash','password_salt','kdf_salt','vault_check'];
  o jsonb; n jsonb; rec jsonb; k text;
  old_diff jsonb := '{}'; new_diff jsonb := '{}';
  label text; rid uuid; cid uuid; act text;
begin
  if tg_op in ('UPDATE','DELETE') then o := to_jsonb(old); end if;
  if tg_op in ('INSERT','UPDATE') then n := to_jsonb(new); end if;
  rec := coalesce(n, o);

  -- ledger rows mirrored from payments are audited via the payment itself
  if tg_table_name = 'financial_transactions' and rec->>'payment_id' is not null then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if k <> 'updated_at' and (o->k) is distinct from (n->k) then
        if k = any(secret_keys) then
          new_diff := new_diff || jsonb_build_object(k || '_changed', true);
        else
          old_diff := old_diff || jsonb_build_object(k, o->k);
          new_diff := new_diff || jsonb_build_object(k, n->k);
        end if;
      end if;
    end loop;
    if new_diff = '{}'::jsonb then return null; end if;
    act := case
             when tg_table_name in ('clients','projects','applications') and (o->>'archived_at') is null and (n->>'archived_at') is not null then 'archive'
             when tg_table_name in ('clients','projects','applications') and (o->>'archived_at') is not null and (n->>'archived_at') is null then 'restore'
             else 'update' end;
  else
    act := lower(tg_op);
    if tg_op = 'INSERT' then new_diff := n - secret_keys; old_diff := null;
    else old_diff := o - secret_keys; new_diff := null; end if;
  end if;

  label := coalesce(rec->>'name', rec->>'title', rec->>'number', rec->>'username', rec->>'subject', rec->>'description', rec->>'version');
  if (rec->>'id') ~ '^[0-9a-f-]{36}$' then rid := (rec->>'id')::uuid; end if;
  cid := case when tg_table_name = 'clients' then rid else nullif(rec->>'client_id','')::uuid end;

  insert into activity_logs (actor, action, entity_type, entity_id, entity_label, client_id, old_values, new_values)
  values (current_actor(), act, tg_table_name, rid, left(label, 200), cid, old_diff, new_diff);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'users','business_settings','exchange_rates','providers','clients','client_contacts','client_communications',
    'projects','project_milestones','applications','deployments','domains','domain_events','hosting_accounts',
    'infrastructure_resources','service_credentials','maintenance_contracts','maintenance_logs','tasks',
    'invoices','payments','subscriptions','financial_transactions','documents']
  loop
    execute format('create trigger %I after insert or update or delete on %I for each row execute function audit_row()', t || '_audit', t);
  end loop;
end $$;

-- append-only activity log
create or replace function forbid_change() returns trigger language plpgsql as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'insufficient_privilege';
end $$;
create trigger activity_logs_append_only before update or delete on activity_logs
  for each row execute function forbid_change();
create trigger activity_logs_no_truncate before truncate on activity_logs
  for each statement execute function forbid_change();
create trigger credential_access_logs_append_only before update or delete on credential_access_logs
  for each row execute function forbid_change();
create trigger credential_access_logs_no_truncate before truncate on credential_access_logs
  for each statement execute function forbid_change();

-- ───────────── Currency ─────────────
create or replace function base_currency() returns char(3) language sql stable as $$
  select base_currency from business_settings limit 1
$$;

-- Converts using the latest rate on or before p_date (direct, else inverse).
-- Returns NULL when no rate exists so totals never silently mix currencies.
create or replace function to_base(p_amount numeric, p_currency text, p_date date) returns numeric
language sql stable as $$
  select case
    when p_amount is null then null
    when upper(p_currency) = base_currency() then p_amount
    else round(p_amount * coalesce(
      (select r.rate from exchange_rates r
        where r.from_currency = upper(p_currency) and r.to_currency = base_currency()
          and r.rate_date <= coalesce(p_date, current_date)
        order by r.rate_date desc limit 1),
      (select 1 / r.rate from exchange_rates r
        where r.to_currency = upper(p_currency) and r.from_currency = base_currency()
          and r.rate_date <= coalesce(p_date, current_date)
        order by r.rate_date desc limit 1)), 2)
  end
$$;

-- monthly equivalent of a recurring cost
create or replace function monthly_equivalent(p_amount numeric, p_cycle text) returns numeric
language sql immutable as $$
  select case p_cycle
    when 'monthly' then p_amount
    when 'quarterly' then round(p_amount / 3, 2)
    when 'annual' then round(p_amount / 12, 2)
    else 0 end
$$;

-- ───────────── Invoice numbering ─────────────
create or replace function next_invoice_number() returns text language plpgsql as $$
declare v text;
begin
  update business_settings set next_invoice_number = next_invoice_number + 1
  returning invoice_prefix || (next_invoice_number - 1)::text into v;
  return v;
end $$;

-- ───────────── Invoice summary ─────────────
create or replace view invoice_summary as
with items as (
  select invoice_id, round(sum(quantity * unit_price), 2) as subtotal, count(*) as item_count
  from invoice_items group by invoice_id
), paid as (
  select invoice_id, sum(amount) as paid, max(paid_on) as last_paid_on
  from payments where invoice_id is not null group by invoice_id
), calc as (
  select i.*,
    coalesce(it.subtotal, 0) as subtotal,
    coalesce(it.item_count, 0) as item_count,
    case i.discount_type
      when 'percent' then round(coalesce(it.subtotal,0) * i.discount_value / 100, 2)
      when 'fixed' then least(i.discount_value, coalesce(it.subtotal,0))
      else 0 end as discount_amount,
    coalesce(p.paid, 0) as amount_paid,
    p.last_paid_on
  from invoices i
  left join items it on it.invoice_id = i.id
  left join paid p on p.invoice_id = i.id
), totals as (
  select c.*,
    round((c.subtotal - c.discount_amount) * c.tax_rate / 100, 2) as tax_amount
  from calc c
)
select t.*,
  t.subtotal - t.discount_amount + t.tax_amount as total,
  greatest(t.subtotal - t.discount_amount + t.tax_amount - t.amount_paid, 0) as balance,
  case
    when t.status = 'cancelled' then 'cancelled'
    when t.subtotal - t.discount_amount + t.tax_amount > 0
         and t.amount_paid >= t.subtotal - t.discount_amount + t.tax_amount then 'paid'
    when t.status = 'draft' then 'draft'
    when t.due_date < current_date then 'overdue'
    when t.amount_paid > 0 then 'partially_paid'
    else 'sent' end as effective_status,
  cl.name as client_name,
  pr.name as project_name
from totals t
join clients cl on cl.id = t.client_id
left join projects pr on pr.id = t.project_id;

-- ───────────── Payments → ledger ─────────────
create or replace function validate_payment() returns trigger language plpgsql as $$
declare inv record; prior numeric := 0;
begin
  if new.invoice_id is not null then
    select * into inv from invoice_summary where id = new.invoice_id;
    if not found then raise exception 'Invoice not found'; end if;
    if inv.status = 'cancelled' then raise exception 'Cannot record a payment on a cancelled invoice'; end if;
    if upper(new.currency) <> inv.currency then
      raise exception 'Payment currency (%) must match invoice currency (%)', new.currency, inv.currency;
    end if;
    if tg_op = 'UPDATE' and old.invoice_id = new.invoice_id then prior := old.amount; end if;
    if new.amount > inv.balance + prior then
      raise exception 'Payment of % exceeds the invoice balance of %', new.amount, inv.balance + prior;
    end if;
    new.client_id := inv.client_id;
    new.project_id := coalesce(new.project_id, inv.project_id);
    new.is_demo := new.is_demo or inv.is_demo;  -- payments on demo invoices are demo data
  end if;
  new.currency := upper(new.currency);
  return new;
end $$;
create trigger payments_validate before insert or update on payments
  for each row execute function validate_payment();

create or replace function sync_payment_ledger() returns trigger language plpgsql as $$
declare inv_number text;
begin
  if tg_op = 'DELETE' then
    delete from financial_transactions where payment_id = old.id;
    return null;
  end if;
  select number into inv_number from invoices where id = new.invoice_id;
  insert into financial_transactions
    (kind, category, description, amount, currency, occurred_on, status, method, reference,
     client_id, project_id, invoice_id, payment_id, is_demo)
  values
    ('income', new.category,
     coalesce('Payment for ' || inv_number, 'Payment' || coalesce(' — ' || new.reference, '')),
     new.amount, new.currency, new.paid_on, 'completed', new.method, new.reference,
     new.client_id, new.project_id, new.invoice_id, new.id, new.is_demo)
  on conflict (payment_id) do update set
    category = excluded.category, description = excluded.description, amount = excluded.amount,
    currency = excluded.currency, occurred_on = excluded.occurred_on, method = excluded.method,
    reference = excluded.reference, client_id = excluded.client_id, project_id = excluded.project_id,
    invoice_id = excluded.invoice_id, is_demo = excluded.is_demo;
  return null;
end $$;
create trigger payments_ledger after insert or update or delete on payments
  for each row execute function sync_payment_ledger();

create or replace function protect_payment_ledger() returns trigger language plpgsql as $$
begin
  if pg_trigger_depth() = 1 and coalesce(old.payment_id, new.payment_id) is not null then
    raise exception 'This transaction mirrors a payment. Edit or delete the payment instead.';
  end if;
  return coalesce(new, old);
end $$;
create trigger financial_transactions_protect before update or delete on financial_transactions
  for each row execute function protect_payment_ledger();

-- ───────────── Project financials ─────────────
create or replace view project_financials as
select p.id as project_id,
  to_base(p.price, p.currency, coalesce(p.start_date, p.created_at::date)) as price_base,
  to_base(p.estimated_cost, p.currency, coalesce(p.start_date, p.created_at::date)) as estimated_cost_base,
  coalesce((select sum(to_base(ft.amount, ft.currency, ft.occurred_on)) from financial_transactions ft
            where ft.project_id = p.id and ft.kind = 'income' and ft.status = 'completed'), 0) as received_base,
  coalesce((select sum(to_base(ft.amount, ft.currency, ft.occurred_on)) from financial_transactions ft
            where ft.project_id = p.id and ft.kind = 'expense' and ft.status = 'completed'), 0) as actual_cost_base,
  coalesce((select sum(to_base(i.total, i.currency, i.issue_date)) from invoice_summary i
            where i.project_id = p.id and i.effective_status <> 'cancelled'), 0) as invoiced_base,
  (select count(*) from project_milestones m where m.project_id = p.id) as milestone_count,
  (select count(*) from project_milestones m where m.project_id = p.id and m.status = 'completed') as milestones_done,
  (select count(*) from tasks t where t.project_id = p.id and t.status in ('pending','in_progress')) as open_tasks
from projects p;

-- ───────────── Domains ─────────────
create or replace view domain_overview as
select d.*,
  (d.expires_on - current_date) as days_to_expiry,
  case
    when d.status in ('transferred','cancelled','pending_registration') then d.status
    when d.expires_on is not null and d.expires_on < current_date then 'expired'
    when d.expires_on is not null and d.expires_on <= current_date + (select reminder_days_domain from business_settings) then 'expiring_soon'
    else 'active' end as effective_status
from domains d;

-- ───────────── Reminders ─────────────
create or replace view upcoming_reminders as
with s as (select * from business_settings limit 1),
r as (
  select 'domain:' || d.id || ':' || d.expires_on as reminder_key, 'domain_expiry' as kind,
         d.name || ' expires' as title, coalesce('Renewal ' || d.renewal_cost || ' ' || d.currency, 'Domain renewal') ||
         case when d.auto_renew then ' · auto-renew on' else '' end as detail,
         d.expires_on as due_date, 'domains' as entity_type, d.id as entity_id, d.client_id
  from domains d, s where d.status = 'active' and d.expires_on <= current_date + s.reminder_days_domain
  union all
  select 'ssl:' || d.id || ':' || d.ssl_expires_on, 'ssl_expiry', 'SSL for ' || d.name || ' expires', 'Certificate renewal',
         d.ssl_expires_on, 'domains', d.id, d.client_id
  from domains d, s where d.status = 'active' and d.ssl_status <> 'none' and d.ssl_expires_on <= current_date + s.reminder_days_domain
  union all
  select 'hosting:' || h.id || ':' || h.next_billing_on, 'hosting_renewal', h.name || ' billing', h.monthly_cost || ' ' || h.currency || ' / ' || h.billing_cycle,
         h.next_billing_on, 'hosting', h.id, h.client_id
  from hosting_accounts h, s where h.status in ('active','trial') and h.next_billing_on <= current_date + s.reminder_days_hosting
  union all
  select 'sub:' || x.id || ':' || x.next_renewal_on, 'subscription_renewal', x.name || ' renews', x.cost || ' ' || x.currency || ' / ' || x.billing_cycle,
         x.next_renewal_on, 'subscriptions', x.id, x.client_id
  from subscriptions x, s where x.status in ('active','trial') and x.next_renewal_on <= current_date + s.reminder_days_subscription
  union all
  select 'invoice:' || i.id || ':' || i.effective_status, case when i.effective_status = 'overdue' then 'invoice_overdue' else 'invoice_due' end,
         'Invoice ' || i.number || case when i.effective_status = 'overdue' then ' is overdue' else ' due' end,
         i.balance || ' ' || i.currency || ' outstanding · ' || i.client_name,
         i.due_date, 'invoices', i.id, i.client_id
  from invoice_summary i, s where i.effective_status in ('sent','partially_paid','overdue') and i.balance > 0
    and i.due_date <= current_date + s.reminder_days_invoice
  union all
  select 'project:' || p.id || ':' || p.due_date, 'project_deadline', p.name || ' deadline', 'Status: ' || replace(p.status, '_', ' '),
         p.due_date, 'projects', p.id, p.client_id
  from projects p where p.status not in ('completed','cancelled') and p.archived_at is null and p.due_date <= current_date + 7
  union all
  select 'contract:' || m.id || ':' || coalesce(m.renewal_date, m.end_date), 'contract_renewal', m.name || ' renewal',
         m.fee || ' ' || m.currency || ' / ' || m.billing_frequency,
         coalesce(m.renewal_date, m.end_date), 'maintenance', m.id, m.client_id
  from maintenance_contracts m, s where m.status = 'active' and coalesce(m.renewal_date, m.end_date) <= current_date + s.reminder_days_contract
  union all
  select 'task:' || t.id || ':' || t.due_date, 'task_due', t.title, 'Priority: ' || t.priority,
         t.due_date, 'tasks', t.id, t.client_id
  from tasks t where t.status in ('pending','in_progress') and t.due_date <= current_date + 3
)
select r.*, (r.due_date - current_date) as days_left, c.name as client_name,
  case when r.due_date < current_date then 'overdue'
       when r.due_date <= current_date + 7 then 'soon'
       else 'upcoming' end as urgency
from r
left join clients c on c.id = r.client_id
where r.due_date is not null
  and not exists (select 1 from reminder_dismissals x where x.reminder_key = r.reminder_key and x.dismissed_until >= current_date);

-- ───────────── Monthly P&L ─────────────
create or replace view monthly_finance as
select date_trunc('month', occurred_on)::date as month,
  coalesce(sum(to_base(amount, currency, occurred_on)) filter (where kind = 'income'), 0) as income_base,
  coalesce(sum(to_base(amount, currency, occurred_on)) filter (where kind = 'expense'), 0) as expense_base,
  count(*) filter (where to_base(amount, currency, occurred_on) is null) as unconverted_count
from financial_transactions
where status = 'completed'
group by 1;
