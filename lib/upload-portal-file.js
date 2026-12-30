import { put } from "@vercel/blob/client";
import { uploadRules } from "./portal-attachments";

async function attachmentRequest(data,signal) {
  const response = await fetch("/api/phase-one/attachment",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),signal
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Upload failed.");
  return result;
}

export async function uploadPortalFile(file,purpose,signal) {
  if (!file.size || file.size>uploadRules[purpose].megabytes*1024**2)
    throw new Error(`Choose a file up to ${uploadRules[purpose].megabytes} MB.`);
  const pending = await attachmentRequest({action:"prepare",purpose,name:file.name,size:file.size},signal);
  await put(pending.pathname,file,{
    access:"private",token:pending.clientToken,contentType:pending.contentType,
    multipart:file.size>5*1024**2,abortSignal:signal
  });
  await attachmentRequest({action:"complete",id:pending.id},signal);
  return pending.id;
}
