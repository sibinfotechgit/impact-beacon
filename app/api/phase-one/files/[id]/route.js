import { currentUser } from "@/lib/auth";
import { query } from "@/lib/db";

export async function GET(_request,{params}) {
  const user=await currentUser();
  const {id}=await params;
  if(!user||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return new Response("File not found.",{status:404});
  const result=await query(`SELECT f.name,f.contents FROM portal_contribution_files f
    JOIN portal_engagements e ON e.id=f.engagement_id WHERE f.id=$1 AND
    ($3 OR (e.user_id=$2 AND (f.purpose<>'documents' OR (e.workflow ? 'confirmedAt' AND e.stage NOT IN ('withdrawn','declined')))))`,[id,user.id,user.role!=="catalyst"]);
  const file=result.rows[0];
  if(!file) return new Response("File not found.",{status:404});
  const name=file.name.replace(/[^\w.()-]/g,"_");
  return new Response(file.contents,{headers:{"Content-Type":"application/octet-stream","Content-Disposition":`attachment; filename="${name}"`,"X-Content-Type-Options":"nosniff","Cache-Control":"private, no-store"}});
}
