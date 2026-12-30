"use client";

import { useEffect, useId, useRef, useState } from "react";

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

export function LookupField({caption,options,value,change,help}) {
  const id = useId();
  return <label className="field">{caption}<input list={id} value={value||""} onChange={event=>change(event.target.value)}/>
    <datalist id={id}>{options.map(option=><option key={option} value={option}/>)}</datalist>
    {help&&<small>{help}</small>}
  </label>;
}

export function AttachmentLink({id,children}) {
  return id ? <a href={`/api/phase-one/attachment?id=${encodeURIComponent(id)}`}>{children}</a> : null;
}

export function AttachmentField({purpose,caption,value,change,help}) {
  const [status,setStatus] = useState("");
  const onChange = useRef(change);
  useEffect(()=>{onChange.current=change;},[change]);
  const busy = status === "Uploading…";
  return <div className="field">
    <label className="field">{caption}<input type="file" disabled={busy} accept={purpose==="certificate"?".pdf,.png,.jpg,.jpeg":".png,.jpg,.jpeg"} onChange={async event=>{
      const file = event.target.files[0];
      if (!file) return;
      const form = new FormData();
      form.set("file",file);
      form.set("purpose",purpose);
      setStatus("Uploading…");
      try {
        const response = await fetch("/api/phase-one/attachment",{method:"POST",body:form});
        if (response.status===413) throw new Error("This file exceeds the hosting upload limit.");
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Upload failed.");
        onChange.current(result.id);
        setStatus("Uploaded.");
      } catch(error) {
        setStatus(error.message);
      }
    }}/></label>
    {help&&<small>{help}</small>}
    {value&&<div className="row-actions"><AttachmentLink id={value}>Download attachment</AttachmentLink>
      <button type="button" className="link" disabled={busy} onClick={()=>change("")}>Remove attachment</button></div>}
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
