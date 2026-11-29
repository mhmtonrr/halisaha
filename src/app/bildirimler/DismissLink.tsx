"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { createClient } from "@/lib/supabase/client";

/** Bildirime tıklayınca hedefe gider ve bildirim(ler) kutudan kalkar */
export function DismissLink({ ids, ...props }: ComponentProps<typeof Link> & { ids: string[] }) {
  return <Link {...props} onClick={() => void createClient().rpc("dismiss_notifications", { p_ids: ids }).then()} />;
}
