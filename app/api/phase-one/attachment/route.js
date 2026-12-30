import { randomUUID } from "node:crypto";
import { BlobNotFoundError, get, head } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { currentUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { downloadFile, fileReady, uuid } from "@/lib/private-file-storage";
import { attachmentRules, uploadRules } from "@/lib/portal-attachments";

const types = {
  ".png": ["image/png","89504e470d0a1a0a"],
  ".jpg": ["image/jpeg","ffd8ff"],
  ".jpeg": ["image/jpeg","ffd8ff"],
  ".pdf": ["application/pdf","255044462d"],
  ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document","504b0304"],
  ".txt": ["text/plain"],
  ".mp3": ["audio/mpeg"],
  ".m4a": ["audio/mp4"],
  ".wav": ["audio/wav","52494646"]
};
const privateImages = ["profile-photo","project-image"];
const staffUploads = ["documents","draft","prefill"];
const fail = (error,status=400) => Response.json({error},{status});
const privateHeaders = {"Cache-Control":"private, no-store"};
const uploadLifetime = 15*60*1000;

async function matchesSignature(path,signature,token) {
  if (!signature) return true;
  const blob = await get(path,{access:"private",useCache:false,token});
  if (!blob?.stream) return false;
  const reader = blob.stream.getReader();
  const prefix = Buffer.alloc(signature.length/2);
  let offset = 0;
  try {
    while (offset<prefix.length) {
      const {done,value} = await reader.read();
      if (done) return false;
      const part = value.subarray(0,prefix.length-offset);
      prefix.set(part,offset);
      offset += part.length;
    }
    return prefix.toString("hex")===signature;
  } finally {
    await reader.cancel();
  }
}

export async function POST(request) {
  const user = await currentUser();
  const origin = process.env.PORTAL_ORIGIN || new URL(request.url).origin;
  if (!user || request.headers.get("origin")!==origin) return fail("Upload access denied.",403);
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) return fail("Private file storage is not configured. Contact the portal administrator.",503);

  try {
    const data = await request.json();
    if (data.action==="complete") {
      if (typeof data.id!=="string" || !uuid.test(data.id)) return fail("Invalid upload.");
      const {rows:[file]} = await query(`SELECT id,blob_path,name,media_type,expected_bytes,uploaded_at FROM portal_attachments
        WHERE id=$1 AND owner_id=$2 AND blob_path IS NOT NULL`,[data.id,user.id]);
      if (!file) return fail("Upload not found.",404);
      if (!file.uploaded_at) {
        const blob = await head(file.blob_path,{token});
        if (blob.pathname!==file.blob_path || blob.size!==file.expected_bytes || blob.contentType!==file.media_type)
          return fail("The uploaded file does not match the selected file.");
        const extension = file.name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0];
        if (!await matchesSignature(file.blob_path,types[extension]?.[1],token))
          return fail("The file does not match its format.");
        await query("UPDATE portal_attachments SET uploaded_at=now(),updated_at=now() WHERE id=$1 AND uploaded_at IS NULL",[file.id]);
      }
      return Response.json({id:file.id},{headers:privateHeaders});
    }

    const {purpose,size} = data;
    const name = typeof data.name==="string" ? data.name.trim() : "";
    const extension = name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0];
    const rule = Object.hasOwn(uploadRules,purpose) && uploadRules[purpose];
    const catalyst = user.role==="catalyst";
    const allowed = catalyst ? !staffUploads.includes(purpose) : staffUploads.includes(purpose);
    if (data.action!=="prepare" || !allowed || !rule || !extension || !rule.extensions.split(",").includes(extension) ||
        name.length>200 || !Number.isSafeInteger(size) || size<1 ||
        size>([".png",".jpg",".jpeg"].includes(extension)?Math.min(5,rule.megabytes):rule.megabytes)*1024**2)
      return fail("Choose an allowed file format and size.");

    const id = randomUUID();
    const pathname = `portal/${id}${extension}`;
    const [contentType] = types[extension];
    const clientToken = await generateClientTokenFromReadWriteToken({token,pathname,
      maximumSizeInBytes:size,allowedContentTypes:[contentType],
      addRandomSuffix:false,allowOverwrite:false,validUntil:Date.now()+uploadLifetime});
    await query(`INSERT INTO portal_attachments(id,owner_id,purpose,name,media_type,blob_path,expected_bytes)
      VALUES($1,$2,$3,$4,$5,$6,$7)`,[id,user.id,purpose,name,contentType,pathname,size]);
    return Response.json({id,pathname,clientToken,contentType},{headers:privateHeaders});
  } catch (error) {
    if (error instanceof BlobNotFoundError) return fail("The upload has not reached private storage yet.",409);
    if (error instanceof SyntaxError) return fail("Invalid upload request.");
    return fail("Private file storage is unavailable. Try again.",503);
  }
}

export async function GET(request) {
  const user = await currentUser();
  const url = new URL(request.url);
  const id = url.searchParams.get("id")||"";
  if (!user || !uuid.test(id)) return new Response("File not found.",{status:404});
  const {rows:[file]} = await query(`SELECT name,contents,blob_path,media_type,purpose FROM portal_attachments
    WHERE id=$1 AND (owner_id=$2 OR $3) AND purpose=ANY($4::text[]) AND ${fileReady}`,
    [id,user.id,user.role!=="catalyst",Object.keys(attachmentRules)]);
  const inline = url.searchParams.has("inline") && privateImages.includes(file?.purpose) &&
    ["image/png","image/jpeg"].includes(file?.media_type);
  return downloadFile(file,inline);
}
