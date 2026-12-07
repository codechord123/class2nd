"use client";
// 💬 실시간 질문 — 선생님 (교실 도구 › 실시간 질문). 멘티미터처럼:
//   ① 질문 묶음을 만들고(워드클라우드·객관식·순위 — 쓰는 대로 자동 저장)
//   ② '▶ 발표'로 큰 화면에 하나씩 띄운다 — 학생은 오늘 화면 카드·생활 › 실시간 질문에서 답한다
//   ③ 결과는 3초마다 그 질문의 답 문서 하나만 다시 읽어 구름·막대로. 화면엔 익명, 낱말을 누르면 쓴 사람(선생님만)·가리기.
//   열기/닫기 · 결과 가리기(다 답할 때까지 숨겼다 공개) · 🔄 다시 하기(새 회차, 지난 답은 남음) · PNG 저장 · 크게 보기.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  MENTI_TYPES,
  OPTION_MAX,
  newId,
  useMentiAnswers,
  isLiveActive,
  answersChangedAt,
  touchAnswers,
  ANSWER_IDLE_MS,
  useMentiDeckActions,
  useMentiDecks,
  useMentiLive,
  useSetLive,
  wordStats,
  type MentiDeck,
  type MentiQ,
  type MentiType,
  type WordStat,
} from "@/lib/query/menti";
import { studentById, students } from "@/lib/roster";
import { todayKST } from "@/lib/date";
import MentiBoard, { downloadResultPng } from "@/components/menti/MentiBoard";
import { useFeedback } from "@/components/ui/Feedback";
import { FocusButton, useFocusMode } from "@/components/tools/ToolsShell";

const POLL_MS = 5000; // 답 문서 하나 — 탭이 보이고 발표 중일 때만
const typeOf = (t: MentiType) => MENTI_TYPES.find((x) => x.key === t)!;

const blankQ = (type: MentiType): MentiQ => ({
  id: newId(),
  type,
  text: "",
  ...(type === "words" ? { max: 1 } : { options: ["", ""] }),
  ...(type === "choice" ? { multi: false } : {}),
});

/** 발표할 수 있는 질문인가 — 안 되면 이유 */
function qProblem(q: MentiQ): string | null {
  if (!q.text.trim()) return "질문 글을 써 주세요";
  if (q.type !== "words" && (q.options ?? []).filter((o) => o.trim()).length < 2) return "보기를 2개 이상 써 주세요";
  return null;
}
const tidy = (q: MentiQ): MentiQ =>
  q.type === "words" ? { ...q, text: q.text.trim() } : { ...q, text: q.text.trim(), options: (q.options ?? []).map((o) => o.trim()).filter(Boolean) };

export default function MentiTeacherPage() {
  const { data, isLoading } = useMentiDecks(true);
  const { data: live } = useMentiLive(false);
  const { saveDeck, removeDeck } = useMentiDeckActions();
  const setLive = useSetLive();
  const { toast, confirm } = useFeedback();
  const decks = useMemo(
    () => Object.values(data?.decks ?? {}).sort((a, b) => b.updatedAt - a.updatedAt),
    [data?.decks]
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const cur = decks.find((d) => d.id === openId) ?? decks[0] ?? null;

  /** 묶음의 idx번째 질문을 띄운다 (fresh = 새 회차) */
  const present = async (deck: MentiDeck, idx: number, fresh = false) => {
    const q0 = deck.qs[idx];
    if (!q0) return;
    const why = qProblem(q0);
    if (why) {
      toast(`${idx + 1}번 질문: ${why}`, "warn");
      return;
    }
    let q = tidy(q0);
    if (!q.run || fresh) q = { ...q, run: newId() };
    const next = { ...deck, qs: deck.qs.map((x, i) => (i === idx ? q : x)) };
    try {
      if (next.qs[idx].run !== q0.run || JSON.stringify(q) !== JSON.stringify(q0)) await saveDeck(next);
      await setLive({ run: q.run!, q, deckId: deck.id, idx, open: true });
    } catch {
      toast("띄우지 못했어요. 잠시 뒤 다시 눌러 주세요.", "error");
    }
  };

  if (live?.run && live.q && live.deckId) {
    const deck = data?.decks[live.deckId];
    return <Presenter deck={deck ?? null} present={present} />;
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="space-y-2">
        <button
          onClick={async () => {
            const d: MentiDeck = {
              id: newId(),
              title: `질문 ${todayKST().slice(5).replace("-", ".")}`,
              qs: [blankQ("words")],
              createdAt: Date.now(),
              updatedAt: Date.now(),
            };
            await saveDeck(d).catch(() => toast("만들지 못했어요.", "error"));
            setOpenId(d.id);
          }}
          className="press h-11 w-full rounded-btn bg-brand text-[14px] font-bold text-white"
        >
          + 새 질문 묶음
        </button>
        {isLoading ? (
          <p className="px-1 py-4 text-[13px] text-ink-400">불러오는 중…</p>
        ) : decks.length === 0 ? (
          <p className="rounded-card border border-dashed border-ink-300 p-4 text-[13px] leading-relaxed text-ink-500">
            질문 묶음을 만들어 수업 전에 질문을 미리 써 두고, 수업 중엔 ▶ 발표로 하나씩 넘겨요.
          </p>
        ) : (
          <ul className="space-y-1">
            {decks.map((d) => (
              <li key={d.id}>
                <button
                  onClick={() => setOpenId(d.id)}
                  className={`press w-full rounded-btn px-3 py-2.5 text-left ${
                    cur?.id === d.id ? "bg-white ring-1 ring-ink-200" : "hover:bg-white/60"
                  }`}
                >
                  <span className="block truncate text-[14px] font-bold text-ink-900">{d.title || "제목 없음"}</span>
                  <span className="text-[12px] text-ink-500">
                    질문 {d.qs.length}개 · {new Date(d.updatedAt).getMonth() + 1}월 {new Date(d.updatedAt).getDate()}일
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
      {cur ? (
        <DeckEditor
          key={cur.id}
          deck={cur}
          save={saveDeck}
          present={(i) => present(cur, i)}
          remove={async () => {
            if (!(await confirm({ title: `‘${cur.title}’ 묶음을 지울까요?`, body: "질문과 결과가 모두 사라져요.", confirmLabel: "지우기", danger: true })))
              return;
            await removeDeck(cur.id).catch(() => toast("지우지 못했어요.", "error"));
            setOpenId(null);
          }}
        />
      ) : (
        <div className="hidden rounded-card border border-ink-200 bg-white p-10 text-center text-[14px] text-ink-400 lg:block">
          왼쪽에서 묶음을 고르거나 새로 만들어요
        </div>
      )}
    </div>
  );
}

// ───────────────────────── 묶음 편집 (쓰는 대로 자동 저장) ─────────────────────────
function DeckEditor({
  deck,
  save,
  present,
  remove,
}: {
  deck: MentiDeck;
  save: (d: MentiDeck) => Promise<void>;
  present: (idx: number) => void;
  remove: () => void;
}) {
  const [d, setD] = useState(deck);
  const [state, setState] = useState<"saved" | "dirty" | "error">("saved");
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setState("dirty");
    const t = setTimeout(() => {
      save(d).then(
        () => setState("saved"),
        () => setState("error")
      );
    }, 700);
    return () => clearTimeout(t);
  }, [d, save]);
  const setQ = (i: number, q: MentiQ) => setD((x) => ({ ...x, qs: x.qs.map((y, j) => (j === i ? q : y)) }));
  const move = (i: number, j: number) =>
    setD((x) => {
      if (j < 0 || j >= x.qs.length) return x;
      const qs = [...x.qs];
      [qs[i], qs[j]] = [qs[j], qs[i]];
      return { ...x, qs };
    });

  return (
    <section className="min-w-0 rounded-card border border-ink-200 bg-white p-5">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={d.title}
          onChange={(e) => setD({ ...d, title: e.target.value })}
          aria-label="묶음 제목"
          placeholder="묶음 제목"
          className="min-w-0 flex-1 rounded-btn border border-transparent px-2 py-1 text-[20px] font-extrabold text-ink-900 hover:border-ink-200 focus:border-brand focus:outline-none"
        />
        <span className={`text-[12px] font-bold ${state === "error" ? "text-danger" : "text-ink-400"}`}>
          {state === "saved" ? "저장됨" : state === "dirty" ? "저장 중…" : "저장 실패 — 다시 고쳐 보세요"}
        </span>
        <button
          onClick={() => present(0)}
          disabled={!d.qs.length}
          className="press h-10 rounded-full bg-brand px-5 text-[14px] font-bold text-white disabled:opacity-40"
        >
          ▶ 처음부터 발표
        </button>
        <button onClick={remove} className="press h-10 rounded-full px-3 text-[13px] font-bold text-ink-500 hover:text-danger">
          묶음 지우기
        </button>
      </div>

      <ol className="mt-4 space-y-3">
        {d.qs.map((q, i) => (
          <li key={q.id} className="rounded-card border border-ink-200 bg-ink-50/60 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-extrabold text-ink-900">{i + 1}</span>
              <span className="rounded-full bg-white px-2.5 py-1 text-[12px] font-bold text-ink-600 ring-1 ring-ink-200">
                {typeOf(q.type).emoji} {typeOf(q.type).label}
              </span>
              <span className="flex-1" />
              <button onClick={() => move(i, i - 1)} disabled={i === 0} aria-label="위로" className="press grid h-8 w-8 place-items-center rounded-full text-ink-500 hover:bg-ink-100 disabled:opacity-30">
                ▲
              </button>
              <button onClick={() => move(i, i + 1)} disabled={i === d.qs.length - 1} aria-label="아래로" className="press grid h-8 w-8 place-items-center rounded-full text-ink-500 hover:bg-ink-100 disabled:opacity-30">
                ▼
              </button>
              <button
                onClick={() => setD({ ...d, qs: d.qs.filter((_, j) => j !== i) })}
                className="press h-8 rounded-full px-2.5 text-[12px] font-bold text-ink-500 hover:text-danger"
              >
                빼기
              </button>
              <button
                onClick={() => present(i)}
                className="press h-8 rounded-full bg-white px-3 text-[12.5px] font-bold text-ink-800 ring-1 ring-ink-200 hover:bg-ink-100"
              >
                ▶ 이것 발표
              </button>
            </div>
            <textarea
              value={q.text}
              onChange={(e) => setQ(i, { ...q, text: e.target.value.slice(0, 120) })}
              rows={2}
              placeholder={
                q.type === "words"
                  ? "예) 오늘 수업을 한 낱말로 말하면?"
                  : q.type === "choice"
                    ? "예) 현장 체험학습, 어디로 가고 싶나요?"
                    : "예) 우리 반 규칙에서 가장 중요한 것부터"
              }
              aria-label={`${i + 1}번 질문`}
              className="mt-3 block w-full resize-none rounded-btn border border-ink-300 bg-white px-3 py-2 text-[16px] font-bold leading-6 focus:border-brand focus:outline-none"
            />
            {q.type === "words" ? (
              <div className="mt-3 flex items-center gap-2 text-[13px] font-bold text-ink-600">
                한 사람이 낼 낱말
                {[1, 2, 3].map((n) => (
                  <button
                    key={n}
                    onClick={() => setQ(i, { ...q, max: n })}
                    aria-pressed={(q.max ?? 1) === n}
                    className={`press h-8 w-10 rounded-full ${
                      (q.max ?? 1) === n ? "bg-ink-900 text-white" : "bg-white text-ink-700 ring-1 ring-ink-200"
                    }`}
                  >
                    {n}개
                  </button>
                ))}
              </div>
            ) : (
              <div className="mt-3 space-y-1.5">
                {(q.options ?? []).map((o, k) => (
                  <div key={k} className="flex items-center gap-2">
                    <span className="w-5 text-center text-[13px] font-bold text-ink-400">{k + 1}</span>
                    <input
                      value={o}
                      onChange={(e) =>
                        setQ(i, { ...q, options: (q.options ?? []).map((x, m) => (m === k ? e.target.value.slice(0, 40) : x)) })
                      }
                      placeholder={`보기 ${k + 1}`}
                      aria-label={`보기 ${k + 1}`}
                      className="h-10 min-w-0 flex-1 rounded-btn border border-ink-300 bg-white px-3 text-[14px] focus:border-brand focus:outline-none"
                    />
                    <button
                      onClick={() => setQ(i, { ...q, options: (q.options ?? []).filter((_, m) => m !== k) })}
                      disabled={(q.options ?? []).length <= 2}
                      aria-label={`보기 ${k + 1} 빼기`}
                      className="press grid h-8 w-8 place-items-center rounded-full text-ink-400 hover:text-danger disabled:opacity-30"
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-3 pl-7 pt-1">
                  {(q.options ?? []).length < OPTION_MAX && (
                    <button
                      onClick={() => setQ(i, { ...q, options: [...(q.options ?? []), ""] })}
                      className="press text-[13px] font-bold text-ink-600 hover:text-ink-900"
                    >
                      + 보기 더하기
                    </button>
                  )}
                  {q.type === "choice" && (
                    <label className="flex items-center gap-1.5 text-[13px] font-bold text-ink-600">
                      <input type="checkbox" checked={!!q.multi} onChange={(e) => setQ(i, { ...q, multi: e.target.checked })} />
                      여러 개 고르기
                    </label>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ol>

      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {MENTI_TYPES.map((t) => (
          <button
            key={t.key}
            onClick={() => setD({ ...d, qs: [...d.qs, blankQ(t.key)] })}
            className="press rounded-card border border-dashed border-ink-300 p-3 text-left hover:bg-ink-50"
          >
            <span className="text-[14px] font-bold text-ink-900">
              + {t.emoji} {t.label}
            </span>
            <span className="mt-0.5 block text-[12px] text-ink-500">{t.desc}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

// ───────────────────────── 발표 (큰 화면) ─────────────────────────
function Presenter({
  deck,
  present,
}: {
  deck: MentiDeck | null;
  present: (deck: MentiDeck, idx: number, fresh?: boolean) => Promise<void>;
}) {
  const { data: live } = useMentiLive(false);
  const { data: decksDoc } = useMentiDecks(true);
  const setLive = useSetLive();
  const { setHidden } = useMentiDeckActions();
  const { toast, confirm } = useFeedback();
  const { on: focus, toggle } = useFocusMode();
  const [hideResults, setHideResults] = useState(false);
  const [pop0, setPop0] = useState<{ s: WordStat; x: number; y: number; run: string } | null>(null);
  const run = live?.run ?? null;
  const q = live?.q;
  const visible = useVisible();
  const now = useNow(15_000); // '새 답 없음·30분 지남' 판정을 다시 그리기 위한 시계 (읽기 아님)
  // 🛑 읽기 예산 (2026-12 실사례: 무료 한도 초과) — 답 받는 중이고, 탭이 보이고, 30분 안이고, 새 답이 2분 안에 있었을 때만
  const active = isLiveActive(live, now);
  const { data: answers = {}, refetch } = useMentiAnswers(run, visible && active ? POLL_MS : false);
  const idle = active && !!run && now - answersChangedAt(run) >= ANSWER_IDLE_MS;
  const hidden = decksDoc?.hidden[run ?? ""] ?? [];
  const idx = live?.idx ?? 0;
  const total = deck?.qs.length ?? 1;
  const people = Object.keys(answers).length;
  const roster = students.length;
  const pop = pop0 && pop0.run === run ? pop0 : null; // 다른 질문으로 넘어가면 저절로 닫힘
  const setPop = (p: { s: WordStat; x: number; y: number } | null) => setPop0(p && run ? { ...p, run } : null);
  if (!live || !q || !run) return null;

  const hiddenStats = q.type === "words" ? wordStats(answers).filter((w) => hidden.includes(w.key)) : [];
  const go = (i: number) => deck && i >= 0 && i < deck.qs.length && void present(deck, i).then(() => setHideResults(false));
  const btn = "press inline-flex h-9 items-center gap-1 rounded-full px-3.5 text-[13px] font-bold";

  return (
    <div
      className={
        focus
          ? "fixed inset-0 z-[80] flex flex-col bg-white p-6"
          : "flex min-h-[calc(100dvh-220px)] flex-col rounded-card border border-ink-200 bg-white p-5"
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-bold text-ink-500">
          {deck?.title ?? "질문"} · {idx + 1} / {total}
        </span>
        <span className="flex-1" />
        <button onClick={() => go(idx - 1)} disabled={idx === 0} className={`${btn} bg-ink-100 text-ink-800 disabled:opacity-30`}>
          ◀ 이전
        </button>
        <button onClick={() => go(idx + 1)} disabled={!deck || idx >= total - 1} className={`${btn} bg-ink-900 text-white disabled:opacity-30`}>
          다음 ▶
        </button>
        <button
          onClick={() => void setLive({ ...live, open: !live.open }).catch(() => toast("바꾸지 못했어요.", "error"))}
          className={`${btn} ${live.open ? "bg-success-weak text-success" : "bg-ink-100 text-ink-600"}`}
        >
          {live.open ? "● 답 받는 중" : "○ 닫힘 — 다시 열기"}
        </button>
        <button onClick={() => setHideResults((h) => !h)} className={`${btn} bg-ink-100 text-ink-800`}>
          {hideResults ? "결과 공개" : "결과 가리기"}
        </button>
        <button
          onClick={async () => {
            if (!deck) return;
            if (!(await confirm({ title: "이 질문을 처음부터 다시 할까요?", body: "구름이 비고 새로 답을 받아요. 지난 답은 지워지지 않아요.", confirmLabel: "다시 하기" })))
              return;
            await present(deck, idx, true);
          }}
          className={`${btn} bg-ink-100 text-ink-800`}
        >
          🔄 다시
        </button>
        <button
          onClick={() =>
            downloadResultPng({ q, answers, hidden }, `실시간질문-${todayKST()}-${idx + 1}.png`)
          }
          disabled={!people}
          className={`${btn} bg-ink-100 text-ink-800 disabled:opacity-30`}
        >
          PNG 저장
        </button>
        <FocusButton on={focus} toggle={toggle} />
        <button
          onClick={async () => {
            if (focus) toggle();
            await setLive({ run: null }).catch(() => toast("끝내지 못했어요.", "error"));
          }}
          className={`${btn} text-ink-500 hover:text-danger`}
        >
          ✕ 끝내기
        </button>
      </div>

      <h2 className={`mt-4 text-center font-extrabold leading-tight text-ink-900 [overflow-wrap:anywhere] ${focus ? "text-[min(5vw,56px)]" : "text-[clamp(22px,3vw,38px)]"}`}>
        {q.text}
      </h2>
      <p className="mt-2 text-center text-[14px] font-bold text-ink-500">
        <span className="text-ink-900">{people}</span> / {roster}명 답함 · 학생: 생활 › 실시간 질문 → ‘새 질문 받기’
      </p>
      {live.open && (!active || idle) && (
        <p className="mx-auto mt-2 flex flex-wrap items-center justify-center gap-2 rounded-full bg-warn-weak px-4 py-1.5 text-[12.5px] font-bold text-warn">
          {!active
            ? "띄운 지 30분이 지나 학생 화면에서 내려갔어요 (읽기 절약)"
            : "2분 동안 새 답이 없어 자동 새로고침을 멈췄어요 (읽기 절약)"}
          <button
            onClick={() => {
              if (!active) void setLive({ ...live });
              touchAnswers(run);
              void refetch();
            }}
            className="press rounded-full bg-white px-3 py-0.5 text-warn ring-1 ring-warn/30"
          >
            {!active ? "다시 띄우기" : "↻ 다시 새로고침"}
          </button>
        </p>
      )}

      <div className="relative mt-3 min-h-[320px] flex-1">
        <MentiBoard
          q={q}
          answers={answers}
          hidden={hidden}
          hideResults={hideResults}
          emptyHint="학생: 생활 › 실시간 질문에서 ‘새 질문 받기’ (또는 오늘 화면 새로고침)"
          onWordClick={(s, at) => setPop({ s, ...at })}
          className="absolute inset-0"
        />
        {pop && (
          <div
            className="absolute z-10 w-64 rounded-card border border-ink-200 bg-white p-3 shadow-pop"
            style={{ left: Math.max(0, pop.x - 128), top: pop.y + 12 }}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[15px] font-extrabold text-ink-900 [overflow-wrap:anywhere]">‘{pop.s.text}’ · {pop.s.n}명</p>
              <button onClick={() => setPop(null)} aria-label="닫기" className="press text-ink-400">
                ✕
              </button>
            </div>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-600">
              {pop.s.who.map((id) => studentById.get(id)?.name ?? `${id}번`).join(", ")}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-400">이름은 선생님 화면에만 — 큰 화면에 띄울 땐 조심</p>
            <button
              onClick={() => {
                void setHidden(run, [...hidden, pop.s.key]).catch(() => toast("가리지 못했어요.", "error"));
                setPop(null);
              }}
              className="press mt-2 h-9 w-full rounded-btn bg-danger-weak text-[13px] font-bold text-danger"
            >
              이 낱말 가리기
            </button>
          </div>
        )}
      </div>

      {hiddenStats.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-ink-500">
          가린 낱말:
          {hiddenStats.map((w) => (
            <button
              key={w.key}
              onClick={() => void setHidden(run, hidden.filter((k) => k !== w.key))}
              className="press rounded-full bg-ink-100 px-2.5 py-1 font-bold text-ink-600 hover:bg-ink-200"
              title="되살리기"
            >
              {w.text} ↺
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** n ms마다 바뀌는 '지금' — 판정만 다시 그린다 (DB 읽기 없음) */
function useNow(ms: number) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return t;
}

/** 탭이 보일 때만 결과를 다시 읽는다 (읽기 예산) */
function useVisible() {
  const [v, setV] = useState(true);
  useEffect(() => {
    const on = () => setV(document.visibilityState === "visible");
    on();
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  return v;
}
