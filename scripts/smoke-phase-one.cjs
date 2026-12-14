const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { loadEnvConfig } = require("@next/env");
const { Client } = require("pg");

async function smoke() {
  loadEnvConfig(process.cwd());
  const password = process.env.IMPACT_BEACON_TEST_PASSWORD;
  if (!password) throw new Error("Set IMPACT_BEACON_TEST_PASSWORD to the local test admin password.");
  const origin = process.env.PHASE_ONE_TEST_ORIGIN || "http://127.0.0.1:3014";
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error("Use the loopback test server.");
  const email = `phase-one-smoke-${randomUUID()}@impactbeacon.local`;
  const marker = `Smoke test ${randomUUID()}`;
  const client = new Client({connectionString:process.env.DIRECT_URL || process.env.DATABASE_URL});
  await client.connect();
  let catalystId;
  let categoryId;
  const sessions = {};
  async function call(path,role,body,expected=200) {
    const response = await fetch(origin+path,{method:body?"POST":"GET",headers:{...(body?{"Content-Type":"application/json"}:{}),...(sessions[role]?{Cookie:sessions[role]}:{})},body:body?JSON.stringify(body):undefined});
    assert.equal(response.status,expected,`Unexpected status for ${path} (${response.status})`);
    const cookie=response.headers.get("set-cookie");
    if(cookie)sessions[role]=cookie.split(";")[0];
    return response.json();
  }
  const action=(role,action,data,expected)=>call("/api/phase-one",role,{action,data},expected);
  try {
    await call("/api/auth/login","staff",{email:"admin@impactbeacon.local",password});
    const invitation=await call("/api/action","staff",{action:"inviteCatalyst",data:{name:"Phase One Smoke",email}});
    assert.match(invitation.result.inviteLink,/^\/invite\//);
    catalystId=(await client.query("SELECT id FROM users WHERE email=$1",[email])).rows[0].id;
    await call("/api/auth/code","catalyst",{email});
    const inbox=(await client.query("SELECT body FROM notifications WHERE recipient_email=$1 AND type='phase_one_test' ORDER BY created_at DESC LIMIT 1",[email])).rows[0];
    assert.ok(inbox,"Start the loopback server with PORTAL_TEST_INBOX=true and SMTP_HOST empty.");
    const code=inbox.body.match(/\b\d{6}\b/)[0];
    await call("/api/auth/code","catalyst",{email,code});
    await call("/api/auth/code","replay",{email,code},401);
    await action("catalyst","submit",{accurate:true,storage:true},400);
    await action("catalyst","profile",{section:"About",value:{"Professional summary":"Temporary profile for acceptance testing."}});
    await action("catalyst","fees",{hours:"3–5",basis:["Daily"],currency:"INR",Daily:["100","200"],flexibility:"No"});
    await action("staff","category",{label:marker});
    let staff=await call("/api/phase-one","staff");
    categoryId=staff.categories.find(item=>item.label===marker).id;
    await action("staff","update",{title:marker,summary:"Temporary announcement.",category_id:categoryId,published:true});
    await action("catalyst","interest",{kind:"Thought leadership",fields:{Formats:"Article",Topics:"Testing"}});
    await action("staff","share",{kind:"Thought leadership",title:marker,brief:"Temporary opportunity.",ids:[catalystId]});
    let catalyst=await call("/api/phase-one","catalyst");
    assert.equal(catalyst.user.id,catalystId);
    assert.equal(catalyst.profiles.length,1);
    assert.ok(!Object.hasOwn(catalyst.profiles[0],"catalyst_number"));
    assert.ok(catalyst.updates.some(item=>item.title===marker));
    const shared=catalyst.engagements.find(item=>item.title===marker);
    await action("catalyst","respond",{id:shared.id,fields:{Format:"Article",Title:"Test","Summary":"Test summary","Article body or session details":"Test body."}});
    await action("staff","stage",{id:shared.id,stage:"in review"});
    await action("catalyst","feedback",{category:"The Catalyst Portal",comments:marker});
    staff=await call("/api/phase-one","staff");
    const feedback=staff.feedback.find(item=>item.user_id===catalystId);
    await action("staff","reply",{id:feedback.id,reply:"Received"});
    catalyst=await call("/api/phase-one","catalyst");
    assert.equal(catalyst.feedback[0].reply,"Received");
    assert.equal(catalyst.engagements.find(item=>item.id===shared.id).stage,"in review");
    await action("staff","revoke",{id:catalystId});
    assert.equal((await call("/api/phase-one","catalyst")).user,null);
    console.log("Passed: one-time code and replay rejection, scoped profile access, mandatory submission checks, fees, homepage publication, contribution workflow, feedback reply, session revocation.");
  } finally {
    if(categoryId) {
      await client.query("DELETE FROM portal_updates WHERE category_id=$1 AND title=$2",[categoryId,marker]);
      await client.query("DELETE FROM portal_categories WHERE id=$1 AND label=$2",[categoryId,marker]);
    }
    await client.query("DELETE FROM portal_signin_codes WHERE email=$1",[email]);
    await client.query("DELETE FROM notifications WHERE recipient_email=$1",[email]);
    if(catalystId) await client.query("DELETE FROM users WHERE id=$1 AND email=$2",[catalystId,email]);
    await client.end();
  }
}

smoke().catch(error=>{console.error(error.message);process.exitCode=1;});
