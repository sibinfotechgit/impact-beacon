import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { hashPassword, setSession, verifyPassword } from "@/lib/auth";

export async function POST(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return NextResponse.json({error:"Invalid request."},{status:415});
  const { email, password, newPassword } = await request.json();
  if (typeof email!=="string" || typeof password!=="string" || password.length>256) return NextResponse.json({error:"Invalid credentials."},{status:400});
  const result = await query("SELECT * FROM users WHERE lower(email)=lower($1) AND status='active'", [email || ""]);
  const user = result.rows[0];
  if (!user || (user.role==="catalyst" && (!user.temporary_until || new Date(user.temporary_until)<=new Date())) || !verifyPassword(password, user.password_hash)) {
    return NextResponse.json({ error: "Incorrect email or password." }, { status: 401 });
  }
  if (user.role==="catalyst") {
    if (typeof newPassword!=="string" || newPassword.length<12 || newPassword.length>256 || newPassword===password) return NextResponse.json({error:"Choose a new password of at least 12 characters.",changePassword:true},{status:409});
    const changed=await query("UPDATE users SET password_hash=$2,temporary_until=NULL,session_version=session_version+1 WHERE id=$1 AND temporary_until>now() AND password_hash=$3 RETURNING session_version",[user.id,hashPassword(newPassword),user.password_hash]);
    if (!changed.rowCount) return NextResponse.json({error:"Request new temporary credentials."},{status:409});
    user.session_version=changed.rows[0].session_version;
  }
  await query("UPDATE users SET last_login=now() WHERE id=$1", [user.id]);
  await setSession(user);
  return NextResponse.json({ ok: true, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}
