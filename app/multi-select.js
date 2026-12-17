import { useEffect, useId, useRef, useState } from "react";

export default function MultiSelect({label,caption,options,values,onChange,help,single=false,disabled=false,placeholder,clearable=true,children}) {
  const id=useId();
  const [open,setOpen]=useState(false);
  const [search,setSearch]=useState("");
  const root=useRef(null);
  const trigger=useRef(null);
  const searchInput=useRef(null);
  const visibleOptions=options.filter(option=>!option.disabled);
  const selected=values.filter(value=>visibleOptions.some(option=>option.value===value));
  const triggerText=selected.length?(single?visibleOptions.find(option=>option.value===selected[0]).label:`${selected.length} selected`):placeholder||(single?"Select":"Select options");
  const normalize=value=>value.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
  const term=normalize(search.trim());
  const matches=visibleOptions.filter(option=>normalize(option.searchText||option.label).includes(term));
  const shown=matches.slice(0,100);

  useEffect(()=>{
    if(!open) return;
    searchInput.current?.focus();
    function outside(event) {
      if(!root.current?.contains(event.target)) {setOpen(false);setSearch("");}
    }
    document.addEventListener("pointerdown",outside);
    return ()=>document.removeEventListener("pointerdown",outside);
  },[open]);

  function close() {
    setOpen(false);
    setSearch("");
    trigger.current?.focus();
  }

  return <div ref={root} className="field multi-field" onKeyDown={event=>{
    if(event.key==="Escape"&&open){event.preventDefault();close();}
    if(event.target===searchInput.current&&event.key==="Enter") {
      event.preventDefault();
      if(single&&shown.length===1){onChange([shown[0].value]);close();}
    }
    if(event.target===searchInput.current&&event.key==="ArrowDown") {
      event.preventDefault();
      root.current?.querySelector(".multi-options input, .multi-options button")?.focus();
    }
  }}>
    <span id={id+"-label"}>{caption||label}</span>
    <div className="multi-control">
      <button ref={trigger} className="multi-trigger" type="button" disabled={disabled} aria-label={`Choose ${label}`} aria-expanded={open&&!disabled} aria-controls={open&&!disabled?id+"-options":undefined} onClick={()=>open?close():setOpen(true)}>
        <span className="multi-trigger-value" title={single?triggerText:undefined}>{triggerText}</span><span aria-hidden="true">⌄</span>
      </button>
      {!single&&selected.length>0&&<div className="multi-chips">{selected.map(value=>{
        const name=visibleOptions.find(item=>item.value===value).label;
        return <button type="button" key={value} aria-label={`Remove ${name}`} onClick={()=>{onChange(selected.filter(item=>item!==value));if(!open)trigger.current?.focus();}}>
          {name}<span aria-hidden="true">×</span>
        </button>;
      })}</div>}
      {children}
      {open&&!disabled&&<div className="multi-panel" id={id+"-options"} role="group" aria-labelledby={id+"-label"}>
        <input ref={searchInput} type="search" aria-label={`Search ${label}`} placeholder="Search options" value={search} onChange={event=>setSearch(event.target.value)} />
        <div className="multi-options">{shown.length?shown.map(option=>single?
          <button type="button" key={option.value} aria-pressed={selected.includes(option.value)} onClick={()=>{onChange([option.value]);close();}}>{option.label}</button>:<label key={option.value}>
          <input type="checkbox" checked={selected.includes(option.value)} onChange={event=>onChange(event.target.checked?[...selected,option.value]:selected.filter(value=>value!==option.value))}/>
          <span>{option.label}</span>
        </label>):<p>No matching options.</p>}</div>
        {matches.length>shown.length&&<small>Search to see more options.</small>}
        {single&&clearable&&selected.length>0&&<button type="button" className="link" onClick={()=>{onChange([]);close();}}>Clear {label}</button>}
        {!single&&<button type="button" className="link" onClick={close}>Done</button>}
      </div>}
    </div>
    {help&&<small>{help}</small>}
  </div>;
}
