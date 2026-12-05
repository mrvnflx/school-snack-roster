import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");

  if (!token) {
    return NextResponse.redirect(new URL("/login?error=Missing+magic+link+token", request.url), { status: 303 });
  }

  const db = getDb();
  const email = await db.tokens.consume(token);
  if (!email) {
    return NextResponse.redirect(new URL("/login?error=Invalid+or+expired+magic+link", request.url), { status: 303 });
  }

  let profile = await db.profiles.getByEmail(email);
  if (!profile) {
    profile = await db.profiles.createWithEmail(email);
  }

  // Set auth cookie server-side
  const cookieStore = await cookies();
  cookieStore.set("sr-mock-session", email, {
    path: "/",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7,
  });

  return NextResponse.redirect(new URL("/", request.url), { status: 303 });
}