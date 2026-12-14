import { NextResponse } from "next/server";
import { setSession } from "@/lib/auth";
import { transaction } from "@/lib/db";

export async function GET(_request,{params}) {
  const {token}=await params;
  return transaction(async(client)=>{
    const result=await client.query(`SELECT true AS available FROM invites i JOIN users u ON u.id=i.user_id WHERE i.token=$1 AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>now() AND u.role='catalyst' AND u.status IN ('active','invited')`,[token]);
    return result.rows[0] ? NextResponse.json(result.rows[0]) : NextResponse.json({error:"This invitation is invalid or expired."},{status:404});
  });
}

export async function POST(request,{params}) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return NextResponse.json({error:"Invalid request."},{status:415});
  const {token}=await params;
  const result=await transaction(async(client)=>{
    const invite=(await client.query("SELECT id,user_id FROM invites WHERE token=$1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at>now() FOR UPDATE",[token])).rows[0];
    if (!invite) return null;
    const user=(await client.query("UPDATE users SET status='active',last_login=now() WHERE id=$1 AND role='catalyst' AND status IN ('active','invited') RETURNING id,role,session_version",[invite.user_id])).rows[0];
    if (!user) return null;
    await client.query("UPDATE catalyst_profiles SET status='profile_in_progress' WHERE user_id=$1 AND status='invited'",[user.id]);
    await client.query("UPDATE invites SET used_at=now() WHERE id=$1",[invite.id]);
    return user;
  });
  if (!result) return NextResponse.json({error:"This invitation is invalid or expired."},{status:404});
  await setSession(result);
  return NextResponse.json({ok:true});
}
