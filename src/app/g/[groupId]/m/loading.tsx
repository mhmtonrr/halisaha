import { PageSkeleton } from "@/components/PageSkeleton";

// Bilerek [matchId]'nin ÜSTÜNDE (bkz. src/app/g/loading.tsx): yalnızca grup sayfasından bir maça girerken görünür;
// maçın kendi ?dizilis=/?ok= değişimleri ve canlı yenilemeler iskelete düşmez.
export default function Loading() {
  return <PageSkeleton variant="match" />;
}
