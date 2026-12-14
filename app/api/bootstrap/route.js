import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { query } from "@/lib/db";

export async function GET() {
  if (process.env.ENABLE_LEGACY_RFP !== "true") return NextResponse.json({error:"The RFP workspace is disabled for Phase 1."},{status:404});
  const user = await currentUser();
  if (!user) return NextResponse.json({ user: null });

  if (user.role === "catalyst") {
    const [profile, experiences, portfolio, credentials, rfps, responses, notifications, selectedTaxonomies] = await Promise.all([
      query("SELECT * FROM catalyst_profiles WHERE user_id=$1", [user.id]),
      query("SELECT e.* FROM experiences e JOIN catalyst_profiles p ON p.id=e.profile_id WHERE p.user_id=$1 ORDER BY e.start_date DESC NULLS LAST", [user.id]),
      query("SELECT i.* FROM portfolio_items i JOIN catalyst_profiles p ON p.id=i.profile_id WHERE p.user_id=$1 ORDER BY i.created_at DESC", [user.id]),
      query("SELECT c.* FROM credentials c JOIN catalyst_profiles p ON p.id=c.profile_id WHERE p.user_id=$1 ORDER BY c.year DESC NULLS LAST", [user.id]),
      query(`SELECT r.*, rr.viewed_at,
             COALESCE((SELECT array_agg(rt.taxonomy_id) FROM rfp_taxonomies rt WHERE rt.rfp_id=r.id),'{}') taxonomy_ids,
             COALESCE((SELECT array_agg(t.name ORDER BY t.name) FROM rfp_taxonomies rt JOIN taxonomies t ON t.id=rt.taxonomy_id WHERE rt.rfp_id=r.id AND t.type='service_category'),'{}') service_categories
             FROM rfps r JOIN rfp_recipients rr ON rr.rfp_id=r.id
             WHERE rr.catalyst_id=$1 AND r.status IN ('open','closed','won','lost') ORDER BY r.response_deadline`, [user.id]),
      query("SELECT * FROM rfp_responses WHERE catalyst_id=$1", [user.id]),
      query("SELECT * FROM notifications WHERE recipient_id=$1 ORDER BY created_at DESC LIMIT 20", [user.id]),
      query("SELECT taxonomy_id FROM catalyst_taxonomies WHERE catalyst_id=$1", [user.id])
    ]);
    const taxonomies = await query("SELECT * FROM taxonomies ORDER BY type,name");
    return NextResponse.json({ user, profile: profile.rows[0], experiences: experiences.rows, portfolio: portfolio.rows, credentials: credentials.rows, rfps: rfps.rows, responses: responses.rows, notifications: notifications.rows, taxonomies: taxonomies.rows, selectedTaxonomyIds: selectedTaxonomies.rows.map((row) => row.taxonomy_id) });
  }

  const [catalysts, rfps, responses, taxonomies, notifications, activities, templates, stats, admins] = await Promise.all([
    query(`SELECT u.id,u.name,u.email,u.status AS user_status,u.last_login,p.*,
           COALESCE((SELECT array_agg(ct.taxonomy_id) FROM catalyst_taxonomies ct WHERE ct.catalyst_id=u.id),'{}') taxonomy_ids,
           COALESCE((SELECT array_agg(t.name ORDER BY t.name) FROM catalyst_taxonomies ct JOIN taxonomies t ON t.id=ct.taxonomy_id WHERE ct.catalyst_id=u.id AND t.type='service_category'),'{}') service_categories
           FROM users u
           LEFT JOIN catalyst_profiles p ON p.user_id=u.id WHERE u.role='catalyst' ORDER BY u.created_at DESC`),
    query(`SELECT r.*,u.name AS created_by_name,
           COALESCE((SELECT array_agg(rt.taxonomy_id) FROM rfp_taxonomies rt WHERE rt.rfp_id=r.id),'{}') taxonomy_ids,
           COALESCE((SELECT array_agg(t.name ORDER BY t.name) FROM rfp_taxonomies rt JOIN taxonomies t ON t.id=rt.taxonomy_id WHERE rt.rfp_id=r.id AND t.type='service_category'),'{}') service_categories,
           (SELECT count(*)::int FROM rfp_recipients x WHERE x.rfp_id=r.id) recipient_count,
           (SELECT count(*)::int FROM rfp_responses x WHERE x.rfp_id=r.id) response_count
           FROM rfps r JOIN users u ON u.id=r.created_by ORDER BY r.created_at DESC`),
    query(`SELECT x.*,u.name AS catalyst_name,u.email AS catalyst_email,r.title AS rfp_title,p.headline
           FROM rfp_responses x JOIN users u ON u.id=x.catalyst_id JOIN rfps r ON r.id=x.rfp_id
           LEFT JOIN catalyst_profiles p ON p.user_id=u.id ORDER BY x.submitted_at DESC`),
    query("SELECT * FROM taxonomies ORDER BY type,active DESC,name"),
    query("SELECT * FROM notifications ORDER BY created_at DESC LIMIT 50"),
    query(`SELECT a.*,u.name AS actor_name FROM activity_logs a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 50`),
    query("SELECT * FROM email_templates ORDER BY template_key"),
    query(`SELECT
      (SELECT count(*)::int FROM users WHERE role='catalyst') catalysts,
      (SELECT count(*)::int FROM catalyst_profiles WHERE status='approved') approved,
      (SELECT count(*)::int FROM rfps WHERE status='open') open_rfps,
      (SELECT count(*)::int FROM rfp_responses) responses`),
    query("SELECT id,name,email,role,status,last_login FROM users WHERE role IN ('admin','super_admin') ORDER BY role DESC,name")
  ]);
  return NextResponse.json({ user, catalysts: catalysts.rows, rfps: rfps.rows, responses: responses.rows, taxonomies: taxonomies.rows, notifications: notifications.rows, activities: activities.rows, templates: templates.rows, stats: stats.rows[0], admins: admins.rows });
}
