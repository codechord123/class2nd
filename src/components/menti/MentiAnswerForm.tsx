"use client";
// 💬 실시간 질문 — 학생이 답하는 칸 (생활 › 실시간 질문, 오늘 화면 카드 둘 다 이것 하나).
// 결과는 큰 화면에서만 본다(사용자 확정) — 학생 기기는 친구 답을 읽지 않는다.
// 열려 있는 동안 몇 번이든 고칠 수 있다(마지막 답이 남음). 보내기 직전에 서버의 '지금 질문'을 다시 확인한다.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  cleanWord,
  fetchFreshLive,
  myMentiAnswer,
  submitMentiAnswer,
  WORD_MAX_LEN,
  type MentiLive,
  type MentiValue,
} from "@/lib/query/menti";
import { guardText } from "@/lib/textGuard";
import { withReauth } from "@/components/ReauthDialog";
import { useFeedback } from "@/components/ui/Feedback";

export default function MentiAnswerForm({ live, sid }: { live: MentiLive; sid: number }) {
  // 질문(run)이 바뀌면 칸을 새로 — key로 다시 그린다
  return <Inner key={live.run} live={live} sid={sid} />;
}

function Inner({ live, sid }: { live: MentiLive; sid: number }) {
  const q = live.q!;
  const run = live.run!;
  const qc = useQueryClient();
  const { toast } = useFeedback();
  const prev = myMentiAnswer(run, sid);
  const opts = q.options ?? [];
  const max = Math.min(3, Math.max(1, q.max ?? 1));
  const [words, setWords] = useState<string[]>(() =>
    Array.from({ length: max }, (_, i) => (typeof prev?.[i] === "string" ? (prev[i] as string) : ""))
  );
  const [picked, setPicked] = useState<number[]>(() =>
    q.type === "choice" && prev ? (prev.filter((x) => typeof x === "number") as number[]) : []
  );
  const [order, setOrder] = useState<number[]>(() =>
    q.type === "rank" && prev && prev.length === opts.length ? (prev as number[]) : opts.map((_, i) => i)
  );
  const [sent, setSent] = useState<MentiValue | null>(prev);
  const [editing, setEditing] = useState(!prev);
  const [busy, setBusy] = useState(false);

  const value = (): MentiValue | null => {
    if (q.type === "words") {
      const ws = words.map(cleanWord).filter(Boolean);
      return ws.length ? ws : null;
    }
    if (q.type === "choice") return picked.length ? picked : null;
    return order;
  };

  const send = async () => {
    const v = value();
    if (!v || busy) return;
    try {
      if (q.type === "words") for (const w of v) guardText(String(w), "답");
    } catch (e) {
      toast((e as Error).message, "warn");
      return;
    }
    setBusy(true);
    try {
      const fresh = await fetchFreshLive();
      qc.setQueryData(["mentiLive"], fresh);
      if (fresh.run !== run) {
        toast("선생님이 다음 질문으로 넘어갔어요 — 새 질문에 답해 주세요", "warn");
        return;
      }
      if (!fresh.open) {
        toast("이 질문은 닫혔어요", "warn");
        return;
      }
      await withReauth(() => submitMentiAnswer(run, sid, v));
      setSent(v);
      setEditing(false);
      toast("보냈어요! 큰 화면을 봐요 👀", "success");
    } catch {
      toast("보내지 못했어요. 잠시 뒤 다시 눌러 주세요.", "error");
    } finally {
      setBusy(false);
    }
  };

  const closed = !live.open;
  const summary = (v: MentiValue) =>
    q.type === "words"
      ? v.join(", ")
      : q.type === "choice"
        ? v.map((i) => opts[Number(i)]).filter(Boolean).join(", ")
        : v.map((i, p) => `${p + 1}. ${opts[Number(i)] ?? ""}`).join("  ");

  return (
    <div>
      <p className="text-[19px] font-extrabold leading-snug text-ink-900 [overflow-wrap:anywhere]">{q.text}</p>
      {sent && !editing ? (
        <div className="mt-4 rounded-card border border-success/30 bg-success-weak p-4">
          <p className="text-[13px] font-bold text-success">✓ 보냈어요 — 결과는 큰 화면에서 함께 봐요</p>
          <p className="mt-1 text-[15px] font-bold text-ink-900 [overflow-wrap:anywhere]">{summary(sent)}</p>
          {!closed && (
            <button
              onClick={() => setEditing(true)}
              className="press mt-3 h-10 rounded-full bg-white px-4 text-[13px] font-bold text-ink-700 ring-1 ring-ink-200"
            >
              고치기
            </button>
          )}
        </div>
      ) : closed ? (
        <p className="mt-4 rounded-card bg-ink-100 p-4 text-[14px] font-bold text-ink-500">
          선생님이 질문을 닫았어요. 다음 질문을 기다려 주세요.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {q.type === "words" && (
            <>
              <p className="text-[12.5px] font-bold text-ink-500">
                {max > 1 ? `낱말이나 짧은 말로 ${max}개까지` : "낱말이나 짧은 말로 하나"} · {WORD_MAX_LEN}자까지
              </p>
              {words.map((w, i) => (
                <input
                  key={i}
                  value={w}
                  maxLength={WORD_MAX_LEN}
                  autoFocus={i === 0}
                  onChange={(e) => setWords((ws) => ws.map((x, j) => (j === i ? e.target.value : x)))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  placeholder={max > 1 ? `${i + 1}번째 답` : "내 답"}
                  aria-label={`${i + 1}번째 답`}
                  className="block h-12 w-full rounded-btn border border-ink-300 bg-white px-4 text-[16px] font-bold focus:border-brand focus:outline-none"
                />
              ))}
            </>
          )}
          {q.type === "choice" && (
            <>
              <p className="text-[12.5px] font-bold text-ink-500">{q.multi ? "여러 개 골라도 돼요" : "하나만 골라요"}</p>
              <div className="grid gap-2">
                {opts.map((o, i) => {
                  const on = picked.includes(i);
                  return (
                    <button
                      key={i}
                      onClick={() =>
                        setPicked((p) => (q.multi ? (on ? p.filter((x) => x !== i) : [...p, i]) : [i]))
                      }
                      aria-pressed={on}
                      className={`press flex min-h-12 items-center gap-3 rounded-btn border px-4 text-left text-[15px] font-bold ${
                        on ? "border-ink-900 bg-ink-900 text-white" : "border-ink-200 bg-white text-ink-800 hover:bg-ink-50"
                      }`}
                    >
                      <span
                        className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] ${
                          on ? "bg-white text-ink-900" : "bg-ink-100 text-ink-500"
                        }`}
                      >
                        {on ? "✓" : i + 1}
                      </span>
                      <span className="[overflow-wrap:anywhere]">{o}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {q.type === "rank" && (
            <>
              <p className="text-[12.5px] font-bold text-ink-500">▲▼로 순서를 바꿔요 — 맨 위가 1등</p>
              <ol className="grid gap-2">
                {order.map((oi, p) => (
                  <li key={oi} className="flex min-h-12 items-center gap-2 rounded-btn border border-ink-200 bg-white px-3">
                    <span className="w-7 shrink-0 text-center text-[15px] font-extrabold text-ink-900">{p + 1}</span>
                    <span className="min-w-0 flex-1 text-[15px] font-bold text-ink-800 [overflow-wrap:anywhere]">{opts[oi]}</span>
                    <button
                      disabled={p === 0}
                      onClick={() => setOrder((o) => swap(o, p, p - 1))}
                      aria-label="위로"
                      className="press grid h-10 w-10 place-items-center rounded-full bg-ink-100 text-ink-700 disabled:opacity-30"
                    >
                      ▲
                    </button>
                    <button
                      disabled={p === order.length - 1}
                      onClick={() => setOrder((o) => swap(o, p, p + 1))}
                      aria-label="아래로"
                      className="press grid h-10 w-10 place-items-center rounded-full bg-ink-100 text-ink-700 disabled:opacity-30"
                    >
                      ▼
                    </button>
                  </li>
                ))}
              </ol>
            </>
          )}
          <div className="flex gap-2">
            <button
              onClick={() => void send()}
              disabled={busy || !value()}
              className="press h-12 flex-1 rounded-btn bg-brand text-[15px] font-bold text-white disabled:opacity-40"
            >
              {busy ? "보내는 중…" : sent ? "고친 답 보내기" : "보내기"}
            </button>
            {sent && (
              <button
                onClick={() => setEditing(false)}
                className="press h-12 rounded-btn bg-ink-100 px-4 text-[14px] font-bold text-ink-700"
              >
                취소
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const swap = (a: number[], i: number, j: number) => {
  const b = [...a];
  [b[i], b[j]] = [b[j], b[i]];
  return b;
};
