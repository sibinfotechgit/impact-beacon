"use client";

import { useEffect, useId, useRef, useState } from "react";
import { attachmentIds, attachmentRules, maxProjectImages } from "@/lib/portal-attachments";
import { uploadPortalFile } from "@/lib/upload-portal-file";

const months = Array.from({length:12},(_,i)=>String(i+1).padStart(2,"0"));

export function MonthField({name,caption,help,value="",change}) {
  const helpId = useId();
  const current = /^current/i.test(value);
  const match = value.match(/^(\d{4})(?:-(\d{2}))?/);
  const [year,setYear] = useState(match?.[1] || "");
  const [month,setMonth] = useState(match?.[2] || "");
  const [hasMonthPicker,setHasMonthPicker] = useState(false);
  useEffect(()=>{
    const input = document.createElement("input");
    input.type = "month";
    setHasMonthPicker(input.type === "month");
  },[]);
  const years = Array.from({length:new Date().getFullYear()+6-1900},(_,i)=>String(new Date().getFullYear()+5-i));
  if (year && !years.includes(year)) years.push(year);
  const endDate = /^end/i.test(name);
  const dateLabel = endDate ? "End date" : "Start date";
  return <div className="field month-field"><span>{caption}</span>
    <div className="month-control">
    {hasMonthPicker?<input type="month" aria-label={dateLabel} aria-describedby={helpId} value={current||!year||!month?"":year+"-"+month} disabled={current} onChange={event=>{
      const [nextYear="",nextMonth=""] = event.target.value.split("-");
      setYear(nextYear);
      setMonth(nextMonth);
      change(event.target.value);
    }}/>:<div className="month-selects">
      <select aria-label={dateLabel+" month"} aria-describedby={helpId} value={month} disabled={current} onChange={event=>{
        setMonth(event.target.value);
        change(year && event.target.value ? year+"-"+event.target.value : "");
      }}><option value="">MM</option>{months.map(item=><option key={item}>{item}</option>)}</select>
      <select aria-label={dateLabel+" year"} aria-describedby={helpId} value={year} disabled={current} onChange={event=>{
        setYear(event.target.value);
        change(event.target.value && month ? event.target.value+"-"+month : "");
      }}><option value="">YYYY</option>{years.map(item=><option key={item}>{item}</option>)}</select>
    </div>}
    {endDate&&<label className="month-current"><input type="checkbox" checked={current} onChange={event=>change(event.target.checked?"Current":year&&month?year+"-"+month:"")}/>Current</label>}
    </div>
    <small id={helpId} className="month-help">
      {help}
      {value&&!current&&!match?.[2]&&<span>Previously saved: {value}</span>}
    </small>
  </div>;
}

export function LookupField({caption,options,value,change,help,shared=false}) {
  const id = useId();
  const [focused,setFocused] = useState(false);
  const [sharedNames,setSharedNames] = useState([]);
  useEffect(()=>{
    const term = value?.trim();
    setSharedNames([]);
    if (!shared || !focused || !term || term.length<2) return;
    const controller = new AbortController();
    const timer = setTimeout(async()=>{
      try {
        const response = await fetch(`/api/phase-one/organisations?q=${encodeURIComponent(term)}`,{signal:controller.signal});
        if (response.ok) {
          const data = await response.json();
          if (!controller.signal.aborted) setSharedNames(data.names);
        }
      } catch {
        // Local suggestions and free text remain available.
      }
    },250);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[focused,shared,value]);
  const names = [...new Map([...sharedNames,...options].map(name=>[name.toLowerCase(),name])).values()];
  return <label className="field">{caption}<input list={id} value={value||""} onFocus={()=>setFocused(true)}
    onBlur={()=>setFocused(false)} onChange={event=>change(event.target.value)}/>
    <datalist id={id}>{names.map(option=><option key={option} value={option}/>)}</datalist>
    {help&&<small>{help}</small>}
  </label>;
}

export function attachmentUrl(id, inline=false) {
  return `/api/phase-one/attachment?id=${encodeURIComponent(id)}${inline?"&inline":""}`;
}

export function AttachmentLink({id,children}) {
  return id ? <a href={attachmentUrl(id)}>{children}</a> : null;
}

export function AttachmentField({purpose,caption,value,change,help,onUploadChange}) {
  const [status,setStatus] = useState("");
  const [busy,setBusy] = useState(false);
  const onChange = useRef(change);
  const savedIds = useRef(attachmentIds(value));
  const activeUpload = useRef(null);
  useEffect(()=>()=>activeUpload.current?.abort(),[]);
  useEffect(()=>{onChange.current=change;savedIds.current=attachmentIds(value);},[change,value]);
  const ids = attachmentIds(value);
  const multiple = purpose==="project-image";
  const rule = attachmentRules[purpose];
  return <div className="field">
    <label className="field">{caption}<input type="file" multiple={multiple} disabled={busy||multiple&&ids.length>=maxProjectImages} accept={rule.extensions} onChange={async event=>{
      const files = [...event.target.files];
      event.target.value = "";
      if (!files.length) return;
      if (multiple && savedIds.current.length+files.length>maxProjectImages) {
        setStatus(`You can add up to ${maxProjectImages} images per project.`);
        return;
      }
      const controller = new AbortController();
      activeUpload.current = controller;
      setBusy(true);
      onUploadChange?.(1);
      const added = [];
      try {
        for (const file of files) {
          setStatus(files.length>1?`Uploading ${added.length+1} of ${files.length}…`:"Uploading…");
          added.push(await uploadPortalFile(file,purpose,controller.signal));
        }
        setStatus("Uploaded.");
      } catch(error) {
        if (!controller.signal.aborted) setStatus(error.message);
      } finally {
        activeUpload.current = null;
        if (!controller.signal.aborted) {
          if (added.length) onChange.current((multiple?[...savedIds.current,...added]:added).join(","));
          setBusy(false);
        }
        onUploadChange?.(-1);
      }
    }}/></label>
    <small>{help} Up to {rule.megabytes} MB per file.</small>
    {ids.map((id,index)=><div className="row-actions" key={id}>
      {multiple&&<img className="project-image-thumb" src={attachmentUrl(id,true)} alt={`Project attachment ${index+1}`}/>}
      <AttachmentLink id={id}>{multiple?`Download image ${index+1}`:"Download attachment"}</AttachmentLink>
      <button type="button" className="link" disabled={busy} onClick={()=>change(ids.filter(value=>value!==id).join(","))}>Remove attachment</button>
    </div>)}
    {status&&<small role="status">{status}</small>}
  </div>;
}

export function RichTextField({caption,value="",change}) {
  const input = useRef(null);
  function insert(before,after,example) {
    const {selectionStart:start,selectionEnd:end} = input.current;
    const selection = value.slice(start,end) || example;
    change(value.slice(0,start)+before+selection+after+value.slice(end));
    input.current.focus();
  }
  return <div className="field wide">
    <div className="row-actions" aria-label="Formatting">
      <button type="button" onClick={()=>insert("\n## ","\n","Heading")}>Heading</button>
      <button type="button" onClick={()=>insert("\n- ","\n","List item")}>List</button>
      <button type="button" onClick={()=>insert("[","](https://example.com)","Link text")}>Link</button>
      <button type="button" onClick={()=>insert("\n![","](https://example.com/image.jpg)\n","Image description")}>Image</button>
    </div>
    <label className="field">{caption}<textarea ref={input} value={value} maxLength={12000} onChange={event=>change(event.target.value)}/></label>
    {value&&<details><summary>Preview formatting</summary><FormattedText value={value}/></details>}
  </div>;
}

const formatLink = /(!?)\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g;

export function FormattedText({value=""}) {
  function inline(line) {
    const parts = [];
    let cursor = 0;
    for (const match of line.matchAll(formatLink)) {
      parts.push(line.slice(cursor,match.index));
      const [markup,image,label,url] = match;
      parts.push(image ? <img key={match.index} src={url} alt={label} loading="lazy" referrerPolicy="no-referrer"/> : <a key={match.index} href={url} rel="noreferrer">{label}</a>);
      cursor = match.index+markup.length;
    }
    return [...parts,line.slice(cursor)];
  }
  const blocks = [];
  for (const line of value.split(/\r?\n/)) {
    if (line.startsWith("- ")) {
      if (!Array.isArray(blocks.at(-1))) blocks.push([]);
      blocks.at(-1).push(line.slice(2));
    } else if (line.trim()) {
      blocks.push(line);
    }
  }
  return <div className="formatted-text">{blocks.map((block,index)=>Array.isArray(block)
    ? <ul key={index}>{block.map((line,i)=><li key={i}>{inline(line)}</li>)}</ul>
    : block.startsWith("## ") ? <h3 key={index}>{inline(block.slice(3))}</h3> : <p key={index}>{inline(block)}</p>)}</div>;
}
