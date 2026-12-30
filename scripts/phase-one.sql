CREATE SEQUENCE IF NOT EXISTS catalyst_number;
ALTER TABLE catalyst_profiles ADD COLUMN IF NOT EXISTS catalyst_number bigint DEFAULT nextval('catalyst_number');
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS temporary_until timestamptz;

CREATE TABLE IF NOT EXISTS portal_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sections jsonb NOT NULL DEFAULT '{}',
  fees jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'draft',
  review_comment text NOT NULL DEFAULT '',
  confirmed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS portal_signin_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  digest text,
  attempts int NOT NULL DEFAULT 0,
  used boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS portal_codes_email ON portal_signin_codes(email, created_at DESC);

CREATE TABLE IF NOT EXISTS portal_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text UNIQUE NOT NULL,
  position integer NOT NULL DEFAULT 0,
  visible boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS portal_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('certificate','project-image','feedback-screenshot')),
  name text NOT NULL,
  media_type text NOT NULL,
  contents bytea NOT NULL
);
ALTER TABLE portal_attachments ADD COLUMN IF NOT EXISTS expected_bytes integer;
ALTER TABLE portal_attachments ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE portal_attachments ADD COLUMN IF NOT EXISTS blob_path text;
ALTER TABLE portal_attachments ADD COLUMN IF NOT EXISTS uploaded_at timestamptz;
ALTER TABLE portal_attachments ALTER COLUMN contents DROP NOT NULL;
ALTER TABLE portal_attachments DROP CONSTRAINT IF EXISTS portal_attachments_purpose_check;
ALTER TABLE portal_attachments ADD CONSTRAINT portal_attachments_purpose_check
  CHECK (purpose IN ('certificate','project-image','feedback-screenshot','profile-photo',
    'documents','inputs','supporting','article','cover','audio','transcript','draft','prefill'));
CREATE UNIQUE INDEX IF NOT EXISTS portal_attachments_blob_path ON portal_attachments(blob_path) WHERE blob_path IS NOT NULL;
INSERT INTO portal_categories(label) SELECT unnest(ARRAY['News','Upcoming projects','Newsletters','Resources','Videos','Photos','Events','Webinars','Case studies','Articles','Testimonials']) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS portal_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES portal_categories(id),
  title text NOT NULL, summary text NOT NULL, body text NOT NULL DEFAULT '',
  link text NOT NULL DEFAULT '', published boolean NOT NULL DEFAULT false,
  publish_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz,
  pinned boolean NOT NULL DEFAULT false
);
ALTER TABLE portal_updates ADD COLUMN IF NOT EXISTS image_url text NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS portal_one_pin ON portal_updates(pinned) WHERE pinned;

CREATE TABLE IF NOT EXISTS portal_interests (
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  fields jsonb NOT NULL,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,kind)
);
CREATE TABLE IF NOT EXISTS portal_engagements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL, title text NOT NULL, brief text NOT NULL,
  stage text NOT NULL DEFAULT 'shared', response jsonb NOT NULL DEFAULT '{}',
  comment text NOT NULL DEFAULT '', updated_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS portal_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category text NOT NULL, fields jsonb NOT NULL, reply text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS portal_engagement_owner ON portal_engagements(user_id,updated_at DESC);
ALTER TABLE portal_engagements ADD COLUMN IF NOT EXISTS workflow jsonb NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS portal_guidance (
  key text PRIMARY KEY,
  body text NOT NULL DEFAULT '',
  video text NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS portal_contribution_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  engagement_id uuid NOT NULL REFERENCES portal_engagements(id) ON DELETE CASCADE,
  purpose text NOT NULL,
  name text NOT NULL,
  contents bytea NOT NULL
);
ALTER TABLE portal_contribution_files ADD COLUMN IF NOT EXISTS attachment_id uuid REFERENCES portal_attachments(id);
ALTER TABLE portal_contribution_files ALTER COLUMN contents DROP NOT NULL;

INSERT INTO portal_profiles(user_id,sections,fees)
SELECT u.id,
  jsonb_build_object(
    'Intro',jsonb_build_object('First name',split_part(u.name,' ',1),'Last name',trim(substr(u.name,length(split_part(u.name,' ',1))+1)),
      'Country',coalesce(p.country,''),'Total years',coalesce(p.years_experience::text,''),'LinkedIn URL or none',coalesce(p.linkedin_url,''),
      'Website',coalesce(p.website_url,''),'Languages and proficiency',''),
    'About',jsonb_build_object('Professional summary',coalesce(p.short_bio,'')),
    'Expertise',jsonb_build_object('Sectors',coalesce((
      SELECT string_agg(t.id::text,',' ORDER BY t.name) FROM catalyst_taxonomies ct JOIN taxonomies t ON t.id=ct.taxonomy_id WHERE ct.catalyst_id=u.id AND t.type='sector'
    ),''),'Functional expertise',coalesce((
      SELECT string_agg(t.id::text,',' ORDER BY t.name) FROM catalyst_taxonomies ct JOIN taxonomies t ON t.id=ct.taxonomy_id WHERE ct.catalyst_id=u.id AND t.type='skill'
    ),''))
  ),jsonb_build_object('currency',coalesce(p.rate_currency,''))
FROM users u JOIN catalyst_profiles p ON p.user_id=u.id
WHERE u.role='catalyst'
ON CONFLICT DO NOTHING;
