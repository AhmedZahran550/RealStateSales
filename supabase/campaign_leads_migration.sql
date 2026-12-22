-- ==============================================================================
-- ميزة ليدز الحملات والتوزيع التلقائي والمتابعة (Campaign Leads Migration)
-- Idempotent PostgreSQL DDL — separated 100% from the private `customers` CRM
-- Matches repo security pattern: custom JWT auth via Next.js API + serverSupabase
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. الأنواع (Enums)
-- ------------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE campaign_lead_status AS ENUM (
    'not_contacted',
    'contacted',
    'interested',
    'follow_up_later',
    'interested_elsewhere',
    'no_answer',
    'not_interested'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE lead_activity_type AS ENUM (
    'created',
    'assigned',
    'reassigned',
    'status_change',
    'call',
    'whatsapp',
    'note',
    'followup_scheduled'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- ------------------------------------------------------------------------------
-- 2. الجداول (Tables)
-- ------------------------------------------------------------------------------

-- دفعات رفع ملفات الحملات (Lead Import Batches)
CREATE TABLE IF NOT EXISTS lead_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  uploaded_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  source_platform text NOT NULL,
  source_label text,
  campaign_name text,
  file_name text,
  default_notes text,
  total_rows int NOT NULL DEFAULT 0,
  imported_count int NOT NULL DEFAULT 0,
  skipped_duplicates_count int NOT NULL DEFAULT 0,
  skipped_invalid_count int NOT NULL DEFAULT 0,
  distribution_summary jsonb NOT NULL DEFAULT '[]'::jsonb,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ليدز الحملات الإعلانية (Campaign Leads)
CREATE TABLE IF NOT EXISTS campaign_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  batch_id uuid REFERENCES lead_import_batches(id) ON DELETE SET NULL,
  assigned_to uuid REFERENCES profiles(id) ON DELETE SET NULL,
  name text NOT NULL,
  phone text NOT NULL,
  phone_normalized text NOT NULL,
  email text,
  source_platform text NOT NULL,
  source_label text,
  campaign_name text,
  status campaign_lead_status NOT NULL DEFAULT 'not_contacted',
  crm_stage customer_stage NOT NULL DEFAULT 'lead',
  next_followup_at timestamptz,
  other_location text,
  notes text,
  extra_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_contacted_at timestamptz,
  status_updated_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- سجل الأنشطة والتغيرات لكل ليد (Lead Activities)
CREATE TABLE IF NOT EXISTS lead_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES campaign_leads(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  actor_name text,
  type lead_activity_type NOT NULL,
  old_status campaign_lead_status,
  new_status campaign_lead_status,
  note text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 3. الفهارس (Hot-path composite & partial indexes excluding soft-deleted rows)
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_lead_batches_company_created
  ON lead_import_batches (company_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_campaign_leads_company_status
  ON campaign_leads (company_id, status, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_campaign_leads_company_platform
  ON campaign_leads (company_id, source_platform)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_campaign_leads_company_phone_norm
  ON campaign_leads (company_id, phone_normalized)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_campaign_leads_company_followup
  ON campaign_leads (company_id, next_followup_at)
  WHERE deleted_at IS NULL AND next_followup_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_campaign_leads_assigned_status
  ON campaign_leads (assigned_to, status, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_campaign_leads_assigned_followup
  ON campaign_leads (assigned_to, next_followup_at)
  WHERE deleted_at IS NULL AND next_followup_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_campaign_leads_batch
  ON campaign_leads (batch_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_lead_activities_lead_created
  ON lead_activities (lead_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lead_activities_company_created
  ON lead_activities (company_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- 4. الحماية والصلاحيات (Matches repo security pattern)
-- ------------------------------------------------------------------------------
ALTER TABLE lead_import_batches DISABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_leads DISABLE ROW LEVEL SECURITY;
ALTER TABLE lead_activities DISABLE ROW LEVEL SECURITY;

GRANT ALL ON lead_import_batches, campaign_leads, lead_activities
  TO anon, authenticated, service_role;

COMMIT;
