import { PageSkeleton } from "@/components/PageSkeleton";

// Bilerek [groupId]'nin ÜSTÜNDE: Next yükleme sınırını alt segmentin anahtarıyla (grup kimliği) kurar, bu yüzden
// iskelet yalnızca dışarıdan bir gruba/takıma girerken (ana sayfa, Keşfet, başka grup) görünür. Grubun içindeki
// gezinti, ?sekme= değişimi ve sunucu eylemi sonrası yenileme eski sayfayı tutar (kök loading.tsx bunları bozmuştu).
export default function Loading() {
  return <PageSkeleton variant="group" />;
}
