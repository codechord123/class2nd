"use client";
// 🙂 오늘의 감정 — 아이들이 오늘 고른 기분을 이름과 함께 (선생님만).
// 감정 화면(선생님 › 일지·감정 › 감정)과 마음 나누기의 선생님 칸이 같은 부품·같은 캐시를 쓴다.
// 이름 = 그 아이 고르기 · 이모티콘 = 그 기분이 담긴 첫 문장으로 편지 쓰기.
import { useMemo } from "react";
import { students, studentById } from "@/lib/roster";
import EmptyState from "@/components/ui/EmptyState";
import { useDaySubmissions } from "@/lib/query/evaluation";
import {
  LOW_STREAK_DAYS,
  MOOD_FACES,
  dayAverage,
  lowStreak,
  needsAttention,
  useMoodHistory,
  type MoodHistory,
} from "@/lib/query/mood";

const nm = (id: number) => studentById.get(id)?.name ?? `${id}번`;

/**
 * 감정 기록 + 오늘 치 덧씌우기.
 * ⚠️ moodHistory는 하루 집계 때 채워져서, 낮 동안엔 오늘 고른 기분이 안 보였다
 *    (2026-10-21 사용자 지적: "오늘 기록된 기분이 아직 없어요"). 오늘 치는 원본 제출에서
 *    바로 읽어 겹쳐 쓴다 — '오늘 제출 현황'과 같은 캐시라 추가 읽기 없음.
 * 읽기: 감정 기록 문서 1 + 오늘 제출 문서(최대 25, 1분 캐시). enabled가 false면 읽지 않는다.
 */
export function useLiveMoodHist(today: string, enabled = true) {
  const { data: histRaw, isLoading, error } = useMoodHistory(enabled);
  const { data: subs, refetch: refetchToday, isFetching: todayFetching } = useDaySubmissions(today, enabled);
  const hist = useMemo(() => {
    const live: Record<string, number> = {};
    for (const e of subs ?? []) {
      const v = e.data._mood;
      if (typeof v === "number" && v >= 0 && v <= 5) live[String(e.id)] = v;
    }
    if (!histRaw && !Object.keys(live).length) return histRaw;
    const base = histRaw ?? { byDate: {}, teacher: {} };
    return { ...base, byDate: { ...base.byDate, [today]: { ...(base.byDate[today] ?? {}), ...live } } };
  }, [histRaw, subs, today]);
  return { hist, isLoading, error, refetchToday, todayFetching };
}

export default function MoodTodayBody({
  hist,
  today,
  isLoading,
  error,
  sel,
  onPick,
  onLetter,
}: {
  hist: MoodHistory | undefined;
  today: string;
  isLoading: boolean;
  error: unknown;
  sel: number | null;
  onPick: (id: number) => void;
  onLetter: (id: number, v: number) => void;
}) {
  const active = useMemo(() => students.filter((s) => !s.inactive), []);
  const ids = useMemo(() => active.map((s) => s.id), [active]);
  const attention = useMemo(() => needsAttention(hist, ids, today), [hist, ids, today]);
  const avg = dayAverage(hist, today);
  // ?? {} 를 그대로 쓰면 매 렌더 새 객체라 아래 useMemo가 항상 다시 돈다
  const todayRow = useMemo(() => hist?.byDate?.[today] ?? {}, [hist, today]);
  const sorted = useMemo(
    () =>
      [...active].sort((a, b) => {
        const va = todayRow[String(a.id)];
        const vb = todayRow[String(b.id)];
        if (va == null && vb == null) return a.id - b.id;
        if (va == null) return 1; // 미입력은 뒤로
        if (vb == null) return -1;
        return va - vb; // 낮은 아이가 앞으로
      }),
    [active, todayRow]
  );

  return (
    <>
      {error ? (
        <p className="mt-3 rounded-btn bg-rose-50 px-3 py-2.5 text-[13px] font-bold text-rose-700">
          ⚠️ 감정 기록을 읽지 못했어요 — Firebase 콘솔에 최신 firestore.rules를 게시해 주세요.
        </p>
      ) : null}

      {avg != null && (
        <p className="mt-3 text-sm text-ink-700">
          오늘 반 평균 <b className="tnum text-brand-strong">{avg.toFixed(1)}</b> / 5 ·{" "}
          {Object.keys(todayRow).length}명 기록
        </p>
      )}

      {attention.length > 0 && (
        <div className="mt-3 rounded-btn bg-rose-50 p-3 ring-1 ring-rose-200">
          <p className="text-xs font-bold text-rose-800">
            🔴 살펴볼 친구 {attention.length}명 — 오늘 많이 힘들거나, {LOW_STREAK_DAYS}회 이상 이어서 힘든
            아이예요
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {attention.map((a) => (
              <span
                key={a.id}
                className="inline-flex items-center overflow-hidden rounded-full bg-white text-xs font-bold text-rose-800 ring-1 ring-rose-300"
              >
                <button onClick={() => onPick(a.id)} className="press py-1.5 pl-3 pr-1.5">
                  {nm(a.id)}
                  {a.streak >= LOW_STREAK_DAYS && <span className="tnum ml-1 opacity-70">연속 {a.streak}</span>}
                </button>
                {a.today != null && (
                  <button
                    onClick={() => onLetter(a.id, a.today!)}
                    title={`${nm(a.id)}에게 편지 쓰기`}
                    aria-label={`${nm(a.id)}에게 편지 쓰기`}
                    className="press border-l border-rose-200 px-2 py-1 text-sm leading-none hover:bg-rose-50"
                  >
                    {MOOD_FACES[a.today]}
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      {isLoading ? (
        <p className="mt-3 text-sm text-ink-500">불러오는 중…</p>
      ) : !Object.keys(todayRow).length ? (
        <EmptyState
          emoji="🙂"
          title="오늘 기록된 기분이 아직 없어요"
          desc="아이들이 오늘 화면에서 기분을 고르면 여기에 모여요."
        />
      ) : (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {sorted.map((s) => {
            const v = todayRow[String(s.id)];
            const streak = lowStreak(hist, s.id);
            return (
              <span
                key={s.id}
                className={`inline-flex items-center overflow-hidden rounded-full text-xs font-bold ring-1 ${
                  v == null
                    ? "bg-ink-50 text-ink-400 ring-ink-200"
                    : v <= 1
                      ? "bg-rose-50 text-rose-700 ring-rose-200"
                      : v <= 2
                        ? "bg-amber-50 text-amber-700 ring-amber-200"
                        : "bg-white text-ink-700 ring-ink-200"
                } ${sel === s.id ? "ring-2 ring-brand" : ""}`}
              >
                {/* 이름 = 그 아이 고르기 · 이모티콘 = 그 기분으로 편지 쓰기 */}
                <button onClick={() => onPick(s.id)} className="press py-1.5 pl-2.5 pr-1">
                  {s.name}
                  {streak >= LOW_STREAK_DAYS && <span className="tnum text-[10px]">·{streak}</span>}
                </button>
                {v == null ? (
                  <span className="py-1.5 pl-0.5 pr-2.5 text-sm leading-none">—</span>
                ) : (
                  <button
                    onClick={() => onLetter(s.id, v)}
                    title={`${s.name}에게 편지 쓰기`}
                    aria-label={`${s.name}에게 편지 쓰기`}
                    className="press py-1 pl-1 pr-2.5 text-sm leading-none hover:scale-110"
                  >
                    {MOOD_FACES[v]}
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}
    </>
  );
}
