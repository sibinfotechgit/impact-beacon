import { currentUser, hashPassword } from "@/lib/auth";
import { randomBytes } from "node:crypto";
import { notify, audit } from "@/lib/audit";
import { query, transaction } from "@/lib/db";
import { sections, repeatable, contributions, stages, feedbackCategories, cleanFields, missingProfile, feeBasis } from "@/lib/phase-one";

const own = (object,key) => Object.hasOwn(object,key);
const invalid = (message) => Object.assign(new Error(message),{status:400});
const text = (value) => typeof value === "string" ? value.trim().slice(0,12000) : "";
const json = (value) => JSON.stringify(value);
const rows = async (sql,params) => (await query(sql,params)).rows;
const publicUpdates = "SELECT u.* FROM portal_updates u JOIN portal_categories c ON c.id=u.category_id WHERE c.visible AND u.published AND u.publish_at<=now() AND (u.expires_at IS NULL OR u.expires_at>now())";
const masterType = name => /(^| )sector(s)?$|^industry$/i.test(name) ? "sector" : /expertise|functional areas/i.test(name) ? "skill" : name==="Project category" ? "service_category" : "";

async function validateSelections(client,value,previous) {
  const entries = [value].flat();
  const old = [previous||{}].flat();
  const masters = (await client.query("SELECT id,type,active FROM taxonomies")).rows;
  for (const [index,entry] of entries.entries()) {
    for (const [name,value] of Object.entries(entry)) {
      const type = masterType(name);
      if (!type || !value) continue;
      for (const id of value.split(",")) {
        if (!masters.some(item=>item.id===id&&item.type===type&&(item.active||old[index]?.[name]?.split(",").includes(id)))) throw invalid("Select a valid value from the master list.");
      }
    }
  }
}

export async function GET() {
  try {
    const user = await currentUser();
    if (!user) return Response.json({user:null});
    const admin = user.role !== "catalyst";
    const [categories,updates,profiles,interests,engagements,feedback,masters] = await Promise.all([
      rows("SELECT * FROM portal_categories"+(admin?"":" WHERE visible")+" ORDER BY position,label"),
      rows((admin?"SELECT * FROM portal_updates":publicUpdates)+" ORDER BY publish_at DESC"),
      admin ? rows(`SELECT u.id,u.name,u.email,u.status AS account_status,c.catalyst_number,c.linkedin_url,
        p.sections,p.status,p.review_comment,p.fees
        FROM users u LEFT JOIN portal_profiles p ON p.user_id=u.id LEFT JOIN catalyst_profiles c ON c.user_id=u.id WHERE u.role='catalyst' ORDER BY u.name`) :
        rows("SELECT sections,fees,status,review_comment,confirmed_at FROM portal_profiles WHERE user_id=$1",[user.id]),
      rows("SELECT * FROM portal_interests "+(admin?"":"WHERE user_id=$1"),admin?[]:[user.id]),
      rows("SELECT * FROM portal_engagements "+(admin?"":"WHERE user_id=$1")+" ORDER BY updated_at DESC",admin?[]:[user.id]),
      rows("SELECT * FROM portal_feedback "+(admin?"":"WHERE user_id=$1")+" ORDER BY created_at DESC",admin?[]:[user.id]),
      rows("SELECT id,name,type,active FROM taxonomies ORDER BY name")
    ]);
    return Response.json({user,categories,updates,profiles,interests,engagements,feedback,masters},{headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return Response.json({error:"Phase 1 is unavailable. Check the database migration."},{status:503});
  }
}

async function catalystAction(client,user,action,data) {
  if (action === "profile" || action === "fees" || action === "submit") {
    await client.query("INSERT INTO portal_profiles(user_id) VALUES($1) ON CONFLICT DO NOTHING",[user.id]);
    const profile = (await client.query("SELECT * FROM portal_profiles WHERE user_id=$1 FOR UPDATE",[user.id])).rows[0];
    if (action === "submit") {
      const pending = missingProfile(profile.sections,profile.fees);
      if (pending.length || data.accurate !== true || data.storage !== true) throw invalid("Complete all mandatory fields and confirm both consent statements.");
      await client.query("UPDATE portal_profiles SET status='submitted',confirmed_at=now(),sections=sections || $2::jsonb,updated_at=now() WHERE user_id=$1",[user.id,json({consent:{accurate:true,storage:true,alerts:data.alerts===true}})]);
      return;
    }
    if (action === "profile") {
      if (!own(sections,data.section)) throw invalid("Invalid section.");
      const fields = sections[data.section];
      const value = repeatable.includes(data.section)
        ? (Array.isArray(data.value) ? data.value.slice(0,100).map(item=>cleanFields(item,fields)) : [])
        : cleanFields(data.value,fields);
      await validateSelections(client,value,profile.sections[data.section]);
      await client.query("UPDATE portal_profiles SET sections=jsonb_set(sections,ARRAY[$2::text],$3::jsonb),status=CASE WHEN status='approved' THEN 'submitted' ELSE status END,updated_at=now() WHERE user_id=$1",[user.id,data.section,json(value)]);
      return;
    }
    const fees = {hours:text(data.hours),basis:feeBasis.filter(basis=>Array.isArray(data.basis)&&data.basis.includes(basis)),currency:text(data.currency),flexibility:text(data.flexibility),proBono:text(data.proBono),notes:text(data.notes).slice(0,600)};
    for (const basis of ["Hourly","Daily"]) fees[basis] = [text(data[basis]?.[0]),text(data[basis]?.[1])];
    await client.query("UPDATE portal_profiles SET fees=$2,updated_at=now() WHERE user_id=$1",[user.id,json(fees)]);
    return;
  }
  if (action === "interest" || action === "withdraw") {
    if (!own(contributions,data.kind)) throw invalid("Invalid contribution type.");
    if (action === "withdraw") {
      await client.query("UPDATE portal_interests SET active=false,updated_at=now() WHERE user_id=$1 AND kind=$2",[user.id,data.kind]);
      return;
    }
    const fields = required(data.fields,contributions[data.kind].interest);
    await validateSelections(client,fields);
    await client.query("INSERT INTO portal_interests(user_id,kind,fields) VALUES($1,$2,$3) ON CONFLICT(user_id,kind) DO UPDATE SET fields=EXCLUDED.fields,active=true,updated_at=now()",[user.id,data.kind,json(fields)]);
    return;
  }
  if (action === "respond") {
    const entry = (await client.query("SELECT e.* FROM portal_engagements e JOIN portal_interests i ON i.user_id=e.user_id AND i.kind=e.kind AND i.active WHERE e.id=$1 AND e.user_id=$2 FOR UPDATE OF e",[data.id,user.id])).rows[0];
    if (!entry || !["shared","changes requested"].includes(entry.stage)) throw invalid("This opportunity is unavailable for response.");
    const response = data.decline ? {} : required(data.fields,contributions[entry.kind].response);
    await validateSelections(client,response,entry.response);
    const stage = data.decline ? "declined" : stages[entry.kind][0];
    await client.query("UPDATE portal_engagements SET stage=$2,response=$3,updated_at=now() WHERE id=$1",[entry.id,stage,json(response)]);
    return;
  }
  if (action === "feedback") {
    if (!feedbackCategories.includes(data.category) || !text(data.comments)) throw invalid("Choose a category and enter your comments.");
    if (data.category==="Testimonial" && !["Name, role and photo","Name only","Do not publish"].includes(data.permission)) throw invalid("Select a publication permission.");
    const fields = {comments:text(data.comments).slice(0,1500),permission:text(data.permission),rating:["1","2","3","4","5"].includes(data.rating)?data.rating:"",contact:text(data.contact)};
    await client.query("INSERT INTO portal_feedback(user_id,category,fields) VALUES($1,$2,$3)",[user.id,data.category,json(fields)]);
    return;
  }
  throw invalid("Unknown action.");
}

function required(input, fields) {
  const values = cleanFields(input,fields);
  if (fields.some(field=>field.endsWith("*")&&!values[field.slice(0,-1)])) throw invalid("Complete all mandatory fields.");
  return values;
}

async function adminAction(client,user,action,data) {
  if (action==="temporary") {
    const password=randomBytes(15).toString("base64url");
    const result=await client.query("UPDATE users SET password_hash=$2,temporary_until=now()+interval '7 days',status='active' WHERE id=$1 AND role='catalyst' AND status IN ('active','invited') RETURNING email",[data.id,hashPassword(password)]);
    if (!result.rowCount) throw invalid("Catalyst is unavailable.");
    return {email:result.rows[0].email,password};
  }
  if (action === "review" || action === "revoke") {
    const catalyst = (await client.query("SELECT id,email FROM users WHERE id=$1 AND role='catalyst'",[data.id])).rows[0];
    if (!catalyst) throw invalid("Catalyst not found.");
    if (action === "revoke") {
      await client.query("UPDATE users SET session_version=session_version+1 WHERE id=$1",[data.id]);
      return;
    }
    if (!["approved","changes requested"].includes(data.status)) throw invalid("Invalid review decision.");
    const result = await client.query("UPDATE portal_profiles SET status=$2,review_comment=$3 WHERE user_id=$1 AND status='submitted' RETURNING user_id",[data.id,data.status,text(data.comment)]);
    if (!result.rowCount) throw invalid("The profile has not been submitted.");
    await notify(client,{recipientId:catalyst.id,recipientEmail:catalyst.email,type:"profile_decision",subject:"Your Impact Beacon profile review",body:`Profile status: ${data.status}. ${text(data.comment)}`});
    return;
  }
  if (action === "category") {
    const label = text(data.label);
    if (!label) throw invalid("Enter a category label.");
    if (data.id) await client.query("UPDATE portal_categories SET label=$2,visible=$3,position=$4 WHERE id=$1",[data.id,label,data.visible!==false,Number(data.position)||0]);
    else await client.query("INSERT INTO portal_categories(label) VALUES($1)",[label]);
    return;
  }
  if (action === "update") {
    if (!text(data.title) || !text(data.summary) || !data.category_id) throw invalid("Enter a title, summary and category.");
    const link = text(data.link);
    if (link && !/^https?:\/\//i.test(link)) throw invalid("Enter an HTTP or HTTPS link.");
    const values = [data.category_id,text(data.title),text(data.summary),text(data.body),link,data.published===true,data.publish_at||null,data.expires_at||null,data.pinned===true];
    if (data.pinned) await client.query("UPDATE portal_updates SET pinned=false WHERE pinned");
    if (data.id) await client.query("UPDATE portal_updates SET category_id=$1,title=$2,summary=$3,body=$4,link=$5,published=$6,publish_at=coalesce($7,now()),expires_at=$8,pinned=$9 WHERE id=$10",[...values,data.id]);
    else await client.query("INSERT INTO portal_updates(category_id,title,summary,body,link,published,publish_at,expires_at,pinned) VALUES($1,$2,$3,$4,$5,$6,coalesce($7,now()),$8,$9)",values);
    return;
  }
  if (action === "share") {
    if (!own(contributions,data.kind)||!text(data.title)||!text(data.brief)) throw invalid("Choose a contribution type and enter a title and brief.");
    const result = await client.query(`INSERT INTO portal_engagements(user_id,kind,title,brief)
      SELECT i.user_id,i.kind,$3,$4 FROM portal_interests i JOIN users u ON u.id=i.user_id
      WHERE i.kind=$1 AND i.user_id=ANY($2::uuid[]) AND i.active AND u.status='active' RETURNING id,user_id`,[data.kind,Array.isArray(data.ids)?data.ids.slice(0,150):[],text(data.title),text(data.brief)]);
    if (!result.rowCount) throw invalid("Select Catalysts with an active expression of interest.");
    for (const entry of result.rows) {
      const recipient=(await client.query("SELECT email FROM users WHERE id=$1",[entry.user_id])).rows[0];
      await notify(client,{recipientId:entry.user_id,recipientEmail:recipient.email,type:"contribution_shared",subject:data.title,body:"A new contribution opportunity is available in the Catalyst Portal.",relatedType:"engagement",relatedId:entry.id});
    }
    return;
  }
  if (action === "stage") {
    const entry = (await client.query("SELECT kind,stage FROM portal_engagements WHERE id=$1 FOR UPDATE",[data.id])).rows[0];
    if (!entry || !stages[entry.kind]?.includes(data.stage) || ["shared","declined"].includes(entry.stage)) throw invalid("This stage is unavailable.");
    await client.query("UPDATE portal_engagements SET stage=$2,comment=$3,updated_at=now() WHERE id=$1",[data.id,data.stage,text(data.comment)]);
    return;
  }
  if (action === "reply") {
    if (!text(data.reply)) throw invalid("Enter a reply.");
    const result=await client.query("UPDATE portal_feedback f SET reply=$2 FROM users u WHERE f.id=$1 AND u.id=f.user_id RETURNING f.user_id,u.email",[data.id,text(data.reply)]);
    if (!result.rowCount) throw invalid("Feedback not found.");
    await notify(client,{recipientId:result.rows[0].user_id,recipientEmail:result.rows[0].email,type:"feedback_reply",subject:"Impact Beacon replied to your feedback",body:"Open the portal to read the reply."});
    return;
  }
  if (action === "publishTestimonial") {
    const result = await client.query("SELECT f.fields,u.name FROM portal_feedback f JOIN users u ON u.id=f.user_id WHERE f.id=$1 AND f.category='Testimonial' FOR UPDATE OF f",[data.id]);
    const entry = result.rows[0];
    if (!entry || !["Name only","Name, role and photo"].includes(entry.fields.permission)) throw invalid("Publication permission is required.");
    const title = `Testimonial from ${entry.name}`;
    const exists = await client.query("SELECT 1 FROM portal_feedback WHERE id=$1 AND fields->>'published'='true'",[data.id]);
    if (exists.rowCount) throw invalid("This testimonial has already been published.");
    await client.query("INSERT INTO portal_updates(category_id,title,summary,body,published) SELECT id,$1,$2,$3,true FROM portal_categories WHERE label='Testimonials'",[title,entry.fields.comments.slice(0,300),entry.fields.comments]);
    await client.query("UPDATE portal_feedback SET fields=fields || '{\"published\":true}'::jsonb WHERE id=$1",[data.id]);
    return;
  }
  throw invalid("Unknown action.");
}

export async function POST(request) {
  try {
    if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({error:"Invalid request."},{status:415});
    const user = await currentUser();
    if (!user) return Response.json({error:"Please sign in."},{status:401});
    const {action,data={}} = await request.json();
    const result=await transaction(async client => {
      const result=await (user.role==="catalyst" ? catalystAction(client,user,action,data) : adminAction(client,user,action,data));
      if (!["profile","fees"].includes(action)) await audit(client,user.id,`phase_one.${action}`,"phase_one");
      return result;
    });
    return Response.json({ok:true,result},{headers:{"Cache-Control":"no-store"}});
  } catch (error) {
    return Response.json({error:error.status===400?error.message:"Could not save the change."},{status:error.status||500});
  }
}
