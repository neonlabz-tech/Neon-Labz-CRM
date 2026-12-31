import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { notesDue } from "@/lib/notes-due";

/** The person's own notes that are due, so the reminder in an open tab also knows about notes added on another device or a new day. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  return NextResponse.json(await notesDue(user.username), { headers: { "Cache-Control": "no-store" } });
}
