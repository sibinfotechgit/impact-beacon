const { Client } = require("pg");
const { loadEnvConfig } = require("@next/env");

const sources = [
  {
    name:"attachments",
    read:`SELECT id,owner_id,purpose,name,media_type,contents FROM portal_attachments
      WHERE contents IS NOT NULL AND blob_path IS NULL
        AND (expected_bytes IS NULL OR expected_bytes=octet_length(contents))
      ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED`,
    async save(client,file,pathname) {
      await client.query(`UPDATE portal_attachments SET contents=NULL,blob_path=$2,
        expected_bytes=$3,uploaded_at=now(),updated_at=now() WHERE id=$1`,[file.id,pathname,file.contents.length]);
    }
  },
  {
    name:"contributions",
    read:`SELECT id,owner_id,purpose,name,contents,'application/octet-stream' AS media_type
      FROM portal_contribution_files WHERE contents IS NOT NULL AND attachment_id IS NULL
      ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED`,
    async save(client,file,pathname) {
      const {rows:[attachment]} = await client.query(`INSERT INTO portal_attachments
        (owner_id,purpose,name,media_type,blob_path,expected_bytes,uploaded_at)
        VALUES($1,$2,$3,$4,$5,$6,now()) RETURNING id`,
        [file.owner_id,file.purpose,file.name,file.media_type,pathname,file.contents.length]);
      await client.query("UPDATE portal_contribution_files SET contents=NULL,attachment_id=$2 WHERE id=$1",[file.id,attachment.id]);
    }
  }
];

async function main() {
  loadEnvConfig(process.cwd());
  const apply = process.argv.includes("--apply");
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!connectionString || apply&&!token) throw new Error("Database URL and, for --apply, the private Blob token are required.");
  const client = new Client({connectionString});
  await client.connect();
  try {
    const counts = await client.query(`SELECT
      (SELECT count(*) FROM portal_attachments WHERE contents IS NOT NULL) AS profile_and_feedback,
      (SELECT count(*) FROM portal_contribution_files WHERE contents IS NOT NULL) AS contribution_files`);
    console.log("Legacy database files:",counts.rows[0]);
    if (!apply) return;

    const {get,put} = await import("@vercel/blob");
    let migrated = 0;
    for (const source of sources) {
      while (true) {
        await client.query("BEGIN");
        try {
          const {rows:[file]} = await client.query(source.read);
          if (!file) {
            await client.query("COMMIT");
            break;
          }
          const extension = file.name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] || "";
          const pathname = `portal/legacy/${source.name}/${file.id}${extension}`;
          const contents = Buffer.isBuffer(file.contents) ? file.contents : Buffer.from(file.contents);
          let blob = await get(pathname,{access:"private",token,useCache:false});
          if (!blob) {
            await put(pathname,contents,{
              access:"private",token,contentType:file.media_type,addRandomSuffix:false,allowOverwrite:false,
              multipart:contents.length>5*1024**2
            });
            blob = await get(pathname,{access:"private",token,useCache:false});
          }
          if (!blob?.stream || !contents.equals(Buffer.from(await new Response(blob.stream).arrayBuffer())))
            throw new Error("The stored Blob could not be verified. The database copy was retained.");
          await source.save(client,file,pathname);
          await client.query("COMMIT");
          migrated++;
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
      }
    }
    console.log(`Migrated and verified ${migrated} file(s).`);
  } finally {
    await client.end();
  }
}

main().catch(error=>{
  console.error("File migration stopped:",error.code||error.name);
  process.exitCode=1;
});
