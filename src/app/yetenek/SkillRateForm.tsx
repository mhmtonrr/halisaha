"use client";

import { useState } from "react";
import { submitSkillRating } from "@/lib/actions";
import { Card, cx } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { initials } from "@/components/PlayerCard";
import { Icon } from "@/components/Icon";
import { skillSet } from "@/lib/skills";

const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const level = (v: number) => (v >= 9 ? "Efsane" : v >= 8 ? "Çok iyi" : v >= 7 ? "İyi" : v >= 5 ? "Orta" : v >= 3 ? "Zayıf" : "Çok zayıf");

/**
 * Bir oyuncunun 6 yeteneği için 1-10 düğme sıraları. Hiçbiri seçili başlamaz; seçilmeyen yetenek "bilmiyorum" (boş) gider.
 * `nextPlayerId` varsa "Kaydet, sıradaki" düğmesi çıkar.
 */
export function SkillRateForm({
  playerId,
  name,
  isGuest,
  keeper,
  matches,
  nextPlayerId,
  doneCount = 0,
}: {
  playerId: string;
  name: string;
  isGuest: boolean;
  keeper: boolean;
  matches: number;
  nextPlayerId?: string;
  /** Bu turda "Kaydet, sıradaki" ile kaydedilenler (ilerleme çubuğu için taşınır) */
  doneCount?: number;
}) {
  const skills = skillSet(keeper);
  const [scores, setScores] = useState<Record<string, number | null>>(() => Object.fromEntries(skills.map((s) => [s.key, null])));
  const given = Object.values(scores).filter((v) => v !== null).length;

  return (
    <Card>
      <form action={submitSkillRating} className="space-y-4">
        <input type="hidden" name="playerId" value={playerId} />
        <input type="hidden" name="keeper" value={keeper ? "1" : "0"} />
        {nextPlayerId && <input type="hidden" name="next" value={nextPlayerId} />}
        <input type="hidden" name="done" value={doneCount} />
        {skills.map((s) => (
          <input key={s.key} type="hidden" name={`score_${s.key}`} value={scores[s.key] ?? ""} />
        ))}

        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pitch-700 text-sm font-bold">{initials(name)}</span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{name}</div>
            <div className="text-xs text-muted">
              {matches} maç birlikte{isGuest ? " · misafir" : ""}
              {keeper ? " · kaleci" : ""}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          {skills.map((s) => {
            const v = scores[s.key];
            return (
              <div key={s.key}>
                <div className="flex items-baseline justify-between text-sm">
                  <span>
                    <b className="mr-1.5 inline-block w-9 text-xs text-accent">{s.key}</b>
                    {s.label}
                  </span>
                  {v === null ? (
                    <span className="text-[11px] text-muted">Bilmiyorum</span>
                  ) : (
                    <span className="flex items-baseline gap-2">
                      <span className="text-[11px] font-semibold text-accent">{level(v)}</span>
                      <button type="button" onClick={() => setScores({ ...scores, [s.key]: null })} className="text-[11px] text-muted underline">
                        temizle
                      </button>
                    </span>
                  )}
                </div>
                <div role="radiogroup" aria-label={`${name} ${s.label}`} className="mt-1.5 grid grid-cols-10 gap-1">
                  {SCORES.map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={v === n}
                      onClick={() => setScores({ ...scores, [s.key]: v === n ? null : n })}
                      className={cx(
                        "h-9 rounded-lg font-display text-sm font-bold tabular-nums transition-colors",
                        v === n ? "bg-accent text-pitch-950" : "bg-white/10 text-white/70 hover:bg-white/20",
                      )}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {given === 0 ? (
          <SubmitButton className="w-full" disabled>
            En az bir yeteneği puanla
          </SubmitButton>
        ) : (
          <div className="flex gap-2">
            <SubmitButton variant={nextPlayerId ? "secondary" : "primary"} className="flex-1" name="then" value="list" pendingLabel="Kaydediliyor…">
              Kaydet
            </SubmitButton>
            {nextPlayerId && (
              <SubmitButton className="flex-1" name="then" value="next" pendingLabel="Kaydediliyor…">
                <span className="inline-flex items-center gap-1">
                  Kaydet, sıradaki
                  <Icon name="arrow_forward" className="text-[18px]" />
                </span>
              </SubmitButton>
            )}
          </div>
        )}
      </form>
    </Card>
  );
}
