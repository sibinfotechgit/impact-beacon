import { get } from "@vercel/blob";

export const fileReady = `(
  (blob_path IS NOT NULL AND uploaded_at IS NOT NULL) OR
  (contents IS NOT NULL AND (expected_bytes IS NULL OR expected_bytes=octet_length(contents)))
)`;

export const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function fileStream(file) {
  if (!file) return null;
  if (file.blob_path) {
    const blob = await get(file.blob_path,{access:"private",token:process.env.BLOB_READ_WRITE_TOKEN});
    return blob?.stream || null;
  }
  if (!file.contents) return null;
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      const end = Math.min(offset+256*1024,file.contents.length);
      controller.enqueue(file.contents.subarray(offset,end));
      offset = end;
      if (offset===file.contents.length) controller.close();
    }
  });
}

export async function fileBytes(file) {
  if (!file) return null;
  if (!file.blob_path) return file.contents;
  const stream = await fileStream(file);
  return stream ? Buffer.from(await new Response(stream).arrayBuffer()) : null;
}

export async function downloadFile(file,inline=false) {
  const stream = await fileStream(file);
  if (!stream) return new Response("File not found.",{status:404});
  const name = file.name.replace(/[^\w.()-]/g,"_");
  return new Response(stream,{headers:{
    "Content-Type":inline ? file.media_type : "application/octet-stream",
    "Content-Disposition":`${inline?"inline":"attachment"}; filename="${name}"`,
    "Cache-Control":"private, no-store",
    "X-Content-Type-Options":"nosniff"
  }});
}
