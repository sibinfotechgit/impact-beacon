"use client";

import { useId, useRef, useState } from "react";

function HeaderAction({label,onClick,disabled,children}) {
  return (
    <button type="button" className="workspace-icon-button" aria-label={label} title={label} onClick={onClick} disabled={disabled}>
      <svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </button>
  );
}

function WorkspaceAccount({user,onViewProfile,onSignOut,signingOut}) {
  const id = useId();
  const trigger = useRef(null);
  const dialog = useRef(null);
  const [open,setOpen] = useState(false);
  const initials = user.name.trim().split(/\s+/).slice(0,2).map(part=>part.charAt(0)).join("").toUpperCase();

  function showAccount() {
    const anchor = trigger.current.getBoundingClientRect();
    dialog.current.style.setProperty("--account-top",`${anchor.bottom+10}px`);
    dialog.current.style.setProperty("--account-right",`${document.documentElement.clientWidth-anchor.right}px`);
    dialog.current.showModal();
    setOpen(true);
  }

  return <>
    <button ref={trigger} type="button" className="workspace-account-trigger" aria-haspopup="dialog"
      aria-expanded={open} aria-controls={id} onClick={showAccount}>
      <span className="account-avatar" aria-hidden="true">{initials}</span>
      Account
      <span className="workspace-chevron" aria-hidden="true"/>
    </button>
    <dialog ref={dialog} id={id} className="workspace-account-menu" aria-labelledby={id+"-name"}
      onClose={()=>{setOpen(false);trigger.current?.focus({preventScroll:true});}}
      onClick={event=>{if(event.target===event.currentTarget) dialog.current.close();}}>
      <div className="workspace-account-content">
        <div className="workspace-account-identity">
          <span className="account-avatar" aria-hidden="true">{initials}</span>
          <div><strong id={id+"-name"}>{user.name}</strong><small>{user.email}</small></div>
        </div>
        <div className="workspace-account-actions">
          {onViewProfile&&<button type="button" className="link" onClick={()=>{dialog.current.close();onViewProfile();}}>View profile</button>}
          <button type="button" className="link" onClick={onSignOut} disabled={signingOut}>{signingOut?"Signing out…":"Sign out"}</button>
        </div>
      </div>
    </dialog>
  </>;
}

export default function WorkspaceHeader({title,description,onSignOut,onRefresh,signingOut=false,user,onViewProfile}) {
  return (
    <header className="workspace-header portal-sticky-header">
      <div className="portal-header-heading">
        <h1>{title}</h1>
        {description&&<p>{description}</p>}
      </div>
      <div className="portal-header-actions">
        {onRefresh&&<HeaderAction label="Refresh workspace" onClick={onRefresh}>
          <path d="M20 8a8 8 0 1 0 .1 7M20 3v5h-5"/>
        </HeaderAction>}
        {user?<WorkspaceAccount user={user} onViewProfile={onViewProfile} onSignOut={onSignOut} signingOut={signingOut}/>
          :<HeaderAction label={signingOut?"Signing out":"Sign out"} onClick={onSignOut} disabled={signingOut}>
          <path d="M11 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h6m3-4 4-4-4-4m4 4H9"/>
        </HeaderAction>}
      </div>
    </header>
  );
}
