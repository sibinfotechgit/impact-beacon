import { currentUser, hashPassword } from "@/lib/auth";
import { randomBytes } from "node:crypto";
import { notify, audit } from "@/lib/audit";
import { query, transaction } from "@/lib/db";
import { sections, repeatable, contributions, stages, feedbackCategories, cleanFields, missingProfile, masterType, isMasterMultiSelect, visibleMasterSelections, feeBasis, selfService, referralTypes, topicFields } from "@/lib/phase-one";
import { contributionUploads } from "@/lib/contribution-files";
import { attachmentIds, maxProjectImages } from "@/lib/portal-attachments";
import { documentText } from "@/lib/document-text";
import { fileBytes, fileReady, uuid } from "@/lib/private-file-storage";

const own = (object,key) => Object.hasOwn(object,key);
const invalid = (message) => Object.assign(new Error(message),{status:400});
const text = (value) => typeof value === "string" ? value.trim().slice(0,12000) : "";
const json = (value) => JSON.stringify(value);
const rows = async (sql,params) => (await query(sql,params)).rows;
const publicUpdates = "SELECT u.* FROM portal_updates u JOIN portal_categories c ON c.id=u.category_id WHERE c.visible AND u.published AND u.publish_at<=now() AND (u.expires_at IS NULL OR u.expires_at>now())";
const normalizeKind = kind => kind==="Introductions" ? "Grow the Circle" : kind;

async function saveFiles(client,userId,entryId,files,allowed,required=[]) {
  for (const [purpose,items] of Object.entries(files)) {
    if (!allowed.includes(purpose)) throw invalid("Unexpected attachment.");
    for (const file of items) {
      await client.query(`INSERT INTO portal_contribution_files(owner_id,engagement_id,purpose,name,attachment_id)
        VALUES($1,$2,$3,$4,$5)`,[userId,entryId,purpose,file.name,file.id]);
    }
  }
  if (required.length) {
    const existing=(await client.query("SELECT purpose FROM portal_contribution_files WHERE engagement_id=$1",[entryId])).rows;
    if (required.some(purpose=>!existing.some(item=>item.purpose===purpose))) throw invalid("Add all mandatory attachments.");
  }
}

async function contributionFiles(client,user,requested={}) {
  if (!requested || typeof requested!=="object" || Array.isArray(requested)) throw invalid("Invalid attachments.");
  const entries = Object.entries(requested);
  for (const [purpose,ids] of entries) {
    if (!own(contributionUploads,purpose) || !Array.isArray(ids) || ids.length>contributionUploads[purpose].count ||
        !ids.every(id=>typeof id==="string"&&uuid.test(id)) || new Set(ids).size!==ids.length)
      throw invalid("Invalid attachments.");
  }
  if (!entries.length) return {};
  const {rows:uploaded} = await client.query(`SELECT id,name,expected_bytes,purpose FROM portal_attachments
    WHERE id=ANY($1::uuid[]) AND owner_id=$2 AND blob_path IS NOT NULL AND uploaded_at IS NOT NULL`,
    [entries.flatMap(([,ids])=>ids),user.id]);
  if (uploaded.reduce((total,file)=>total+file.expected_bytes,0)>105*1024**2) throw invalid("Attachments are too large.");
  return Object.fromEntries(entries.map(([purpose,ids])=>[purpose,ids.map(id=>{
    const file = uploaded.find(item=>item.id===id&&item.purpose===purpose);
    if (!file) throw invalid("Choose files uploaded to your account.");
    return file;
  })]));
}

function workdayDeadline(now) {
  const result=new Date(now);
  for(let days=0;days<10;){
    result.setUTCDate(result.getUTCDate()+1);
    if (![0,6].includes(result.getUTCDay())) days++;
  }
  return result.toISOString();
}

async function notifyStaff(client,user,subject,body) {
  const staff=(await client.query("SELECT id,email FROM users WHERE status='active' AND role IN ('admin','super_admin') AND email NOT LIKE '%.local'")).rows;
  for(const person of staff) await notify(client,{recipientId:person.id,recipientEmail:person.email,type:"contribution_event",subject,body});
}

function secureUrl(value) {
  try { return new URL(value).protocol==="https:"; } catch { return false; }
}

async function requireAttachment(client,user,value,purpose,limit=1) {
  const ids = attachmentIds(value);
  if (!ids.length) return;
  if (ids.length>limit) throw invalid(`Choose up to ${limit} attachments.`);
  const result = await client.query(`SELECT id FROM portal_attachments WHERE id::text=ANY($1::text[]) AND owner_id=$2
    AND purpose=$3 AND ${fileReady}`,[ids,user.id,purpose]);
  if (result.rows.length!==ids.length) throw invalid("Choose files uploaded to your account.");
}

async function publishableDraft(value,attachment) {
  let content = typeof value==="string" ? value.trim() : "";
  if (!content && attachment) {
    try { content = await documentText(attachment.name,attachment.contents); }
    catch { throw invalid("The draft could not be read. Paste the article text or use a readable PDF or DOCX."); }
  }
  if (!content) throw invalid("Add article text or upload a searchable PDF or DOCX.");
  if (content.length>60000) throw invalid("The article must be 60,000 characters or fewer.");
  return content;
}

async function savedDraft(client,entry) {
  const existing = entry.workflow.draftText;
  if (typeof existing==="string" && existing.trim()) return publishableDraft(existing);
  const {rows:[file]} = await client.query(`SELECT f.name,f.contents,a.blob_path FROM portal_contribution_files f
    LEFT JOIN portal_attachments a ON a.id=f.attachment_id WHERE f.engagement_id=$1 AND f.purpose='draft' LIMIT 1`,[entry.id]);
  const contents = await fileBytes(file);
  return publishableDraft(existing,contents?{name:file.name,contents}:null);
}

async function validateSelections(client,value,previous) {
  const entries = [value].flat();
  const old = [previous||{}].flat();
  const selectedIds=[...new Set(entries.flatMap(entry=>Object.entries(entry).flatMap(([name,value])=>masterType(name)&&value?value.split(","):[])))];
  if(!selectedIds.length)return;
  const masters = (await client.query("SELECT id,type,active FROM taxonomies WHERE id::text=ANY($1::text[]) ORDER BY id FOR SHARE",[selectedIds])).rows;
  for (const [index,entry] of entries.entries()) {
    for (const [name,value] of Object.entries(entry)) {
      const type = masterType(name);
      if (!type || !value) continue;
      for (const id of value.split(",")) {
        if (!masters.some(item=>item.id===id&&item.type===type&&(item.active||isMasterMultiSelect(name)||old[index]?.[name]?.split(",").includes(id)))) throw invalid("Select a valid value from the master list.");
      }
      entry[name] = visibleMasterSelections(name,value,masters);
    }
  }
}

export async function GET() {
  try {
    const user = await currentUser();
    if (!user) return Response.json({user:null});
    const admin = user.role !== "catalyst";
    const [categories,updates,profiles,interests,engagements,feedback,masters,guidance,files] = await Promise.all([
      rows("SELECT * FROM portal_categories"+(admin?"":" WHERE visible")+" ORDER BY position,label"),
      rows((admin?"SELECT * FROM portal_updates":publicUpdates)+" ORDER BY publish_at DESC"),
      admin ? rows(`SELECT u.id,u.name,u.email,u.status AS account_status,c.catalyst_number,c.linkedin_url,
        p.sections,p.status,p.review_comment,p.fees
        FROM users u LEFT JOIN portal_profiles p ON p.user_id=u.id LEFT JOIN catalyst_profiles c ON c.user_id=u.id WHERE u.role='catalyst' ORDER BY u.name`) :
        rows("SELECT sections,fees,status,review_comment,confirmed_at FROM portal_profiles WHERE user_id=$1",[user.id]),
      rows("SELECT * FROM portal_interests "+(admin?"":"WHERE user_id=$1")+" ORDER BY updated_at DESC",admin?[]:[user.id]),
      rows("SELECT * FROM portal_engagements "+(admin?"":"WHERE user_id=$1")+" ORDER BY updated_at DESC",admin?[]:[user.id]),
      rows("SELECT * FROM portal_feedback "+(admin?"":"WHERE user_id=$1")+" ORDER BY created_at DESC",admin?[]:[user.id]),
      rows("SELECT id,name,type,active FROM taxonomies ORDER BY name"),
      rows("SELECT * FROM portal_guidance"),
      rows(`SELECT f.id,f.engagement_id,f.name,f.purpose FROM portal_contribution_files f
        JOIN portal_engagements e ON e.id=f.engagement_id ${admin?"":"WHERE e.user_id=$1 AND (f.purpose<>'documents' OR (e.workflow ? 'confirmedAt' AND e.stage NOT IN ('withdrawn','declined')))"}`,admin?[]:[user.id])
    ]);
    const seenInterests=new Set();
    const visibleInterests=interests.filter(item=>{
      item.kind=normalizeKind(item.kind);
      const key=item.user_id+":"+item.kind;
      if(seenInterests.has(key)) return false;
      seenInterests.add(key);
      return true;
    });
    for(const item of engagements) {
      item.kind=normalizeKind(item.kind);
      if(item.stage==="shared"&&item.workflow.expiresAt&&Date.parse(item.workflow.expiresAt)<=Date.now()) item.stage="expired";
      if(!admin&&!item.workflow.confirmedAt) delete item.workflow.schedulingLink;
    }
    return Response.json({user,categories,updates,profiles,interests:visibleInterests,engagements,feedback,masters,guidance,files},{headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return Response.json({error:"Phase 1 is unavailable. Check the database migration."},{status:503});
  }
}

async function catalystAction(client,user,action,data,files) {
  if (action === "profile" || action === "fees" || action === "submit") {
    await client.query("INSERT INTO portal_profiles(user_id) VALUES($1) ON CONFLICT DO NOTHING",[user.id]);
    const profile = (await client.query("SELECT * FROM portal_profiles WHERE user_id=$1 FOR UPDATE",[user.id])).rows[0];
    if (action === "submit") {
      const masters = (await client.query("SELECT id,type,active FROM taxonomies WHERE active ORDER BY id FOR SHARE")).rows;
      const pending = missingProfile(profile.sections,profile.fees,masters);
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
      for (const [index,entry] of [value].flat().entries()) {
        await requireAttachment(client,user,entry.Certificate,"certificate");
        await requireAttachment(client,user,entry["Profile photo"],"profile-photo");
        await requireAttachment(client,user,entry["Project image"],"project-image",maxProjectImages);
        if (entry["Video link"] && !secureUrl(entry["Video link"])) throw invalid("Enter an HTTPS video link.");
        if(data.section==="Projects") {
          entry["Project currency"] ||= "USD";
          if(entry["Project reference"] && entry["Project reference"]!==profile.sections.Projects?.[index]?.["Project reference"] &&
             !(profile.sections.References||[]).some(reference=>reference.Email===entry["Project reference"]))
            throw invalid("Select an existing professional reference.");
        }
      }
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
      await client.query("UPDATE portal_interests SET active=false,updated_at=now() WHERE user_id=$1 AND (kind=$2 OR ($2='Grow the Circle' AND kind='Introductions'))",[user.id,data.kind]);
      await notifyStaff(client,user,"Catalyst interest withdrawn",`${user.name} withdrew interest in ${data.kind}.`);
      return;
    }
    const fields = await required(client,data.fields,contributions[data.kind].interest);
    if(data.kind==="Grow the Circle"&&!fields["Introductions you can make"].split("|").every(value=>referralTypes.includes(value))) throw invalid("Choose a valid referral type.");
    await client.query("INSERT INTO portal_interests(user_id,kind,fields) VALUES($1,$2,$3) ON CONFLICT(user_id,kind) DO UPDATE SET fields=EXCLUDED.fields,active=true,updated_at=now()",[user.id,data.kind,json(fields)]);
    await notifyStaff(client,user,"Catalyst expression of interest",`${user.name} updated interest in ${data.kind}.`);
    return;
  }
  if (action==="selfSubmit") {
    const kind=data.kind;
    if(!selfService.includes(kind)) throw invalid("Choose a self-service contribution.");
    const interest=(await client.query("SELECT fields FROM portal_interests WHERE user_id=$1 AND kind=$2 AND active",[user.id,kind])).rows[0];
    if(!interest) throw invalid("Save an active Expression of Interest first.");
    const response=await required(client,data.fields,contributions[kind].response);
    if(kind==="Grow the Circle" && !interest.fields["Introductions you can make"]?.split("|").includes(response["Referral type"])) throw invalid("Choose a referral type from your Expression of Interest.");
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(response.Email||response["Reference email"])) throw invalid("Enter a valid contact email.");
    const entry=(await client.query("INSERT INTO portal_engagements(user_id,kind,title,brief,stage,response,workflow) VALUES($1,$2,$3,'',$4,$5,'{\"version\":2}') RETURNING id",[user.id,kind,response.Title,kind==="Case studies"?"submitted":"received",json(response)])).rows[0];
    await saveFiles(client,user.id,entry.id,files,["supporting","cover"]);
    await notifyStaff(client,user,"New Catalyst contribution",`${user.name} submitted a contribution in ${kind}.`);
    return;
  }
  if (["respond","confirmContribution","withdrawProposal","approveDraft"].includes(action)) {
    const entry=(await client.query("SELECT * FROM portal_engagements WHERE id=$1 AND user_id=$2 FOR UPDATE",[data.id,user.id])).rows[0];
    if(!entry) throw invalid("This opportunity is unavailable.");
    const kind=normalizeKind(entry.kind);
    const workflow=entry.workflow;
    let stage;
    let response=entry.response;
    if(action==="confirmContribution" || (action==="respond"&&data.decline)) {
      if(entry.stage!=="shared" || (workflow.expiresAt&&Date.parse(workflow.expiresAt)<=Date.now())) throw invalid("This opportunity is no longer open.");
      if(data.decline) stage="declined";
      else {
        const interest=await client.query("SELECT 1 FROM portal_interests WHERE user_id=$1 AND kind=$2 AND active",[user.id,kind]);
        if(!interest.rowCount) throw invalid("Save an active Expression of Interest first.");
        workflow.confirmedAt=new Date().toISOString();
        if(kind==="Thought leadership") workflow.inputsDue=workdayDeadline(Date.now());
        stage=kind==="Proposals"?"documents released":"confirmed";
        if(kind==="Proposals") await notify(client,{recipientId:user.id,recipientEmail:user.email,type:"contribution_event",subject:"Proposal documents released",body:"The proposal documents are now available in your Catalyst Portal."});
      }
    } else if(action==="withdrawProposal") {
      if(kind!=="Proposals"||!["documents released","inputs submitted","accepted","selected"].includes(entry.stage)) throw invalid("This proposal can no longer be withdrawn.");
      stage="withdrawn";
    } else if(action==="approveDraft") {
      if(entry.stage!=="draft ready"||kind!=="Thought leadership") throw invalid("There is no draft awaiting approval.");
      stage=data.approve===true?"approved":"draft changes requested";
      if(stage==="approved") workflow.draftText = await savedDraft(client,entry);
      if(stage==="draft changes requested"&&!text(data.comment)) throw invalid("Describe the changes you would like.");
    } else if(workflow.version!==2) {
      if(!["shared","changes requested"].includes(entry.stage)||!contributions[kind]) throw invalid("This response is closed.");
      response=await required(client,data.fields,contributions[kind].response,entry.response);
      stage=kind==="Client calls"?"briefing call booked":kind==="Proposals"?"inputs submitted":"submitted";
    } else if(kind==="Thought leadership"&&["confirmed","changes requested"].includes(entry.stage)) {
      if(entry.stage==="confirmed"&&Date.parse(workflow.inputsDue)<Date.now()) throw invalid("The input deadline has passed.");
      const route=workflow.format==="Article / Blog"?data.route:"Session details";
      if(!Object.hasOwn(topicFields,route)||(workflow.format==="Article / Blog"&&route==="Session details")) throw invalid("Choose how to contribute.");
      response=await required(client,data.fields,topicFields[route]);
      workflow.route=route;
      const requiredFiles=route==="Write it"?["article"]:route==="Voice note"?["audio","transcript"]:[];
      await saveFiles(client,user.id,entry.id,files,[...requiredFiles,"cover","supporting"],requiredFiles);
      stage=route==="Talk it through"?"topic call booked":"submitted";
    } else if(kind==="Proposals"&&entry.stage==="documents released") {
      if(data.method==="file") {
        await saveFiles(client,user.id,entry.id,files,["inputs","supporting"],["inputs"]);
        response={"Submission method":"Uploaded file"};
      } else {
        response=await required(client,data.fields,contributions.Proposals.response);
        await saveFiles(client,user.id,entry.id,files,["supporting"]);
      }
      stage="inputs submitted";
    } else if(kind==="Client calls"&&entry.stage==="confirmed") {
      response=await required(client,data.fields,contributions[kind].response);
      stage="briefing call booked";
    } else if(kind==="Case studies"&&entry.stage==="changes requested") {
      response=await required(client,data.fields,contributions[kind].response,entry.response);
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(response["Reference email"])) throw invalid("Enter a valid reference email.");
      await saveFiles(client,user.id,entry.id,files,["supporting","cover"]);
      stage="submitted";
    } else throw invalid("This contribution is unavailable for response.");
    if(stage.endsWith("booked") && (!Number.isFinite(Date.parse(response["Confirmed time slot"]))||Date.parse(response["Confirmed time slot"])<=Date.now())) throw invalid("Choose a future booked time.");
    await client.query("UPDATE portal_engagements SET stage=$2,response=$3,workflow=$4,comment=CASE WHEN $5 THEN $6 ELSE comment END,updated_at=now() WHERE id=$1",[entry.id,stage,json(response),json(workflow),action==="approveDraft",text(data.comment)]);
    if(stage.endsWith("booked")) await notify(client,{recipientId:user.id,recipientEmail:user.email,type:"contribution_event",subject:`Booking recorded: ${entry.title}`,body:response["Confirmed time slot"]});
    await notifyStaff(client,user,`Catalyst contribution: ${stage}`,`${user.name}: ${entry.title}.`);
    return;
  }
  if (action === "feedback") {
    if (!feedbackCategories.includes(data.category) || !text(data.comments)) throw invalid("Choose a category and enter your comments.");
    if (data.category==="Testimonial" && !["Name, role and photo","Name only","Do not publish"].includes(data.permission)) throw invalid("Select a publication permission.");
    const screenshot = text(data.screenshot);
    await requireAttachment(client,user,screenshot,"feedback-screenshot");
    const fields = {comments:text(data.comments).slice(0,1500),permission:text(data.permission),rating:["1","2","3","4","5"].includes(data.rating)?data.rating:"",contact:text(data.contact),screenshot,context:text(data.context).slice(0,600),interests:text(data.interests).slice(0,600)};
    await client.query("INSERT INTO portal_feedback(user_id,category,fields) VALUES($1,$2,$3)",[user.id,data.category,json(fields)]);
    return;
  }
  throw invalid("Unknown action.");
}

async function required(client, input, fields, previous) {
  const values = cleanFields(input,fields);
  await validateSelections(client,values,previous);
  if (fields.some(field=>field.endsWith("*")&&!values[field.slice(0,-1)])) throw invalid("Complete all mandatory fields.");
  return values;
}

async function adminAction(client,user,action,data,files) {
  if(action==="guidance") {
    if(data.key!=="overview"&&!Object.hasOwn(contributions,data.key)&&!data.key?.startsWith("field:")) throw invalid("Unknown guidance section.");
    if(data.video&&!secureUrl(data.video)) throw invalid("Use an HTTPS video link.");
    await client.query("INSERT INTO portal_guidance(key,body,video) VALUES($1,$2,$3) ON CONFLICT(key) DO UPDATE SET body=EXCLUDED.body,video=EXCLUDED.video",[String(data.key).slice(0,150),text(data.body),text(data.video)]);
    return;
  }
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
    const image = text(data.image_url);
    if(image && !secureUrl(image)) throw invalid("Enter an HTTPS cover image URL.");
    const values = [data.category_id,text(data.title),text(data.summary),text(data.body),link,data.published===true,data.publish_at||null,data.expires_at||null,data.pinned===true,image];
    if (data.pinned) await client.query("UPDATE portal_updates SET pinned=false WHERE pinned");
    if (data.id) await client.query("UPDATE portal_updates SET category_id=$1,title=$2,summary=$3,body=$4,link=$5,published=$6,publish_at=coalesce($7,now()),expires_at=$8,pinned=$9,image_url=$10 WHERE id=$11",[...values,data.id]);
    else await client.query("INSERT INTO portal_updates(category_id,title,summary,body,link,published,publish_at,expires_at,pinned,image_url) VALUES($1,$2,$3,$4,$5,$6,coalesce($7,now()),$8,$9,$10)",values);
    return;
  }
  if (action === "share") {
    const kind=data.kind;
    if(!Object.hasOwn(contributions,kind)||selfService.includes(kind)) throw invalid("Choose a shared contribution type.");
    const expires=new Date(data.expiresAt);
    if(!Number.isFinite(+expires)||+expires<=Date.now()) throw invalid("Choose a future expiry date.");
    const format=kind==="Thought leadership"?data.format:"";
    if(kind==="Thought leadership"&&!["Article / Blog","Webinar","Podcast","Video","Other"].includes(format)) throw invalid("Choose a format.");
    if((kind==="Client calls"||format==="Article / Blog")&&!secureUrl(data.schedulingLink)) throw invalid("Enter an HTTPS scheduling link.");
    const topics=format==="Article / Blog"?data.topics:[{title:data.title,brief:data.brief}];
    if(!Array.isArray(topics)||!topics.length||topics.some(item=>!text(item.title)||!text(item.brief))||(format==="Article / Blog"&&(topics.length<3||topics.length>4||topics.some(item=>{const count=text(item.brief).split(/\r?\n/).filter(line=>line.trim()).length;return count<3||count>5;})))) throw invalid("Enter a title and brief, or three to four topics with three to five prompts each.");
    const hours=Number(data.reminderHours||48);
    if(!Number.isInteger(hours)||hours<1||hours>720) throw invalid("Choose reminder lead time from 1 to 720 hours.");
    const workflow={version:2,expiresAt:expires.toISOString(),reminderHours:hours,format,schedulingLink:text(data.schedulingLink),prompts:cleanFields(data.prompts,contributions.Proposals.response)};
    if(kind==="Proposals"){
      const details = await required(client,data,["Proposal type","Sector"]);
      workflow.proposalType = details["Proposal type"];
      workflow.sector = details.Sector;
    }
    if(kind==="Client calls"){
      workflow.clientPurpose=text(data.clientPurpose);
      workflow.expectedRole=text(data.expectedRole);
      workflow.proposedWindow=text(data.proposedWindow);
      if(!workflow.clientPurpose||!workflow.expectedRole||!workflow.proposedWindow) throw invalid("Enter the call purpose, expected role and proposed date or window.");
    }
    for(const topic of topics) {
      const result = await client.query(`INSERT INTO portal_engagements(user_id,kind,title,brief,workflow)
        SELECT i.user_id,i.kind,$3,$4,$5 FROM portal_interests i JOIN users u ON u.id=i.user_id
        WHERE i.kind=$1 AND i.user_id=ANY($2::uuid[]) AND i.active AND u.status='active' RETURNING id,user_id`,[kind,Array.isArray(data.ids)?data.ids.slice(0,150):[],text(topic.title),text(topic.brief),json(workflow)]);
      if (!result.rowCount) throw invalid("Select Catalysts with an active expression of interest.");
      for (const entry of result.rows) {
        if(kind==="Proposals") await saveFiles(client,user.id,entry.id,files,["documents"],["documents"]);
        const recipient=(await client.query("SELECT email FROM users WHERE id=$1",[entry.user_id])).rows[0];
        await notify(client,{recipientId:entry.user_id,recipientEmail:recipient.email,type:"contribution_shared",subject:topic.title,body:`Confirm before ${expires.toISOString()}. Open the Catalyst Portal to respond.`,relatedType:"engagement",relatedId:entry.id});
      }
    }
    return;
  }
  if (action === "stage") {
    const entry = (await client.query("SELECT * FROM portal_engagements WHERE id=$1 FOR UPDATE",[data.id])).rows[0];
    if (!entry || !stages[normalizeKind(entry.kind)]?.includes(data.stage) || ["shared","declined","withdrawn","confirmed","documents released"].includes(entry.stage)) throw invalid("This stage is unavailable.");
    if(entry.kind==="Thought leadership"&&entry.workflow.version===2&&((data.stage==="approved"&&entry.stage!=="approved")||(data.stage==="published"&&entry.stage!=="approved"))) throw invalid("The Catalyst must approve the final draft first.");
    if(entry.kind==="Case studies"&&data.stage==="published"&&entry.stage!=="approved") throw invalid("Approve the case study before publishing.");
    if(entry.kind==="Proposals"&&entry.stage==="inputs submitted"&&data.stage!=="proposal submitted") throw invalid("Record proposal submission first.");
    if(entry.kind==="Client calls"&&entry.stage==="briefing call booked"&&data.stage!=="client call held") throw invalid("Record the client call first.");
    await client.query("UPDATE portal_engagements SET stage=$2,comment=$3,updated_at=now() WHERE id=$1",[data.id,data.stage,text(data.comment)]);
    if(data.stage==="published"&&["Case studies","Thought leadership"].includes(entry.kind)) {
      const label=entry.kind==="Case studies"?"Case studies":entry.workflow.format==="Webinar"?"Webinars":"Articles";
      const category=(await client.query("INSERT INTO portal_categories(label) VALUES($1) ON CONFLICT(label) DO UPDATE SET label=EXCLUDED.label RETURNING id",[label])).rows[0];
      const body=entry.kind==="Case studies"?entry.response["Challenge, approach and result"]:await savedDraft(client,entry);
      if (!body?.trim()) throw invalid("Add content before publishing.");
      if(!entry.workflow.publishedUpdateId) {
        const published=(await client.query("INSERT INTO portal_updates(category_id,title,summary,body,published) VALUES($1,$2,$3,$4,true) RETURNING id",[category.id,entry.response.Title||entry.title,entry.response.Summary||entry.title,body])).rows[0];
        await client.query("UPDATE portal_engagements SET workflow=workflow || $2::jsonb WHERE id=$1",[entry.id,json({publishedUpdateId:published.id})]);
      }
    }
    const recipient=(await client.query("SELECT email FROM users WHERE id=$1",[entry.user_id])).rows[0];
    await notify(client,{recipientId:entry.user_id,recipientEmail:recipient.email,type:"contribution_event",subject:`Update: ${entry.title}`,body:`Status: ${data.stage}. ${text(data.comment)}`});
    return;
  }
  if(action==="sendDraft") {
    const entry=(await client.query("SELECT * FROM portal_engagements WHERE id=$1 FOR UPDATE",[data.id])).rows[0];
    if(!entry||entry.kind!=="Thought leadership"||!["submitted","in review","topic call booked","draft changes requested","draft ready"].includes(entry.stage)) throw invalid("This contribution is not ready for a draft.");
    await client.query("DELETE FROM portal_contribution_files WHERE engagement_id=$1 AND purpose='draft'",[entry.id]);
    await saveFiles(client,user.id,entry.id,files,["draft"]);
    const draftText = await savedDraft(client,{id:entry.id,workflow:{draftText:data.draftText}});
    await client.query("UPDATE portal_engagements SET stage='draft ready',workflow=workflow || $2::jsonb,updated_at=now() WHERE id=$1",[entry.id,json({draftText})]);
    const recipient=(await client.query("SELECT email FROM users WHERE id=$1",[entry.user_id])).rows[0];
    await notify(client,{recipientId:entry.user_id,recipientEmail:recipient.email,type:"contribution_event",subject:`Draft ready: ${entry.title}`,body:"Open the Catalyst Portal to review and approve the draft."});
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
    const user = await currentUser();
    if (!user) return Response.json({error:"Please sign in."},{status:401});
    if (!(request.headers.get("content-type")||"").startsWith("application/json"))
      return Response.json({error:"Refresh the portal before sending attachments."},{status:415});
    const {action,data={},attachments}=await request.json();
    const result=await transaction(async client => {
      const files = await contributionFiles(client,user,attachments);
      const result=await (user.role==="catalyst" ? catalystAction(client,user,action,data,files) : adminAction(client,user,action,data,files));
      if (!["profile","fees"].includes(action)) await audit(client,user.id,`phase_one.${action}`,"phase_one");
      return result;
    });
    return Response.json({ok:true,result},{headers:{"Cache-Control":"no-store"}});
  } catch (error) {
    return Response.json({error:error.status===400?error.message:"Could not save the change."},{status:error.status||500});
  }
}
