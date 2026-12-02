import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const rawNext = searchParams.get("next") ?? "/";
  // Açık yönlendirmeyi önle: sadece site içi yollar
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
    if (error.code === "user_banned") return NextResponse.redirect(`${origin}/login?error=askida`);
  }
  // Google girişinde askıdaki hesap: Supabase buraya kod yerine hata koduyla döner
  if (searchParams.get("error_code") === "user_banned") return NextResponse.redirect(`${origin}/login?error=askida`);
  return NextResponse.redirect(`${origin}/login?error=1`);
}
