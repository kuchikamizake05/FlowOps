import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { sessionCookieName } from "@/lib/config";

/** Menghapus cookie sesi kedaluwarsa (401) lalu mengarahkan pengguna ke halaman login. */
export async function GET(request: Request) {
  const store = await cookies();
  store.delete(sessionCookieName);
  const loginUrl = new URL("/login", request.url);
  return NextResponse.redirect(loginUrl);
}
