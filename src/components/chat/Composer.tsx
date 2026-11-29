const MAX = 1000;

/** Alta sabit mesaj yazma kutusu: Enter gönderir, Shift+Enter yeni satır */
export function Composer({
  value,
  onChange,
  onSend,
  disabled = false,
  placeholder = "Mesaj yaz…",
  error,
  notice,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  disabled?: boolean;
  placeholder?: string;
  error?: string;
  /** Kutunun üstünde bilgi satırı */
  notice?: React.ReactNode;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-pitch-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      {error && <p className="mx-auto max-w-lg px-4 pt-2 text-xs text-red-300">{error}</p>}
      {notice && <p className="mx-auto max-w-lg px-4 pt-2 text-xs text-muted">{notice}</p>}
      <div className="mx-auto flex max-w-lg items-end gap-2 px-4 py-2">
        <textarea
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value.slice(0, MAX))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onSend();
            }
          }}
          rows={1}
          placeholder={placeholder}
          aria-label="Mesaj"
          className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-line bg-pitch-900 px-4 py-2.5 text-[15px] outline-none placeholder:text-muted/60 focus:border-accent disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!value.trim() || disabled}
          aria-label="Gönder"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-pitch-950 disabled:opacity-40"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" /></svg>
        </button>
      </div>
      {value.length > MAX - 100 && <p className="mx-auto max-w-lg px-4 pb-1 text-right text-[10px] text-muted">{value.length}/{MAX}</p>}
    </form>
  );
}
