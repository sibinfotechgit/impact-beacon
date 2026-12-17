import { NextResponse } from "next/server";
import { audit, notify } from "@/lib/audit";
import { currentUser, hashPassword, randomToken, requireRole } from "@/lib/auth";
import { query, transaction } from "@/lib/db";

const list = (value) => Array.isArray(value) ? value.filter(Boolean) : String(value || "").split(",").map((x) => x.trim()).filter(Boolean);
const numberOrNull = (value) => value === "" || value == null ? null : Number(value);

async function catalystProfileId(client, userId) {
  const result = await client.query("SELECT id FROM catalyst_profiles WHERE user_id=$1", [userId]);
  if (!result.rows[0]) throw new Error("Catalyst profile not found.");
  return result.rows[0].id;
}

async function validTaxonomies(client, ids, allowedTypes) {
  const uniqueIds = [...new Set((ids || []).filter(Boolean))];
  if (!uniqueIds.length) return [];
  const result = await client.query(
    "SELECT id,type,name FROM taxonomies WHERE id = ANY($1::uuid[]) AND active=true AND type = ANY($2::text[])",
    [uniqueIds, allowedTypes]
  );
  if (result.rows.length !== uniqueIds.length) throw new Error("One or more selected master values are invalid or inactive.");
  return result.rows;
}

async function replaceCatalystTaxonomies(client, catalystId, taxonomyIds) {
  await client.query("DELETE FROM catalyst_taxonomies WHERE catalyst_id=$1", [catalystId]);
  for (const taxonomyId of taxonomyIds) {
    await client.query("INSERT INTO catalyst_taxonomies(catalyst_id,taxonomy_id) VALUES($1,$2)", [catalystId, taxonomyId]);
  }
}

async function replaceRfpTaxonomies(client, rfpId, taxonomyIds) {
  await client.query("DELETE FROM rfp_taxonomies WHERE rfp_id=$1", [rfpId]);
  for (const taxonomyId of taxonomyIds) {
    await client.query("INSERT INTO rfp_taxonomies(rfp_id,taxonomy_id) VALUES($1,$2)", [rfpId, taxonomyId]);
  }
}

const actions = {
  async inviteCatalyst(client, user, data) {
    requireRole(user, ["super_admin","admin"]);
    const token = randomToken();
    const result = await client.query(
      `INSERT INTO users(email,name,role,status) VALUES(lower($1),$2,'catalyst','invited')
       ON CONFLICT(email) DO UPDATE SET name=EXCLUDED.name WHERE users.role='catalyst' AND users.status IN ('invited','active') RETURNING id,email,name`, [data.email, data.name]
    );
    const catalyst = result.rows[0];
    if (!catalyst) throw new Error("This email cannot receive a Catalyst invitation.");
    await client.query("INSERT INTO catalyst_profiles(user_id,status) VALUES($1,'invited') ON CONFLICT(user_id) DO NOTHING", [catalyst.id]);
    await client.query("UPDATE invites SET revoked_at=now() WHERE user_id=$1 AND used_at IS NULL", [catalyst.id]);
    await client.query("INSERT INTO invites(user_id,token,expires_at) VALUES($1,$2,now()+interval '14 days')", [catalyst.id, token]);
    const link = `/invite/${token}`;
    await notify(client, { recipientId: catalyst.id, recipientEmail: catalyst.email, type: "invite", subject: "Complete your Impact Beacon profile", body: `Hello ${catalyst.name}, complete your profile at ${link}` });
    await audit(client, user.id, "catalyst.invited", "user", catalyst.id);
    return { inviteLink: link };
  },

  async saveProfile(client, user, data) {
    requireRole(user, ["catalyst"]);
    const fields = data.profile || {};
    const selected = await validTaxonomies(client, data.taxonomyIds, ["skill", "sector", "service_category"]);
    const skillNames = selected.filter((item) => item.type === "skill").map((item) => item.name);
    const sectorNames = selected.filter((item) => item.type === "sector").map((item) => item.name);
    const required = [fields.headline, fields.short_bio, fields.country, skillNames.length, fields.availability];
    const completeness = Math.round((required.filter(Boolean).length / required.length) * 100);
    const result = await client.query(
      `UPDATE catalyst_profiles SET headline=$2,short_bio=$3,country=$4,timezone=$5,languages=$6,skills=$7,sectors=$8,
       years_experience=$9,linkedin_url=$10,website_url=$11,engagement_type=$12,rate_min=$13,rate_max=$14,
       rate_currency=$15,rate_basis=$16,availability=$17,cv_url=$18,photo_url=$19,completeness=$20,
       status=CASE WHEN status='approved' THEN 'pending_review' ELSE status END,updated_at=now() WHERE user_id=$1 RETURNING *`,
      [user.id,fields.headline||"",fields.short_bio||"",fields.country||"",fields.timezone||"",list(fields.languages),skillNames,sectorNames,numberOrNull(fields.years_experience),fields.linkedin_url||"",fields.website_url||"",fields.engagement_type||"",numberOrNull(fields.rate_min),numberOrNull(fields.rate_max),fields.rate_currency||"INR",fields.rate_basis||"daily",fields.availability||"",fields.cv_url||"",fields.photo_url||"",completeness]
    );
    await replaceCatalystTaxonomies(client, user.id, selected.map((item) => item.id));
    await client.query("UPDATE users SET name=$2,updated_at=now() WHERE id=$1", [user.id, data.name || user.name]);
    await client.query("INSERT INTO profile_revisions(profile_id,snapshot,created_by) VALUES($1,$2,$3)", [result.rows[0].id, JSON.stringify(result.rows[0]), user.id]);
    await audit(client,user.id,"profile.updated","catalyst_profile",result.rows[0].id);
    return result.rows[0];
  },

  async submitProfile(client,user) {
    requireRole(user,["catalyst"]);
    const result=await client.query("UPDATE catalyst_profiles SET status='pending_review',updated_at=now() WHERE user_id=$1 RETURNING id",[user.id]);
    await audit(client,user.id,"profile.submitted","catalyst_profile",result.rows[0].id);
    return {ok:true};
  },

  async addProfileItem(client,user,data) {
    requireRole(user,["catalyst"]);
    const profileId=await catalystProfileId(client,user.id);
    let result;
    if(data.kind==="experience") result=await client.query("INSERT INTO experiences(profile_id,role_title,organisation,start_date,end_date,description) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",[profileId,data.role_title,data.organisation,data.start_date||null,data.end_date||null,data.description||""]);
    else if(data.kind==="portfolio") result=await client.query("INSERT INTO portfolio_items(profile_id,title,client_type,description,outcome,role_description,project_url,media_urls) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",[profileId,data.title,data.client_type||"",data.description||"",data.outcome||"",data.role_description||"",data.project_url||"",list(data.media_urls)]);
    else result=await client.query("INSERT INTO credentials(profile_id,credential_type,title,institution,year) VALUES($1,$2,$3,$4,$5) RETURNING *",[profileId,data.credential_type||"Certification",data.title,data.institution||"",numberOrNull(data.year)]);
    await audit(client,user.id,`${data.kind}.created`,data.kind,result.rows[0].id);
    return result.rows[0];
  },

  async reviewProfile(client,user,data) {
    requireRole(user,["super_admin","admin"]);
    const result=await client.query("UPDATE catalyst_profiles SET status=$2,admin_notes=$3,updated_at=now() WHERE user_id=$1 RETURNING id",[data.catalystId,data.status,data.admin_notes||""]);
    await client.query("UPDATE users SET status=CASE WHEN $2='inactive' THEN 'inactive' ELSE 'active' END WHERE id=$1",[data.catalystId,data.status]);
    await audit(client,user.id,`profile.${data.status}`,"catalyst_profile",result.rows[0].id);
    return {ok:true};
  },

  async createRfp(client,user,data) {
    requireRole(user,["super_admin","admin"]);
    const selected = await validTaxonomies(client, data.taxonomyIds, ["skill", "sector", "service_category"]);
    const skillNames = selected.filter((item) => item.type === "skill").map((item) => item.name);
    const result=await client.query(
      `INSERT INTO rfps(title,client_name,summary,scope,required_skills,attachment_urls,response_deadline,expected_start_date,budget_min,budget_max,budget_currency,visibility,status,created_by)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'draft',$13) RETURNING *`,
      [data.title,data.client_name,data.summary,data.scope,skillNames,list(data.attachment_urls),data.response_deadline,data.expected_start_date||null,numberOrNull(data.budget_min),numberOrNull(data.budget_max),data.budget_currency||"INR",data.visibility||"restricted",user.id]
    );
    await replaceRfpTaxonomies(client, result.rows[0].id, selected.map((item) => item.id));
    await audit(client,user.id,"rfp.created","rfp",result.rows[0].id);
    return result.rows[0];
  },

  async publishRfp(client,user,data) {
    requireRole(user,["super_admin","admin"]);
    const rfpResult=await client.query("UPDATE rfps SET status='open',published_at=now(),updated_at=now() WHERE id=$1 RETURNING *",[data.rfpId]);
    const rfp=rfpResult.rows[0];
    const ids=data.catalystIds?.length ? data.catalystIds : (await client.query("SELECT user_id FROM catalyst_profiles WHERE status='approved'")).rows.map((x)=>x.user_id);
    for(const id of ids){
      const recipient=await client.query("SELECT email,name FROM users WHERE id=$1 AND role='catalyst'",[id]);
      if(!recipient.rows[0]) continue;
      await client.query("INSERT INTO rfp_recipients(rfp_id,catalyst_id,email_sent_at) VALUES($1,$2,now()) ON CONFLICT DO NOTHING",[rfp.id,id]);
      await notify(client,{recipientId:id,recipientEmail:recipient.rows[0].email,type:"new_rfp",subject:`New opportunity: ${rfp.title}`,body:`Review and respond by ${new Date(rfp.response_deadline).toLocaleDateString()}.`,relatedType:"rfp",relatedId:rfp.id});
    }
    await audit(client,user.id,"rfp.published","rfp",rfp.id,{recipients:ids.length});
    return {recipients:ids.length};
  },

  async setRfpStatus(client,user,data) {
    requireRole(user,["super_admin","admin"]);
    await client.query("UPDATE rfps SET status=$2,updated_at=now() WHERE id=$1",[data.rfpId,data.status]);
    await audit(client,user.id,`rfp.${data.status}`,"rfp",data.rfpId);
    return {ok:true};
  },

  async respondRfp(client,user,data) {
    requireRole(user,["catalyst"]);
    const allowed=await client.query("SELECT 1 FROM rfp_recipients rr JOIN rfps r ON r.id=rr.rfp_id WHERE rr.rfp_id=$1 AND rr.catalyst_id=$2 AND r.status='open'",[data.rfpId,user.id]);
    if(!allowed.rowCount) throw new Error("This opportunity is not available for response.");
    const result=await client.query(
      `INSERT INTO rfp_responses(rfp_id,catalyst_id,interested,unavailable_reason,quote,currency,pricing_basis,availability,approach_note,fit_note,selected_portfolio_ids)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT(rfp_id,catalyst_id) DO UPDATE SET interested=EXCLUDED.interested,unavailable_reason=EXCLUDED.unavailable_reason,quote=EXCLUDED.quote,currency=EXCLUDED.currency,pricing_basis=EXCLUDED.pricing_basis,availability=EXCLUDED.availability,approach_note=EXCLUDED.approach_note,fit_note=EXCLUDED.fit_note,selected_portfolio_ids=EXCLUDED.selected_portfolio_ids,status='submitted',submitted_at=now(),updated_at=now() RETURNING *`,
      [data.rfpId,user.id,Boolean(data.interested),data.unavailable_reason||"",numberOrNull(data.quote),data.currency||"INR",data.pricing_basis||"fixed",data.availability||"",data.approach_note||"",data.fit_note||"",data.selected_portfolio_ids||[]]
    );
    const admins=await client.query("SELECT id,email FROM users WHERE role IN ('admin','super_admin') AND status='active'");
    for(const admin of admins.rows) await notify(client,{recipientId:admin.id,recipientEmail:admin.email,type:"response_received",subject:"New catalyst response",body:`${user.name} responded to an RFP.`,relatedType:"rfp",relatedId:data.rfpId});
    await audit(client,user.id,"rfp.responded","rfp_response",result.rows[0].id);
    return result.rows[0];
  },

  async withdrawResponse(client,user,data) {
    requireRole(user,["catalyst"]);
    await client.query("UPDATE rfp_responses SET status='withdrawn',updated_at=now() WHERE rfp_id=$1 AND catalyst_id=$2",[data.rfpId,user.id]);
    await audit(client,user.id,"response.withdrawn","rfp",data.rfpId);
    return {ok:true};
  },

  async reviewResponse(client,user,data) {
    requireRole(user,["super_admin","admin"]);
    await client.query("UPDATE rfp_responses SET status=$2,admin_notes=$3,updated_at=now() WHERE id=$1",[data.responseId,data.status,data.admin_notes||""]);
    await audit(client,user.id,`response.${data.status}`,"rfp_response",data.responseId);
    return {ok:true};
  },

  async requestConfirmation(client,user,data) {
    requireRole(user,["super_admin","admin"]);
    const result=await client.query(`UPDATE rfp_responses SET confirmation_status='requested',final_role=$2,final_dates=$3,updated_at=now() WHERE id=$1 RETURNING catalyst_id,rfp_id`,[data.responseId,data.final_role||"Project consultant",data.final_dates||""]);
    const recipient=await client.query("SELECT email FROM users WHERE id=$1",[result.rows[0].catalyst_id]);
    await notify(client,{recipientId:result.rows[0].catalyst_id,recipientEmail:recipient.rows[0].email,type:"confirmation",subject:"Please confirm your project participation",body:"Review the final role, dates and quote in the portal.",relatedType:"rfp",relatedId:result.rows[0].rfp_id});
    await audit(client,user.id,"confirmation.requested","rfp_response",data.responseId);
    return {ok:true};
  },

  async confirmResponse(client,user,data) {
    requireRole(user,["catalyst"]);
    await client.query("UPDATE rfp_responses SET confirmation_status=$3,updated_at=now() WHERE id=$1 AND catalyst_id=$2",[data.responseId,user.id,data.accept ? "confirmed":"declined"]);
    await audit(client,user.id,data.accept?"confirmation.accepted":"confirmation.declined","rfp_response",data.responseId);
    return {ok:true};
  },

  async addTaxonomy(client,user,data) {
    requireRole(user,["super_admin"]);
    const name=typeof data.name==="string"?data.name.trim():"";
    if(!["skill","sector","service_category"].includes(data.type)||!name||name.length>120) throw new Error("Choose a list and enter a name of up to 120 characters.");
    const result=await client.query("INSERT INTO taxonomies(type,name) VALUES($1,$2) ON CONFLICT(type,name) DO UPDATE SET active=true RETURNING *",[data.type,name]);
    await audit(client,user.id,"taxonomy.saved","taxonomy",result.rows[0].id);
    return result.rows[0];
  },

  async updateTaxonomy(client,user,data) {
    requireRole(user,["super_admin"]);
    const name=typeof data.name==="string"?data.name.trim():"";
    if(!name||name.length>120||typeof data.active!=="boolean") throw new Error("Enter a name of up to 120 characters and a valid visibility setting.");
    let result;
    try {
      result=await client.query("UPDATE taxonomies SET name=$2,active=$3 WHERE id=$1 RETURNING *",[data.id,name,data.active]);
    } catch(error) {
      if(error.code==="23505") throw new Error("This name is already used in the same list.");
      throw error;
    }
    if(!result.rows[0]) throw new Error("Master value not found.");
    await audit(client,user.id,"taxonomy.updated","taxonomy",data.id,{active:Boolean(data.active)});
    return result.rows[0];
  },

  async deleteTaxonomy(client,user,data) {
    requireRole(user,["super_admin"]);
    const master=(await client.query("SELECT id,name,type FROM taxonomies WHERE id=$1 FOR UPDATE",[data.id])).rows[0];
    if(!master) throw new Error("Master value not found.");
    const usage=await client.query(`SELECT
      EXISTS(SELECT 1 FROM catalyst_taxonomies WHERE taxonomy_id=$1) OR
      EXISTS(SELECT 1 FROM rfp_taxonomies WHERE taxonomy_id=$1) OR
      EXISTS(SELECT 1 FROM portal_profiles WHERE strpos(sections::text,$1::uuid::text)>0) OR
      EXISTS(SELECT 1 FROM portal_interests WHERE strpos(fields::text,$1::uuid::text)>0) OR
      EXISTS(SELECT 1 FROM portal_engagements WHERE strpos(response::text,$1::uuid::text)>0) OR
      EXISTS(SELECT 1 FROM profile_revisions WHERE strpos(snapshot::text,$1::uuid::text)>0) OR
      EXISTS(SELECT 1 FROM catalyst_profiles WHERE ($2='skill' AND $3=ANY(skills)) OR ($2='sector' AND $3=ANY(sectors))) OR
      EXISTS(SELECT 1 FROM rfps WHERE $2='skill' AND $3=ANY(required_skills)) AS used`,[master.id,master.type,master.name]);
    if(usage.rows[0].used) throw Object.assign(new Error("This master value is in use. Hide it to keep existing records intact."),{status:409});
    await client.query("DELETE FROM taxonomies WHERE id=$1",[master.id]);
    await audit(client,user.id,"taxonomy.deleted","taxonomy",master.id,{name:master.name,type:master.type});
    return {ok:true};
  },

  async importCatalysts(client,user,data) {
    requireRole(user,["super_admin","admin"]);
    const rows=String(data.csv||"").split(/\r?\n/).map((line)=>line.trim()).filter(Boolean);
    if(rows.length>151) throw new Error("Import is limited to 150 catalysts at a time.");
    let created=0;
    for(const [index,row] of rows.entries()){
      const [name,email]=row.split(",").map((value)=>value?.trim());
      if(index===0&&String(email).toLowerCase()==="email") continue;
      if(!name||!email||!email.includes("@")) throw new Error(`Invalid CSV row ${index+1}. Use: name,email`);
      const token=randomToken();
      const catalyst=(await client.query(`INSERT INTO users(email,name,role,status) VALUES(lower($1),$2,'catalyst','invited') ON CONFLICT(email) DO UPDATE SET name=EXCLUDED.name WHERE users.role='catalyst' AND users.status IN ('invited','active') RETURNING id,email,name`,[email,name])).rows[0];
      if (!catalyst) throw new Error(`Row ${index+1} cannot receive a Catalyst invitation.`);
      await client.query("INSERT INTO catalyst_profiles(user_id,status) VALUES($1,'invited') ON CONFLICT(user_id) DO NOTHING",[catalyst.id]);
      await client.query("UPDATE invites SET revoked_at=now() WHERE user_id=$1 AND used_at IS NULL",[catalyst.id]);
      await client.query("INSERT INTO invites(user_id,token,expires_at) VALUES($1,$2,now()+interval '14 days')",[catalyst.id,token]);
      await notify(client,{recipientId:catalyst.id,recipientEmail:catalyst.email,type:"invite",subject:"Complete your Impact Beacon profile",body:`Hello ${name}, complete your profile at /invite/${token}`});
      created+=1;
    }
    await audit(client,user.id,"catalysts.imported","user",null,{count:created});
    return {created};
  },

  async duplicateRfp(client,user,data) {
    requireRole(user,["super_admin","admin"]);
    const result=await client.query(`INSERT INTO rfps(title,client_name,summary,scope,required_skills,attachment_urls,response_deadline,expected_start_date,budget_min,budget_max,budget_currency,visibility,status,created_by)
      SELECT title||' (Copy)',client_name,summary,scope,required_skills,attachment_urls,now()+interval '14 days',expected_start_date,budget_min,budget_max,budget_currency,visibility,'draft',$2 FROM rfps WHERE id=$1 RETURNING *`,[data.rfpId,user.id]);
    if(!result.rows[0]) throw new Error("RFP not found.");
    await client.query("INSERT INTO rfp_taxonomies(rfp_id,taxonomy_id) SELECT $2,taxonomy_id FROM rfp_taxonomies WHERE rfp_id=$1",[data.rfpId,result.rows[0].id]);
    await audit(client,user.id,"rfp.duplicated","rfp",result.rows[0].id,{source:data.rfpId});
    return result.rows[0];
  },

  async remindNonResponders(client,user,data) {
    requireRole(user,["super_admin","admin"]);
    const recipients=await client.query(`SELECT rr.catalyst_id,u.email,u.name,r.title,r.response_deadline FROM rfp_recipients rr JOIN users u ON u.id=rr.catalyst_id JOIN rfps r ON r.id=rr.rfp_id LEFT JOIN rfp_responses x ON x.rfp_id=rr.rfp_id AND x.catalyst_id=rr.catalyst_id WHERE rr.rfp_id=$1 AND x.id IS NULL`,[data.rfpId]);
    for(const item of recipients.rows){await client.query("UPDATE rfp_recipients SET reminded_at=now() WHERE rfp_id=$1 AND catalyst_id=$2",[data.rfpId,item.catalyst_id]);await notify(client,{recipientId:item.catalyst_id,recipientEmail:item.email,type:"rfp_reminder",subject:`Reminder: ${item.title}`,body:`Please respond by ${new Date(item.response_deadline).toLocaleDateString()}.`,relatedType:"rfp",relatedId:data.rfpId})}
    await audit(client,user.id,"rfp.reminders_sent","rfp",data.rfpId,{count:recipients.rowCount});
    return {count:recipients.rowCount};
  },

  async createAdmin(client,user,data) {
    requireRole(user,["super_admin"]);
    const password=String(data.password||"");
    if(password.length<8) throw new Error("Admin password must contain at least 8 characters.");
    const result=await client.query("INSERT INTO users(email,name,password_hash,role,status) VALUES(lower($1),$2,$3,'admin','active') RETURNING id,email,name,role",[data.email,data.name,hashPassword(password)]);
    await audit(client,user.id,"admin.created","user",result.rows[0].id);
    return result.rows[0];
  },

  async saveTemplate(client,user,data) {
    requireRole(user,["super_admin"]);
    const result=await client.query("UPDATE email_templates SET subject=$2,body=$3,updated_at=now() WHERE id=$1 RETURNING *",[data.id,data.subject,data.body]);
    await audit(client,user.id,"email_template.updated","email_template",data.id);
    return result.rows[0];
  },

  async sendMessage(client,user,data) {
    const access=user.role==='catalyst' ? await client.query("SELECT 1 FROM rfp_recipients WHERE rfp_id=$1 AND catalyst_id=$2",[data.rfpId,user.id]) : {rowCount:1};
    if(!access.rowCount) throw new Error("You cannot access this RFP thread.");
    const result=await client.query("INSERT INTO rfp_messages(rfp_id,sender_id,body) VALUES($1,$2,$3) RETURNING *",[data.rfpId,user.id,data.body]);
    await audit(client,user.id,"rfp.message_sent","rfp",data.rfpId);
    return result.rows[0];
  }
};

export async function POST(request) {
  try {
    if (!request.headers.get("content-type")?.startsWith("application/json")) return NextResponse.json({error:"Invalid request."},{status:415});
    const user=await currentUser();
    if(!user) return NextResponse.json({error:"Please sign in."},{status:401});
    const {action,data={}}=await request.json();
    if (process.env.ENABLE_LEGACY_RFP !== "true" && !["inviteCatalyst","importCatalysts","addTaxonomy","updateTaxonomy","deleteTaxonomy","createAdmin","saveTemplate"].includes(action)) return NextResponse.json({error:"This action is disabled for Phase 1."},{status:404});
    if(!actions[action]) return NextResponse.json({error:"Unknown action."},{status:400});
    const result=await transaction((client)=>actions[action](client,user,data));
    return NextResponse.json({ok:true,result});
  } catch(error) {
    return NextResponse.json({error:error.message||"The request could not be completed."},{status:error.status||400});
  }
}
