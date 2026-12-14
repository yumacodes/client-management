-- 001_schema.sql — core tables
create extension if not exists pgcrypto;

-- ───────────── System ─────────────
create table users (
  id               uuid primary key default gen_random_uuid(),
  username         text not null unique check (length(username) between 3 and 64),
  display_name     text not null,
  email            text,
  role             text not null default 'admin' check (role in ('admin','manager','viewer')),
  password_hash    text not null,          -- base64 PBKDF2-SHA256 output
  password_salt    text not null,          -- base64
  kdf_salt         text not null,          -- base64 salt for vault key derivation
  kdf_iterations   integer not null default 600000,
  vault_check      text not null,          -- encrypted known plaintext, verifies the vault key
  key_version      integer not null default 1,
  last_login_at    timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table business_settings (
  id                         boolean primary key default true check (id),
  business_name              text not null default 'My Agency',
  legal_name                 text,
  email                      text,
  phone                      text,
  address                    text,
  country                    text,
  website                    text,
  tax_id                     text,
  logo_url                   text,
  base_currency              char(3) not null default 'USD',
  fiscal_year_start_month    smallint not null default 1 check (fiscal_year_start_month between 1 and 12),
  default_tax_rate           numeric(6,3) not null default 0 check (default_tax_rate >= 0),
  invoice_prefix             text not null default 'INV-',
  next_invoice_number        integer not null default 1001,
  payment_terms_days         integer not null default 14,
  invoice_footer             text,
  reminder_days_domain       integer not null default 30,
  reminder_days_hosting      integer not null default 14,
  reminder_days_subscription integer not null default 14,
  reminder_days_contract     integer not null default 30,
  reminder_days_invoice      integer not null default 3,
  auto_lock_minutes          integer not null default 15,
  export_include_demo        boolean not null default true,
  updated_at                 timestamptz not null default now()
);
insert into business_settings default values;

create table exchange_rates (
  id            uuid primary key default gen_random_uuid(),
  from_currency char(3) not null,
  to_currency   char(3) not null,
  rate          numeric(18,8) not null check (rate > 0),
  rate_date     date not null,
  source        text,
  is_demo       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (from_currency, to_currency, rate_date)
);

create table providers (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  kind          text not null default 'other'
                check (kind in ('hosting','registrar','dns','cloud','database','storage','email','git','saas','payments','other')),
  website       text,
  dashboard_url text,
  notes         text,
  is_demo       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ───────────── Clients ─────────────
create sequence client_number_seq start 1001;
create table clients (
  id                 uuid primary key default gen_random_uuid(),
  client_number      integer not null unique default nextval('client_number_seq'),
  name               text not null,
  business_name      text,
  contact_person     text,
  email              text,
  phone              text,
  alt_phone          text,
  address            text,
  country            text,
  industry           text,
  category           text not null default 'small_business'
                     check (category in ('individual','small_business','corporate','organization','startup')),
  website            text,
  onboarded_on       date default current_date,
  status             text not null default 'active' check (status in ('active','inactive','prospect','archived')),
  communication_pref text check (communication_pref in ('email','phone','whatsapp','slack','in_person','other')),
  notes              text,
  internal_remarks   text,
  is_demo            boolean not null default false,
  archived_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index clients_status_idx on clients (status);
create index clients_name_idx on clients (lower(name));

create table client_contacts (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references clients(id) on delete cascade,
  name       text not null,
  role       text,
  email      text,
  phone      text,
  is_primary boolean not null default false,
  notes      text,
  is_demo    boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index client_contacts_client_idx on client_contacts (client_id);

create table client_communications (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references clients(id) on delete cascade,
  channel     text not null default 'email' check (channel in ('email','phone','meeting','whatsapp','slack','other')),
  direction   text not null default 'outbound' check (direction in ('inbound','outbound')),
  subject     text not null,
  summary     text,
  occurred_at timestamptz not null default now(),
  is_demo     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index client_comms_client_idx on client_communications (client_id, occurred_at desc);

-- ───────────── Projects ─────────────
create sequence project_number_seq start 2001;
create table projects (
  id              uuid primary key default gen_random_uuid(),
  project_number  integer not null unique default nextval('project_number_seq'),
  client_id       uuid not null references clients(id) on delete restrict,
  name            text not null,
  description     text,
  category        text not null default 'business_website'
                  check (category in ('business_website','ecommerce','web_app','saas','management_system','api','database','maintenance','other')),
  status          text not null default 'planning'
                  check (status in ('planning','in_progress','under_review','awaiting_feedback','on_hold','completed','cancelled')),
  priority        text not null default 'medium' check (priority in ('low','medium','high','urgent')),
  start_date      date,
  due_date        date,
  completed_on    date,
  price           numeric(14,2) not null default 0 check (price >= 0),
  currency        char(3) not null default 'USD',
  estimated_cost  numeric(14,2) not null default 0 check (estimated_cost >= 0),
  progress        smallint not null default 0 check (progress between 0 and 100),
  assignee        text,
  deliverables    text,
  notes           text,
  is_demo         boolean not null default false,
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (due_date is null or start_date is null or due_date >= start_date)
);
create index projects_client_idx on projects (client_id);
create index projects_status_idx on projects (status, due_date);

create table project_milestones (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references projects(id) on delete cascade,
  title        text not null,
  description  text,
  due_date     date,
  completed_on date,
  status       text not null default 'pending' check (status in ('pending','in_progress','completed')),
  amount       numeric(14,2),
  sort_order   integer not null default 0,
  is_demo      boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index milestones_project_idx on project_milestones (project_id, sort_order);

-- ───────────── Applications ─────────────
create table applications (
  id                 uuid primary key default gen_random_uuid(),
  client_id          uuid not null references clients(id) on delete restrict,
  project_id         uuid references projects(id) on delete set null,
  name               text not null,
  app_type           text not null default 'website'
                     check (app_type in ('website','web_app','ecommerce','saas','api','dashboard','mobile_backend','cms','other')),
  description        text,
  production_url     text,
  staging_url        text,
  frontend_tech      text,
  backend_tech       text,
  database_tech      text,
  tech_stack         text,
  repo_url           text,
  git_provider       text check (git_provider in ('github','gitlab','bitbucket','azure_devops','other')),
  repo_branch        text default 'main',
  deployment_platform text,
  first_deployed_on  date,
  last_deployed_on   date,
  current_version    text,
  status             text not null default 'development'
                     check (status in ('development','staging','production','maintenance','suspended','archived')),
  environment_notes  text,
  notes              text,
  is_demo            boolean not null default false,
  archived_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index applications_client_idx on applications (client_id);
create index applications_project_idx on applications (project_id);

create table deployments (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  version        text,
  environment    text not null default 'production' check (environment in ('development','staging','production')),
  platform       text,
  commit_ref     text,
  deployed_at    timestamptz not null default now(),
  status         text not null default 'success' check (status in ('success','failed','rolled_back','in_progress')),
  notes          text,
  is_demo        boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index deployments_app_idx on deployments (application_id, deployed_at desc);

-- ───────────── Domains ─────────────
create table domains (
  id                uuid primary key default gen_random_uuid(),
  name              text not null unique check (name ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  client_id         uuid not null references clients(id) on delete restrict,
  application_id    uuid references applications(id) on delete set null,
  registrar_id      uuid references providers(id) on delete set null,
  registrar_account text,
  dns_provider_id   uuid references providers(id) on delete set null,
  registered_on     date,
  expires_on        date,
  registration_cost numeric(14,2) check (registration_cost >= 0),
  renewal_cost      numeric(14,2) check (renewal_cost >= 0),
  currency          char(3) not null default 'USD',
  auto_renew        boolean not null default false,
  status            text not null default 'active'
                    check (status in ('active','pending_registration','transferred','cancelled')),
  nameservers       text,
  ssl_status        text not null default 'active' check (ssl_status in ('active','expiring','expired','none','pending')),
  ssl_expires_on    date,
  dns_notes         text,
  notes             text,
  is_demo           boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index domains_client_idx on domains (client_id);
create index domains_expiry_idx on domains (expires_on);

create table domain_events (
  id          uuid primary key default gen_random_uuid(),
  domain_id   uuid not null references domains(id) on delete cascade,
  event_type  text not null check (event_type in ('registered','renewed','transferred_in','transferred_out','dns_change','ssl_renewed','other')),
  event_date  date not null default current_date,
  amount      numeric(14,2),
  currency    char(3),
  from_registrar text,
  to_registrar   text,
  notes       text,
  is_demo     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index domain_events_domain_idx on domain_events (domain_id, event_date desc);

-- ───────────── Hosting & infrastructure ─────────────
create table hosting_accounts (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  client_id       uuid references clients(id) on delete restrict,   -- null = agency-owned account
  provider_id     uuid not null references providers(id) on delete restrict,
  plan            text,
  account_login   text,
  dashboard_url   text,
  hosting_type    text not null default 'paas'
                  check (hosting_type in ('paas','vps','dedicated','shared','serverless','static','container','other')),
  billing_cycle   text not null default 'monthly' check (billing_cycle in ('monthly','quarterly','annual','usage','free')),
  monthly_cost    numeric(14,2) not null default 0 check (monthly_cost >= 0),
  currency        char(3) not null default 'USD',
  next_billing_on date,
  billed_to       text not null default 'agency' check (billed_to in ('agency','client')),
  status          text not null default 'active' check (status in ('active','suspended','cancelled','trial')),
  notes           text,
  is_demo         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index hosting_client_idx on hosting_accounts (client_id);
create index hosting_billing_idx on hosting_accounts (next_billing_on);

create table infrastructure_resources (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  application_id     uuid references applications(id) on delete cascade,
  hosting_account_id uuid references hosting_accounts(id) on delete set null,
  provider_id        uuid not null references providers(id) on delete restrict,
  role               text not null default 'hosting'
                     check (role in ('hosting','dns','database','storage','cdn','email','deployment','monitoring','server','other')),
  environment        text not null default 'production' check (environment in ('development','staging','production')),
  ip_address         inet,
  region             text,
  operating_system   text,
  resources          text,
  monthly_cost       numeric(14,2) not null default 0 check (monthly_cost >= 0),
  currency           char(3) not null default 'USD',
  status             text not null default 'active' check (status in ('active','stopped','decommissioned')),
  notes              text,
  is_demo            boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index infra_app_idx on infrastructure_resources (application_id);
create index infra_hosting_idx on infrastructure_resources (hosting_account_id);

-- ───────────── Vault ─────────────
create table service_credentials (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  category           text not null default 'hosting'
                     check (category in ('registrar','hosting','cloud','dns','database','cms_admin','website_admin','git','email','api','server','payments','other')),
  client_id          uuid references clients(id) on delete restrict,
  application_id     uuid references applications(id) on delete set null,
  provider_id        uuid references providers(id) on delete set null,
  hosting_account_id uuid references hosting_accounts(id) on delete set null,
  domain_id          uuid references domains(id) on delete set null,
  login_url          text,
  username           text,
  email              text,
  account_identifier text,
  secret_enc         text check (secret_enc is null or secret_enc like 'v%:%:%'),
  api_key_enc        text check (api_key_enc is null or api_key_enc like 'v%:%:%'),
  key_version        integer not null default 1,
  secret_updated_at  timestamptz,
  notes              text,
  is_demo            boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index credentials_client_idx on service_credentials (client_id);
create index credentials_app_idx on service_credentials (application_id);

create table credential_access_logs (
  id            uuid primary key default gen_random_uuid(),
  credential_id uuid references service_credentials(id) on delete set null,
  credential_name text not null,
  actor         text not null,
  action        text not null check (action in ('reveal_secret','copy_secret','reveal_api_key','copy_api_key','copy_username','create','update','delete','reencrypt')),
  user_agent    text,
  created_at    timestamptz not null default now()
);
create index cred_access_cred_idx on credential_access_logs (credential_id, created_at desc);

-- ───────────── Maintenance ─────────────
create table maintenance_contracts (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  client_id         uuid not null references clients(id) on delete restrict,
  application_id    uuid references applications(id) on delete set null,
  contract_type     text not null default 'maintenance'
                    check (contract_type in ('maintenance','support','hosting_management','domain_management','security','backups','performance','retainer')),
  start_date        date not null,
  end_date          date,
  renewal_date      date,
  billing_frequency text not null default 'monthly' check (billing_frequency in ('monthly','quarterly','annual','one_time')),
  fee               numeric(14,2) not null default 0 check (fee >= 0),
  currency          char(3) not null default 'USD',
  scope             text,
  status            text not null default 'active' check (status in ('active','pending','paused','expired','cancelled')),
  notes             text,
  is_demo           boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);
create index contracts_client_idx on maintenance_contracts (client_id);

create table maintenance_logs (
  id           uuid primary key default gen_random_uuid(),
  contract_id  uuid not null references maintenance_contracts(id) on delete cascade,
  performed_on date not null default current_date,
  category     text not null default 'update'
               check (category in ('update','security','backup','performance','content','bugfix','monitoring','other')),
  description  text not null,
  hours        numeric(6,2) check (hours >= 0),
  is_demo      boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index maint_logs_contract_idx on maintenance_logs (contract_id, performed_on desc);

-- ───────────── Tasks ─────────────
create table tasks (
  id                 uuid primary key default gen_random_uuid(),
  title              text not null,
  description        text,
  client_id          uuid references clients(id) on delete set null,
  project_id         uuid references projects(id) on delete cascade,
  application_id     uuid references applications(id) on delete set null,
  hosting_account_id uuid references hosting_accounts(id) on delete set null,
  contract_id        uuid references maintenance_contracts(id) on delete set null,
  milestone_id       uuid references project_milestones(id) on delete set null,
  category           text not null default 'development'
                     check (category in ('development','design','maintenance','infrastructure','billing','admin','client','other')),
  priority           text not null default 'medium' check (priority in ('low','medium','high','urgent')),
  status             text not null default 'pending' check (status in ('pending','in_progress','completed','cancelled')),
  due_date           date,
  assignee           text,
  completed_at       timestamptz,
  is_demo            boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index tasks_status_idx on tasks (status, due_date);
create index tasks_project_idx on tasks (project_id);
create index tasks_client_idx on tasks (client_id);

-- ───────────── Finance ─────────────
create table invoices (
  id             uuid primary key default gen_random_uuid(),
  number         text not null unique,
  client_id      uuid not null references clients(id) on delete restrict,
  project_id     uuid references projects(id) on delete restrict,
  contract_id    uuid references maintenance_contracts(id) on delete set null,
  issue_date     date not null default current_date,
  due_date       date not null,
  currency       char(3) not null default 'USD',
  status         text not null default 'draft' check (status in ('draft','sent','cancelled')),
  discount_type  text not null default 'none' check (discount_type in ('none','percent','fixed')),
  discount_value numeric(14,2) not null default 0 check (discount_value >= 0),
  tax_rate       numeric(6,3) not null default 0 check (tax_rate >= 0),
  tax_label      text not null default 'Tax',
  notes          text,
  terms          text,
  sent_at        timestamptz,
  is_demo        boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (due_date >= issue_date),
  check (discount_type <> 'percent' or discount_value <= 100)
);
create index invoices_client_idx on invoices (client_id);
create index invoices_project_idx on invoices (project_id);
create index invoices_due_idx on invoices (status, due_date);

create table invoice_items (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid not null references invoices(id) on delete cascade,
  description text not null,
  quantity    numeric(12,3) not null default 1 check (quantity > 0),
  unit_price  numeric(14,2) not null check (unit_price >= 0),
  sort_order  integer not null default 0,
  is_demo     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index invoice_items_invoice_idx on invoice_items (invoice_id, sort_order);

create table payments (
  id         uuid primary key default gen_random_uuid(),
  invoice_id uuid references invoices(id) on delete restrict,
  client_id  uuid not null references clients(id) on delete restrict,
  project_id uuid references projects(id) on delete restrict,
  amount     numeric(14,2) not null check (amount > 0),
  currency   char(3) not null default 'USD',
  paid_on    date not null default current_date,
  method     text not null default 'bank_transfer'
             check (method in ('bank_transfer','card','paypal','stripe','cash','mobile_money','crypto','cheque','other')),
  reference  text,
  category   text not null default 'project_payment'
             check (category in ('project_payment','development_fee','maintenance','hosting_management','domain_management','other_service')),
  notes      text,
  is_demo    boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_invoice_idx on payments (invoice_id);
create index payments_client_idx on payments (client_id, paid_on desc);

create table subscriptions (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  provider_id     uuid references providers(id) on delete set null,
  client_id       uuid references clients(id) on delete restrict,
  category        text not null default 'software'
                  check (category in ('software','hosting','domain','infrastructure','api','design','email','other')),
  cost            numeric(14,2) not null check (cost >= 0),
  currency        char(3) not null default 'USD',
  billing_cycle   text not null default 'monthly' check (billing_cycle in ('monthly','quarterly','annual')),
  next_renewal_on date,
  auto_renew      boolean not null default true,
  status          text not null default 'active' check (status in ('active','paused','cancelled','trial')),
  notes           text,
  is_demo         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index subscriptions_renewal_idx on subscriptions (next_renewal_on);

create table financial_transactions (
  id                 uuid primary key default gen_random_uuid(),
  kind               text not null check (kind in ('income','expense')),
  category           text not null check (category in (
                       'project_payment','development_fee','maintenance','hosting_management','domain_management','other_service',
                       'hosting','domain_registration','domain_renewal','software','infrastructure','api','contractor','marketing','office','tax','other_expense')),
  description        text not null,
  amount             numeric(14,2) not null check (amount > 0),
  currency           char(3) not null default 'USD',
  occurred_on        date not null default current_date,
  status             text not null default 'completed' check (status in ('pending','completed','failed','refunded')),
  method             text,
  reference          text,
  client_id          uuid references clients(id) on delete restrict,
  project_id         uuid references projects(id) on delete restrict,
  invoice_id         uuid references invoices(id) on delete restrict,
  payment_id         uuid unique references payments(id) on delete cascade,
  subscription_id    uuid references subscriptions(id) on delete set null,
  hosting_account_id uuid references hosting_accounts(id) on delete set null,
  domain_id          uuid references domains(id) on delete set null,
  notes              text,
  is_demo            boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index fin_tx_date_idx on financial_transactions (occurred_on desc);
create index fin_tx_client_idx on financial_transactions (client_id);
create index fin_tx_project_idx on financial_transactions (project_id);
create index fin_tx_kind_idx on financial_transactions (kind, occurred_on);

-- ───────────── Documents ─────────────
create table documents (
  id                 uuid primary key default gen_random_uuid(),
  title              text not null,
  category           text not null default 'other'
                     check (category in ('proposal','contract','requirements','technical','deployment','architecture','invoice','maintenance_report','design','other')),
  url                text not null check (url ~* '^https?://'),
  file_name          text,
  mime_type          text,
  size_bytes         bigint,
  client_id          uuid references clients(id) on delete restrict,
  project_id         uuid references projects(id) on delete set null,
  application_id     uuid references applications(id) on delete set null,
  contract_id        uuid references maintenance_contracts(id) on delete set null,
  invoice_id         uuid references invoices(id) on delete set null,
  hosting_account_id uuid references hosting_accounts(id) on delete set null,
  notes              text,
  is_demo            boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index documents_client_idx on documents (client_id);

-- ───────────── Audit & reminders ─────────────
create table activity_logs (
  id          bigint generated always as identity primary key,
  actor       text not null,
  action      text not null,            -- create / update / delete / login / custom
  entity_type text not null,
  entity_id   uuid,
  entity_label text,
  client_id   uuid,                     -- denormalized for client activity tab (no FK: logs outlive records)
  old_values  jsonb,
  new_values  jsonb,
  meta        jsonb,
  created_at  timestamptz not null default now()
);
create index activity_created_idx on activity_logs (created_at desc);
create index activity_entity_idx on activity_logs (entity_type, entity_id);
create index activity_client_idx on activity_logs (client_id, created_at desc);

create table reminder_dismissals (
  reminder_key    text primary key,     -- e.g. domain:<id>:<expires_on>
  dismissed_until date not null,
  created_at      timestamptz not null default now()
);
