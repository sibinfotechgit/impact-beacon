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
    const multipart=body instanceof FormData;
    const response = await fetch(origin+path,{method:body?"POST":"GET",headers:{...(multipart?{Origin:origin}:body?{"Content-Type":"application/json"}:{}),...(sessions[role]?{Cookie:sessions[role]}:{})},body:multipart?body:body?JSON.stringify(body):undefined});
    assert.equal(response.status,expected,`Unexpected status for ${path} ${multipart ? "multipart" : body?.action || ""} (${response.status})`);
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
    await action("staff","share",{kind:"Thought leadership",format:"Webinar",title:marker,brief:"Temporary opportunity.",expiresAt:new Date(Date.now()+3600000).toISOString(),ids:[catalystId]});
    let catalyst=await call("/api/phase-one","catalyst");
    assert.equal(catalyst.user.id,catalystId);
    assert.equal(catalyst.profiles.length,1);
    assert.ok(!Object.hasOwn(catalyst.profiles[0],"catalyst_number"));
    assert.ok(catalyst.updates.some(item=>item.title===marker));
    const shared=catalyst.engagements.find(item=>item.title===marker);
    await action("catalyst","respond",{id:shared.id,fields:{}},400);
    await action("catalyst","confirmContribution",{id:shared.id});
    await action("catalyst","respond",{id:shared.id,fields:{"Proposed date":"2030-01-01",Duration:"30 minutes",Audience:"Test audience"}});
    await action("staff","stage",{id:shared.id,stage:"in review"});
    await action("staff","stage",{id:shared.id,stage:"published"},400);
    await action("staff","sendDraft",{id:shared.id,draftText:"Test final draft."});
    await action("catalyst","approveDraft",{id:shared.id,approve:true});
    await action("catalyst","selfSubmit",{kind:"Grow the Circle",fields:{}},400);
    await action("catalyst","interest",{kind:"Grow the Circle",fields:{"Introductions you can make":"Partners"}});
    for(const title of ["First referral","Second referral"]) await action("catalyst","selfSubmit",{kind:"Grow the Circle",fields:{"Referral type":"Partners",Name:"Test Person",Title:title,Email:"referral@example.invalid","Brief description":"Dummy submission."}});
    const sector=staff.masters.find(item=>item.type==="sector"&&item.active).id;
    const projectCategory=staff.masters.find(item=>item.type==="service_category"&&item.active).id;
    await action("catalyst","interest",{kind:"Case studies",fields:{"Projects you could write up":"Test research",Sectors:sector}});
    const caseStudy={Title:"Test case study",Summary:"Test summary","Challenge, approach and result":"Sample outcome",Sectors:sector,"Project category":projectCategory,Client:"Test client","Reference name":"Referee","Reference title":"Director","Reference mobile":"+910000000000"};
    await action("catalyst","selfSubmit",{kind:"Case studies",fields:caseStudy},400);
    await action("catalyst","selfSubmit",{kind:"Case studies",fields:{...caseStudy,"Reference email":"referee@example.invalid"}});
    await action("catalyst","interest",{kind:"Client calls",fields:{"Interested in client calls":"Yes","How you would help":"Join","Topics and sectors":sector}});
    await action("staff","share",{kind:"Client calls",title:"Expired test call",brief:"Test",expiresAt:new Date(Date.now()-1000).toISOString(),schedulingLink:"https://example.invalid/calendar",ids:[catalystId]},400);
    await action("catalyst","interest",{kind:"Proposals",fields:{"Proposal types":"Research",Description:"Test",Sectors:sector}});
    const offer=new FormData();
    offer.set("payload",JSON.stringify({action:"share",data:{kind:"Proposals",title:"Test private proposal",brief:"Test",expiresAt:new Date(Date.now()+3600000).toISOString(),ids:[catalystId]}}));
    offer.set("documents",new Blob(["%PDF-1.4 test fixture"],{type:"application/pdf"}),"test.pdf");
    await call("/api/phase-one","staff",offer);
    let view=await call("/api/phase-one","catalyst");
    const proposal=view.engagements.find(item=>item.kind==="Proposals");
    staff=await call("/api/phase-one","staff");
    const fileId=staff.files.find(file=>file.engagement_id===proposal.id).id;
    const download=()=>fetch(origin+"/api/phase-one/files/"+fileId,{headers:{Cookie:sessions.catalyst}});
    assert.equal(view.files.some(file=>file.id===fileId),false);
    assert.equal((await download()).status,404);
    await action("catalyst","confirmContribution",{id:proposal.id});
    assert.equal((await download()).status,200);
    await action("catalyst","respond",{id:proposal.id,fields:{"Your experience":"Research","Your role in this work":"Consultant"}});
    await action("catalyst","withdrawProposal",{id:proposal.id});
    assert.equal((await download()).status,404);
    await action("catalyst","feedback",{category:"The Catalyst Portal",comments:marker});
    staff=await call("/api/phase-one","staff");
    const feedback=staff.feedback.find(item=>item.user_id===catalystId);
    await action("staff","reply",{id:feedback.id,reply:"Received"});
    catalyst=await call("/api/phase-one","catalyst");
    assert.equal(catalyst.feedback[0].reply,"Received");
    assert.equal(catalyst.engagements.find(item=>item.id===shared.id).stage,"approved");
    assert.equal(catalyst.engagements.filter(item=>item.kind==="Grow the Circle").length,2);
    await action("staff","revoke",{id:catalystId});
    assert.equal((await call("/api/phase-one","catalyst")).user,null);
    console.log("Passed: sign-in, role scoping, profile checks, fees, homepage, final draft approval, repeat referrals, required case-study reference, expired sharing rejection, private proposal documents before/after confirmation and withdrawal, feedback, session revocation.");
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
