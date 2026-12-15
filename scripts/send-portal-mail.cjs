const { loadEnvConfig } = require("@next/env");
const { Client } = require("pg");
const nodemailer = require("nodemailer");

async function send() {
  loadEnvConfig(process.cwd());
  for (const key of ["SMTP_HOST","SMTP_FROM","PORTAL_ORIGIN","DATABASE_URL"]) {
    if (!process.env[key]) throw new Error(key + " is required.");
  }
  const port = Number(process.env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host:process.env.SMTP_HOST,port,secure:port===465,requireTLS:port!==465,
    auth:process.env.SMTP_USER?{user:process.env.SMTP_USER,pass:process.env.SMTP_PASSWORD}:undefined,
    connectionTimeout:10000,socketTimeout:15000
  });
  const client = new Client({connectionString:process.env.DIRECT_URL||process.env.DATABASE_URL});
  await client.connect();
  let sent=0, failed=0;
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(24876252)");
    await client.query(`INSERT INTO notifications(recipient_id,recipient_email,type,subject,body,related_type,related_id)
      SELECT u.id,u.email,'contribution_expiry','Reminder: '||e.title,
        'Confirm by '||(e.workflow->>'expiresAt')||'. Open the Catalyst Portal to respond.','engagement',e.id
      FROM portal_engagements e JOIN users u ON u.id=e.user_id
      WHERE e.stage='shared' AND u.status='active' AND e.workflow ? 'expiresAt'
        AND (e.workflow->>'expiresAt')::timestamptz>now()
        AND (e.workflow->>'expiresAt')::timestamptz<=now()+make_interval(hours=>coalesce((e.workflow->>'reminderHours')::int,48))
        AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.related_id=e.id AND n.type='contribution_expiry')`);
    await client.query(`INSERT INTO notifications(recipient_id,recipient_email,type,subject,body,related_type,related_id)
      SELECT u.id,u.email,'contribution_questions','Questions for your call: '||e.title,e.brief,'engagement',e.id
      FROM portal_engagements e JOIN users u ON u.id=e.user_id
      WHERE e.stage='topic call booked' AND e.workflow->>'route'='Talk it through' AND u.status='active'
        AND (e.response->>'Confirmed time slot')::timestamptz>now()
        AND (e.response->>'Confirmed time slot')::timestamptz<=now()+interval '48 hours'
        AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.related_id=e.id AND n.type='contribution_questions')`);
    await client.query("COMMIT");
    for (let index=0; index<150; index++) {
      await client.query("BEGIN");
      const item=(await client.query(`SELECT id,type,recipient_email,subject,body FROM notifications
        WHERE status='queued' AND type IN ('invite','contribution_shared','contribution_expiry','contribution_event','contribution_questions','profile_decision','feedback_reply')
          AND recipient_email NOT LIKE '%.local' ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED`)).rows[0];
      if (!item) {await client.query("COMMIT");break;}
      try {
        const body = item.type==="invite" ? item.body.replace(/\/invite\/([\w-]+)/g,(_,token)=>new URL("/invite/"+token,process.env.PORTAL_ORIGIN).href) : item.type.startsWith("contribution_") ? item.body+"\n\n"+new URL("/",process.env.PORTAL_ORIGIN).href : item.body;
        await transport.sendMail({from:process.env.SMTP_FROM,to:item.recipient_email,subject:item.subject,text:body});
        await client.query("UPDATE notifications SET status='sent' WHERE id=$1",[item.id]);
        sent++;
      } catch {
        await client.query("UPDATE notifications SET status='failed' WHERE id=$1",[item.id]);
        failed++;
      }
      await client.query("COMMIT");
    }
  } finally { await client.end(); transport.close(); }
  console.log(`Sent: ${sent}. Failed: ${failed}.`);
  if (failed) process.exitCode=1;
}

send().catch(error=>{console.error(error.code||error.message);process.exitCode=1;});
