-- AI Case Management System Phase 1 schema draft
-- Target database: PostgreSQL

create table users (
  id uuid primary key,
  name text not null,
  email text unique not null,
  role text not null check (role in ('admin', 'manager', 'consultant')),
  password_hash text not null,
  password_salt text not null,
  must_change_password boolean not null default true,
  is_active boolean not null default true,
  last_login_at timestamptz,
  password_changed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table staff_sessions (
  id uuid primary key,
  user_id uuid not null references users(id) on delete cascade,
  token_hash text unique not null,
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now(),
  ip_address inet,
  user_agent text,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table customers (
  id uuid primary key,
  customer_code text unique not null,
  display_name text not null,
  legal_name text,
  email text,
  phone text,
  preferred_language text not null default 'en',
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table case_types (
  id uuid primary key,
  code text unique not null,
  title_en text not null,
  title_zh text,
  description_en text,
  description_zh text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table information_sections (
  id uuid primary key,
  code text unique not null,
  title_en text not null,
  title_zh text,
  description_en text,
  description_zh text,
  is_repeatable boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table information_fields (
  id uuid primary key,
  section_id uuid not null references information_sections(id) on delete cascade,
  field_key text not null,
  title_en text not null,
  title_zh text,
  help_en text,
  help_zh text,
  field_type text not null check (field_type in ('text', 'textarea', 'date', 'number', 'select', 'checkbox', 'file_reference')),
  options_json jsonb not null default '[]'::jsonb,
  is_required boolean not null default false,
  is_repeatable boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(section_id, field_key)
);

create table case_type_sections (
  case_type_id uuid not null references case_types(id) on delete cascade,
  section_id uuid not null references information_sections(id) on delete cascade,
  sort_order int not null default 0,
  primary key (case_type_id, section_id)
);

create table cases (
  id uuid primary key,
  case_number text unique not null,
  customer_id uuid not null references customers(id),
  case_type_id uuid not null references case_types(id),
  assigned_consultant_id uuid references users(id),
  status text not null default 'Created',
  portal_token text unique not null,
  portal_enabled boolean not null default true,
  due_date date,
  google_drive_folder_id text,
  storage_provider text not null default 'local',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table customer_information_snapshots (
  id uuid primary key,
  customer_id uuid not null references customers(id),
  section_id uuid not null references information_sections(id),
  source_case_id uuid references cases(id),
  version int not null,
  values_json jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  confirmed_valid_at timestamptz,
  created_at timestamptz not null default now(),
  created_by_client boolean not null default false,
  unique(customer_id, section_id, version)
);

create table case_information_statuses (
  id uuid primary key,
  case_id uuid not null references cases(id) on delete cascade,
  section_id uuid not null references information_sections(id),
  snapshot_id uuid references customer_information_snapshots(id),
  status text not null default 'Not Completed',
  reuse_decision text check (reuse_decision in ('pending', 'accepted', 'replaced')),
  updated_at timestamptz not null default now(),
  unique(case_id, section_id)
);

create table document_templates (
  id uuid primary key,
  code text unique not null,
  title_en text not null,
  title_zh text,
  description_en text,
  description_zh text,
  is_required_default boolean not null default true,
  is_reusable boolean not null default true,
  client_can_provide boolean not null default true,
  company_can_prepare boolean not null default false,
  validity_days int,
  max_file_size_mb int not null default 25,
  allowed_file_types text[] not null default array['pdf','jpg','jpeg','png'],
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table case_type_documents (
  case_type_id uuid not null references case_types(id) on delete cascade,
  document_template_id uuid not null references document_templates(id) on delete cascade,
  is_required boolean not null default true,
  default_source text not null default 'client' check (default_source in ('client', 'company')),
  sort_order int not null default 0,
  primary key (case_type_id, document_template_id)
);

create table case_document_requirements (
  id uuid primary key,
  case_id uuid not null references cases(id) on delete cascade,
  document_template_id uuid not null references document_templates(id),
  source text not null default 'client' check (source in ('client', 'company')),
  status text not null default 'Not Completed',
  is_required boolean not null default true,
  disabled_reason text,
  revision_note text,
  consultant_note text,
  current_file_id uuid,
  due_date date,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(case_id, document_template_id)
);

create table document_files (
  id uuid primary key,
  customer_id uuid not null references customers(id),
  case_id uuid references cases(id),
  requirement_id uuid unique references case_document_requirements(id),
  document_template_id uuid not null references document_templates(id),
  original_filename text not null,
  normalized_filename text not null,
  mime_type text,
  file_size_bytes bigint,
  storage_provider text not null default 'local',
  storage_path text,
  google_drive_file_id text,
  google_drive_folder_id text,
  uploaded_by_type text not null check (uploaded_by_type in ('client', 'staff')),
  uploaded_by_user_id uuid references users(id),
  uploaded_at timestamptz not null default now(),
  review_status text not null default 'Uploaded',
  review_note text,
  approved_by uuid references users(id),
  approved_at timestamptz,
  expires_at date
);

alter table case_document_requirements
  add constraint fk_current_file
  foreign key (current_file_id) references document_files(id);

create table guides (
  id uuid primary key,
  document_template_id uuid not null references document_templates(id) on delete cascade,
  title_en text not null,
  title_zh text,
  body_en text,
  body_zh text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table samples (
  id uuid primary key,
  document_template_id uuid not null references document_templates(id) on delete cascade,
  title_en text not null,
  title_zh text,
  sample_type text not null check (sample_type in ('image', 'pdf', 'video', 'link')),
  url text not null,
  storage_provider text default 'external',
  storage_path text,
  google_drive_file_id text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table timeline_events (
  id uuid primary key,
  case_id uuid not null references cases(id) on delete cascade,
  event_type text not null,
  title_en text not null,
  title_zh text,
  body_en text,
  body_zh text,
  visible_to_client boolean not null default false,
  created_by uuid references users(id),
  created_at timestamptz not null default now()
);

create table reminder_rules (
  id uuid primary key,
  code text unique not null,
  title_en text not null,
  title_zh text,
  trigger_type text not null,
  offset_days int not null default 0,
  audience text not null check (audience in ('client', 'consultant', 'manager')),
  channel text not null default 'in_app',
  condition_json jsonb not null default '{}'::jsonb,
  message_en text not null,
  message_zh text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table reminders (
  id uuid primary key,
  rule_id uuid references reminder_rules(id),
  case_id uuid not null references cases(id) on delete cascade,
  requirement_id uuid references case_document_requirements(id),
  audience text not null,
  title_en text not null,
  title_zh text,
  message_en text not null,
  message_zh text,
  status text not null default 'open',
  due_at timestamptz,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create table audit_logs (
  id uuid primary key,
  actor_user_id uuid references users(id),
  actor_type text not null check (actor_type in ('staff', 'client', 'system')),
  entity_type text not null,
  entity_id uuid not null,
  action text not null,
  reason text,
  before_json jsonb,
  after_json jsonb,
  created_at timestamptz not null default now()
);

create table ai_review_jobs (
  id uuid primary key,
  case_id uuid not null references cases(id),
  requirement_id uuid references case_document_requirements(id),
  file_id uuid references document_files(id),
  status text not null default 'queued',
  result_json jsonb,
  needs_human_review boolean not null default true,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
