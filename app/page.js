"use client";

import { useEffect, useRef, useState } from "react";
import { sections, repeatable, contributions, stages, feedbackCategories, feeBasis, hourBands, labelOf, missingProfile, selfService, referralTypes, topicRoutes, topicFields } from "@/lib/phase-one";
import { contributionUploads } from "@/lib/contribution-files";

async function request(path, body) {
  const response = await fetch(path, body === undefined ? {} : {
    method:"POST",
    ...(body instanceof FormData ? {body} : {headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || "Something went wrong."),{changePassword:data.changePassword});
  return data;
}
function Select({label,value,onChange,options}) {
  return <label className="field"><span>{label}</span><select value={value||""} onChange={event=>onChange(event.target.value)}>
    <option value="">Select</option>{options.map(item=><option key={item.value??item} value={item.value??item}>{item.label??item}</option>)}
  </select></label>;
}
function Fields({fields,values={},change,masters=[],help={},choices={}}) {
  return <div className="form-two">{fields.map(key=>{
    const name = labelOf(key);
    const type = /(^| )sector(s)?$|^industry$/i.test(name) ? "sector" : /expertise|functional areas/i.test(name) ? "skill" : name==="Project category" ? "service_category" : "";
    const options = type && masters.filter(item=>item.type===type && (item.active || (values[name]||"").split(",").includes(item.id)));
    const caption = name + (key.endsWith("*") ? " (mandatory)" : " (optional)");
    if(choices[name]) return <Select key={name} label={caption} value={values[name]} onChange={v=>change(name,v)} options={choices[name]}/>;
    if (options) {
      const multiple = !["Primary sector","Industry","Project category"].includes(name);
      return <label key={name} className="field"><span>{caption}</span><select multiple={multiple} value={multiple?(values[name]||"").split(",").filter(Boolean):values[name]||""}
        onChange={event=>change(name,multiple?Array.from(event.target.selectedOptions,option=>option.value).join(","):event.target.value)}>
        {!multiple&&<option value="">Select</option>}{options.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select>{help[name]&&<small>{help[name]}</small>}</label>;
    }
    const long = /summary|description|body|challenge|comments|topics|opportunity|examples|prompts|methodology|team structure|your experience|your role in this work|anything else/i.test(name);
    return <label key={name} className={long?"field wide":"field"}><span>{caption}</span>{long
      ? <textarea value={values[name]||""} maxLength={name==="Professional summary"?2600:12000} onChange={event=>change(name,event.target.value)}/>
      : <input type={name==="Confirmed time slot"?"datetime-local":"text"} value={name==="Confirmed time slot"?localDate(values[name]):values[name]||""} onChange={event=>change(name,name==="Confirmed time slot"&&event.target.value?new Date(event.target.value).toISOString():event.target.value)}/>} {help[name]&&<small>{help[name]}</small>}</label>;
  })}</div>;
}
function Action({children,...props}) { return <button type="button" className="button primary" {...props}>{children}</button>; }
function Login({refresh}) {
  const [staff,setStaff] = useState(false);
  const [email,setEmail] = useState("");
  const [credential,setCredential] = useState("");
  const [newPassword,setNewPassword] = useState(null);
  const [sent,setSent] = useState(false);
  const [notice,setNotice] = useState("");
  const [demoCode,setDemoCode] = useState("");
  const [busy,setBusy] = useState(false);
  async function submit(event, resend=false) {
    event?.preventDefault();
    setBusy(true);
    try {
      if (staff || (sent && !resend)) {
        await request(staff?"/api/auth/login":"/api/auth/code",staff?{email,password:credential,newPassword}:{email,code:credential});
        await refresh();
      } else {
        const data = await request("/api/auth/code",{email});
        setDemoCode(data.demoCode || "");
        setNotice(data.message);
        setSent(true);
      }
    } catch (error) { if(error.changePassword)setNewPassword("");setNotice(error.message); }
    finally { setBusy(false); }
  }
  return <main className="login-page">
    <section className="login-story"><img className="portal-wordmark" src="/brand/impact-beacon-white.svg" width="176" height="65" alt="Impact Beacon"/><div><p className="eyebrow light">CATALYST NETWORK</p><h1>Stay connected. Share your expertise.</h1><p>Your private workspace for profiles, network updates and contributions.</p></div></section>
    <form className="login-card" onSubmit={submit}>
      <img className="portal-wordmark mobile-wordmark" src="/brand/impact-beacon.svg" width="150" height="56" alt="Impact Beacon"/>
      <h2>{staff?"Password sign-in":"Sign in to the Catalyst Portal"}</h2>
      <label className="field"><span>Email address</span><input autoComplete="username" type="email" required disabled={sent} value={email} onChange={e=>setEmail(e.target.value)}/></label>
      {(sent||staff)&&<label className="field"><span>{staff?"Password":"Six-digit code"}</span><input required type={staff?"password":"text"} inputMode={staff?undefined:"numeric"} autoComplete={staff?"current-password":"one-time-code"} maxLength={staff?256:6} value={credential} onChange={e=>setCredential(e.target.value)}/></label>}
      {staff&&newPassword!==null&&<label className="field"><span>New password</span><input required minLength={12} maxLength={256} type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></label>}
      <button className="button primary" disabled={busy}>{staff||sent?"Sign in":"Send code"}</button>
      {sent&&<div className="row-actions"><button className="link" type="button" disabled={busy} onClick={()=>submit(null,true)}>Resend code</button><button className="link" type="button" onClick={()=>{setSent(false);setCredential("");setNotice("");setDemoCode("");}}>Use a different email</button></div>}
      <button className="link" type="button" onClick={()=>{setStaff(!staff);setSent(false);setCredential("");setNotice("");}}>{staff?"Use an email code":"Staff or temporary password sign-in"}</button>
      {notice&&<p role="status">{notice}</p>}
      {sent&&!staff&&demoCode&&<p role="status">Local demo code <strong>{demoCode}</strong></p>}
      {process.env.NEXT_PUBLIC_PORTAL_CONTACT&&<p>Need access? Contact <a href={`mailto:${process.env.NEXT_PUBLIC_PORTAL_CONTACT}`}>{process.env.NEXT_PUBLIC_PORTAL_CONTACT}</a>.</p>}
    </form>
  </main>;
}

function Feed({data,profile,navigate}) {
  const [category,setCategory] = useState("");
  const [limit,setLimit] = useState(12);
  const pinned = data.updates.find(item=>item.pinned);
  const shown = data.updates.filter(item=>!category||item.category_id===category);
  return <>
    <section className="welcome"><div><h2>Welcome, {data.user.name.split(" ")[0]}</h2><p>Profile status: {profile.status||"draft"}</p></div></section>
    <section className="card"><h2>Profile suggestions</h2>{profile.review_comment&&<p>{profile.review_comment}</p>}
      {missingProfile(profile.sections||{},profile.fees||{}).map((item,index)=><div key={index}><button className="link" onClick={()=>navigate(item.section==="Fees"?"Availability & Fees":"Profile",item.section)}>{item.text}</button></div>)}
    </section>
    {pinned&&<section className="card"><h2>{pinned.title}</h2><p>{pinned.summary}</p></section>}
    <section className="card"><h2>Network updates</h2><Select label="Category" value={category} onChange={value=>{setCategory(value);setLimit(12);}} options={data.categories.map(item=>({value:item.id,label:item.label}))}/>
      {shown.slice(0,limit).map(item=><details key={item.id}><summary>{item.title}</summary><p>{item.summary}</p><p>{item.body}</p>{/^https?:\/\//i.test(item.link)&&<a href={item.link}>Open resource</a>}</details>)}
      {!shown.length&&<p>No updates in this category.</p>}
      {shown.length>limit&&<Action onClick={()=>setLimit(limit+12)}>Load more</Action>}
    </section>
    <section className="card"><h2>Recent activity</h2>{data.engagements.slice(0,3).map(item=><p key={item.id}>{item.title} · {item.stage}</p>)}<button className="link" onClick={()=>navigate("My Contributions")}>View engagement tracker</button></section>
  </>;
}

function Profile({data,profile,section,setSection,act}) {
  const stored = profile.sections||{};
  const [draft,setDraft] = useState(stored);
  const [dirty,setDirty] = useState(false);
  const version = useRef(0);
  const writes = useRef(Promise.resolve());
  const [saveState,setSaveState] = useState("");
  const [consent,setConsent] = useState({});
  const pending = missingProfile(draft,profile.fees||{}).filter(item=>item.section!=="Fees");
  const names = [...Object.keys(sections),"Review and submit"];
  async function save() {
    if (!dirty || !sections[section]) return true;
    const savedVersion = version.current;
    setSaveState("Saving…");
    const next = writes.current.then(()=>act("profile",{section,value:draft[section]},false));
    writes.current = next;
    const ok = await next;
    setSaveState(ok?"Saved":"Could not save. Retry below.");
    if (ok && savedVersion===version.current) setDirty(false);
    return ok;
  }
  useEffect(()=>{
    if (!dirty) return;
    const timer = setTimeout(save,800);
    return ()=>clearTimeout(timer);
  },[draft,dirty,section]);
  async function go(next) { if (await save()) setSection(next); }
  function change(value) { version.current++;setDraft(previous=>({...previous,[section]:value}));setDirty(true); }
  const list = repeatable.includes(section);
  const help=Object.fromEntries(data.guidance.filter(item=>item.key.startsWith("field:")).map(item=>[item.key.slice(6),item.body]));
  const entries = list ? draft[section]||[] : [];
  return <section className="card">
    <h2>{data.user.name}</h2><p>{data.user.email} · {profile.status||"draft"}</p>
    <Select label="Profile section" value={section} onChange={go} options={names.map(name=>({value:name,label:pending.some(item=>item.section===name)?`${name} · Pending`:name}))}/>
    {section==="Review and submit" ? <>
      {missingProfile(draft,profile.fees||{}).map((item,index)=><p key={index}><button className="link" onClick={()=>item.section!=="Fees"&&go(item.section)}>{item.text}</button></p>)}
      <ProfilePreview profile={draft} masters={data.masters}/>
      {[["accurate","My information is accurate and I will keep it up to date"],["storage","Impact Beacon may store my profile and contact me about Catalyst activities"],["alerts","Send me news and opportunity alerts"]].map(([key,label])=><label key={key} className="switch-row"><input type="checkbox" checked={Boolean(consent[key])} onChange={e=>setConsent({...consent,[key]:e.target.checked})}/>{label}</label>)}
      <Action disabled={!consent.accurate||!consent.storage||missingProfile(draft,profile.fees||{}).length>0} onClick={()=>act("submit",consent)}>Submit profile</Action>
    </> : <>
      <h3>{section}</h3>
      {stored.prefill&&<p>Pre-filled profile. Check and edit each field before submitting.</p>}
      {list ? <>{entries.map((entry,index)=><fieldset key={index}><legend>Entry {index+1}</legend>
        <Fields fields={sections[section]} values={entry} masters={data.masters} help={help} change={(name,value)=>change(entries.map((row,i)=>i===index?{...row,[name]:value}:row))}/>
        <button className="link" onClick={()=>change(entries.filter((_,i)=>i!==index))}>Remove entry</button>
      </fieldset>)}<Action onClick={()=>change([...entries,{}])}>Add entry</Action></> :
        <Fields fields={sections[section]||[]} values={draft[section]} masters={data.masters} help={help} change={(name,value)=>change({...draft[section],[name]:value})}/>}
      <p role="status">{saveState}</p>
      <div className="row-actions"><Action disabled={names.indexOf(section)<1} onClick={()=>go(names[names.indexOf(section)-1])}>Previous</Action><Action onClick={()=>go(names[names.indexOf(section)+1])}>Save and continue</Action></div>
    </>}
  </section>;
}

function ProfilePreview({profile,masters}) {
  const display = value=>String(value||"").split(",").map(part=>masters.find(item=>item.id===part)?.name||part).join(", ");
  return Object.keys(sections).map(name=><details key={name}><summary>{name}</summary>{[profile[name]].flat().filter(Boolean).map((row,index)=><dl key={index}>{Object.entries(row).filter(([,value])=>value).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{display(value)}</dd></div>)}</dl>)}</details>);
}

function Fees({profile,act}) {
  const [value,set] = useState({basis:[],...profile.fees});
  const change = (key,input)=>set(previous=>({...previous,[key]:input}));
  const [modified,setModified] = useState(false);
  useEffect(()=>{
    if (!modified) return;
    const timer=setTimeout(()=>act("fees",value),850);
    return ()=>clearTimeout(timer);
  },[value,modified]);
  return <section className="card" onChange={()=>setModified(true)}><div className="form-two">
    <Select label="Weekly hours available (mandatory)" value={value.hours} onChange={v=>change("hours",v)} options={hourBands}/>
    <Select label="Currency (mandatory)" value={value.currency} onChange={v=>change("currency",v)} options={["USD","GBP","EUR","CAD","AED","INR","Other"]}/>
    <fieldset><legend>Preferred fee bases (mandatory)</legend>{feeBasis.map(basis=><label className="switch-row" key={basis}><input type="checkbox" checked={value.basis.includes(basis)} onChange={event=>change("basis",event.target.checked?[...value.basis,basis]:value.basis.filter(item=>item!==basis))}/>{basis}</label>)}</fieldset>
    <Select label="Flexibility for smaller nonprofits (mandatory)" value={value.flexibility} onChange={v=>change("flexibility",v)} options={["Yes, open to a reduced rate","Depends on the project","No"]}/>
    {["Hourly","Daily"].filter(basis=>value.basis.includes(basis)).flatMap(basis=>["minimum","maximum"].map((part,index)=><label className="field" key={basis+part}><span>{basis} {part}</span><input type="number" min="0" value={value[basis]?.[index]||""} onChange={event=>{const next=[...(value[basis]||["",""])];next[index]=event.target.value;change(basis,next);}}/></label>))}
    <Select label="Interested in pro bono work" value={value.proBono} onChange={v=>change("proBono",v)} options={["Yes","No"]}/>
    <label className="field"><span>Notes</span><textarea maxLength={600} value={value.notes||""} onChange={event=>change("notes",event.target.value)}/></label>
  </div><Action onClick={()=>act("fees",value)}>Save availability and fees</Action></section>;
}

function Upload({purpose,label,required=false}) {
  const rule=contributionUploads[purpose];
  return <label className="field"><span>{label}</span><input type="file" name={purpose} accept={rule.extensions} multiple={rule.count>1} required={required}/><small>Up to {rule.megabytes} MB per file</small></label>;
}

function contributionPayload(action,data,form) {
  const payload=new FormData(form);
  payload.set("payload",JSON.stringify({action,data}));
  return payload;
}

function FileLinks({data,id}) {
  return <ul>{data.files.filter(file=>file.engagement_id===id).map(file=><li key={file.id}><a href={`/api/phase-one/files/${file.id}`}>{file.name}</a> · {file.purpose}</li>)}</ul>;
}

function Guidance({data,name}) {
  const guidance=data.guidance.find(item=>item.key===name);
  if(!guidance?.body&&!guidance?.video) return null;
  return <div><p>{guidance.body}</p>{guidance.video&&<a href={guidance.video} target="_blank" rel="noopener noreferrer">Watch the instructions</a>}</div>;
}

function Contribution({data,act,upload}) {
  const [kind,setKind] = useState(Object.keys(contributions)[0]);
  const [draft,setDraft] = useState({});
  const [submission,setSubmission] = useState({});
  const [submitted,setSubmitted] = useState(false);
  const interest = data.interests.find(item=>item.kind===kind);
  const value = draft[kind]||interest?.fields||{};
  const entries = data.engagements.filter(item=>item.kind===kind);
  const current=["shared","confirmed","documents released","changes requested","draft ready"];
  return <>
    <section className="card"><Guidance data={data} name="overview"/><Select label="Contribution type" value={kind} onChange={value=>{if(value){setKind(value);setSubmission({});setSubmitted(false);}}} options={Object.keys(contributions)}/>
      <Guidance data={data} name={kind}/>
      <h2>Expression of Interest</h2><p>{interest?.active?"Active":interest?"Withdrawn":"No standing interest saved"}</p>
      {kind==="Grow the Circle"&&<fieldset><legend>Introductions you can make</legend>{referralTypes.map(type=><label key={type} className="switch-row"><input type="checkbox" checked={(value["Introductions you can make"]||"").split("|").includes(type)} onChange={event=>{const chosen=new Set((value["Introductions you can make"]||"").split("|").filter(Boolean));if(event.target.checked)chosen.add(type);else chosen.delete(type);setDraft({...draft,[kind]:{...value,"Introductions you can make":[...chosen].join("|")}});}}/>{type}</label>)}</fieldset>}
      <Fields fields={contributions[kind].interest.filter(item=>item!=="Introductions you can make*")} values={value} masters={data.masters} change={(name,input)=>setDraft({...draft,[kind]:{...value,[name]:input}})}/>
      <div className="row-actions"><Action onClick={()=>act("interest",{kind,fields:value})}>Save interest</Action>{interest?.active&&<Action onClick={()=>act("withdraw",{kind})}>Withdraw interest</Action>}</div>
    </section>
    <section className="card"><h2>Current opportunities</h2>
      {selfService.includes(kind)&&interest?.active&&(submitted?<Action onClick={()=>setSubmitted(false)}>{kind==="Case studies"?"Submit another case study":"Submit another referral"}</Action>:
        <form onSubmit={async event=>{event.preventDefault();if(await upload("selfSubmit",{kind,fields:submission},event.currentTarget)){setSubmission({});setSubmitted(true);}}}>
          <Fields fields={contributions[kind].response} values={submission} change={(key,val)=>setSubmission({...submission,[key]:val})} masters={data.masters} choices={kind==="Grow the Circle"?{"Referral type":(interest.fields["Introductions you can make"]||"").split("|").filter(Boolean)}:{}}/>
          <Upload purpose="supporting" label="Supporting files (optional)"/>
          {kind==="Case studies"&&<Upload purpose="cover" label="Cover image (optional)"/>}
          <button className="button primary">Submit contribution</button>
        </form>)}
      {entries.filter(item=>current.includes(item.stage)).map(item=><Opportunity key={item.id+item.stage} item={item} data={data} act={act} upload={upload}/>)}
      <h2>Past contributions</h2>{entries.filter(item=>!current.includes(item.stage)).map(item=><details key={item.id}><summary>{item.title} · {item.stage}</summary><p>{item.comment}</p><FileLinks data={data} id={item.id}/>{kind==="Proposals"&&item.stage==="inputs submitted"&&<Action onClick={()=>act("withdrawProposal",{id:item.id})}>Withdraw</Action>}</details>)}
    </section>
    <section className="card"><h2>Engagement tracker</h2>{data.interests.map(item=><p key={item.kind}>{item.kind} · interest {item.active?"active":"withdrawn"}</p>)}{data.engagements.map(item=><p key={item.id}>{item.title} · {item.stage}{item.comment&&` · ${item.comment}`}</p>)}</section>
  </>;
}

function Opportunity({item,data,act,upload}) {
  const [values,setValues]=useState(item.response||{});
  const [route,setRoute]=useState(item.workflow.route||"");
  const [method,setMethod]=useState("form");
  const change=(key,value)=>setValues(previous=>({...previous,[key]:value}));
  const {kind,stage,workflow}=item;
  const topic=kind==="Thought leadership";
  const routeName=workflow.format==="Article / Blog"?route:"Session details";
  const legacy=workflow.version!==2;
  const fields=topic&&!legacy?topicFields[routeName]||[]:contributions[kind].response;
  return <fieldset><legend>{item.title}</legend><p style={{whiteSpace:"pre-line"}}>{item.brief}</p><p>{item.comment}</p>
    {stage==="shared"&&workflow.expiresAt&&<p>Confirm by {new Date(workflow.expiresAt).toLocaleString()}</p>}
    {stage==="shared"&&(!legacy?<div className="row-actions"><Action onClick={()=>act("confirmContribution",{id:item.id})}>Confirm</Action><Action onClick={()=>act("respond",{id:item.id,decline:true})}>Decline</Action></div>:<Action onClick={()=>act("confirmContribution",{id:item.id})}>Confirm</Action>)}
    {stage!=="shared"&&<FileLinks data={data} id={item.id}/>}
    {stage==="draft ready"&&<><p style={{whiteSpace:"pre-line"}}>{workflow.draftText}</p><label className="field"><span>Requested edits</span><textarea value={values.comment||""} onChange={event=>change("comment",event.target.value)}/></label><Action onClick={()=>act("approveDraft",{id:item.id,approve:true})}>Approve final draft</Action><Action onClick={()=>act("approveDraft",{id:item.id,comment:values.comment})}>Request edits</Action></>}
    {["confirmed","documents released","changes requested"].includes(stage)&&<form onSubmit={event=>{event.preventDefault();upload("respond",{id:item.id,fields:values,route,method},event.currentTarget);}}>
      {topic&&workflow.inputsDue&&<p>Inputs due {new Date(workflow.inputsDue).toLocaleString()}</p>}
      {topic&&workflow.format==="Article / Blog"&&<Select label="How would you like to contribute?" value={route} options={topicRoutes.slice(0,3)} onChange={setRoute}/>}
      {(kind==="Client calls"||route==="Talk it through")&&workflow.schedulingLink&&<p><a href={workflow.schedulingLink} target="_blank" rel="noopener noreferrer">Open scheduling calendar</a>. Enter the booked time below.</p>}
      {kind==="Proposals"&&<><Select label="How will you submit inputs?" value={method} onChange={setMethod} options={[{value:"form",label:"Your Inputs form"},{value:"file",label:"Upload Word or PDF"}]}/>{method==="file"&&<Upload purpose="inputs" label="Your inputs" required/>}</>}
      {method!=="file"&&<Fields fields={fields} values={values} change={change} masters={data.masters} help={workflow.prompts}/>}
      {topic&&route==="Write it"&&<Upload purpose="article" label="Article document"/>}
      {topic&&route==="Voice note"&&<><Upload purpose="audio" label="Voice note"/><Upload purpose="transcript" label="Transcript"/></>}
      {((topic&&route==="Write it")||kind==="Case studies")&&<Upload purpose="cover" label="Cover image (optional)"/>}
      {kind!=="Client calls"&&<Upload purpose="supporting" label="Supporting files (optional)"/>}
      <button className="button primary">Submit {kind==="Client calls"?"booking":"response"}</button>
      {kind==="Proposals"&&<Action onClick={()=>act("withdrawProposal",{id:item.id})}>Withdraw</Action>}
    </form>}
  </fieldset>;
}

function Feedback({data,act}) {
  const [form,setForm] = useState({});
  const change = (key,value)=>setForm({...form,[key]:value});
  return <section className="card">
    <Select label="Category" value={form.category} options={feedbackCategories} onChange={v=>change("category",v)}/>
    <label className="field"><span>Comments</span><textarea maxLength={1500} value={form.comments||""} onChange={event=>change("comments",event.target.value)}/></label>
    <Select label="Rating (optional)" value={form.rating} options={["1","2","3","4","5"]} onChange={v=>change("rating",v)}/>
    <Select label="May we contact you?" value={form.contact} options={["Yes","No"]} onChange={v=>change("contact",v)}/>
    {form.category==="Testimonial"&&<Select label="Permission to publish" value={form.permission} options={["Name, role and photo","Name only","Do not publish"]} onChange={v=>change("permission",v)}/>}
    <Action onClick={async()=>{if(await act("feedback",form))setForm({});}}>Send feedback</Action>
    {data.feedback.map(item=><div className="list-row" key={item.id}><div><strong>{item.category}</strong><p>{item.fields.comments}</p>{item.reply&&<p>Impact Beacon: {item.reply}</p>}</div></div>)}
  </section>;
}

function Admin({view,data,act,refresh,upload}) {
  const [form,setForm] = useState({});
  const [search,setSearch] = useState("");
  const [category,setCategory] = useState({});
  const [selected,setSelected] = useState("");
  const [detail,setDetail] = useState({});
  const [notice,setNotice] = useState("");
  const [guidanceKey,setGuidanceKey]=useState("overview");
  const [guidanceDraft,setGuidanceDraft]=useState(null);
  const guidance=guidanceDraft||data.guidance.find(item=>item.key===guidanceKey)||{};
  const change = (key,value)=>setForm({...form,[key]:value});
  const catalystName = id=>data.profiles.find(item=>item.id===id)?.name||"Catalyst";
  async function legacy(action,payload) {
    try {
      const result=await request("/api/action",{action,data:payload});
      setNotice(result.result?.inviteLink?`Invitation created: ${location.origin}${result.result.inviteLink}`:"Saved.");
      await refresh();
    } catch(error) {setNotice(error.message);}
  }
  if (view==="Content") return <>
    <section className="card"><h2>Homepage categories</h2><label className="field"><span>Category name</span><input value={category.label||""} onChange={e=>setCategory({...category,label:e.target.value})}/></label>
      <label className="field"><span>Display order</span><input type="number" value={category.position||0} onChange={e=>setCategory({...category,position:e.target.value})}/></label>
      <label className="switch-row"><input type="checkbox" checked={category.visible!==false} onChange={e=>setCategory({...category,visible:e.target.checked})}/>Visible</label>
      <Action onClick={async()=>{if(await act("category",category))setCategory({});}}>Save category</Action>
      {data.categories.map(item=><button className="link" key={item.id} onClick={()=>setCategory(item)}>{item.label}</button>)}
    </section>
    <section className="card"><h2>{form.id?"Edit update":"Create update"}</h2>
      <Select label="Category" value={form.category_id} options={data.categories.map(item=>({value:item.id,label:item.label}))} onChange={v=>change("category_id",v)}/>
      <Fields fields={["Title*","Summary*","Body","Link"]} values={{Title:form.title,Summary:form.summary,Body:form.body,Link:form.link}} change={(key,v)=>change(key.toLowerCase(),v)}/>
      {["publish_at","expires_at"].map(key=><label className="field" key={key}><span>{key==="publish_at"?"Publish at":"Expire at"}</span><input type="datetime-local" value={localDate(form[key])} onChange={e=>change(key,e.target.value?new Date(e.target.value).toISOString():"")}/></label>)}
      {["published","pinned"].map(key=><label className="switch-row" key={key}><input type="checkbox" checked={Boolean(form[key])} onChange={e=>change(key,e.target.checked)}/>{key==="published"?"Publish":"Pin as announcement"}</label>)}
      <Action onClick={async()=>{if(await act("update",form))setForm({});}}>Save update</Action>
      {data.updates.map(item=><div className="list-row" key={item.id}><strong>{item.title}</strong><button className="link" onClick={()=>setForm(item)}>Edit</button></div>)}
    </section>
  </>;
  if (view==="Contributions") return <>
    <section className="card"><h2>Contribution instructions</h2>
      <Select label="Instructions for" value={guidanceKey} options={["overview",...Object.keys(contributions),...Array.from(new Set(Object.values(sections).flat().map(labelOf))).map(label=>({value:"field:"+label,label:"Profile field · "+label}))]} onChange={value=>{if(value){setGuidanceKey(value);setGuidanceDraft(null);}}}/>
      <label className="field"><span>Instruction text</span><textarea value={guidance.body||""} onChange={event=>setGuidanceDraft({...guidance,body:event.target.value})}/></label>
      <label className="field"><span>Instruction video URL</span><input type="url" value={guidance.video||""} onChange={event=>setGuidanceDraft({...guidance,video:event.target.value})}/></label>
      <Action onClick={async()=>{if(await act("guidance",{...guidance,key:guidanceKey}))setGuidanceDraft(null);}}>Save instructions</Action>
    </section>
    <section className="card"><h2>Share a current opportunity</h2>
      <form onSubmit={async event=>{event.preventDefault();if(await upload("share",form,event.currentTarget)){event.currentTarget?.reset();setForm({});}}}>
      <Select label="Contribution type" value={form.kind} options={Object.keys(contributions).filter(kind=>!selfService.includes(kind))} onChange={v=>setForm({kind:v,ids:[]})}/>
      {form.kind==="Thought leadership"&&<Select label="Format" value={form.format} options={["Article / Blog","Webinar","Podcast","Video","Other"]} onChange={v=>setForm({...form,format:v,topics:v==="Article / Blog"?[{}, {}, {}]:[]})}/>}
      {form.format==="Article / Blog"?<>
        {form.topics.map((topic,index)=><fieldset key={index}><legend>Topic {index+1}</legend><Fields fields={["Title*","Prompts (one per line)*"]} values={{Title:topic.title,"Prompts (one per line)":topic.brief}} change={(name,v)=>change("topics",form.topics.map((item,i)=>i===index?{...item,[name==="Title"?"title":"brief"]:v}:item))}/></fieldset>)}
        {form.topics.length===3&&<Action onClick={()=>change("topics",[...form.topics,{}])}>Add fourth topic</Action>}
      </>:<Fields fields={["Title*","Opportunity brief*"]} values={{Title:form.title,"Opportunity brief":form.brief}} change={(name,v)=>change(name==="Title"?"title":"brief",v)}/>}
      <label className="field"><span>Confirm before</span><input type="datetime-local" required value={localDate(form.expiresAt)} onChange={event=>change("expiresAt",event.target.value?new Date(event.target.value).toISOString():"")}/></label>
      <label className="field"><span>Reminder hours before expiry</span><input type="number" min="1" max="720" value={form.reminderHours??48} onChange={event=>change("reminderHours",event.target.value)}/></label>
      {(form.kind==="Client calls"||form.format==="Article / Blog")&&<label className="field"><span>Scheduling URL</span><input required type="url" value={form.schedulingLink||""} onChange={event=>change("schedulingLink",event.target.value)}/></label>}
      {form.kind==="Proposals"&&<><Upload purpose="documents" label="Draft proposal and opportunity documents" required/><h3>Tailor the Your Inputs form</h3><Fields fields={contributions.Proposals.response.map(labelOf)} values={form.prompts} change={(key,value)=>change("prompts",{...form.prompts,[key]:value})}/></>}
      {data.interests.filter(item=>item.active&&item.kind===form.kind).map(item=><label className="switch-row" key={item.user_id}><input type="checkbox" checked={(form.ids||[]).includes(item.user_id)} onChange={event=>change("ids",event.target.checked?[...(form.ids||[]),item.user_id]:(form.ids||[]).filter(id=>id!==item.user_id))}/><span>{catalystName(item.user_id)}<small>{Object.values(item.fields).filter(Boolean).join(" · ")}</small></span></label>)}
      <button className="button primary" disabled={!form.ids?.length}>Share with selected Catalysts</button>
      </form>
    </section>
    <section className="card"><h2>Contribution queue and tracker</h2>{data.engagements.map(item=><details key={item.id}><summary>{item.title} · {catalystName(item.user_id)} · {item.stage}</summary><p>{item.brief}</p>
      <dl>{Object.entries(item.response).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl><FileLinks data={data} id={item.id}/>
      {item.kind==="Thought leadership"&&["submitted","in review","topic call booked","draft changes requested","draft ready"].includes(item.stage)&&<form onSubmit={event=>{event.preventDefault();upload("sendDraft",{id:item.id,draftText:detail[item.id]?.draftText},event.currentTarget);}}>
        <label className="field"><span>Final draft text</span><textarea value={detail[item.id]?.draftText||""} onChange={event=>setDetail({...detail,[item.id]:{...detail[item.id],draftText:event.target.value}})}/></label>
        <Upload purpose="draft" label="Draft document"/>
        <button className="button primary">Send for Catalyst approval</button>
      </form>}
      <Select label="Next stage" value={detail[item.id]?.stage} options={stages[item.kind]||[]} onChange={value=>setDetail({...detail,[item.id]:{...detail[item.id],stage:value}})}/>
      <label className="field"><span>Comment</span><input value={detail[item.id]?.comment||""} onChange={event=>setDetail({...detail,[item.id]:{...detail[item.id],comment:event.target.value}})}/></label>
      <Action onClick={()=>act("stage",{id:item.id,...detail[item.id]})}>Update stage</Action>
    </details>)}</section>
  </>;
  if (view==="Feedback inbox") return <section className="card">{data.feedback.map(item=><details key={item.id}><summary>{item.category} · {catalystName(item.user_id)}</summary><p>{item.fields.comments}</p><p>{item.fields.permission}</p>
    <label className="field"><span>Reply</span><textarea value={detail[item.id]??item.reply} onChange={event=>setDetail({...detail,[item.id]:event.target.value})}/></label><Action onClick={()=>act("reply",{id:item.id,reply:detail[item.id]??item.reply})}>Save reply</Action>
    {item.category==="Testimonial"&&!item.fields.published&&["Name only","Name, role and photo"].includes(item.fields.permission)&&<Action onClick={()=>act("publishTestimonial",{id:item.id})}>Publish testimonial</Action>}
  </details>)}</section>;
  if (view==="Master lists") return <section className="card">
    <Select label="List" value={form.type} options={[{value:"skill",label:"Functional expertise"},{value:"sector",label:"Sectors"},{value:"service_category",label:"Project categories"}]} onChange={v=>change("type",v)}/>
    <label className="field"><span>New value</span><input value={form.name||""} onChange={event=>change("name",event.target.value)}/></label>
    <Action onClick={()=>legacy("addTaxonomy",form)}>Add master value</Action>
    {notice&&<p role="status">{notice}</p>}
    {data.masters.map(item=><div className="list-row" key={item.id}><span>{item.name} · {item.type}</span><button className="link" onClick={()=>legacy("updateTaxonomy",{...item,active:!item.active})}>{item.active?"Hide":"Activate"}</button></div>)}
  </section>;
  const people=data.profiles.filter(item=>[item.name,item.email,item.linkedin_url,JSON.stringify(item.sections),...data.masters.filter(master=>JSON.stringify(item.sections)?.includes(master.id)).map(master=>master.name)].join(" ").toLowerCase().includes(search.toLowerCase()));
  return <>
    <section className="card"><h2>Invite a Catalyst</h2><Fields fields={["Name*","Email*"]} values={form} change={change}/>
      <Action onClick={()=>legacy("inviteCatalyst",{name:form.Name,email:form.Email})}>Create invitation</Action>
      <label className="field"><span>Bulk import CSV (name,email)</span><textarea value={form.csv||""} onChange={event=>change("csv",event.target.value)}/></label><Action onClick={()=>legacy("importCatalysts",{csv:form.csv})}>Import</Action>
      {notice&&<p role="status">{notice}</p>}
    </section>
    <section className="card"><h2>Catalyst registry</h2><label className="field"><span>Search profiles</span><input value={search} onChange={event=>setSearch(event.target.value)}/></label>
      <a className="button secondary" href={`/api/phase-one/export?type=csv&ids=${people.map(item=>item.id).join(",")}`}>Export results as CSV</a>
      {people.map(item=><details key={item.id}><summary>{item.name} · {item.status||item.account_status} · IB-C-{String(item.catalyst_number||"").padStart(4,"0")}</summary>
        <p>{item.email}</p><ProfilePreview profile={item.sections||{}} masters={data.masters}/>
        {item.fees&&<p>Weekly hours: {item.fees.hours||"—"} · {item.fees.currency} · {(item.fees.basis||[]).join(", ")}</p>}
        <div className="row-actions"><a className="button secondary" href={`/api/phase-one/export?type=pdf&ids=${item.id}`}>PDF</a><a className="button secondary" href={`/api/phase-one/export?type=docx&ids=${item.id}`}>Word</a><Action onClick={()=>act("revoke",{id:item.id})}>End sessions</Action></div>
        {item.status==="submitted"&&<><label className="field"><span>Review comment</span><input value={detail[item.id]||""} onChange={event=>setDetail({...detail,[item.id]:event.target.value})}/></label><div className="row-actions">{["approved","changes requested"].map(status=><Action key={status} onClick={()=>act("review",{id:item.id,status,comment:detail[item.id]})}>{status==="approved"?"Approve":"Request changes"}</Action>)}</div></>}
        <Action onClick={()=>setSelected(selected===item.id?"":item.id)}>Pre-fill from CV or LinkedIn PDF</Action>
        <Action onClick={async()=>{try{const {result}=await request("/api/phase-one",{action:"temporary",data:{id:item.id}});setNotice(`Temporary credentials for ${result.email}: ${result.password}`);}catch(error){setNotice(error.message);}}}>Issue temporary credentials</Action>
        {selected===item.id&&<form onSubmit={async event=>{
          event.preventDefault();const input=new FormData(event.currentTarget);input.set("id",item.id);
          try{await request("/api/phase-one/prefill",input);setNotice("Pre-filled data saved for review.");await refresh();}
          catch(error){setNotice(error.message);}
        }}><label className="field"><span>CV or LinkedIn export</span><input type="file" name="file" accept=".pdf,.docx" required/></label><button className="button primary">Extract profile details</button></form>}
      </details>)}
    </section>
  </>;
}

function localDate(date) {
  if (!date || !Number.isFinite(Date.parse(date))) return "";
  const value=new Date(date);
  return new Date(value.getTime()-value.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

export default function Home() {
  const [data,setData] = useState();
  const [view,setView] = useState("");
  const [section,setSection] = useState("Intro");
  const [notice,setNotice] = useState("");
  async function refresh() {
    try {setData(await request("/api/phase-one"));}
    catch(error) {setNotice(error.message);setData(undefined);}
  }
  useEffect(()=>{refresh();},[]);
  async function act(action,payload,reload=true) {
    try {await request("/api/phase-one",{action,data:payload});if(reload){setNotice("Saved.");await refresh();}return true;}
    catch(error){setNotice(error.message);return false;}
  }
  async function upload(action,payload,form) {
    try {await request("/api/phase-one",contributionPayload(action,payload,form));setNotice("Saved.");await refresh();return true;}
    catch(error){setNotice(error.message);return false;}
  }
  if (!data) return <main className="fatal"><p role="status">{notice||"Loading Impact Beacon…"}</p>{notice&&<Action onClick={refresh}>Retry</Action>}</main>;
  if (!data.user) return <Login refresh={refresh}/>;
  const admin=data.user.role!=="catalyst";
  const views=admin?["Catalyst registry","Content","Contributions","Feedback inbox",...(data.user.role==="super_admin"?["Master lists"]:[])]:["Homepage","Profile","Availability & Fees","My Contributions","Feedback"];
  const active=views.includes(view)?view:views[0];
  const profile=data.profiles[0]||{};
  function navigate(next,target){setView(next);if(target)setSection(target);}
  return <div className="portal phase-one"><aside className="sidebar"><div className="side-brand portal-brand"><img className="portal-wordmark" src="/brand/impact-beacon-white.svg" width="150" height="56" alt="Impact Beacon"/><small>{admin?"Admin portal":"Catalyst portal"}</small></div>
    <nav aria-label="Portal pages">{views.map(item=><button key={item} className={active===item?"active":""} onClick={()=>navigate(item)}>{item}</button>)}</nav>
  </aside><main className="workspace"><header className="workspace-header"><h1>{active}</h1><button className="button ghost" onClick={async()=>{await request("/api/auth/logout",{});setView("");setNotice("");await refresh();}}>Sign out</button></header>
    {notice&&<p role="status">{notice}</p>}
    {admin?<Admin key={active} view={active} data={data} act={act} refresh={refresh} upload={upload}/>:
      active==="Homepage"?<Feed data={data} profile={profile} navigate={navigate}/>:
      active==="Profile"?<Profile profile={profile} data={data} section={section} setSection={setSection} act={act}/>:
      active==="Availability & Fees"?<Fees profile={profile} act={act}/>:
      active==="My Contributions"?<Contribution data={data} act={act} upload={upload}/>:<Feedback data={data} act={act}/>}
  </main></div>;
}
