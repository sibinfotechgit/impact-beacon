"use client";
import { use, useState } from "react";

export default function InvitePage({params}){
  const {token}=use(params);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  async function accept() {
    setBusy(true);
    try {
      const response=await fetch(`/api/invite/${encodeURIComponent(token)}`,{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
      if (!response.ok) throw new Error("This invitation is unavailable or expired.");
      location.replace("/");
    } catch(error) {setMessage(error.message);setBusy(false);}
  }
  return <main className="invite-page"><section className="invite-card"><img className="portal-wordmark invite-wordmark" src="/brand/impact-beacon.svg" width="150" height="56" alt="Impact Beacon"/><h1>Welcome to the Catalyst network</h1><p>Accept your personal invitation to open the portal.</p><button className="button primary" disabled={busy} onClick={accept}>Accept invitation</button>{message&&<p role="alert">{message}</p>}</section></main>;
}
