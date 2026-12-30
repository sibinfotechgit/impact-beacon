import { currentUser } from "@/lib/auth";
import { query } from "@/lib/db";

export async function GET(request) {
  if (!await currentUser()) return Response.json({error:"Please sign in."},{status:401});
  const term = (new URL(request.url).searchParams.get("q")||"").trim().slice(0,120);
  const headers = {"Cache-Control":"private, no-store"};
  if (term.length<2) return Response.json({names:[]},{headers});
  /*
   * Share a directory of names from approved profiles only. Private client names
   * and reference contact details stay in the profile record.
   */
  const {rows} = await query(`
    WITH approved AS (
      SELECT p.sections
      FROM portal_profiles p JOIN users u ON u.id=p.user_id
      WHERE p.status='approved' AND u.role='catalyst' AND u.status='active'
    ), organisations AS (
      SELECT entry->>'Organisation' AS name
      FROM approved
      CROSS JOIN LATERAL jsonb_array_elements(coalesce(sections->'Work experience','[]')) AS entry
      UNION ALL
      SELECT entry->>'Organisation'
      FROM approved
      CROSS JOIN LATERAL jsonb_array_elements(coalesce(sections->'Memberships','[]')) AS entry
      UNION ALL
      SELECT entry->>'Client'
      FROM approved
      CROSS JOIN LATERAL jsonb_array_elements(coalesce(sections->'Projects','[]')) AS entry
      WHERE lower(entry->>'Can client be named?')='yes'
    )
    SELECT DISTINCT ON (lower(trim(name))) trim(name) AS name
    FROM organisations
    WHERE length(trim(name)) BETWEEN 2 AND 160 AND strpos(lower(trim(name)),lower($1))>0
    ORDER BY lower(trim(name)),trim(name)
    LIMIT 20`,[term]);
  return Response.json({names:rows.map(row=>row.name)},{headers});
}
