import { currentUser } from "@/lib/auth";
import { query, transaction } from "@/lib/db";
import { documentText } from "@/lib/document-text";
import { fileBytes, uuid } from "@/lib/private-file-storage";

export async function POST(request) {
  const user = await currentUser();
  if (!user || user.role === "catalyst") return Response.json({error:"Staff access required."},{status:403});
  if (request.headers.get("origin") !== (process.env.PORTAL_ORIGIN || new URL(request.url).origin)) return Response.json({error:"Origin not allowed."},{status:403});
  try {
    const {id,attachment} = await request.json();
    if (typeof id!=="string" || !uuid.test(id) || typeof attachment!=="string" || !uuid.test(attachment))
      return Response.json({error:"Choose a Catalyst and upload a PDF or DOCX."},{status:400});
    const {rows:[file]} = await query(`SELECT id,name,blob_path FROM portal_attachments WHERE id=$1 AND owner_id=$2
      AND purpose='prefill' AND blob_path IS NOT NULL AND uploaded_at IS NOT NULL`,[attachment,user.id]);
    const data = await fileBytes(file);
    if (!data) return Response.json({error:"Upload a PDF or DOCX under 10 MB."},{status:400});
    const extracted = await documentText(file.name,data);
    if (extracted===null) return Response.json({error:"Upload a valid PDF or DOCX."},{status:400});
    const content = extracted.trim().slice(0,24000);
    if (!content) return Response.json({error:"No text was found. Use a searchable PDF or a DOCX."},{status:422});
    const saved = await transaction(async client => {
      const account = (await client.query("SELECT name FROM users WHERE id=$1 AND role='catalyst'",[id])).rows[0];
      if (!account) return false;
      const names = account.name.trim().split(/\s+/);
      const intro = {"First name":names.shift(),"Last name":names.join(" ")};
      const linkedIn = content.match(/https?:\/\/(?:[\w-]+\.)?linkedin\.com\/in\/[\w%-]+/i);
      if (linkedIn) intro["LinkedIn URL or none"]=linkedIn[0];
      const summary = content.split(/\r?\n/).map(line=>line.trim()).filter(line=>line.length>50).join(" ").split(/\s+/).slice(0,150).join(" ").slice(0,2600);
      await client.query("INSERT INTO portal_profiles(user_id) VALUES($1) ON CONFLICT DO NOTHING",[id]);
      const profile=(await client.query("SELECT sections,status FROM portal_profiles WHERE user_id=$1 FOR UPDATE",[id])).rows[0];
      if (profile.status!=="draft") return false;
      const sections = {...profile.sections,Intro:{...intro,...profile.sections.Intro},About:{"Professional summary":summary,...profile.sections.About},prefill:{filename:file.name,attachment:file.id,at:new Date().toISOString()}};
      await client.query("UPDATE portal_profiles SET sections=$2,updated_at=now() WHERE user_id=$1",[id,JSON.stringify(sections)]);
      return true;
    });
    return saved ? Response.json({ok:true}) : Response.json({error:"Pre-fill is available for draft Catalyst profiles only."},{status:409});
  } catch {
    return Response.json({error:"The document could not be processed."},{status:422});
  }
}
