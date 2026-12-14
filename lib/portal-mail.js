import nodemailer from "nodemailer";
import { query } from "@/lib/db";

export async function portalMail(email, subject, body) {
  if (!process.env.SMTP_HOST) {
    if (process.env.PORTAL_TEST_INBOX !== "true") throw new Error("Email delivery is not configured.");
    await query("INSERT INTO notifications(recipient_email,type,subject,body,status) VALUES($1,'phase_one_test',$2,$3,'queued')", [email,subject,body]);
    return;
  }
  const port = Number(process.env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure: port === 465, requireTLS: port !== 465,
    auth: process.env.SMTP_USER ? {user:process.env.SMTP_USER, pass:process.env.SMTP_PASSWORD} : undefined,
    connectionTimeout: 10000, socketTimeout: 15000
  });
  await transport.sendMail({from:process.env.SMTP_FROM,to:email,subject,text:body});
}
