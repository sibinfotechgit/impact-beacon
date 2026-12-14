const fs = require("fs");
const crypto = require("crypto");
const { Client } = require("pg");

function loadEnvironment() {
  const values = {};
  for (const raw of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 1) continue;
    let value = line.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[line.slice(0, separator).trim()] = value;
  }
  return values;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

const accounts = {
  superAdmin: {
    name: "Impact Beacon Super Admin",
    email: "admin@impactbeacon.local",
    role: "super_admin"
  },
  admins: [
    { name: "Meera Operations", email: "meera.admin@impactbeacon.local", role: "admin" },
    { name: "Rohan Proposals", email: "rohan.admin@impactbeacon.local", role: "admin" }
  ],
  catalysts: [
    {
      name: "Aarav Sharma", email: "catalyst@impactbeacon.local", status: "approved",
      headline: "Nonprofit communications and handbook specialist", country: "India", timezone: "Asia/Kolkata",
      bio: "I turn complex programme knowledge into clear handbooks, reports and learning content for mission-led organisations.",
      skills: ["Technical writing", "Content strategy", "Research"], sectors: ["Education"], services: ["Documentation", "Handbook development"],
      years: 9, rateMin: 14000, rateMax: 19000, availability: "Available for 3 days per week from January 2027"
    },
    {
      name: "Maya Fernandes", email: "maya.catalyst@impactbeacon.local", status: "approved",
      headline: "Public health researcher and facilitator", country: "India", timezone: "Asia/Kolkata",
      bio: "Mixed-methods researcher specialising in public health programmes, stakeholder interviews and practical evidence synthesis.",
      skills: ["Research", "Content strategy"], sectors: ["Public health"], services: ["Documentation"],
      years: 11, rateMin: 18000, rateMax: 24000, availability: "Available from 15 January 2027"
    },
    {
      name: "Daniel Okafor", email: "daniel.catalyst@impactbeacon.local", status: "approved",
      headline: "Full-stack developer for social-impact platforms", country: "Nigeria", timezone: "Africa/Lagos",
      bio: "I design accessible web platforms and data tools for nonprofits and international development organisations.",
      skills: ["Web development"], sectors: ["Education", "Livelihoods"], services: ["Website development"],
      years: 8, rateMin: 220, rateMax: 300, currency: "USD", availability: "Available for a six-week engagement"
    },
    {
      name: "Sofia Alvarez", email: "sofia.catalyst@impactbeacon.local", status: "approved",
      headline: "Learning designer and content strategist", country: "Spain", timezone: "Europe/Madrid",
      bio: "Learning designer creating facilitator guides, digital learning journeys and toolkits for distributed nonprofit teams.",
      skills: ["Content strategy", "Technical writing"], sectors: ["Education"], services: ["Handbook development"],
      years: 10, rateMin: 280, rateMax: 360, currency: "EUR", availability: "Available from February 2027"
    },
    {
      name: "Neha Iyer", email: "neha.catalyst@impactbeacon.local", status: "pending_review",
      headline: "Livelihoods documentation consultant", country: "India", timezone: "Asia/Kolkata",
      bio: "I document community livelihood programmes through case studies, process notes and implementation handbooks.",
      skills: ["Technical writing", "Research"], sectors: ["Livelihoods"], services: ["Documentation", "Handbook development"],
      years: 6, rateMin: 11000, rateMax: 15000, availability: "Available immediately"
    },
    {
      name: "James Wilson", email: "james.catalyst@impactbeacon.local", status: "profile_in_progress",
      headline: "Digital product and website consultant", country: "United Kingdom", timezone: "Europe/London",
      bio: "Digital product consultant supporting charities with accessible websites and service design.",
      skills: ["Web development", "Content strategy"], sectors: ["Public health"], services: ["Website development"],
      years: 7, rateMin: 350, rateMax: 450, currency: "GBP", availability: "Availability to be confirmed"
    }
  ]
};

async function upsertUser(client, account) {
  const result = await client.query(
    `INSERT INTO users(email,name,password_hash,role,status)
     VALUES(lower($1),$2,$3,$4,'active')
     ON CONFLICT(email) DO UPDATE SET name=EXCLUDED.name,password_hash=EXCLUDED.password_hash,role=EXCLUDED.role,status='active',updated_at=now()
     RETURNING id,email,name,role`,
    [account.email, account.name, hashPassword(process.env.IMPACT_BEACON_TEST_PASSWORD), account.role]
  );
  return result.rows[0];
}

async function taxonomyIds(client, names, type) {
  if (!names.length) return [];
  const result = await client.query(
    "SELECT id FROM taxonomies WHERE type=$1 AND name=ANY($2::text[])",
    [type, names]
  );
  return result.rows.map((row) => row.id);
}

async function seedCatalyst(client, catalyst) {
  const user = await upsertUser(client, { ...catalyst, role: "catalyst" });
  const skills = await taxonomyIds(client, catalyst.skills, "skill");
  const sectors = await taxonomyIds(client, catalyst.sectors, "sector");
  const services = await taxonomyIds(client, catalyst.services, "service_category");

  const profile = await client.query(
    `INSERT INTO catalyst_profiles(
      user_id,headline,short_bio,country,timezone,languages,skills,sectors,years_experience,
      engagement_type,rate_min,rate_max,rate_currency,rate_basis,availability,status,completeness
    ) VALUES($1,$2,$3,$4,$5,ARRAY['English'],$6,$7,$8,'Project-based',$9,$10,$11,'daily',$12,$13,$14)
    ON CONFLICT(user_id) DO UPDATE SET
      headline=EXCLUDED.headline,short_bio=EXCLUDED.short_bio,country=EXCLUDED.country,timezone=EXCLUDED.timezone,
      languages=EXCLUDED.languages,skills=EXCLUDED.skills,sectors=EXCLUDED.sectors,years_experience=EXCLUDED.years_experience,
      engagement_type=EXCLUDED.engagement_type,rate_min=EXCLUDED.rate_min,rate_max=EXCLUDED.rate_max,
      rate_currency=EXCLUDED.rate_currency,rate_basis=EXCLUDED.rate_basis,availability=EXCLUDED.availability,
      status=EXCLUDED.status,completeness=EXCLUDED.completeness,updated_at=now()
    RETURNING id`,
    [user.id,catalyst.headline,catalyst.bio,catalyst.country,catalyst.timezone,catalyst.skills,catalyst.sectors,catalyst.years,catalyst.rateMin,catalyst.rateMax,catalyst.currency||"INR",catalyst.availability,catalyst.status,catalyst.status === "profile_in_progress" ? 55 : 100]
  );

  await client.query("DELETE FROM catalyst_taxonomies WHERE catalyst_id=$1", [user.id]);
  for (const id of [...skills, ...sectors, ...services]) {
    await client.query("INSERT INTO catalyst_taxonomies(catalyst_id,taxonomy_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [user.id, id]);
  }

  await client.query("DELETE FROM experiences WHERE profile_id=$1", [profile.rows[0].id]);
  await client.query(
    `INSERT INTO experiences(profile_id,role_title,organisation,start_date,description)
     VALUES($1,$2,$3,$4,$5)`,
    [profile.rows[0].id, catalyst.headline, "Independent Consultant", "2020-01-01", `Delivered consulting assignments across ${catalyst.sectors.join(" and ")}.`]
  );
  await client.query("DELETE FROM portfolio_items WHERE profile_id=$1", [profile.rows[0].id]);
  await client.query(
    `INSERT INTO portfolio_items(profile_id,title,client_type,description,outcome,role_description)
     VALUES($1,$2,'Nonprofit',$3,$4,$5)`,
    [profile.rows[0].id, `${catalyst.services[0]} sample project`, `Delivered ${catalyst.services[0].toLowerCase()} work for a nonprofit programme.`, "The client received a practical, accessible deliverable ready for team use.", catalyst.headline]
  );
  return user;
}

async function seedRfp(client, creatorId, catalysts) {
  const skillIds = await taxonomyIds(client, ["Technical writing", "Content strategy"], "skill");
  const serviceIds = await taxonomyIds(client, ["Handbook development"], "service_category");
  const title = "Test: Digital Learning Handbook";
  let rfp = await client.query("SELECT id FROM rfps WHERE title=$1", [title]);
  if (!rfp.rows[0]) {
    rfp = await client.query(
      `INSERT INTO rfps(title,client_name,summary,scope,required_skills,response_deadline,expected_start_date,budget_min,budget_max,budget_currency,visibility,status,created_by,published_at)
       VALUES($1,'Education Access Foundation','Develop a practical digital-learning handbook for nonprofit programme teams.','Review source material, interview stakeholders, structure the handbook, write content and deliver an editable final document.',ARRAY['Technical writing','Content strategy'],now()+interval '21 days',current_date+35,180000,240000,'INR','restricted','open',$2,now()) RETURNING id`,
      [title, creatorId]
    );
  }
  const rfpId = rfp.rows[0].id;
  for (const id of [...skillIds, ...serviceIds]) {
    await client.query("INSERT INTO rfp_taxonomies(rfp_id,taxonomy_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [rfpId, id]);
  }
  for (const catalyst of catalysts.filter((item) => item.status === "approved")) {
    await client.query("INSERT INTO rfp_recipients(rfp_id,catalyst_id,email_sent_at) VALUES($1,$2,now()) ON CONFLICT DO NOTHING", [rfpId, catalyst.id]);
  }
  const responders = catalysts.filter((item) => ["catalyst@impactbeacon.local", "sofia.catalyst@impactbeacon.local"].includes(item.email));
  for (const [index, catalyst] of responders.entries()) {
    await client.query(
      `INSERT INTO rfp_responses(rfp_id,catalyst_id,interested,quote,currency,pricing_basis,availability,approach_note,fit_note,status)
       VALUES($1,$2,true,$3,$4,'fixed',$5,$6,$7,$8)
       ON CONFLICT(rfp_id,catalyst_id) DO UPDATE SET quote=EXCLUDED.quote,currency=EXCLUDED.currency,availability=EXCLUDED.availability,approach_note=EXCLUDED.approach_note,fit_note=EXCLUDED.fit_note,status=EXCLUDED.status,updated_at=now()`,
      [rfpId,catalyst.id,index===0?195000:2300,index===0?"INR":"EUR","Available for the proposed schedule","Discovery, content architecture, iterative drafting and stakeholder review.","Strong handbook and learning-content experience.",index===0?"shortlisted":"submitted"]
    );
  }
}

async function main() {
  if (!(process.env.IMPACT_BEACON_TEST_PASSWORD?.length >= 12)) throw new Error("Set IMPACT_BEACON_TEST_PASSWORD to at least 12 characters for the test database.");
  const environment = loadEnvironment();
  const client = new Client({ connectionString: environment.DIRECT_URL || environment.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query("BEGIN");
    const superAdmin = await upsertUser(client, accounts.superAdmin);
    for (const admin of accounts.admins) await upsertUser(client, admin);
    const catalysts = [];
    for (const catalyst of accounts.catalysts) catalysts.push({ ...(await seedCatalyst(client, catalyst)), status: catalyst.status });
    await seedRfp(client, superAdmin.id, catalysts);
    await client.query("COMMIT");
    console.log("Test data ready: 1 super admin, 2 admins, 6 catalysts, and 1 open RFP.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(`Test data seed failed: ${error.code || error.message}`);
  process.exit(1);
});
