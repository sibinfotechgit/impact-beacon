import { useEffect, useId, useRef, useState } from "react";

export default function MultiSelect({label,caption,options,values,onChange,help}) {
  const id=useId();
  const [open,setOpen]=useState(false);
  const [search,setSearch]=useState("");
  const root=useRef(null);
  const trigger=useRef(null);
  const searchInput=useRef(null);
  const visibleOptions=options.filter(option=>!option.disabled);
  const selected=values.filter(value=>visibleOptions.some(option=>option.value===value));
  const shown=visibleOptions.filter(option=>option.label.toLowerCase().includes(search.trim().toLowerCase()));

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
    if(event.key==="Enter"&&event.target===searchInput.current)event.preventDefault();
  }}>
    <span id={id+"-label"}>{caption||label}</span>
    <div className="multi-control">
      <button ref={trigger} className="multi-trigger" type="button" aria-label={`Choose ${label}`} aria-expanded={open} aria-controls={open?id+"-options":undefined} onClick={()=>open?close():setOpen(true)}>
        <span>{selected.length?`${selected.length} selected`:"Select options"}</span><span aria-hidden="true">⌄</span>
      </button>
      {selected.length>0&&<div className="multi-chips">{selected.map(value=>{
        const name=visibleOptions.find(item=>item.value===value).label;
        return <button type="button" key={value} aria-label={`Remove ${name}`} onClick={()=>{onChange(selected.filter(item=>item!==value));if(!open)trigger.current?.focus();}}>
          {name}<span aria-hidden="true">×</span>
        </button>;
      })}</div>}
      {open&&<div className="multi-panel" id={id+"-options"} role="group" aria-labelledby={id+"-label"}>
        <input ref={searchInput} type="search" aria-label={`Search ${label}`} placeholder="Search options" value={search} onChange={event=>setSearch(event.target.value)} />
        <div className="multi-options">{shown.length?shown.map(option=><label key={option.value}>
          <input type="checkbox" checked={selected.includes(option.value)} onChange={event=>onChange(event.target.checked?[...selected,option.value]:selected.filter(value=>value!==option.value))}/>
          <span>{option.label}</span>
        </label>):<p>No matching options.</p>}</div>
        <button type="button" className="link" onClick={close}>Done</button>
      </div>}
    </div>
    {help&&<small>{help}</small>}
  </div>;
}
