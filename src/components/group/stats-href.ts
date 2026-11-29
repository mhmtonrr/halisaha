import type { Period, Sort } from "@/lib/group-stats";

export const TABS = [
  { key: "ozet", label: "Özet" },
  { key: "siralama", label: "Sıralama" },
  { key: "rekorlar", label: "Rekorlar" },
  { key: "katilim", label: "Katılım" },
  { key: "ikililer", label: "İkililer" },
] as const;
export type Tab = (typeof TABS)[number]["key"];

export const TEAM_TABS = [
  { key: "ozet", label: "Özet" },
  { key: "oyuncular", label: "Oyuncular" },
  { key: "rakipler", label: "Rakipler" },
  { key: "rekorlar", label: "Rekorlar" },
] as const;
export type TeamTab = (typeof TEAM_TABS)[number]["key"];

/** Grup ve takım istatistikleri adresi; varsayılan değerler yazılmaz */
export function statsHref(groupId: string, q: { sekme: Tab | TeamTab; donem: Period; sirala?: Sort }) {
  const p = new URLSearchParams();
  if (q.sekme !== "ozet") p.set("sekme", q.sekme);
  if (q.donem !== "tumu") p.set("donem", q.donem);
  if (q.sirala && q.sirala !== "puan") p.set("sirala", q.sirala);
  const s = p.toString();
  return `/g/${groupId}/istatistik${s ? `?${s}` : ""}`;
}
