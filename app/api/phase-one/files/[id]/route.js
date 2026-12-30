import { currentUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { downloadFile, uuid } from "@/lib/private-file-storage";

export async function GET(_request,{params}) {
  const user=await currentUser();
  const {id}=await params;
  if(!user||!uuid.test(id)) return new Response("File not found.",{status:404});
  const result=await query(`SELECT f.name,f.contents,a.blob_path FROM portal_contribution_files f
    LEFT JOIN portal_attachments a ON a.id=f.attachment_id AND a.uploaded_at IS NOT NULL
    JOIN portal_engagements e ON e.id=f.engagement_id WHERE f.id=$1 AND
    ($3 OR (e.user_id=$2 AND (f.purpose<>'documents' OR (e.workflow ? 'confirmedAt' AND e.stage NOT IN ('withdrawn','declined')))))`,[id,user.id,user.role!=="catalyst"]);
  return downloadFile(result.rows[0]);
}
