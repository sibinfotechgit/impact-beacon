"use client";

import { useEffect, useRef, useState } from "react";
import { sections, repeatable, contributions, stages, feedbackCategories, feeBasis, currencies, sectionTitle, hourBands, labelOf, missingProfile, masterType, isMasterMultiSelect, visibleMasterSelections, selfService, referralTypes, topicRoutes, topicFields } from "@/lib/phase-one";
import { contributionUploads } from "@/lib/contribution-files";
import MultiSelect from "./multi-select";
import WorkspaceHeader from "./workspace-header";
import SelectField from "./select-field";
import LocationFields from "./location-fields";
import { fieldOptions, multiFieldOptions } from "@/lib/form-options";
import { displayField, listValues } from "@/lib/location-options";
import { attachmentUrl, AttachmentField, AttachmentLink, FormattedText, LookupField, MonthField, RichTextField } from "./profile-fields";
import { attachmentIds } from "@/lib/portal-attachments";
import { uploadPortalFile } from "@/lib/upload-portal-file";

async function request(path, body) {
  const response = await fetch(path, body === undefined ? {} : {
    method:"POST",
    ...(body instanceof FormData ? {body} : {headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || "Something went wrong."),{changePassword:data.changePassword,demoKeyRequired:data.demoKeyRequired});
  return data;
}
function Select({label,...props}) {
  return <SelectField label={label.replace(/ \((mandatory|optional)\)$/, "")} caption={<FieldLabel label={label}/>} {...props}/>;
}
function FieldLabel({label}) {
  const match = label.match(/^(.*) \((mandatory|optional)\)$/);
  return <span className="field-caption">{match ? <>{match[1]}<small>{match[2]==="mandatory"?"Required":"Optional"}</small></> : label}</span>;
}
function Fields({fields,values={},change,masters=[],help={},choices={},organisations=[],referenceOptions=[],onUploadChange}) {
  const dateLabels={"Start month":"Start date","End month or current":"End date","Start year":"Start date","End year":"End date"};
  const captions = Object.fromEntries(fields.map(key=>{
    const label=labelOf(key);
    return [label,<FieldLabel label={`${dateLabels[label]||label} (${key.endsWith("*")?"mandatory":"optional"})`}/>];
  }));
  return <div className="form-two">{fields.map(key=>{
    const name = labelOf(key);
    const type = masterType(name);
    const options = type && masters.filter(item=>item.type===type && (item.active || (values[name]||"").split(",").includes(item.id)));
    const caption = captions[name];
    const attachment = {"Certificate":"certificate","Project image":"project-image","Profile photo":"profile-photo"}[name];
    if (attachment) return <AttachmentField key={name} caption={caption} purpose={attachment} value={values[name]} change={value=>change(name,value)} help={help[name]} onUploadChange={onUploadChange}/>;
    if (["Start month","End month or current","Start year","End year"].includes(name)) return <MonthField key={name} caption={caption} name={name} value={values[name]} change={value=>change(name,value)} help={help[name]}/>;
    if (name==="Client" || name==="Organisation") return <LookupField key={name} caption={caption} options={organisations} value={values[name]} change={value=>change(name,value)} help={help[name]} shared/>;
    if (name==="Project reference") return <SelectField key={name} label={name} caption={caption} options={referenceOptions}
      value={values[name]} onChange={value=>change(name,value)} help={help[name]}/>;
    if (name==="Challenge, approach and result") return <RichTextField key={name} caption={caption} value={values[name]} change={value=>change(name,value)}/>;
    if(name==="Country") return <LocationFields key={name} values={values} change={change} caption={label=>captions[label]}
      help={help} includeState={Boolean(captions.State)} includeCity={Boolean(captions.City)}/>;
    if(captions.Country && ["State","City"].includes(name)) return null;
    if(choices[name] || fieldOptions[name]) return <SelectField key={name} label={name} caption={caption}
      value={values[name] || (name==="Project currency"?"USD":"")} onChange={v=>change(name,v)} options={choices[name] || fieldOptions[name]} help={help[name]}
      other={name==="Degree or diploma" ? "Other qualification" : undefined}/>;
    if(multiFieldOptions[name]) {
      const options = multiFieldOptions[name].map(item=>typeof item==="string"?{value:item,label:item}:item);
      const saved = values[name];
      const matching = options.find(item=>item.value.toLowerCase()===saved?.trim().toLowerCase());
      const selected = matching ? [matching.value] : listValues(saved).map(value=>options.find(item=>item.value.toLowerCase()===value.toLowerCase())?.value || value);
      for(const value of selected) if(!options.some(item=>item.value===value)) options.push({value,label:value});
      return <MultiSelect key={name} label={name} caption={caption} options={options} values={[...new Set(selected)]}
        onChange={items=>change(name,items.length?`|${items.join("|")}`:"")} help={help[name]}/>;
    }
    if (options) {
      if(isMasterMultiSelect(name)) return <MultiSelect key={name} label={name} caption={caption}
        options={options.map(item=>({value:item.id,label:item.name,disabled:!item.active}))}
        values={(values[name]||"").split(",").filter(Boolean)} onChange={selected=>change(name,selected.join(","))} help={help[name]}/>;
      return <SelectField key={name} label={name} caption={caption} value={values[name]} onChange={v=>change(name,v)}
        options={options.map(item=>({value:item.id,label:item.name,disabled:!item.active}))} help={help[name]}/>;
    }
    const long = /summary|description|body|challenge|comments|topics|opportunity|examples|prompts|methodology|team structure|your experience|your role in this work|anything else|projects you could write up/i.test(name);
    return <label key={name} className={long?"field wide":"field"}>{name==="Location" && captions.Country ? <FieldLabel label="Location notes (optional)"/> : caption}{long
      ? <textarea value={values[name]||""} maxLength={name==="Professional summary"?2600:12000} onChange={event=>change(name,event.target.value)}/>
      : <input type={name==="Confirmed time slot"?"datetime-local":"text"} value={name==="Confirmed time slot"?localDate(values[name]):values[name]||""} onChange={event=>change(name,name==="Confirmed time slot"&&event.target.value?new Date(event.target.value).toISOString():event.target.value)}/>} {help[name]&&<small>{help[name]}</small>}</label>;
  })}</div>;
}
function Action({children,kind="primary",...props}) { return <button type="button" className={`button ${kind}`} {...props}>{children}</button>; }

const viewDescriptions = {
  Homepage: "Network updates and your next steps.",
  Profile: "Manage your professional profile and submit it for review.",
  "Availability & Fees": "Set your weekly availability, rates, and engagement preferences.",
  "My Contributions": "Express interest, respond to opportunities, and track your contributions.",
  Feedback: "Share feedback and read replies from Impact Beacon.",
  "Catalyst registry": "Invite Catalysts, review profiles, and export records.",
  Content: "Organise categories and manage updates on the Catalyst homepage.",
  Contributions: "Share opportunities, review submissions, and update their status.",
  "Feedback inbox": "Review Catalyst feedback, respond, and publish approved testimonials.",
  "Admin accounts": "Grant new staff access to the portal.",
  "Master lists": "Maintain the shared options used in Catalyst profiles and forms."
};

function SectionHeading({title,children}) {
  return <header className="section-heading"><h2>{title}</h2>{children&&<p>{children}</p>}</header>;
}

function Status({children}) {
  return <span className="workspace-status">{children}</span>;
}
function Login({refresh}) {
  const [staff,setStaff] = useState(false);
  const [email,setEmail] = useState("");
  const [credential,setCredential] = useState("");
  const [newPassword,setNewPassword] = useState(null);
  const [sent,setSent] = useState(false);
  const [notice,setNotice] = useState("");
  const [demoCode,setDemoCode] = useState("");
  const [demoKey,setDemoKey] = useState("");
  const [demoKeyRequired,setDemoKeyRequired] = useState(false);
  const [busy,setBusy] = useState(false);
  function resetCodeForm() {
    setSent(false);setCredential("");setNotice("");setDemoCode("");setDemoKey("");setDemoKeyRequired(false);
  }
  async function submit(event, resend=false) {
    event?.preventDefault();
    setBusy(true);
    try {
      if (staff || (sent && !resend)) {
        await request(staff?"/api/auth/login":"/api/auth/code",staff?{email,password:credential,newPassword}:{email,code:credential});
        await refresh();
      } else {
        const linkKey = new URLSearchParams(window.location.hash.slice(1)).get("demo");
        const accessKey = demoKeyRequired ? demoKey : linkKey;
        const data = await request("/api/auth/code",accessKey?{email,demoKey:accessKey}:{email});
        setDemoCode(data.demoCode || "");
        setNotice(data.message);
        setSent(true);
      }
    } catch (error) {
      if(error.changePassword)setNewPassword("");
      if(error.demoKeyRequired)setDemoKeyRequired(true);
      setNotice(error.message);
    }
    finally { setBusy(false); }
  }
  return <main className="login-page">
    <section className="login-story"><img className="portal-wordmark" src="/brand/impact-beacon-white.svg" width="176" height="65" alt="Impact Beacon"/><div><p className="eyebrow light">CATALYST NETWORK</p><h1>Stay connected. Share your expertise.</h1><p>Your private workspace for profiles, network updates and contributions.</p></div></section>
    <form className="login-card" onSubmit={submit}>
      <img className="portal-wordmark mobile-wordmark" src="/brand/impact-beacon.svg" width="150" height="56" alt="Impact Beacon"/>
      <div className="login-heading"><h2>{staff?"Password sign-in":"Sign in to the Catalyst Portal"}</h2><p>{staff?"Enter your staff or temporary credentials.":sent?"Enter the six-digit code to continue.":"Use your registered email address to request a sign-in code."}</p></div>
      <label className="field"><span>Email address</span><input autoComplete="username" type="email" required disabled={sent} value={email} onChange={e=>setEmail(e.target.value)}/></label>
      {!staff&&!sent&&demoKeyRequired&&<label className="field"><span>Staging demo access key</span><input autoComplete="off" type="password" required maxLength={128} value={demoKey} onChange={e=>setDemoKey(e.target.value)}/></label>}
      {(sent||staff)&&<label className="field"><span>{staff?"Password":"Six-digit code"}</span><input required type={staff?"password":"text"} inputMode={staff?undefined:"numeric"} autoComplete={staff?"current-password":"one-time-code"} maxLength={staff?256:6} value={credential} onChange={e=>setCredential(e.target.value)}/></label>}
      {staff&&newPassword!==null&&<label className="field"><span>New password</span><input required minLength={12} maxLength={256} type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></label>}
      <button className="button primary" disabled={busy}>{staff||sent?"Sign in":"Send code"}</button>
      {sent&&<div className="row-actions"><button className="link" type="button" disabled={busy} onClick={()=>submit(null,true)}>Resend code</button><button className="link" type="button" onClick={resetCodeForm}>Use a different email</button></div>}
      <button className="link" type="button" onClick={()=>{setStaff(!staff);resetCodeForm();}}>{staff?"Use an email code":"Staff or temporary password sign-in"}</button>
      {notice&&<p role="status">{notice}</p>}
      {sent&&!staff&&demoCode&&<p role="status">Demo code <strong>{demoCode}</strong></p>}
      {process.env.NEXT_PUBLIC_PORTAL_CONTACT&&<p>Need access? Contact <a href={`mailto:${process.env.NEXT_PUBLIC_PORTAL_CONTACT}`}>{process.env.NEXT_PUBLIC_PORTAL_CONTACT}</a>.</p>}
    </form>
  </main>;
}

function Feed({data,profile,navigate}) {
  const [category,setCategory] = useState("");
  const [limit,setLimit] = useState(12);
  const pinned = data.updates.find(item=>item.pinned);
  const shown = data.updates.filter(item=>!category||item.category_id===category);
  const count = {complete:0,total:0};
  const suggestions = missingProfile(profile.sections||{},profile.fees||{},data.masters,count);
  const percent = Math.min(suggestions.length?99:100,Math.round(100*count.complete/Math.max(1,count.total)));
  return <>
    <section className="welcome workspace-welcome"><div><h2>Welcome, {data.user.name.split(" ")[0]}</h2><p>Your profile is <strong>{profile.status||"draft"}</strong>.</p></div><Action kind="secondary" onClick={()=>navigate("Profile","Intro")}>View profile</Action></section>
    {pinned&&<section className="card announcement-card"><SectionHeading title={pinned.title}>{pinned.summary}</SectionHeading></section>}
    <div className="workspace-columns"><section className="card"><div className="section-toolbar"><SectionHeading title="Network updates"/><Select label="Filter by category" placeholder="All categories" value={category} onChange={value=>{setCategory(value);setLimit(12);}} options={data.categories.map(item=>({value:item.id,label:item.label}))}/></div>
      <div className="network-updates">{shown.slice(0,limit).map(item=><article className="network-update" key={item.id}>
        {item.image_url&&<img src={item.image_url} alt="" loading="lazy" referrerPolicy="no-referrer"/>}
        <h3>{item.title}</h3>{item.summary!==item.title&&<p>{item.summary}</p>}
        <footer>{item.body&&<details><summary>Read more</summary><FormattedText value={item.body}/></details>}
          {/^(https?):\/\//i.test(item.link)&&<a href={item.link}>Open resource</a>}</footer>
      </article>)}</div>
      {!shown.length&&<p>No updates in this category.</p>}
      {shown.length>limit&&<Action onClick={()=>setLimit(limit+12)}>Load more</Action>}
    </section><div className="workspace-stack">
      <section className="card"><SectionHeading title="Profile suggestions"/>{profile.review_comment&&<p>{profile.review_comment}</p>}
        <label className="profile-progress"><strong>{percent}% complete</strong><progress max="100" value={percent}/></label>
        {suggestions.length ? <ul className="profile-suggestions">{suggestions.slice(0,5).map((item,index)=><li key={index}><button type="button" className="link" onClick={()=>navigate(item.section==="Fees"?"Availability & Fees":"Profile",item.section)}><span>{item.text}</span><span className="workspace-chevron" aria-hidden="true"/></button></li>)}</ul> : <p className="empty-copy">Your required profile details are complete.</p>}
        {suggestions.length>5&&<Action kind="secondary" onClick={()=>navigate("Profile","Review and submit")}>Review remaining fields</Action>}
      </section>
      <section className="card"><SectionHeading title="Recent activity"/>{data.engagements.slice(0,3).map(item=><div className="list-row recent-activity-row" key={item.id}><strong>{item.title}</strong><Status>{item.stage}</Status></div>)}{!data.engagements.length&&<p className="empty-copy">No activity yet.</p>}<button className="link" onClick={()=>navigate("My Contributions")}>View engagement tracker</button></section>
    </div></div>
  </>;
}

function Profile({data,profile,section,setSection,act,navigate}) {
  const stored = profile.sections||{};
  const [draft,setDraft] = useState(stored);
  const [dirty,setDirty] = useState(false);
  const [pendingUploads,setPendingUploads] = useState(0);
  const uploadChange = delta=>setPendingUploads(count=>count+delta);
  const editedSection = useRef(null);
  const layout = useRef(null);
  const version = useRef(0);
  const writes = useRef(Promise.resolve());
  const [saveState,setSaveState] = useState("");
  const [consent,setConsent] = useState({});
  const pending = missingProfile(draft,profile.fees||{},data.masters);
  const names = [...Object.keys(sections),"Review and submit"];
  async function save() {
    const target = editedSection.current;
    if (!dirty || !sections[target]) return true;
    const savedVersion = version.current;
    setSaveState("Saving…");
    const next = writes.current.then(()=>act("profile",{section:target,value:draft[target]},false));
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
  async function go(next) {
    if (pendingUploads || !await save()) return;
    setSection(next);
    requestAnimationFrame(()=>layout.current?.scrollIntoView({block:"start"}));
  }
  function change(value) { editedSection.current=section;version.current++;setDraft(previous=>({...previous,[section]:value}));setDirty(true); }
  const list = repeatable.includes(section);
  const defaults = {
    "Professional summary":"Summarise the work you do, your background and where you add value.",
    "Profile photo":"Add a professional photo for your private Catalyst profile.",
    "Total years":"Enter your total years of professional experience.",
    "Impact sector years":"Enter the years you have worked in the impact or development sector.",
    "Start month":"When did this role start?",
    "End month or current":"When did this role end? Choose Current if you still work here.",
    "Start year":"When did you begin this qualification?",
    "End year":"When did you finish? Choose Current if it is ongoing.",
    "Organisation":"Start typing to see a known organisation, or enter a new name.",
    "Client":"Enter who commissioned the work. Use the next field to indicate whether they can be named.",
    "Primary sector":"Select the sector you are best known for.",
    "Top functional areas":"Choose the areas you want to show on your profile card.",
    "Tools":"Select tools and software you use confidently.",
    "Certificate":"Upload a private PDF, JPG or PNG that demonstrates this qualification.",
    "Project reference":"Choose an existing referee or add a referee in References.",
    "Project value band":"Select the approximate contract value. This is for internal use.",
    "Project currency":"Choose the contract currency. The listed bands use the selected currency.",
    "Project image":"Upload photos that demonstrate the work.",
    "Video link":"Add an HTTPS link to a video about this project."
  };
  const help=Object.fromEntries(Object.values(sections).flat().map(field=>{
    const name=labelOf(field);
    return [name,defaults[name]||`Enter or select the ${name.toLowerCase()} for this section.`];
  }));
  for(const item of data.guidance) if(item.key.startsWith("field:")&&item.body) help[item.key.slice(6)]=item.body;
  const entries = list ? draft[section]||[] : [];
  const organisations=[...new Set(["Work experience","Memberships","Projects","References"].flatMap(key=>(draft[key]||[]).map(row=>row.Organisation||row.Client).filter(Boolean)))].sort();
  const referenceOptions=[...new Map((draft.References||[]).filter(row=>row.Name&&row.Email).map(row=>[row.Email,{value:row.Email,label:`${row.Name} · ${row.Email}`}])).values()];
  return <><ProfileSummary profile={draft} masters={data.masters} name={data.user.name} status={profile.status}/><div className="profile-layout" ref={layout}>
    <aside className="card profile-index">
      <div className="profile-index-list"><SectionHeading title="Profile sections"/>
        {names.map(name=><button type="button" key={name} aria-current={section===name?"step":undefined} onClick={()=>go(name)}>{sectionTitle(name)}{pending.some(item=>item.section===name)&&<small>Pending</small>}</button>)}
      </div>
      <label className="field profile-section-picker"><span>Profile section</span>
        <select value={section} disabled={pendingUploads>0} onChange={event=>go(event.target.value)}>
          {section==="View profile"&&<option value={section}>View profile</option>}
          {names.map(name=><option key={name} value={name}>{sectionTitle(name)}{pending.some(item=>item.section===name)?" · Pending":""}</option>)}
        </select>
      </label>
    </aside>
    <section className="card profile-editor">
    <div className="section-toolbar"><SectionHeading title={sectionTitle(section)}>{data.user.name} · {data.user.email}</SectionHeading><Status>{profile.status||"draft"}</Status></div>
    {section==="View profile"?<ProfilePreview profile={draft} masters={data.masters} hideInactive/>:section==="Review and submit" ? <>
      {pending.length>0&&<p role="status">Complete the following required details before submitting your profile.</p>}
      {pending.map((item,index)=><p key={index}><button className="link" onClick={()=>item.section==="Fees"?navigate("Availability & Fees"):go(item.section)}>{item.text}</button></p>)}
      <ProfilePreview profile={draft} masters={data.masters} hideInactive/>
      {[["accurate","My information is accurate and I will keep it up to date"],["storage","Impact Beacon may store my profile and contact me about Catalyst activities"],["alerts","Send me news and opportunity alerts"]].map(([key,label])=><label key={key} className="switch-row"><input type="checkbox" checked={Boolean(consent[key])} onChange={e=>setConsent({...consent,[key]:e.target.checked})}/>{label}</label>)}
      <Action disabled={!consent.accurate||!consent.storage||pending.length>0} onClick={()=>act("submit",consent)}>Submit profile</Action>
    </> : <>
      {stored.prefill&&<p>Pre-filled profile. Check and edit each field before submitting.</p>}
      {section==="Memberships"&&<p>This section is optional. Complete the required fields for any membership you add.</p>}
      {section==="Projects"&&<Action kind="secondary" onClick={()=>go("References")}>Add or edit a project reference</Action>}
      {list ? <>{entries.map((entry,index)=><fieldset key={section+index}><legend>Entry {index+1}</legend>
        <Fields fields={sections[section]} values={entry} masters={data.masters} help={help} organisations={organisations} referenceOptions={referenceOptions} onUploadChange={uploadChange} change={(name,value,reset)=>change(entries.map((row,i)=>i===index?{...row,...reset,[name]:value}:row))}/>
        <button className="link" disabled={pendingUploads>0} onClick={()=>change(entries.filter((_,i)=>i!==index))}>Remove entry</button>
      </fieldset>)}<Action onClick={()=>change([...entries,{}])}>Add entry</Action></> :
        <Fields fields={sections[section]||[]} values={draft[section]} masters={data.masters} help={help} onUploadChange={uploadChange} change={(name,value,reset)=>change({...draft[section],...reset,[name]:value})}/>}
      <div className="section-toolbar editor-footer"><span role="status">{saveState}</span><div className="row-actions"><Action kind="secondary" disabled={names.indexOf(section)<1} onClick={()=>go(names[names.indexOf(section)-1])}>Previous</Action><Action onClick={()=>go(names[names.indexOf(section)+1])}>Save and continue</Action></div></div>
    </>}
  </section></div></>;
}

function ProfileSummary({profile,masters,name,status,catalystNumber}) {
  const intro=profile.Intro||{};
  const expertise=profile.Expertise||{};
  const fullName=[intro["First name"],intro["Last name"]].filter(Boolean).join(" ")||name;
  const initials=fullName.trim().split(/\s+/).slice(0,2).map(part=>part.charAt(0)).join("").toUpperCase();
  const sector=masters.find(item=>item.id===expertise["Primary sector"]&&item.active)?.name;
  const areas=(visibleMasterSelections("Top functional areas",expertise["Top functional areas"],masters)||"")
    .split(",").map(id=>masters.find(item=>item.id===id&&item.active)?.name).filter(Boolean);
  const location=[intro.City,intro.Country].filter(Boolean).join(", ");
  const languages=displayField("Languages and proficiency",intro["Languages and proficiency"]);
  const linkedIn=intro["LinkedIn URL or none"];
  return <section className="profile-summary card">
    {intro["Profile photo"]?<img className="profile-photo" src={attachmentUrl(intro["Profile photo"],true)} alt="" width="80" height="80"/>
      :<span className="profile-photo photo-placeholder" aria-hidden="true">{initials}</span>}
    <div className="profile-summary-content">
      <div className="row-actions">
        <h2>{fullName}</h2><Status>{status||"draft"}</Status>
        {catalystNumber&&<small>IB-C-{String(catalystNumber).padStart(4,"0")}</small>}
      </div>
      {location&&<p>{location}</p>}
      {sector&&<p><strong>Primary sector</strong> {sector}</p>}
      {areas.length>0&&<p><strong>Functional expertise</strong> {areas.join(", ")}</p>}
      {intro["Total years"]&&<p>{intro["Total years"]} years of experience{intro["Impact sector years"]&&`, including ${intro["Impact sector years"]} in the impact sector`}</p>}
      {languages&&<p><strong>Languages</strong> {languages}</p>}
      {/^(https?):\/\//i.test(linkedIn||"")&&<a href={linkedIn} rel="noreferrer">LinkedIn profile</a>}
    </div>
  </section>;
}

function ProfilePreview({profile,masters,hideInactive}) {
  const display = value=>String(value||"").split(",").map(part=>masters.find(item=>item.id===part)?.name||part).join(", ");
  return Object.keys(sections).map(name=><details key={name}><summary>{sectionTitle(name)}</summary>
    {[profile[name]].flat().filter(Boolean).map((row,index)=><dl key={index}>
      {Object.entries(row).map(([label,value])=>[label,hideInactive?visibleMasterSelections(label,value,masters):value])
        .filter(([label,value])=>value&&label!=="Profile photo").map(([label,value])=><div key={label}><dt>{label==="Project image"?"Project images":label}</dt>
          <dd>{label==="Project image"?<div className="row-actions">{attachmentIds(value).map((id,imageIndex)=><AttachmentLink key={id} id={id}>Image {imageIndex+1}</AttachmentLink>)}</div>
            :label==="Certificate"?<AttachmentLink id={value}>Download certificate</AttachmentLink>
            :masterType(label)?display(value):displayField(label,value)}</dd>
        </div>)}
    </dl>)}
  </details>);
}

function Fees({profile,act}) {
  const [value,set] = useState({basis:[],...profile.fees,currency:profile.fees?.currency||"USD"});
  const change = (key,input)=>{setModified(true);set(previous=>({...previous,[key]:input}));};
  const [modified,setModified] = useState(false);
  useEffect(()=>{
    if (!modified) return;
    const timer=setTimeout(()=>act("fees",value),850);
    return ()=>clearTimeout(timer);
  },[value,modified]);
  return <section className="card" onChange={()=>setModified(true)}><SectionHeading title="Availability and rates">Set the time you can offer and how you prefer to be paid.</SectionHeading><div className="form-two">
    <Select label="Weekly hours available (mandatory)" value={value.hours} onChange={v=>change("hours",v)} options={hourBands}/>
    <Select label="Currency (mandatory)" value={value.currency} onChange={v=>change("currency",v)} options={currencies}/>
    <Select label="Flexibility for smaller nonprofits (mandatory)" value={value.flexibility} onChange={v=>change("flexibility",v)} options={["Yes, open to a reduced rate","Depends on the project","No"]}/>
    <Select label="Interested in pro bono work" value={value.proBono} onChange={v=>change("proBono",v)} options={["Yes","No"]}/>
    <fieldset className="wide"><legend><FieldLabel label="Preferred fee basis (mandatory)"/></legend><div className="choice-grid">{feeBasis.map(basis=><label className="switch-row" key={basis}><input type="checkbox" checked={value.basis.includes(basis)} onChange={event=>change("basis",event.target.checked?[...value.basis,basis]:value.basis.filter(item=>item!==basis))}/>{basis}</label>)}</div></fieldset>
    {["Hourly","Daily"].filter(basis=>value.basis.includes(basis)).flatMap(basis=>["minimum","maximum"].map((part,index)=><label className="field" key={basis+part}><span>{basis} {part}</span><input type="number" min="0" value={value[basis]?.[index]||""} onChange={event=>{const next=[...(value[basis]||["",""])];next[index]=event.target.value;change(basis,next);}}/></label>))}
    <label className="field wide"><span>Notes</span><textarea maxLength={600} value={value.notes||""} onChange={event=>change("notes",event.target.value)}/></label>
  </div><div className="editor-footer"><Action onClick={()=>act("fees",value)}>Save availability and fees</Action></div></section>;
}

function Upload({purpose,label,required=false}) {
  const rule=contributionUploads[purpose];
  return <label className="field"><span>{label}</span><input type="file" name={purpose} accept={rule.extensions} multiple={rule.count>1} required={required}/><small>Up to {rule.megabytes} MB per file</small></label>;
}

function FileLinks({data,id}) {
  return <ul>{data.files.filter(file=>file.engagement_id===id).map(file=><li key={file.id}><a href={`/api/phase-one/files/${file.id}`}>{file.name}</a> · {file.purpose}</li>)}</ul>;
}

function Guidance({data,name}) {
  const guidance=data.guidance.find(item=>item.key===name);
  if(!guidance?.body&&!guidance?.video) return null;
  return <div><p>{guidance.body}</p>{guidance.video&&<a href={guidance.video} target="_blank" rel="noopener noreferrer">Watch the instructions</a>}</div>;
}

function EngagementTracker({entries,title="Engagement tracker"}) {
  return <section className="card"><SectionHeading title={title}/>
    {entries.length?<ul className="engagement-list">{entries.map(item=><li className="list-row" key={item.id}>
      <div><strong>{item.title}</strong><small>{item.kind} · {formatDate(item.updated_at)}</small>{item.comment&&<p>{item.comment}</p>}</div>
      <Status>{item.stage}</Status>
    </li>)}</ul>:<p className="empty-copy">No contributions to track yet.</p>}
  </section>;
}

function formatDate(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return "";
  return new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"long",year:"numeric"}).format(new Date(value));
}

function Contribution({data,act,upload,kind,setKind}) {
  const [draft,setDraft] = useState({});
  const [submission,setSubmission] = useState({});
  const [submitted,setSubmitted] = useState(false);
  const interest = data.interests.find(item=>item.kind===kind);
  const value = draft[kind]||interest?.fields||{};
  const entries = data.engagements.filter(item=>item.kind===kind);
  const current=["shared","confirmed","documents released","changes requested","draft ready"];
  return <>
    <section className="card contribution-nav"><Guidance data={data} name="overview"/><nav aria-label="Contribution types">{["Overview",...Object.keys(contributions)].map(value=><button type="button" key={value} aria-current={kind===value?"true":undefined} onClick={()=>{if(value!==kind){setKind(value);setSubmission({});setSubmitted(false);}}}>{value}</button>)}</nav></section>
    {kind==="Overview"?<EngagementTracker entries={data.engagements}/>:<>
    <section className="card">
      <Guidance data={data} name={kind}/>
      <div className="section-toolbar"><SectionHeading title="Expression of Interest"/><Status>{interest?.active?"Active":interest?"Withdrawn":"Not submitted"}</Status></div>
      {kind==="Grow the Circle"&&<MultiSelect label="Introductions you can make"
        options={referralTypes.map(type=>({value:type,label:type}))}
        values={(value["Introductions you can make"]||"").split("|").filter(Boolean)}
        onChange={selected=>setDraft({...draft,[kind]:{...value,"Introductions you can make":selected.join("|")}})}/>}
      <Fields fields={contributions[kind].interest.filter(item=>item!=="Introductions you can make*")} values={value} masters={data.masters} change={(name,input)=>setDraft({...draft,[kind]:{...value,[name]:input}})}/>
      <div className="row-actions editor-footer"><Action onClick={()=>act("interest",{kind,fields:value})}>Save interest</Action>{interest?.active&&<Action kind="secondary" onClick={()=>act("withdraw",{kind})}>Withdraw interest</Action>}</div>
    </section>
    <section className="card"><SectionHeading title={kind==="Case studies"?"Submit a case study":kind==="Grow the Circle"?"Submit a referral":"Current opportunities"}/>
      {!entries.some(item=>current.includes(item.stage))&&!(selfService.includes(kind)&&interest?.active)&&<p className="empty-copy">{interest?.active?"No open opportunities for this contribution type.":"Save an Expression of Interest to get started."}</p>}
      {selfService.includes(kind)&&interest?.active&&(submitted?<Action onClick={()=>setSubmitted(false)}>{kind==="Case studies"?"Submit another case study":"Submit another referral"}</Action>:
        <form onSubmit={async event=>{event.preventDefault();if(await upload("selfSubmit",{kind,fields:submission},event.currentTarget)){setSubmission({});setSubmitted(true);}}}>
          <Fields fields={contributions[kind].response} values={submission} change={(key,val)=>setSubmission({...submission,[key]:val})} masters={data.masters} choices={kind==="Grow the Circle"?{"Referral type":(interest.fields["Introductions you can make"]||"").split("|").filter(Boolean)}:{}}/>
          <Upload purpose="supporting" label="Supporting files (optional)"/>
          {kind==="Case studies"&&<Upload purpose="cover" label="Cover image (optional)"/>}
          <button className="button primary">Submit contribution</button>
        </form>)}
      {entries.filter(item=>current.includes(item.stage)).map(item=><Opportunity key={item.id+item.stage} item={item} data={data} act={act} upload={upload}/>)}
    </section>
    <section className="card"><SectionHeading title="Past contributions"/>{entries.filter(item=>!current.includes(item.stage)).map(item=><details key={item.id}><summary>{item.title} · {item.stage}</summary><p>{item.comment}</p><FileLinks data={data} id={item.id}/>{kind==="Proposals"&&item.stage==="inputs submitted"&&<Action kind="secondary" onClick={()=>act("withdrawProposal",{id:item.id})}>Withdraw</Action>}</details>)}{!entries.some(item=>!current.includes(item.stage))&&<p className="empty-copy">Nothing to show yet.</p>}</section>
    <EngagementTracker entries={entries} title={kind+" tracker"}/>
    </>}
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
  return <fieldset><legend>{item.title}</legend>{(stage==="confirmed"||topic&&workflow.confirmedAt)&&<Status>Confirmed</Status>}<p style={{whiteSpace:"pre-line"}}>{item.brief}</p><p>{item.comment}</p>
    {kind==="Proposals"&&workflow.proposalType&&<p>{[workflow.proposalType,...(workflow.sector||"").split(",").map(id=>data.masters.find(master=>master.id===id&&master.active)?.name)].filter(Boolean).join(" · ")}</p>}
    {kind==="Client calls"&&workflow.clientPurpose&&<dl><dt>Client and purpose</dt><dd>{workflow.clientPurpose}</dd><dt>Expected role</dt><dd>{workflow.expectedRole}</dd><dt>Proposed date or window</dt><dd>{workflow.proposedWindow}</dd></dl>}
    {stage==="shared"&&workflow.expiresAt&&<p>Confirm by {formatDate(workflow.expiresAt)}</p>}
    {stage==="shared"&&(!legacy?<div className="row-actions"><Action onClick={()=>act("confirmContribution",{id:item.id})}>Confirm</Action><Action onClick={()=>act("respond",{id:item.id,decline:true})}>Decline</Action></div>:<Action onClick={()=>act("confirmContribution",{id:item.id})}>Confirm</Action>)}
    {stage!=="shared"&&<FileLinks data={data} id={item.id}/>}
    {stage==="draft ready"&&<><FormattedText value={workflow.draftText}/><label className="field"><span>Requested edits</span><textarea value={values.comment||""} onChange={event=>change("comment",event.target.value)}/></label><Action onClick={()=>act("approveDraft",{id:item.id,approve:true})}>Approve final draft</Action><Action onClick={()=>act("approveDraft",{id:item.id,comment:values.comment})}>Request edits</Action></>}
    {["confirmed","documents released","changes requested"].includes(stage)&&<form onSubmit={event=>{event.preventDefault();upload("respond",{id:item.id,fields:values,route,method},event.currentTarget);}}>
      {topic&&workflow.inputsDue&&<p>Inputs due {formatDate(workflow.inputsDue)}</p>}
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
  const [mode,setMode] = useState("Feedback");
  const [pendingUploads,setPendingUploads] = useState(0);
  const change = (key,value)=>setForm({...form,[key]:value});
  return <div className="workspace-columns feedback-layout"><section className="card"><SectionHeading title={mode==="Feedback"?"Send feedback":mode==="Testimonial"?"Give a testimonial":mode}/>
    <nav className="row-actions" aria-label="Feedback forms">{["Feedback","Testimonial","Talk to other Catalysts"].map(item=><Action key={item} kind={mode===item?"primary":"secondary"} aria-pressed={mode===item} onClick={()=>{setMode(item);setForm({});}}>{item}</Action>)}</nav>
    {mode==="Feedback"&&<Select label="Category (mandatory)" value={form.category} options={feedbackCategories.slice(0,-2)} onChange={v=>change("category",v)}/>}
    <label className="field"><span>{mode==="Feedback"?"Comments":mode==="Testimonial"?"Testimonial":"What would you like to discuss?"}</span><textarea maxLength={1500} value={form.comments||""} onChange={event=>change("comments",event.target.value)}/></label>
    {mode==="Feedback"&&<>
    <Select label="Rating (optional)" value={form.rating} options={["1","2","3","4","5"]} onChange={v=>change("rating",v)}/>
    <Select label="May we contact you?" value={form.contact} options={["Yes","No"]} onChange={v=>change("contact",v)}/>
    <AttachmentField key={form.screenshot?"attached":"screenshot"} purpose="feedback-screenshot" caption="Screenshot (optional)" value={form.screenshot} change={value=>change("screenshot",value)}
      onUploadChange={delta=>setPendingUploads(count=>count+delta)}/>
    </>}
    {mode==="Testimonial"&&<><label className="field">Project or context (optional)<input value={form.context||""} onChange={event=>change("context",event.target.value)}/></label><Select label="Permission to publish (mandatory)" value={form.permission} options={["Name, role and photo","Name only","Do not publish"]} onChange={v=>change("permission",v)}/></>}
    {mode==="Talk to other Catalysts"&&<label className="field">Sectors or areas of interest (optional)<input value={form.interests||""} onChange={event=>change("interests",event.target.value)}/></label>}
    <Action disabled={pendingUploads>0} onClick={async()=>{if(await act("feedback",{...form,category:mode==="Feedback"?form.category:mode}))setForm({});}}>Submit</Action>
  </section><section className="card"><SectionHeading title="Feedback history"/>{data.feedback.map(item=><div className="list-row" key={item.id}><div><strong>{item.category}</strong><p>{item.fields.comments}</p>{item.reply&&<p>Impact Beacon: {item.reply}</p>}</div></div>)}{!data.feedback.length&&<p className="empty-copy">You haven’t sent feedback yet.</p>}</section></div>;
}

function Admin({view,data,act,refresh,upload}) {
  const [form,setForm] = useState({});
  const [search,setSearch] = useState("");
  const [category,setCategory] = useState({});
  const [selected,setSelected] = useState("");
  const [detail,setDetail] = useState({});
  const [notice,setNotice] = useState("");
  const [editingMaster,setEditingMaster]=useState(null);
  const [deletingMaster,setDeletingMaster]=useState(null);
  const [masterBusy,setMasterBusy]=useState(false);
  const [guidanceKey,setGuidanceKey]=useState("overview");
  const [guidanceDraft,setGuidanceDraft]=useState(null);
  const [contributionTab,setContributionTab]=useState("Queue");
  const guidance=guidanceDraft||data.guidance.find(item=>item.key===guidanceKey)||{};
  const change = (key,value)=>setForm({...form,[key]:value});
  const catalystName = id=>data.profiles.find(item=>item.id===id)?.name||"Catalyst";
  async function legacy(action,payload) {
    try {
      const result=await request("/api/action",{action,data:payload});
      setNotice(result.result?.inviteLink?`Invitation created: ${location.origin}${result.result.inviteLink}`:"Saved.");
      await refresh();
      return true;
    } catch(error) {setNotice(error.message);return false;}
  }
  async function saveMaster(action,payload) {
    setMasterBusy(true);
    try {return await legacy(action,payload);}
    finally {setMasterBusy(false);}
  }
  if (view==="Admin accounts") return <section className="card"><SectionHeading title="Add an admin"/>
    <form onSubmit={async event=>{event.preventDefault();if(await legacy("createAdmin",form))setForm({});}}>
      <label className="field">Name<input required value={form.name||""} onChange={event=>change("name",event.target.value)}/></label>
      <label className="field">Email<input type="email" required value={form.email||""} onChange={event=>change("email",event.target.value)}/></label>
      <label className="field">Password<input type="password" autoComplete="new-password" minLength={8} required value={form.password||""} onChange={event=>change("password",event.target.value)}/></label>
      <button className="button primary">Create admin</button>
    </form>{notice&&<p role="status">{notice}</p>}
  </section>;
  if (view==="Content") return <div className="workspace-columns content-layout">
    <section className="card"><SectionHeading title="Homepage categories"/><div className="form-two"><label className="field"><span>Category name</span><input value={category.label||""} onChange={e=>setCategory({...category,label:e.target.value})}/></label>
      <label className="field"><span>Display order</span><input type="number" value={category.position||0} onChange={e=>setCategory({...category,position:e.target.value})}/></label>
      </div><label className="switch-row"><input type="checkbox" checked={category.visible!==false} onChange={e=>setCategory({...category,visible:e.target.checked})}/>Visible</label>
      <Action onClick={async()=>{if(await act("category",category))setCategory({});}}>Save category</Action>
      <div className="category-list">{data.categories.map(item=><button type="button" key={item.id} aria-pressed={category.id===item.id} onClick={()=>setCategory(item)}>{item.label}</button>)}</div>
    </section>
    <section className="card"><h2>{form.id?"Edit update":"Create update"}</h2>
      <Select label="Category" value={form.category_id} options={data.categories.map(item=>({value:item.id,label:item.label}))} onChange={v=>change("category_id",v)}/>
      <Fields fields={["Title*","Summary*","Body","Link"]} values={{Title:form.title,Summary:form.summary,Body:form.body,Link:form.link}} change={(key,v)=>change(key.toLowerCase(),v)}/>
      <label className="field">Cover image URL<input type="url" value={form.image_url||""} onChange={event=>change("image_url",event.target.value)}/></label>
      <div className="form-two schedule-fields">{["publish_at","expires_at"].map(key=><label className="field" key={key}><span>{key==="publish_at"?"Publish at":"Expire at"}</span><input type="datetime-local" value={localDate(form[key])} onChange={e=>change(key,e.target.value?new Date(e.target.value).toISOString():"")}/></label>)}</div>
      {["published","pinned"].map(key=><label className="switch-row" key={key}><input type="checkbox" checked={Boolean(form[key])} onChange={e=>change(key,e.target.checked)}/>{key==="published"?"Publish":"Pin as announcement"}</label>)}
      <Action onClick={async()=>{if(await act("update",form))setForm({});}}>Save update</Action>
      {data.updates.map(item=><div className="list-row" key={item.id}><strong>{item.title}</strong><button className="link" onClick={()=>setForm(item)}>Edit</button></div>)}
    </section>
  </div>;
  if (view==="Contributions") return <>
    <nav className="row-actions" aria-label="Admin contribution sections">{["Queue","Engagement tracker"].map(item=><Action key={item} kind={contributionTab===item?"primary":"secondary"} aria-pressed={contributionTab===item} onClick={()=>setContributionTab(item)}>{item}</Action>)}</nav>
    {contributionTab==="Engagement tracker"?<EngagementTracker entries={data.engagements.map(item=>({...item,comment:[catalystName(item.user_id),item.comment].filter(Boolean).join(" · ")}))}/>:<>
    <section className="card"><h2>Contribution instructions</h2>
      <Select label="Instructions for" value={guidanceKey} options={["overview",...Object.keys(contributions),...Array.from(new Set(Object.values(sections).flat().map(labelOf))).map(label=>({value:"field:"+label,label:"Profile field · "+label}))]} onChange={value=>{if(value){setGuidanceKey(value);setGuidanceDraft(null);}}}/>
      <label className="field"><span>Instruction text</span><textarea value={guidance.body||""} onChange={event=>setGuidanceDraft({...guidance,body:event.target.value})}/></label>
      <label className="field"><span>Instruction video URL</span><input type="url" value={guidance.video||""} onChange={event=>setGuidanceDraft({...guidance,video:event.target.value})}/></label>
      <Action onClick={async()=>{if(await act("guidance",{...guidance,key:guidanceKey}))setGuidanceDraft(null);}}>Save instructions</Action>
    </section>
    <section className="card"><h2>Share a current opportunity</h2>
      <form onSubmit={async event=>{event.preventDefault();const element=event.currentTarget;if(await upload("share",form,element)){element.reset();setForm({});}}}>
      <Select label="Contribution type" value={form.kind} options={Object.keys(contributions).filter(kind=>!selfService.includes(kind))} onChange={v=>setForm({kind:v,ids:[]})}/>
      {form.kind==="Thought leadership"&&<Select label="Format" value={form.format} options={["Article / Blog","Webinar","Podcast","Video","Other"]} onChange={v=>setForm({...form,format:v,topics:v==="Article / Blog"?[{}, {}, {}]:[]})}/>}
      {form.format==="Article / Blog"?<>
        {form.topics.map((topic,index)=><fieldset key={index}><legend>Topic {index+1}</legend><Fields fields={["Title*","Prompts (one per line)*"]} values={{Title:topic.title,"Prompts (one per line)":topic.brief}} change={(name,v)=>change("topics",form.topics.map((item,i)=>i===index?{...item,[name==="Title"?"title":"brief"]:v}:item))}/></fieldset>)}
        {form.topics.length===3&&<Action onClick={()=>change("topics",[...form.topics,{}])}>Add fourth topic</Action>}
      </>:<Fields fields={["Title*","Opportunity brief*"]} values={{Title:form.title,"Opportunity brief":form.brief}} change={(name,v)=>change(name==="Title"?"title":"brief",v)}/>}
      {form.kind==="Client calls"&&<div className="form-two">{[["clientPurpose","Client and purpose"],["expectedRole","Expected role"],["proposedWindow","Proposed date or window"]].map(([key,label])=><label className="field" key={key}>{label}<input required value={form[key]||""} onChange={event=>change(key,event.target.value)}/></label>)}</div>}
      <div className="form-two schedule-fields"><label className="field"><span>Expiry date and time</span><input type="datetime-local" required value={localDate(form.expiresAt)} onChange={event=>change("expiresAt",event.target.value?new Date(event.target.value).toISOString():"")}/></label>
      <label className="field"><span>Reminder hours before expiry</span><input type="number" min="1" max="720" value={form.reminderHours??48} onChange={event=>change("reminderHours",event.target.value)}/></label></div>
      {(form.kind==="Client calls"||form.format==="Article / Blog")&&<label className="field"><span>Scheduling URL</span><input required type="url" value={form.schedulingLink||""} onChange={event=>change("schedulingLink",event.target.value)}/></label>}
      {form.kind==="Proposals"&&<><Fields fields={["Proposal type","Sector"]} values={form} choices={{"Proposal type":multiFieldOptions["Proposal types"]}} masters={data.masters} change={change}/>
        <Upload purpose="documents" label="Draft proposal and opportunity documents" required/><h3>Tailor the Your Inputs form</h3><Fields fields={contributions.Proposals.response.map(labelOf)} values={form.prompts} change={(key,value)=>change("prompts",{...form.prompts,[key]:value})}/></>}
      {data.interests.filter(item=>item.active&&item.kind===form.kind).map(item=><label className="switch-row" key={item.user_id}><input type="checkbox" checked={(form.ids||[]).includes(item.user_id)} onChange={event=>change("ids",event.target.checked?[...(form.ids||[]),item.user_id]:(form.ids||[]).filter(id=>id!==item.user_id))}/><span>{catalystName(item.user_id)}<small>{Object.entries(item.fields).filter(([,value])=>value).map(([key,value])=>displayField(key,value)).join(" · ")}</small></span></label>)}
      <button className="button primary" disabled={!form.ids?.length}>Share with selected Catalysts</button>
      </form>
    </section>
    <section className="card"><h2>Contribution queue</h2>{data.engagements.map(item=><details key={item.id}><summary>{item.title} · {catalystName(item.user_id)} · {item.stage}</summary><p>{item.brief}</p>
      <dl>{Object.entries(item.response).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{key==="Challenge, approach and result"?<FormattedText value={value}/>:value}</dd></div>)}</dl><FileLinks data={data} id={item.id}/>
      {item.kind==="Thought leadership"&&["submitted","in review","topic call booked","draft changes requested","draft ready"].includes(item.stage)&&<form onSubmit={event=>{event.preventDefault();upload("sendDraft",{id:item.id,draftText:detail[item.id]?.draftText},event.currentTarget);}}>
        <label className="field"><span>Final draft text</span><textarea maxLength={60000} value={detail[item.id]?.draftText||""} onChange={event=>setDetail({...detail,[item.id]:{...detail[item.id],draftText:event.target.value}})}/><small>Paste the article or upload a searchable PDF or DOCX to extract the text.</small></label>
        <Upload purpose="draft" label="Draft document"/>
        <button className="button primary">Send for Catalyst approval</button>
      </form>}
      <Select label="Next stage" value={detail[item.id]?.stage} options={stages[item.kind]||[]} onChange={value=>setDetail({...detail,[item.id]:{...detail[item.id],stage:value}})}/>
      <label className="field"><span>Comment</span><input value={detail[item.id]?.comment||""} onChange={event=>setDetail({...detail,[item.id]:{...detail[item.id],comment:event.target.value}})}/></label>
      <Action onClick={()=>act("stage",{id:item.id,...detail[item.id]})}>Update stage</Action>
      {["Thought leadership","Case studies"].includes(item.kind)&&item.stage==="approved"&&<Action onClick={()=>act("stage",{id:item.id,stage:"published",comment:detail[item.id]?.comment||item.comment})}>Publish</Action>}
      {item.kind==="Case studies"&&["submitted","in review","changes requested"].includes(item.stage)&&<Action onClick={()=>act("stage",{id:item.id,stage:"approved",comment:detail[item.id]?.comment||item.comment})}>Approve case study</Action>}
    </details>)}</section>
  </>}</>;
  if (view==="Feedback inbox") return <section className="card"><SectionHeading title="Inbox"/>{!data.feedback.length&&<p className="empty-copy">There’s no feedback to review yet.</p>}{data.feedback.map(item=><details key={item.id}><summary>{item.category} · {catalystName(item.user_id)}</summary><p>{item.fields.comments}</p><p>{item.fields.permission}</p>
    {item.fields.context&&<p>Context: {item.fields.context}</p>}{item.fields.interests&&<p>Areas of interest: {item.fields.interests}</p>}<AttachmentLink id={item.fields.screenshot}>Download screenshot</AttachmentLink>
    <label className="field"><span>Reply</span><textarea value={detail[item.id]??item.reply} onChange={event=>setDetail({...detail,[item.id]:event.target.value})}/></label><Action onClick={()=>act("reply",{id:item.id,reply:detail[item.id]??item.reply})}>Save reply</Action>
    {item.category==="Testimonial"&&!item.fields.published&&["Name only","Name, role and photo"].includes(item.fields.permission)&&<Action onClick={()=>act("publishTestimonial",{id:item.id})}>Publish testimonial</Action>}
  </details>)}</section>;
  if (view==="Master lists") return <section className="card">
    <Select label="List" value={form.type} options={[{value:"skill",label:"Functional expertise"},{value:"sector",label:"Sectors"},{value:"service_category",label:"Project categories"}]} onChange={v=>change("type",v)}/>
    <label className="field"><span>New value</span><input value={form.name||""} onChange={event=>change("name",event.target.value)}/></label>
    <Action disabled={masterBusy||!form.type||!form.name?.trim()} onClick={async()=>{if(await saveMaster("addTaxonomy",form))change("name","");}}>Add master value</Action>
    {notice&&<p role="status">{notice}</p>}
    {data.masters.map(item=><div className="master-record" key={item.id}>
      <div className="list-row">
        <div><strong>{item.name}</strong><small>{item.type.replaceAll("_"," ")} · {item.active?"Active":"Hidden"}</small></div>
        <div className="row-actions">
          <Action kind="secondary" disabled={masterBusy} onClick={()=>{setDeletingMaster(null);setEditingMaster(item);setNotice("");}}>Edit</Action>
          <Action kind="secondary" disabled={masterBusy} onClick={()=>saveMaster("updateTaxonomy",{...item,active:!item.active})}>{item.active?"Hide":"Show"}</Action>
          <Action kind="secondary" disabled={masterBusy} onClick={()=>{setEditingMaster(null);setDeletingMaster(item.id);setNotice("");}}>Delete</Action>
        </div>
      </div>
      {editingMaster?.id===item.id&&<form className="master-edit" onSubmit={async event=>{
        event.preventDefault();
        if(await saveMaster("updateTaxonomy",editingMaster))setEditingMaster(null);
      }}>
        <label className="field"><span>Edit name</span><input required maxLength={120} autoFocus value={editingMaster.name} onChange={event=>setEditingMaster({...editingMaster,name:event.target.value})}/></label>
        <div className="row-actions"><button className="button primary" disabled={masterBusy}>Save changes</button><Action kind="secondary" onClick={()=>setEditingMaster(null)}>Cancel</Action></div>
      </form>}
      {deletingMaster===item.id&&<div className="master-edit"><p>Delete “{item.name}”? Values in use can be hidden instead.</p>
        <div className="row-actions"><Action disabled={masterBusy} onClick={async()=>{if(await saveMaster("deleteTaxonomy",{id:item.id}))setDeletingMaster(null);}}>Confirm delete</Action><Action kind="secondary" onClick={()=>setDeletingMaster(null)}>Cancel</Action></div>
      </div>}
    </div>)}
  </section>;
  const people=data.profiles.filter(item=>[item.name,item.email,item.linkedin_url,JSON.stringify(item.sections),...data.masters.filter(master=>JSON.stringify(item.sections)?.includes(master.id)).map(master=>master.name)].join(" ").toLowerCase().includes(search.toLowerCase()));
  return <>
    <section className="card"><h2>Invite a Catalyst</h2><Fields fields={["Name*","Email*"]} values={form} change={change}/>
      <Action onClick={()=>legacy("inviteCatalyst",{name:form.Name,email:form.Email})}>Create invitation</Action>
      <label className="field"><span>Bulk import CSV (name,email)</span><textarea value={form.csv||""} onChange={event=>change("csv",event.target.value)}/></label><Action onClick={()=>legacy("importCatalysts",{csv:form.csv})}>Import</Action>
      {notice&&<p role="status">{notice}</p>}
    </section>
    <section className="card"><div className="section-toolbar registry-toolbar"><label className="field"><span>Search profiles</span><input type="search" placeholder="Name, email or expertise" value={search} onChange={event=>setSearch(event.target.value)}/></label>
      <a className="button secondary" href={`/api/phase-one/export?type=csv&ids=${people.map(item=>item.id).join(",")}`}>Export results as CSV</a></div>
      {!people.length&&<p className="empty-copy">No Catalyst profiles match your search.</p>}
      {people.map(item=><article className="registry-profile" key={item.id}>
        <ProfileSummary profile={item.sections||{}} name={item.name} status={item.status||item.account_status} catalystNumber={item.catalyst_number} masters={data.masters}/>
        <details><summary>View full profile and actions</summary>
        <p>{item.email}</p><ProfilePreview profile={item.sections||{}} masters={data.masters}/>
        {item.fees&&<p>Weekly hours: {item.fees.hours||"—"} · {item.fees.currency} · {(item.fees.basis||[]).join(", ")}</p>}
        <div className="row-actions"><a className="button secondary" href={`/api/phase-one/export?type=pdf&ids=${item.id}`}>PDF</a><a className="button secondary" href={`/api/phase-one/export?type=docx&ids=${item.id}`}>Word</a><Action onClick={()=>act("revoke",{id:item.id})}>End sessions</Action></div>
        {item.status==="submitted"&&<><label className="field"><span>Review comment</span><input value={detail[item.id]||""} onChange={event=>setDetail({...detail,[item.id]:event.target.value})}/></label><div className="row-actions">{["approved","changes requested"].map(status=><Action key={status} onClick={()=>act("review",{id:item.id,status,comment:detail[item.id]})}>{status==="approved"?"Approve":"Request changes"}</Action>)}</div></>}
        <Action onClick={()=>setSelected(selected===item.id?"":item.id)}>Pre-fill from CV or LinkedIn PDF</Action>
        <Action onClick={async()=>{try{const {result}=await request("/api/phase-one",{action:"temporary",data:{id:item.id}});setNotice(`Temporary credentials for ${result.email}: ${result.password}`);}catch(error){setNotice(error.message);}}}>Issue temporary credentials</Action>
        {selected===item.id&&<form onSubmit={async event=>{
          event.preventDefault();
          const file=new FormData(event.currentTarget).get("file");
          try{
            setNotice("Uploading CV or LinkedIn file…");
            const attachment=await uploadPortalFile(file,"prefill");
            await request("/api/phase-one/prefill",{id:item.id,attachment});
            setNotice("Pre-filled data saved for review.");await refresh();
          }
          catch(error){setNotice(error.message);}
        }}><label className="field"><span>CV or LinkedIn export</span><input type="file" name="file" accept=".pdf,.docx" required/></label><button className="button primary">Extract profile details</button></form>}
      </details></article>)}
    </section>
  </>;
}

function localDate(date) {
  if (!date || !Number.isFinite(Date.parse(date))) return "";
  const value=new Date(date);
  return new Date(value.getTime()-value.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

const initialNavigation={view:"",section:"Intro",kind:"Overview"};
const navigationKey=user=>`impact-beacon:navigation:${user.role}:${user.id}`;
function readNavigation(user) {
  if(!user)return initialNavigation;
  try {
    const stored=JSON.parse(localStorage.getItem(navigationKey(user))||"{}")||{};
    return {
      view:typeof stored.view==="string"?stored.view:"",
      section:Object.hasOwn(sections,stored.section)||["Review and submit","View profile"].includes(stored.section)?stored.section:"Intro",
      kind:Object.hasOwn(contributions,stored.kind)?stored.kind:initialNavigation.kind
    };
  } catch {return initialNavigation;}
}

export default function Home() {
  const [data,setData] = useState();
  const [navigation,setNavigation]=useState(initialNavigation);
  const previousAccount=useRef(null);
  const [notice,setNotice] = useState("");
  const [signingOut,setSigningOut]=useState(false);
  const activeForms=useRef(new WeakSet());
  const uploadedFiles=useRef(new WeakMap());
  async function signOut() {
    setSigningOut(true);
    try {
      await request("/api/auth/logout",{});
      setNotice("");
      await refresh();
    } catch(error) {
      setNotice(error.message);
    } finally {
      setSigningOut(false);
    }
  }
  async function refresh() {
    try {
      const next=await request("/api/phase-one");
      const key=next.user?navigationKey(next.user):null;
      if(key!==previousAccount.current) {
        previousAccount.current=key;
        setNavigation(readNavigation(next.user));
      }
      setData(next);
    }
    catch(error) {setNotice(error.message);setData(undefined);}
  }
  useEffect(()=>{refresh();},[]);
  async function act(action,payload,reload=true) {
    try {await request("/api/phase-one",{action,data:payload});if(reload){setNotice("Saved.");await refresh();}return true;}
    catch(error){setNotice(error.message);return false;}
  }
  async function upload(action,payload,form) {
    if(activeForms.current.has(form)) return false;
    activeForms.current.add(form);
    try {
      const attachments={};
      for(const input of form.querySelectorAll('input[type="file"][name]')){
        const ids=[];
        for(const file of input.files){
          let cached=uploadedFiles.current.get(file);
          if(cached?.purpose!==input.name){
            setNotice(`Uploading ${file.name}…`);
            cached={purpose:input.name,id:await uploadPortalFile(file,input.name)};
            uploadedFiles.current.set(file,cached);
          }
          ids.push(cached.id);
        }
        if(ids.length) attachments[input.name]=ids;
      }
      await request("/api/phase-one",{action,data:payload,attachments});
      setNotice("Saved.");await refresh();return true;
    } catch(error){setNotice(error.message);return false;}
    finally{activeForms.current.delete(form);}
  }
  if (!data) return <main className="fatal"><p role="status">{notice||"Loading Impact Beacon…"}</p>{notice&&<Action onClick={refresh}>Retry</Action>}</main>;
  if (!data.user) return <Login refresh={refresh}/>;
  const admin=data.user.role!=="catalyst";
  const views=admin?["Catalyst registry","Content","Contributions","Feedback inbox",...(data.user.role==="super_admin"?["Master lists","Admin accounts"]:[])]:["Homepage","Profile","Availability & Fees","My Contributions","Feedback"];
  const {view,section,kind}=navigation;
  const active=views.includes(view)?view:views[0];
  const profile=data.profiles[0]||{};
  function remember(changes) {
    const next={...navigation,...changes};
    setNavigation(next);
    try {localStorage.setItem(navigationKey(data.user),JSON.stringify(next));} catch {}
  }
  function navigate(next,target){
    remember({view:next,...(target&&target!=="Fees"?{section:target}:{})});
    if(active!==next||target) window.scrollTo({top:0,behavior:"instant"});
  }
  const roleNames={super_admin:"Super Admin",admin:"Admin",catalyst:"Catalyst"};
  const initials=data.user.name.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join("").toUpperCase();
  return <div className="portal phase-one"><aside className="sidebar"><div className="side-brand portal-brand"><img className="portal-wordmark" src="/brand/impact-beacon-white.svg" width="150" height="56" alt="Impact Beacon"/><small>{admin?"Staff workspace":"Catalyst workspace"}</small></div>
    <nav aria-label="Portal pages">{views.map(item=><button key={item} className={active===item?"active":""} aria-current={active===item?"page":undefined} onClick={()=>navigate(item)}>{item}</button>)}</nav>
    <div className="workspace-user"><span className="workspace-avatar" aria-hidden="true">{initials}</span><div><strong>{data.user.name}</strong><small>{roleNames[data.user.role]}</small></div></div>
  </aside><main className="workspace"><WorkspaceHeader title={active} description={viewDescriptions[active]} user={data.user} onViewProfile={admin?undefined:()=>navigate("Profile","View profile")} onSignOut={signOut} signingOut={signingOut}/>
    {notice&&<div className={notice==="Saved."?"workspace-notice success":"workspace-notice"} role="status">{notice}<button type="button" aria-label="Dismiss message" onClick={()=>setNotice("")}>×</button></div>}
    {admin?<Admin key={active} view={active} data={data} act={act} refresh={refresh} upload={upload}/>:
      active==="Homepage"?<Feed data={data} profile={profile} navigate={navigate}/>:
      active==="Profile"?<Profile profile={profile} data={data} section={section} setSection={value=>remember({section:value})} act={act} navigate={navigate}/>:
      active==="Availability & Fees"?<Fees profile={profile} act={act}/>:
      active==="My Contributions"?<Contribution data={data} act={act} upload={upload} kind={kind} setKind={value=>remember({kind:value})}/>:<Feedback data={data} act={act}/>}
  </main></div>;
}
