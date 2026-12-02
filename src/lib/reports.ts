/** Şikayet sistemi sabitleri (kullanıcı penceresi ve admin kuyruğu ortak; kurallar 0084 submit_report'ta) */

export type ReportTarget = "user" | "group" | "group_message" | "dm_message";
export type ReportReason = "hakaret" | "taciz" | "spam" | "uygunsuz" | "sahte" | "sportmenlik" | "diger";

export const REPORT_REASON_LABEL: Record<ReportReason, string> = {
  hakaret: "Hakaret / küfür",
  taciz: "Taciz / tehdit",
  spam: "Spam / reklam",
  uygunsuz: "Uygunsuz ad / fotoğraf / içerik",
  sahte: "Sahte hesap",
  sportmenlik: "Sportmenlik dışı davranış (maçta)",
  diger: "Diğer",
};

/** Hedef türüne göre seçilebilen gerekçeler (veritabanı hepsini kabul eder; liste sadece anlamsızları gizler) */
export const REPORT_REASONS: Record<ReportTarget, ReportReason[]> = {
  user: ["hakaret", "taciz", "spam", "uygunsuz", "sahte", "sportmenlik", "diger"],
  group: ["hakaret", "spam", "uygunsuz", "sportmenlik", "diger"],
  group_message: ["hakaret", "taciz", "spam", "uygunsuz", "diger"],
  dm_message: ["hakaret", "taciz", "spam", "uygunsuz", "diger"],
};

export const REPORT_TARGET_LABEL: Record<ReportTarget, string> = {
  user: "Oyuncu",
  group: "Takım / grup",
  group_message: "Takım/grup mesajı",
  dm_message: "Özel mesaj",
};

export const REPORT_DETAILS_MAX = 500;

/** Admin şikayet sonucu mesajı kaldırınca sohbette ve önizlemede görünen metin */
export const REMOVED_TEXT = "Bu mesaj yönetim tarafından kaldırıldı";
