import { currentUser } from "@/lib/auth";
import { query } from "@/lib/db";

const types = {
  "image/png": { extension: /\.png$/i, signature: "89504e470d0a1a0a" },
  "image/jpeg": { extension: /\.jpe?g$/i, signature: "ffd8ff" },
  "application/pdf": { extension: /\.pdf$/i, signature: "255044462d" }
};
const limits = { certificate: 10, "project-image": 5, "feedback-screenshot": 4 };

export async function POST(request) {
  const user = await currentUser();
  const origin = process.env.PORTAL_ORIGIN || new URL(request.url).origin;
  if (!user || user.role !== "catalyst" || request.headers.get("origin") !== origin)
    return Response.json({error:"Upload access denied."},{status:403});
  if (Number(request.headers.get("content-length")) > 11 * 1024 ** 2)
    return Response.json({error:"Attachment is too large."},{status:413});
  const form = await request.formData();
  const file = form.get("file");
  const purpose = form.get("purpose");
  const limit = Object.hasOwn(limits,purpose) && limits[purpose];
  const format = file && Object.hasOwn(types,file.type) && types[file.type];
  if (!limit || !format || !format.extension.test(file.name) || !file.size || file.size > limit * 1024 ** 2 ||
      (file.type === "application/pdf" && purpose !== "certificate"))
    return Response.json({error:"Choose an allowed file format and size."},{status:400});
  const contents = Buffer.from(await file.arrayBuffer());
  if (!contents.subarray(0,8).toString("hex").startsWith(format.signature))
    return Response.json({error:"The file does not match its format."},{status:400});
  const {rows:[attachment]} = await query(
    "INSERT INTO portal_attachments(owner_id,purpose,name,media_type,contents) VALUES($1,$2,$3,$4,$5) RETURNING id",
    [user.id,purpose,file.name.slice(0,200),file.type,contents]);
  return Response.json(attachment);
}

export async function GET(request) {
  const user = await currentUser();
  const id = new URL(request.url).searchParams.get("id") || "";
  const missing = () => new Response("File not found.",{status:404});
  if (!user || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) return missing();
  const {rows:[file]} = await query(
    "SELECT name,contents FROM portal_attachments WHERE id=$1 AND (owner_id=$2 OR $3)",
    [id,user.id,user.role === "admin" || user.role === "super_admin"]);
  if (!file) return missing();
  const name = file.name.replace(/[^\w.()-]/g,"_");
  return new Response(file.contents,{headers:{
    "Content-Type":"application/octet-stream",
    "Content-Disposition":`attachment; filename="${name}"`,
    "Cache-Control":"private, no-store",
    "X-Content-Type-Options":"nosniff"
  }});
}
