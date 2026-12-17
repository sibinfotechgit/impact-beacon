import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { transaction } from "@/lib/db";
import { setSession } from "@/lib/auth";
import { portalMail } from "@/lib/portal-mail";

const generic = "If this address is invited, a sign-in code will be sent.";
const digest = (id, code) => createHmac("sha256", process.env.SESSION_SECRET).update(`${id}:${code}`).digest("hex");
const mayaDemoEmail = "maya.catalyst@impactbeacon.local";
const demoAccounts = new Set([
  "catalyst@impactbeacon.local",
  mayaDemoEmail,
  "daniel.catalyst@impactbeacon.local",
  "sofia.catalyst@impactbeacon.local",
  "neha.catalyst@impactbeacon.local",
  "james.catalyst@impactbeacon.local"
]);

function demoContext(request, email) {
  if (process.env.PORTAL_SHOW_DEMO_CODE !== "true" || process.env.SMTP_HOST || !demoAccounts.has(email)) return null;
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");

  if (process.env.NODE_ENV === "development" && process.env.PORTAL_TEST_INBOX === "true" &&
      host === "127.0.0.1:3000" && origin === "http://127.0.0.1:3000") return "Local";

  const stagingHost = process.env.VERCEL_BRANCH_URL;
  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "staging" &&
      stagingHost && host === stagingHost && origin === `https://${stagingHost}`) return "Staging";

  return null;
}

function validDemoKey(value) {
  const key = process.env.PORTAL_STAGING_DEMO_KEY;
  if (!key || key.length < 24 || typeof value !== "string" || value.length > 128) return false;
  const hash = input => createHash("sha256").update(input).digest();
  return timingSafeEqual(hash(value.trim()), hash(key));
}

export async function POST(request) {
  try {
    if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({error:"Invalid request."},{status:415});
    const data = await request.json();
    const email = String(data.email || "").trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({error:"Enter a valid email."},{status:400});
    if (process.env.SESSION_SECRET?.length < 32 || !process.env.SESSION_SECRET) throw new Error("Missing session secret");
    if (data.code === undefined) {
      const context = demoContext(request, email);
      if (context === "Staging" && !validDemoKey(data.demoKey)) {
        return Response.json({error: data.demoKey ? "The staging demo access key is incorrect." : "Enter the staging demo access key to request a code.", demoKeyRequired:true}, {status:403});
      }
      const code = String(randomInt(100000,1000000));
      const deliver = await transaction(async client => {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [email]);
        if (context !== "Staging" || email !== mayaDemoEmail) {
          const recent = (await client.query("SELECT count(*)::int AS count, bool_or(created_at > now()-interval '30 seconds') AS soon FROM portal_signin_codes WHERE email=$1 AND created_at>now()-interval '1 hour'",[email])).rows[0];
          if (recent.count >= 5 || recent.soon) return null;
        }
        const user = (await client.query("SELECT id FROM users u WHERE lower(email)=$1 AND role='catalyst' AND (status='active' OR (status='invited' AND EXISTS (SELECT 1 FROM invites WHERE user_id=u.id AND used_at IS NULL AND revoked_at IS NULL AND expires_at>now())))",[email])).rows[0];
        const record = (await client.query("INSERT INTO portal_signin_codes(email) VALUES($1) RETURNING id",[email])).rows[0];
        if (user) await client.query("UPDATE portal_signin_codes SET digest=$2 WHERE id=$1",[record.id,digest(record.id,code)]);
        return Boolean(user);
      });
      if (deliver) {
        if (context) {
          return Response.json({message:`${context} demo only. No email was sent.`,demoCode:code}, {
            headers:{"Cache-Control":"no-store"}
          });
        }
        try { await portalMail(email,"Impact Beacon sign-in code",`Your code is ${code}. It expires in 10 minutes.`); }
        catch { console.error("Phase 1 sign-in email delivery failed."); }
      }
      if (deliver === null && context) return Response.json({error:"Too many code requests. Wait before requesting another code."},{status:429});
      return Response.json({message:generic});
    }
    if (!/^\d{6}$/.test(data.code)) return Response.json({error:"Enter the six-digit code."},{status:400});
    const user = await transaction(async client => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [email]);
      const record = (await client.query("SELECT * FROM portal_signin_codes WHERE email=$1 AND created_at>now()-interval '10 minutes' ORDER BY created_at DESC LIMIT 1 FOR UPDATE",[email])).rows[0];
      if (!record || record.used || record.attempts >= 5) return null;
      if (record.digest !== digest(record.id,data.code)) {
        await client.query("UPDATE portal_signin_codes SET attempts=attempts+1 WHERE id=$1",[record.id]);
        return null;
      }
      const account = (await client.query("UPDATE users u SET status='active',last_login=now() WHERE lower(email)=$1 AND role='catalyst' AND (status='active' OR (status='invited' AND EXISTS (SELECT 1 FROM invites WHERE user_id=u.id AND used_at IS NULL AND revoked_at IS NULL AND expires_at>now()))) RETURNING id,role,session_version",[email])).rows[0];
      await client.query("UPDATE portal_signin_codes SET used=true WHERE id=$1",[record.id]);
      if (account) await client.query("UPDATE invites SET used_at=now() WHERE user_id=$1 AND used_at IS NULL AND revoked_at IS NULL",[account.id]);
      return account;
    });
    if (!user) return Response.json({error:"This code is incorrect or expired. Request a new code if needed."},{status:401});
    await setSession(user);
    return Response.json({ok:true});
  } catch {
    return Response.json({error:"Sign-in is temporarily unavailable."},{status:503});
  }
}
