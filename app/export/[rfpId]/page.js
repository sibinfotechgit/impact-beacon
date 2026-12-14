import { currentUser, requireRole } from "@/lib/auth";
import { query } from "@/lib/db";
import PrintButton from "./print-button";
import { notFound } from "next/navigation";

export default async function ExportPage({params}){
  if (process.env.ENABLE_LEGACY_RFP !== "true") notFound();
  const user=await currentUser();requireRole(user,["super_admin","admin"]);const {rfpId}=await params;
  const rfp=(await query("SELECT * FROM rfps WHERE id=$1",[rfpId])).rows[0];
  const members=(await query(`SELECT u.name,u.email,p.headline,p.short_bio,p.country,p.skills,p.sectors,p.years_experience,p.photo_url,
    x.final_role,x.final_dates,x.quote,x.currency,
    COALESCE((SELECT json_agg(i ORDER BY i.created_at DESC) FROM portfolio_items i WHERE i.profile_id=p.id),'[]') portfolio
    FROM rfp_responses x JOIN users u ON u.id=x.catalyst_id JOIN catalyst_profiles p ON p.user_id=u.id
    WHERE x.rfp_id=$1 AND x.confirmation_status='confirmed'`,[rfpId])).rows;
  if(!rfp)return <main className="export-page"><h1>RFP not found</h1></main>;
  return <main className="export-page"><PrintButton/><header><div className="export-brand">IB</div><div><p>IMPACT BEACON · PROPOSED TEAM</p><h1>{rfp.title}</h1><span>Prepared for {rfp.client_name}</span></div></header><section className="export-summary"><h2>Project context</h2><p>{rfp.summary}</p></section>{members.length?members.map(member=><section className="member" key={member.email}><div className="member-heading"><div className="photo">{member.name.split(' ').map(x=>x[0]).slice(0,2).join('')}</div><div><h2>{member.name}</h2><p>{member.headline}</p><span>{member.final_role} · {member.final_dates}</span></div></div><p className="bio">{member.short_bio}</p><div className="member-facts"><span><b>Location</b>{member.country}</span><span><b>Experience</b>{member.years_experience?`${member.years_experience} years`:'Not stated'}</span><span><b>Key skills</b>{(member.skills||[]).join(', ')}</span></div>{member.portfolio?.length>0&&<div className="selected-work"><h3>Relevant work</h3>{member.portfolio.slice(0,2).map(item=><article key={item.id}><b>{item.title}</b><p>{item.description}</p><small>{item.outcome}</small></article>)}</div>}</section>):<div className="empty-export"><h2>No confirmed team members yet</h2><p>Request confirmation from shortlisted catalysts. Confirmed members will automatically appear here.</p></div>}</main>
}
