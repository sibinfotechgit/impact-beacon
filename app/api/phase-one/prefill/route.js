import { extractText } from "unpdf";
import mammoth from "mammoth";
import { currentUser } from "@/lib/auth";
import { transaction } from "@/lib/db";

export async function POST(request) {
  const user = await currentUser();
  if (!user || user.role === "catalyst") return Response.json({error:"Staff access required."},{status:403});
  if (request.headers.get("origin") !== (process.env.PORTAL_ORIGIN || new URL(request.url).origin)) return Response.json({error:"Origin not allowed."},{status:403});
  if (Number(request.headers.get("content-length")) > 10500000) return Response.json({error:"File is too large."},{status:413});
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!file || typeof file.arrayBuffer !== "function" || file.size > 10000000) return Response.json({error:"Upload a PDF or DOCX under 10 MB."},{status:400});
    const data = Buffer.from(await file.arrayBuffer());
    let extracted;
    if (/\.pdf$/i.test(file.name) && data.subarray(0,5).toString()==="%PDF-") extracted = (await extractText(new Uint8Array(data),{mergePages:true})).text;
    else if (/\.docx$/i.test(file.name) && data.subarray(0,2).toString()==="PK") extracted = (await mammoth.extractRawText({buffer:data})).value;
    else return Response.json({error:"Upload a valid PDF or DOCX."},{status:400});
    const content = extracted.trim().slice(0,24000);
    if (!content) return Response.json({error:"No text was found. Use a searchable PDF or a DOCX."},{status:422});
    const saved = await transaction(async client => {
      const account = (await client.query("SELECT name FROM users WHERE id=$1 AND role='catalyst'",[form.get("id")])).rows[0];
      if (!account) return false;
      const names = account.name.trim().split(/\s+/);
      const intro = {"First name":names.shift(),"Last name":names.join(" ")};
      const linkedIn = content.match(/https?:\/\/(?:[\w-]+\.)?linkedin\.com\/in\/[\w%-]+/i);
      if (linkedIn) intro["LinkedIn URL or none"]=linkedIn[0];
      const summary = content.split(/\r?\n/).map(line=>line.trim()).filter(line=>line.length>50).join(" ").split(/\s+/).slice(0,150).join(" ").slice(0,2600);
      await client.query("INSERT INTO portal_profiles(user_id) VALUES($1) ON CONFLICT DO NOTHING",[form.get("id")]);
      const profile=(await client.query("SELECT sections,status FROM portal_profiles WHERE user_id=$1 FOR UPDATE",[form.get("id")])).rows[0];
      if (profile.status!=="draft") return false;
      const sections = {...profile.sections,Intro:{...intro,...profile.sections.Intro},About:{"Professional summary":summary,...profile.sections.About},prefill:{filename:file.name,at:new Date().toISOString()}};
      await client.query("UPDATE portal_profiles SET sections=$2,updated_at=now() WHERE user_id=$1",[form.get("id"),JSON.stringify(sections)]);
      return true;
    });
    return saved ? Response.json({ok:true}) : Response.json({error:"Pre-fill is available for draft Catalyst profiles only."},{status:409});
  } catch {
    return Response.json({error:"The document could not be processed."},{status:422});
  }
}
