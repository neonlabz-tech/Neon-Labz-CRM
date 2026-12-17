import { jwtVerify } from "jose";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/forgot-password", "/reset"];
const COOKIE = "neon_sid";

/** The session cookie counts only while its token is still good: a session that ended (5:30 PM, 3:00 AM) must never keep a person away from the login page. */
async function hasGoodSession(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) return true;
  try {
    await jwtVerify(token, new TextEncoder().encode(secret));
    return true;
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const token = request.cookies.get(COOKIE)?.value;
  const good = await hasGoodSession(token);
  const isPublic = PUBLIC.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  if (pathname === "/login") {
    // A leftover cookie (ended session, switched-off account) is cleared here, so the login page always opens.
    if (token && (!good || searchParams.get("s") === "0")) {
      const response = NextResponse.next();
      response.cookies.delete(COOKIE);
      return response;
    }
    if (good) return NextResponse.redirect(new URL("/dashboard", request.url));
    return NextResponse.next();
  }
  if (!good && !isPublic) {
    const response = NextResponse.redirect(new URL("/login", request.url));
    if (token) response.cookies.delete(COOKIE);
    return response;
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/|api/|.*\\..*).*)"] };
