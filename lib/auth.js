import crypto from "crypto";
import { cookies } from "next/headers";
import { query } from "@/lib/db";

const COOKIE_NAME = "impact_beacon_session";
const SESSION_SECONDS = 60 * 60 * 24 * 30;

function secret() {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
    throw new Error("Configure a random SESSION_SECRET of at least 32 characters.");
  }
  return process.env.SESSION_SECRET;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored?.includes(":")) return false;
  const [salt, expected] = stored.split(":");
  const actual = crypto.scryptSync(password, salt, 64);
  const expectedBuffer = Buffer.from(expected, "hex");
  return actual.length === expectedBuffer.length && crypto.timingSafeEqual(actual, expectedBuffer);
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function sign(payload) {
  return crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function makeSession(user) {
  const payload = encode({ id: user.id, version: user.session_version ?? 0, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS });
  return `${payload}.${sign(payload)}`;
}

export function readSession(token) {
  if (!token?.includes(".")) return null;
  const [payload, signature] = token.split(".");
  const expected = sign(payload);
  if (!/^[\w-]{43}$/.test(signature) || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return data.exp > Date.now() / 1000 ? data : null;
  } catch {
    return null;
  }
}

export async function setSession(user) {
  const store = await cookies();
  store.set(COOKIE_NAME, makeSession(user), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "true",
    maxAge: SESSION_SECONDS,
    path: "/"
  });
}

export async function clearSession() {
  const store = await cookies();
  store.set(COOKIE_NAME, "", { httpOnly: true, expires: new Date(0), path: "/" });
}

export async function currentUser() {
  const store = await cookies();
  const session = readSession(store.get(COOKIE_NAME)?.value);
  if (!session) return null;
  const result = await query("SELECT id, email, name, role, status FROM users WHERE id=$1 AND status='active' AND session_version=$2", [session.id, session.version ?? -1]);
  return result.rows[0] || null;
}

export function requireRole(user, roles) {
  if (!user || !roles.includes(user.role)) {
    const error = new Error("You do not have permission to perform this action.");
    error.status = user ? 403 : 401;
    throw error;
  }
}

export function randomToken() {
  return crypto.randomBytes(24).toString("base64url");
}
