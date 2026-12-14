const fs = require("fs");
const crypto = require("crypto");
const { Client } = require("pg");

function env() {
  const values = {};
  for (const raw of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 1) continue;
    let value = line.slice(i + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[line.slice(0, i).trim()] = value;
  }
  return values;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

const schema = `
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  name text NOT NULL,
  password_hash text,
  role text NOT NULL CHECK (role IN ('super_admin','admin','catalyst')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('invited','active','inactive')),
  last_login timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS catalyst_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  headline text DEFAULT '', short_bio text DEFAULT '', country text DEFAULT '', timezone text DEFAULT '',
  languages text[] NOT NULL DEFAULT '{}', skills text[] NOT NULL DEFAULT '{}', sectors text[] NOT NULL DEFAULT '{}',
  years_experience integer, linkedin_url text DEFAULT '', website_url text DEFAULT '',
  engagement_type text DEFAULT '', rate_min numeric, rate_max numeric, rate_currency text DEFAULT 'INR', rate_basis text DEFAULT 'daily',
  availability text DEFAULT '', cv_url text DEFAULT '', photo_url text DEFAULT '',
  status text NOT NULL DEFAULT 'profile_in_progress' CHECK (status IN ('invited','profile_in_progress','pending_review','approved','inactive')),
  completeness integer NOT NULL DEFAULT 0, admin_notes text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS experiences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), profile_id uuid NOT NULL REFERENCES catalyst_profiles(id) ON DELETE CASCADE,
  role_title text NOT NULL, organisation text NOT NULL, start_date date, end_date date, description text DEFAULT '', created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS portfolio_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), profile_id uuid NOT NULL REFERENCES catalyst_profiles(id) ON DELETE CASCADE,
  title text NOT NULL, client_type text DEFAULT '', description text DEFAULT '', outcome text DEFAULT '', role_description text DEFAULT '',
  project_url text DEFAULT '', media_urls text[] NOT NULL DEFAULT '{}', created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), profile_id uuid NOT NULL REFERENCES catalyst_profiles(id) ON DELETE CASCADE,
  credential_type text NOT NULL, title text NOT NULL, institution text DEFAULT '', year integer, created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS profile_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), profile_id uuid NOT NULL REFERENCES catalyst_profiles(id) ON DELETE CASCADE,
  snapshot jsonb NOT NULL, created_by uuid REFERENCES users(id), created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token text UNIQUE NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz, revoked_at timestamptz, created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS taxonomies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), type text NOT NULL CHECK (type IN ('skill','sector','service_category')),
  name text NOT NULL, active boolean NOT NULL DEFAULT true, UNIQUE(type,name)
);

CREATE TABLE IF NOT EXISTS catalyst_taxonomies (
  catalyst_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  taxonomy_id uuid NOT NULL REFERENCES taxonomies(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (catalyst_id, taxonomy_id)
);

CREATE TABLE IF NOT EXISTS rfps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, client_name text NOT NULL, summary text NOT NULL, scope text NOT NULL,
  required_skills text[] NOT NULL DEFAULT '{}', attachment_urls text[] NOT NULL DEFAULT '{}', response_deadline timestamptz NOT NULL,
  expected_start_date date, budget_min numeric, budget_max numeric, budget_currency text DEFAULT 'INR',
  visibility text NOT NULL DEFAULT 'restricted' CHECK (visibility IN ('restricted','open')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','open','closed','won','lost','cancelled')),
  created_by uuid NOT NULL REFERENCES users(id), published_at timestamptz, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rfp_taxonomies (
  rfp_id uuid NOT NULL REFERENCES rfps(id) ON DELETE CASCADE,
  taxonomy_id uuid NOT NULL REFERENCES taxonomies(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rfp_id, taxonomy_id)
);

CREATE TABLE IF NOT EXISTS rfp_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), rfp_id uuid NOT NULL REFERENCES rfps(id) ON DELETE CASCADE,
  catalyst_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, email_sent_at timestamptz, viewed_at timestamptz, reminded_at timestamptz,
  UNIQUE(rfp_id,catalyst_id)
);

CREATE TABLE IF NOT EXISTS rfp_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), rfp_id uuid NOT NULL REFERENCES rfps(id) ON DELETE CASCADE,
  catalyst_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, interested boolean NOT NULL,
  unavailable_reason text DEFAULT '', quote numeric, currency text DEFAULT 'INR', pricing_basis text DEFAULT 'fixed',
  availability text DEFAULT '', approach_note text DEFAULT '', fit_note text DEFAULT '', selected_portfolio_ids uuid[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','shortlisted','on_hold','declined','withdrawn')),
  admin_notes text DEFAULT '', confirmation_status text NOT NULL DEFAULT 'not_requested' CHECK (confirmation_status IN ('not_requested','requested','confirmed','declined')),
  final_role text DEFAULT '', final_dates text DEFAULT '', submitted_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(),
  UNIQUE(rfp_id,catalyst_id)
);

CREATE TABLE IF NOT EXISTS rfp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), rfp_id uuid NOT NULL REFERENCES rfps(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES users(id), body text NOT NULL, created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), recipient_id uuid REFERENCES users(id) ON DELETE SET NULL, recipient_email text NOT NULL,
  type text NOT NULL, subject text NOT NULL, body text NOT NULL, related_type text, related_id uuid,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed')), opened_at timestamptz, created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS email_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), template_key text UNIQUE NOT NULL, subject text NOT NULL, body text NOT NULL, updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL, entity_type text NOT NULL, entity_id uuid, details jsonb NOT NULL DEFAULT '{}', created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_status ON catalyst_profiles(status);
CREATE INDEX IF NOT EXISTS idx_rfps_status ON rfps(status);
CREATE INDEX IF NOT EXISTS idx_responses_rfp ON rfp_responses(rfp_id);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_catalyst_taxonomy ON catalyst_taxonomies(taxonomy_id, catalyst_id);
CREATE INDEX IF NOT EXISTS idx_rfp_taxonomy ON rfp_taxonomies(taxonomy_id, rfp_id);
`;

async function main() {
  const values = env();
  const client = new Client({ connectionString: values.DIRECT_URL || values.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query(schema);
    if (process.env.IMPACT_BEACON_TEST_PASSWORD?.length >= 12) await client.query(
      `INSERT INTO users (email,name,password_hash,role,status) VALUES
       ($1,$2,$3,'super_admin','active'),($4,$5,$6,'catalyst','active')
       ON CONFLICT (email) DO NOTHING`,
      ["admin@impactbeacon.local", "Impact Beacon Admin", hashPassword(process.env.IMPACT_BEACON_TEST_PASSWORD), "catalyst@impactbeacon.local", "Aarav Sharma", hashPassword(process.env.IMPACT_BEACON_TEST_PASSWORD)]
    );
    const catalyst = await client.query("SELECT id FROM users WHERE email='catalyst@impactbeacon.local'");
    if (catalyst.rowCount) await client.query(
      `INSERT INTO catalyst_profiles (user_id,headline,short_bio,country,timezone,languages,skills,sectors,availability,status,completeness)
       VALUES ($1,'Nonprofit communications specialist','I help mission-led organisations turn complex programmes into useful content.','India','Asia/Kolkata',ARRAY['English','Hindi'],ARRAY['Technical writing','Content strategy'],ARRAY['Education'],'Available from January','approved',78)
       ON CONFLICT (user_id) DO NOTHING`, [catalyst.rows[0].id]
    );
    const taxonomy = [
      ['skill','Technical writing'],['skill','Content strategy'],['skill','Web development'],['skill','Research'],
      ['sector','Education'],['sector','Public health'],['sector','Livelihoods'],
      ['service_category','Documentation'],['service_category','Website development'],['service_category','Handbook development']
    ];
    for (const [type,name] of taxonomy) await client.query("INSERT INTO taxonomies(type,name) VALUES($1,$2) ON CONFLICT DO NOTHING",[type,name]);
    await client.query(`
      INSERT INTO catalyst_taxonomies(catalyst_id,taxonomy_id)
      SELECT p.user_id,t.id FROM catalyst_profiles p
      CROSS JOIN LATERAL unnest(p.skills) AS skill(skill_name)
      JOIN taxonomies t ON t.type='skill' AND lower(t.name)=lower(skill.skill_name)
      ON CONFLICT DO NOTHING
    `);
    await client.query(`
      INSERT INTO catalyst_taxonomies(catalyst_id,taxonomy_id)
      SELECT p.user_id,t.id FROM catalyst_profiles p
      CROSS JOIN LATERAL unnest(p.sectors) AS sector(sector_name)
      JOIN taxonomies t ON t.type='sector' AND lower(t.name)=lower(sector.sector_name)
      ON CONFLICT DO NOTHING
    `);
    await client.query(`
      INSERT INTO rfp_taxonomies(rfp_id,taxonomy_id)
      SELECT r.id,t.id FROM rfps r
      CROSS JOIN LATERAL unnest(r.required_skills) AS skill(skill_name)
      JOIN taxonomies t ON t.type='skill' AND lower(t.name)=lower(skill.skill_name)
      ON CONFLICT DO NOTHING
    `);
    const templates = [
      ['invite','You are invited to Impact Beacon','Hello {{name}}, use {{invite_link}} to complete your catalyst profile.'],
      ['new_rfp','New project opportunity: {{rfp_title}}','A new opportunity is available. Respond by {{deadline}}.'],
      ['outcome','Update on {{rfp_title}}','Hello {{name}}, your application status is {{status}}.']
    ];
    for (const row of templates) await client.query("INSERT INTO email_templates(template_key,subject,body) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",row);
    console.log("Database schema and baseline accounts are ready.");
  } finally { await client.end(); }
}

main().catch((error) => { console.error(`Database initialization failed: ${error.code || error.message}`); process.exit(1); });
