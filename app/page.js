"use client";

import { useEffect, useRef, useState } from "react";
import { sections, repeatable, contributions, stages, feedbackCategories, feeBasis, hourBands, labelOf, missingProfile } from "@/lib/phase-one";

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
function Fields({fields,values={},change,masters=[]}) {
  return <div className="form-two">{fields.map(key=>{
    const name = labelOf(key);
    const type = /(^| )sector(s)?$|^industry$/i.test(name) ? "sector" : /expertise|functional areas/i.test(name) ? "skill" : name==="Project category" ? "service_category" : "";
    const options = type && masters.filter(item=>item.type===type && (item.active || (values[name]||"").split(",").includes(item.id)));
    const caption = name + (key.endsWith("*") ? " (mandatory)" : " (optional)");
    if (options) {
      const multiple = !["Primary sector","Industry","Project category"].includes(name);
      return <label key={name} className="field"><span>{caption}</span><select multiple={multiple} value={multiple?(values[name]||"").split(",").filter(Boolean):values[name]||""}
        onChange={event=>change(name,multiple?Array.from(event.target.selectedOptions,option=>option.value).join(","):event.target.value)}>
        {!multiple&&<option value="">Select</option>}{options.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>;
    }
    const long = /summary|description|body|challenge|comments|topics|opportunity|examples/i.test(name);
    return <label key={name} className={long?"field wide":"field"}><span>{caption}</span>{long
      ? <textarea value={values[name]||""} maxLength={name==="Professional summary"?2600:12000} onChange={event=>change(name,event.target.value)}/>
      : <input value={values[name]||""} onChange={event=>change(name,event.target.value)}/>}</label>;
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
        setNotice(data.message);
        setSent(true);
      }
    } catch (error) { if(error.changePassword)setNewPassword("");setNotice(error.message); }
    finally { setBusy(false); }
  }
  return <main className="login-page">
    <section className="login-story"><strong>Impact Beacon</strong><div><p className="eyebrow light">CATALYST NETWORK</p><h1>Stay connected. Share your expertise.</h1><p>Your private workspace for profiles, network updates and contributions.</p></div></section>
    <form className="login-card" onSubmit={submit}>
      <h2>{staff?"Password sign-in":"Sign in to the Catalyst Portal"}</h2>
      <label className="field"><span>Email address</span><input autoComplete="username" type="email" required disabled={sent} value={email} onChange={e=>setEmail(e.target.value)}/></label>
      {(sent||staff)&&<label className="field"><span>{staff?"Password":"Six-digit code"}</span><input required type={staff?"password":"text"} inputMode={staff?undefined:"numeric"} autoComplete={staff?"current-password":"one-time-code"} maxLength={staff?256:6} value={credential} onChange={e=>setCredential(e.target.value)}/></label>}
      {staff&&newPassword!==null&&<label className="field"><span>New password</span><input required minLength={12} maxLength={256} type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></label>}
      <button className="button primary" disabled={busy}>{staff||sent?"Sign in":"Send code"}</button>
      {sent&&<div className="row-actions"><button className="link" type="button" disabled={busy} onClick={()=>submit(null,true)}>Resend code</button><button className="link" type="button" onClick={()=>{setSent(false);setCredential("");setNotice("");}}>Use a different email</button></div>}
      <button className="link" type="button" onClick={()=>{setStaff(!staff);setSent(false);setCredential("");setNotice("");}}>{staff?"Use an email code":"Staff or temporary password sign-in"}</button>
      {notice&&<p role="status">{notice}</p>}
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
        <Fields fields={sections[section]} values={entry} masters={data.masters} change={(name,value)=>change(entries.map((row,i)=>i===index?{...row,[name]:value}:row))}/>
        <button className="link" onClick={()=>change(entries.filter((_,i)=>i!==index))}>Remove entry</button>
      </fieldset>)}<Action onClick={()=>change([...entries,{}])}>Add entry</Action></> :
        <Fields fields={sections[section]||[]} values={draft[section]} masters={data.masters} change={(name,value)=>change({...draft[section],[name]:value})}/>}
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

function Contribution({data,act}) {
  const [kind,setKind] = useState(Object.keys(contributions)[0]);
  const [draft,setDraft] = useState({});
  const [replies,setReplies] = useState({});
  const interest = data.interests.find(item=>item.kind===kind);
  const value = draft[kind]||interest?.fields||{};
  const entries = data.engagements.filter(item=>item.kind===kind);
  return <>
    <section className="card"><Select label="Contribution type" value={kind} onChange={setKind} options={Object.keys(contributions)}/>
      <h2>Expression of Interest</h2><p>{interest?.active?"Active":interest?"Withdrawn":"No standing interest saved"}</p>
      <Fields fields={contributions[kind].interest} values={value} masters={data.masters} change={(name,input)=>setDraft({...draft,[kind]:{...value,[name]:input}})}/>
      <div className="row-actions"><Action onClick={()=>act("interest",{kind,fields:value})}>Save interest</Action>{interest?.active&&<Action onClick={()=>act("withdraw",{kind})}>Withdraw interest</Action>}</div>
    </section>
    <section className="card"><h2>Current opportunities</h2>
      {entries.filter(item=>["shared","changes requested"].includes(item.stage)).map(item=><fieldset key={item.id}><legend>{item.title}</legend><p>{item.brief}</p><p>{item.comment}</p>
        <Fields fields={contributions[kind].response} values={replies[item.id]||item.response} masters={data.masters} change={(name,input)=>setReplies({...replies,[item.id]:{...item.response,...replies[item.id],[name]:input}})}/>
        <div className="row-actions"><Action onClick={()=>act("respond",{id:item.id,fields:replies[item.id]||item.response})}>Submit response</Action><Action onClick={()=>act("respond",{id:item.id,decline:true})}>Decline</Action></div>
      </fieldset>)}
      <h2>Past contributions</h2>{entries.filter(item=>!["shared","changes requested"].includes(item.stage)).map(item=><p key={item.id}>{item.title} · {item.stage}</p>)}
    </section>
    <section className="card"><h2>Engagement tracker</h2>{data.interests.map(item=><p key={item.kind}>{item.kind} · interest {item.active?"active":"withdrawn"}</p>)}{data.engagements.map(item=><p key={item.id}>{item.title} · {item.stage}{item.comment&&` · ${item.comment}`}</p>)}</section>
  </>;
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

function Admin({view,data,act,refresh}) {
  const [form,setForm] = useState({});
  const [search,setSearch] = useState("");
  const [category,setCategory] = useState({});
  const [selected,setSelected] = useState("");
  const [detail,setDetail] = useState({});
  const [notice,setNotice] = useState("");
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
    <section className="card"><h2>Share a current opportunity</h2>
      <Select label="Contribution type" value={form.kind} options={Object.keys(contributions)} onChange={v=>setForm({...form,kind:v,ids:[]})}/>
      <Fields fields={["Title*","Opportunity brief*"]} values={{Title:form.title,"Opportunity brief":form.brief}} change={(name,v)=>change(name==="Title"?"title":"brief",v)}/>
      {data.interests.filter(item=>item.active&&item.kind===form.kind).map(item=><label className="switch-row" key={item.user_id}><input type="checkbox" checked={(form.ids||[]).includes(item.user_id)} onChange={event=>change("ids",event.target.checked?[...(form.ids||[]),item.user_id]:(form.ids||[]).filter(id=>id!==item.user_id))}/><span>{catalystName(item.user_id)}<small>{Object.values(item.fields).filter(Boolean).join(" · ")}</small></span></label>)}
      <Action onClick={()=>act("share",form)}>Share with selected Catalysts</Action>
    </section>
    <section className="card"><h2>Contribution queue and tracker</h2>{data.engagements.map(item=><details key={item.id}><summary>{item.title} · {catalystName(item.user_id)} · {item.stage}</summary><p>{item.brief}</p>
      <dl>{Object.entries(item.response).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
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
  if (!date) return "";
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
  if (!data) return <main className="fatal"><p role="status">{notice||"Loading Impact Beacon…"}</p>{notice&&<Action onClick={refresh}>Retry</Action>}</main>;
  if (!data.user) return <Login refresh={refresh}/>;
  const admin=data.user.role!=="catalyst";
  const views=admin?["Catalyst registry","Content","Contributions","Feedback inbox",...(data.user.role==="super_admin"?["Master lists"]:[])]:["Homepage","Profile","Availability & Fees","My Contributions","Feedback"];
  const active=views.includes(view)?view:views[0];
  const profile=data.profiles[0]||{};
  function navigate(next,target){setView(next);if(target)setSection(target);}
  return <div className="portal phase-one"><aside className="sidebar"><div className="side-brand"><span>IB</span><div><strong>Impact Beacon</strong><small>{admin?"Admin portal":"Catalyst portal"}</small></div></div>
    <nav aria-label="Portal pages">{views.map(item=><button key={item} className={active===item?"active":""} onClick={()=>navigate(item)}>{item}</button>)}</nav>
  </aside><main className="workspace"><header className="workspace-header"><h1>{active}</h1><button className="button ghost" onClick={async()=>{await request("/api/auth/logout",{});setView("");setNotice("");await refresh();}}>Sign out</button></header>
    {notice&&<p role="status">{notice}</p>}
    {admin?<Admin key={active} view={active} data={data} act={act} refresh={refresh}/>:
      active==="Homepage"?<Feed data={data} profile={profile} navigate={navigate}/>:
      active==="Profile"?<Profile profile={profile} data={data} section={section} setSection={setSection} act={act}/>:
      active==="Availability & Fees"?<Fees profile={profile} act={act}/>:
      active==="My Contributions"?<Contribution data={data} act={act}/>:<Feedback data={data} act={act}/>}
  </main></div>;
}
