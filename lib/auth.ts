import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
export const COOKIE_NAME="voice_lab_session";
export function sessionToken(){const key=process.env.AUTH_SECRET;if(!key||key.length<32)throw new Error("AUTH_SECRET must be at least 32 characters");return createHmac("sha256",key).update("voice-lab-session-v1").digest("hex");}
export async function isAuthed(){try{const actual=(await cookies()).get(COOKIE_NAME)?.value||"";const expected=sessionToken();return actual.length===expected.length&&timingSafeEqual(Buffer.from(actual),Buffer.from(expected));}catch{return false;}}
