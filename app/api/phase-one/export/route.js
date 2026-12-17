import { Document, Packer, Paragraph, HeadingLevel } from "docx";
import PDFDocument from "pdfkit";
import { currentUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { sections, masterType } from "@/lib/phase-one";
import { displayField } from "@/lib/location-options";

const escapeCell = value => {
  let str = String(value??"");
  if (/^[\s]*[=+@-]|^[\t\r\n]/.test(str)) str = "'"+str;
  return '"'+str.replaceAll('"','""')+'"';
};
const exportLabels = new Set(["First name","Last name","Total years","Impact sector years","Country","City","Languages and proficiency","Professional summary","Job title","Organisation","Employment type","Start month","End month or current","Description","Degree or diploma","Institution","Certifications","Sectors","Primary sector","Functional expertise","Top functional areas","Project title","Industry","Project category","Countries covered","Your role","Dates"]);

export async function GET(request) {
  const user = await currentUser();
  if (!user || user.role==="catalyst") return new Response("Staff access required.",{status:403});
  const params = new URL(request.url).searchParams;
  const type = params.get("type");
  const ids = (params.get("ids")||"").split(",").filter(Boolean);
  if (!["csv","pdf","docx"].includes(type) || ids.length > 1000 || ids.some(id=>!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) || (type!=="csv"&&ids.length!==1)) return new Response("Invalid export request.",{status:400});
  const profiles = (await query("SELECT u.id,u.name,u.email,c.catalyst_number,p.sections,p.status FROM users u JOIN catalyst_profiles c ON c.user_id=u.id LEFT JOIN portal_profiles p ON p.user_id=u.id WHERE u.role='catalyst' AND u.id=ANY($1::uuid[]) ORDER BY u.name",[ids])).rows;
  const catalystId = item=>"IB-C-"+String(item.catalyst_number).padStart(4,"0");
  let body;
  let contentType;
  if (type==="csv") {
    body = [["Catalyst ID","Name","Email","Country","LinkedIn","Status"],...profiles.map(item=>[catalystId(item),item.name,item.email,item.sections?.Intro?.Country,item.sections?.Intro?.["LinkedIn URL or none"],item.status||"draft"])].map(row=>row.map(escapeCell).join(",")).join("\r\n");
    contentType="text/csv; charset=utf-8";
  } else {
    const profile=profiles[0];
    if (!profile) return new Response("Profile not found.",{status:404});
    const masters=new Map((await query("SELECT id,name FROM taxonomies")).rows.map(item=>[item.id,item.name]));
    const lines=[];
    for (const key of Object.keys(sections)) {
      if (key==="References"||key==="Memberships"||!profile.sections?.[key]) continue;
      lines.push([key,true]);
      for (const entry of [profile.sections[key]].flat()) {
        if (key==="Projects" && !/^yes$/i.test(entry["Can client be named?"]||"")) {
          lines.push(["Confidential project",false]);
          continue;
        }
        for (const [label,value] of Object.entries(entry)) {
          if (value && (exportLabels.has(label) || label === "State" || label === "Location")) {
            const display = masterType(label) ? value.split(",").map(item=>masters.get(item)||item).join(", ") : displayField(label,value);
            lines.push([`${label}: ${display}`,false]);
          }
        }
      }
    }
    if (type==="docx") {
      body=await Packer.toBuffer(new Document({sections:[{children:[new Paragraph({text:"Impact Beacon",heading:HeadingLevel.TITLE}),new Paragraph(profile.name),new Paragraph(catalystId(profile)),...lines.map(([text,heading])=>new Paragraph({text,heading:heading?HeadingLevel.HEADING_2:undefined}))]}]}));
      contentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    } else {
      const doc=new PDFDocument({size:"A4",margin:48});
      const chunks=[];
      body=await new Promise((resolve,reject)=>{
        doc.on("data",chunk=>chunks.push(chunk));
        doc.on("end",()=>resolve(Buffer.concat(chunks)));
        doc.on("error",reject);
        doc.fontSize(22).fillColor("#176b4d").text("Impact Beacon");
        doc.fontSize(16).fillColor("#172720").text(profile.name);
        doc.fontSize(11).text(catalystId(profile));
        for (const [text,heading] of lines) {if(heading)doc.moveDown();doc.fontSize(heading?14:10).text(text);}
        doc.end();
      });
      contentType="application/pdf";
    }
  }
  return new Response(body,{headers:{"Content-Type":contentType,"Content-Disposition":`attachment; filename="impact-beacon-profiles.${type}"`,"Cache-Control":"private, no-store"}});
}
