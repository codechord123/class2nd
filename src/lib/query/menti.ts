"use client";
// 💬 실시간 질문 (사용자 2026-12: "멘티미터처럼 내가 질문을 작성하면 아이들 답변이 워드클라우드로").
// 유형: 워드클라우드(낱말 1~3개) · 객관식(하나/여럿) · 순위형(보기를 순서대로). 점수와 무관.
//
// 데이터 (읽기 예산 — 문서 하나씩만):
//   · classData/menti      = 선생님의 질문 묶음 { decks: {id: Deck}, hidden: {run: 낱말키[]} } — 선생님만 읽고 쓴다
//   · classData/mentiLive  = 지금 띄운 질문 { run, q, deckId, idx, open, at } — 학생은 이 문서 하나만 읽는다
//   · menti/{run}          = 그 질문의 답 { a: {번호: {v, t}}, by } — 학생은 '내 번호 칸'만 쓰고, 읽기는 선생님만
//                            (학생 기기는 친구 답을 읽지 않는다 — 결과는 큰 화면에서만, 사용자 확정)
//   · polls/menti_{run}    = 규칙 게시 전 예비 자리 (menti 쓰기가 거부되면 여기에) — 선생님 화면은 둘을 합쳐 본다.
//                            createdAt이 없어 투표 게시판 목록(orderBy createdAt)에는 나오지 않는다.
// run = 질문을 '한 번 진행'한 회차 id. '🔄 다시 하기'는 새 run을 만들어 빈 구름에서 시작한다(지난 답은 그대로 남음).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { deleteField, doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { useCallback } from "react";
import { db } from "@/lib/firebase";
import { codeOf } from "@/lib/auth";

export type MentiType = "words" | "choice" | "rank";
export const MENTI_TYPES: { key: MentiType; label: string; emoji: string; desc: string }[] = [
  { key: "words", label: "워드클라우드", emoji: "☁️", desc: "낱말로 답하면 많이 나온 말이 크게" },
  { key: "choice", label: "객관식", emoji: "📊", desc: "보기 중에서 골라요 — 막대그래프" },
  { key: "rank", label: "순위", emoji: "🏅", desc: "보기를 중요한 순서대로 — 종합 순위" },
];

export interface MentiQ {
  id: string;
  type: MentiType;
  text: string;
  max?: number; // words: 한 사람이 낼 낱말 수 1~3
  options?: string[]; // choice·rank
  multi?: boolean; // choice: 여러 개 고르기
  run?: string; // 지금 회차
}
export interface MentiDeck {
  id: string;
  title: string;
  qs: MentiQ[];
  createdAt: number;
  updatedAt: number;
}
export interface MentiLive {
  run: string | null;
  q?: MentiQ;
  deckId?: string;
  idx?: number;
  open?: boolean;
  at?: number;
}
/** words: 낱말들 · choice: 고른 보기 번호들 · rank: 보기 번호를 순서대로 */
export type MentiValue = (string | number)[];
export type MentiAnswers = Record<string, { v: MentiValue; t: number }>;

export const WORD_MAX_LEN = 15;
export const OPTION_MAX = 8;
export const newId = () => Math.random().toString(36).slice(2, 10);

const decksRef = () => doc(db(), "classData", "menti");
const liveRef = () => doc(db(), "classData", "mentiLive");
const ansRef = (run: string) => doc(db(), "menti", run);
const ansFallbackRef = (run: string) => doc(db(), "polls", `menti_${run}`);

// ───────────────────────── 선생님: 질문 묶음 ─────────────────────────
interface DecksDoc {
  decks: Record<string, MentiDeck>;
  hidden: Record<string, string[]>;
}
const DECKS_KEY = ["mentiDecks"];

export function useMentiDecks(enabled: boolean) {
  return useQuery({
    queryKey: DECKS_KEY,
    enabled,
    queryFn: async (): Promise<DecksDoc> => {
      const snap = await getDoc(decksRef());
      const d = snap.exists() ? snap.data() : {};
      return { decks: (d.decks as DecksDoc["decks"]) ?? {}, hidden: (d.hidden as DecksDoc["hidden"]) ?? {} };
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useMentiDeckActions() {
  const qc = useQueryClient();
  const patch = useCallback(
    (fn: (d: DecksDoc) => DecksDoc) =>
      qc.setQueryData<DecksDoc>(DECKS_KEY, (d) => fn(d ?? { decks: {}, hidden: {} })),
    [qc]
  );
  const saveDeck = useCallback(
    async (deck: MentiDeck) => {
      const next = { ...deck, updatedAt: Date.now() };
      patch((d) => ({ ...d, decks: { ...d.decks, [deck.id]: next } }));
      // 묶음 하나만 통째로 — 다른 묶음은 건드리지 않는다
      await setDoc(decksRef(), { decks: { [deck.id]: next } }, { mergeFields: [`decks.${deck.id}`] });
    },
    [patch]
  );
  const removeDeck = useCallback(
    async (id: string) => {
      patch((d) => {
        const decks = { ...d.decks };
        delete decks[id];
        return { ...d, decks };
      });
      await updateDoc(decksRef(), { [`decks.${id}`]: deleteField() });
    },
    [patch]
  );
  const setHidden = useCallback(
    async (run: string, keys: string[]) => {
      patch((d) => ({ ...d, hidden: { ...d.hidden, [run]: keys } }));
      await setDoc(decksRef(), { hidden: { [run]: keys } }, { mergeFields: [`hidden.${run}`] });
    },
    [patch]
  );
  return { saveDeck, removeDeck, setHidden };
}

// ───────────────────────── 지금 띄운 질문 ─────────────────────────
const LIVE_KEY = ["mentiLive"];

// 🛑 끝내기를 잊어도 계속 읽지 않게 (2026-12 실사례: 무료 읽기 한도 초과 — 발표 화면·학생 화면을 켜 둔 채로 두면
//    몇 초마다 끝없이 읽었다). 선생님이 마지막으로 띄우거나 바꾼 지 30분이 지나면 '끝난 것'으로 본다.
export const LIVE_TTL_MS = 30 * 60 * 1000;
/** 선생님 발표 화면: 새 답이 이만큼 없으면 자동 새로고침을 멈춘다 */
export const ANSWER_IDLE_MS = 2 * 60 * 1000;
export const isLiveActive = (l: MentiLive | undefined, now = Date.now()) =>
  !!(l?.run && l.q && l.open && (l.at ?? 0) + LIVE_TTL_MS > now);

/** poll = 몇 ms마다 다시 읽을지 (실시간 질문 화면에서만 — 다른 화면은 창 복귀 때만) */
export function useMentiLive(poll: number | false = false) {
  return useQuery({
    queryKey: LIVE_KEY,
    queryFn: async (): Promise<MentiLive> => {
      const snap = await getDoc(liveRef());
      return snap.exists() ? (snap.data() as MentiLive) : { run: null };
    },
    staleTime: poll ? 0 : 60 * 1000,
    refetchInterval: poll || false,
    refetchOnWindowFocus: true,
  });
}

export async function fetchFreshLive(): Promise<MentiLive> {
  const snap = await getDoc(liveRef());
  return snap.exists() ? (snap.data() as MentiLive) : { run: null };
}

export function useSetLive() {
  const qc = useQueryClient();
  return useCallback(
    async (live: MentiLive) => {
      const v = { ...live, at: Date.now() };
      qc.setQueryData(LIVE_KEY, v);
      await setDoc(liveRef(), v);
    },
    [qc]
  );
}

// ───────────────────────── 답 ─────────────────────────
/** 선생님: 그 회차의 답 (정식 자리 + 예비 자리를 합쳐 사람마다 최신 것) */
const lastChange = new Map<string, { sig: string; at: number }>();
/** 이 회차의 답이 마지막으로 바뀐 시각 (발표 화면의 '새 답 없음 → 새로고침 멈춤' 판정) */
export const answersChangedAt = (run: string) => lastChange.get(run)?.at ?? Date.now();
export const touchAnswers = (run: string) => {
  const e = lastChange.get(run);
  lastChange.set(run, { sig: e?.sig ?? "", at: Date.now() });
};

export function useMentiAnswers(run: string | null | undefined, poll: number | false) {
  return useQuery({
    queryKey: ["mentiAnswers", run],
    enabled: !!run,
    queryFn: async (): Promise<MentiAnswers> => {
      const read = async (r: ReturnType<typeof ansRef>): Promise<MentiAnswers | null> => {
        try {
          const s = await getDoc(r);
          return (s.exists() ? (s.data().a as MentiAnswers) : undefined) ?? {};
        } catch {
          return null; // 규칙 게시 전엔 menti 읽기가 거부된다
        }
      };
      // 읽기 예산: 정식 자리를 읽을 수 있으면(=규칙 게시됨) 학생도 정식 자리에 쓰므로 예비 자리는 읽지 않는다
      const a = await read(ansRef(run!));
      const b = (a === null ? await read(ansFallbackRef(run!)) : null) ?? {};
      const out: MentiAnswers = { ...(a ?? {}) };
      for (const [k, x] of Object.entries(b)) if (!out[k] || out[k].t < x.t) out[k] = x;
      const sig = Object.entries(out)
        .map(([k, x]) => `${k}:${x.t}`)
        .sort()
        .join(",");
      if (lastChange.get(run!)?.sig !== sig) lastChange.set(run!, { sig, at: Date.now() });
      return out;
    },
    // 새 답이 2분 동안 없으면 저절로 멈춘다 (화면의 '다시 새로고침'으로 재개)
    refetchInterval: () => (poll && Date.now() - answersChangedAt(run!) < ANSWER_IDLE_MS ? poll : false),
    staleTime: 0,
    placeholderData: (prev) => prev,
  });
}

/** 학생: 내 답 보내기 (열려 있는 동안 몇 번이든 고칠 수 있음 — 마지막 것이 남는다) */
export async function submitMentiAnswer(run: string, sid: number, v: MentiValue) {
  const body = { a: { [String(sid)]: { v, t: Date.now() } }, by: sid };
  try {
    await setDoc(ansRef(run), body, { merge: true });
  } catch (e) {
    if (codeOf(e) !== "permission-denied") throw e;
    await setDoc(ansFallbackRef(run), body, { merge: true }); // 규칙 게시 전 예비 자리
  }
  try {
    localStorage.setItem(`class2nd-menti-${run}-${sid}`, JSON.stringify(v));
  } catch {}
}
export function myMentiAnswer(run: string, sid: number): MentiValue | null {
  try {
    const v = JSON.parse(localStorage.getItem(`class2nd-menti-${run}-${sid}`) ?? "null");
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

// ───────────────────────── 결과 계산 ─────────────────────────
/** 같은 낱말 판정 키 — 띄어쓰기·대소문자 무시 */
export const wordKey = (w: string) => w.replace(/\s+/g, "").toLowerCase();
export const cleanWord = (w: string) => w.trim().replace(/\s+/g, " ").slice(0, WORD_MAX_LEN);

export interface WordStat {
  key: string;
  text: string; // 가장 많이 쓴 모양
  n: number;
  who: number[];
}
export function wordStats(ans: MentiAnswers, hidden: string[] = []): WordStat[] {
  const m = new Map<string, { forms: Map<string, number>; who: number[] }>();
  for (const [sid, { v }] of Object.entries(ans)) {
    const seen = new Set<string>();
    for (const raw of v) {
      if (typeof raw !== "string") continue;
      const t = cleanWord(raw);
      const k = wordKey(t);
      if (!k || seen.has(k)) continue; // 한 사람이 같은 말을 두 번 내도 1
      seen.add(k);
      const e = m.get(k) ?? { forms: new Map<string, number>(), who: [] as number[] };
      e.forms.set(t, (e.forms.get(t) ?? 0) + 1);
      e.who.push(Number(sid));
      m.set(k, e);
    }
  }
  const hid = new Set(hidden);
  return [...m.entries()]
    .filter(([k]) => !hid.has(k))
    .map(([key, e]) => ({
      key,
      text: [...e.forms.entries()].sort((a, b) => b[1] - a[1])[0][0],
      n: e.who.length,
      who: e.who,
    }))
    .sort((a, b) => b.n - a.n || a.text.localeCompare(b.text, "ko"));
}

export interface BarStat {
  label: string;
  value: number; // choice: 고른 사람 수 · rank: 종합 점수
  sub: string; // 막대 옆 작은 글씨
  share: number; // 0~1 막대 길이
}
export function choiceStats(q: MentiQ, ans: MentiAnswers): BarStat[] {
  const opts = q.options ?? [];
  const cnt = opts.map(() => 0);
  const people = Object.keys(ans).length;
  for (const { v } of Object.values(ans))
    for (const i of new Set(v)) if (typeof i === "number" && i >= 0 && i < cnt.length) cnt[i]++;
  const top = Math.max(1, ...cnt);
  return opts.map((label, i) => ({
    label,
    value: cnt[i],
    sub: `${cnt[i]}명${people ? ` · ${Math.round((cnt[i] / people) * 100)}%` : ""}`,
    share: cnt[i] / top,
  }));
}
/** 순위형 — 1등 = 보기 수만큼, 꼴찌 = 1점을 더해 종합 (평균 순위도 함께) */
export function rankStats(q: MentiQ, ans: MentiAnswers): BarStat[] {
  const opts = q.options ?? [];
  const N = opts.length;
  const pts = opts.map(() => 0);
  const sumRank = opts.map(() => 0);
  const cnt = opts.map(() => 0);
  for (const { v } of Object.values(ans)) {
    v.forEach((i, p) => {
      if (typeof i !== "number" || i < 0 || i >= N) return;
      pts[i] += N - p;
      sumRank[i] += p + 1;
      cnt[i]++;
    });
  }
  const top = Math.max(1, ...pts);
  return opts
    .map((label, i) => ({
      label,
      value: pts[i],
      sub: cnt[i] ? `평균 ${(sumRank[i] / cnt[i]).toFixed(1)}등` : "",
      share: pts[i] / top,
    }))
    .sort((a, b) => b.value - a.value);
}
