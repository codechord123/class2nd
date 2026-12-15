"use client";
// ⭐ 선생님 정성 평가 — 5덕목 × 25명, 덕목 하나씩 반 전체를 훑는다 (학생별로 매기면 한 인상이 모든 덕목을 끌어올림 = 후광 효과).
// 주관을 묶는 장치 (사용자 2026-12 "주관적 판단에 대한 개입은 어떻게"):
//   · 기본 ⭐2 — ⭐3·⭐1은 관찰한 장면 한 줄(근거)을 쓸 때만 인정(근거 없으면 표시)
//   · 덕목마다 ⭐3 개수 상한(반의 1/3 기본) — 부풀리기·몰아주기 방지
//   · 옆에 '참고 자료'(완주율·부서장 O·연체·숨은 기여·칭찬)를 띄워 기억이 아니라 기록으로
//   · 결과 표는 평가하는 동안 가린다(점수에 끌려가지 않게) — 상위 컴포넌트가 처리
import { useState } from "react";
import { students } from "@/lib/roster";
import {
  DEFAULT_RUBRIC,
  VIRTUES,
  useSaveModelEval,
  type ModelEval,
  type Virtue,
  draftReason,
} from "@/lib/query/modelEval";
import { useFeedback } from "@/components/ui/Feedback";

export interface EvalRef {
  done?: number; // 할 일 완주율 0~1
  peer?: number; // 부서장 평가 O 비율 0~1
  late: number; // 연체한 날
  hidden: number; // 숨은 기여 추천 받은 수
  recv: number; // 칭찬 받은 수
}

const STAR_LABEL = ["", "⭐1 개선 필요", "⭐2 보통", "⭐3 뚜렷"];

export default function ModelEvalBoard({
  data,
  refs,
  capPct,
  onCapPct,
}: {
  data: ModelEval | undefined;
  refs: Map<number, EvalRef> | null;
  capPct: number;
  onCapPct: (n: number) => void;
}) {
  const [v, setV] = useState<Virtue>("정직");
  const [editRubric, setEditRubric] = useState(false);
  const { setStar, setWhy, setWhyMany, setRubric, setExclude } = useSaveModelEval();
  const [withTwo, setWithTwo] = useState(false);
  /** 빈 근거 칸을 매긴 ⭐에 맞는 한 줄 기록평 초안으로 (이미 쓴 근거는 그대로) */
  const fillDrafts = (scope: "one" | "all") => {
    const items: { v: Virtue; sid: number; text: string }[] = [];
    for (const vv of scope === "all" ? VIRTUES : [v]) {
      for (const s of active) {
        const st = data?.r[vv]?.[String(s.id)] ?? 2;
        if (st === 2 && !withTwo) continue;
        if ((data?.why[vv]?.[String(s.id)] ?? "").trim()) continue;
        items.push({ v: vv, sid: s.id, text: draftReason(vv, st, s.id, refs?.get(s.id)) });
      }
    }
    if (!items.length) {
      toast("채울 빈 근거가 없어요.", "warn");
      return;
    }
    void setWhyMany(items).then(
      () => toast(`근거 ${items.length}칸을 채웠어요 — 초안이니 장면에 맞게 고쳐 주세요.`, "success"),
      () => toast("저장하지 못했어요.", "error")
    );
  };
  const ex = data?.ex ?? {};
  const { toast } = useFeedback();
  const active = students.filter((s) => !s.inactive);
  const noCap = capPct >= 100;
  const cap = noCap ? active.length : Math.max(1, Math.round((active.length * capPct) / 100));
  const rubric = data?.rubric?.[v] ?? DEFAULT_RUBRIC[v];
  const stars = data?.r[v] ?? {};
  const why = data?.why[v] ?? {};
  const threes = active.filter((s) => stars[String(s.id)] === 3).length;
  const done = (vv: Virtue) => active.filter((s) => (data?.r[vv]?.[String(s.id)] ?? 2) !== 2).length;
  const missingWhy = (vv: Virtue) =>
    active.filter((s) => {
      const st = data?.r[vv]?.[String(s.id)] ?? 2;
      return st !== 2 && !(data?.why[vv]?.[String(s.id)] ?? "").trim();
    }).length;

  const pick = (sid: number, star: number) => {
    const cur = stars[String(sid)] ?? 2;
    if (star === cur) return;
    if (star === 3 && !noCap && threes >= cap) {
      toast(`‘${v}’ ⭐3은 ${cap}명까지예요 (반의 ${capPct}%). 다른 학생의 ⭐3을 먼저 줄여 주세요.`, "warn");
      return;
    }
    void setStar(v, sid, star).catch(() => toast("저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.", "error"));
  };

  const pct = (x?: number) => (x == null ? "-" : `${Math.round(x * 100)}%`);

  return (
    <div className="rounded-card border border-ink-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[15px] font-bold text-ink-900">⭐ 선생님 정성 평가 (5덕목)</p>
        <label className="flex items-center gap-1.5 text-[12px] font-bold text-ink-600">
          ⭐3 상한
          <select
            value={capPct}
            onChange={(e) => onCapPct(Number(e.target.value))}
            className="rounded-btn border border-ink-300 px-1.5 py-1"
            aria-label="⭐3 상한"
          >
            <option value={100}>제한 없음</option>
            {[20, 25, 33, 40, 50].map((n) => (
              <option key={n} value={n}>
                반의 {n}% ({Math.max(1, Math.round((active.length * n) / 100))}명)
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-1 text-[12px] leading-relaxed text-ink-500">
        기본은 ⭐2예요. ⭐3·⭐1을 줄 때만 떠오르는 장면 하나를 근거로 적어요. <b>덕목 하나씩 반 전체를 훑으며</b> 매기면 15~20분이면
        끝나요. 저장은 선생님만 볼 수 있는 곳에 자동으로 돼요.
      </p>

      {/* 덕목 탭 — 진행 상황(⭐2가 아닌 학생 수 · 근거 빠짐) */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {VIRTUES.map((vv) => (
          <button
            key={vv}
            onClick={() => setV(vv)}
            aria-pressed={v === vv}
            className={`press rounded-full px-3.5 py-1.5 text-[13px] font-bold ${
              v === vv ? "bg-ink-900 text-white" : "bg-white text-ink-700 ring-1 ring-ink-200"
            }`}
          >
            {vv}
            <span className={`ml-1 text-[11px] ${v === vv ? "text-white/70" : "text-ink-400"}`}>{done(vv)}</span>
            {missingWhy(vv) > 0 && <span className="ml-1 text-[11px] text-warn">근거 {missingWhy(vv)}</span>}
          </button>
        ))}
      </div>

      {/* 관찰 기준표 */}
      <div className="mt-3 rounded-card bg-ink-50 p-3">
        <div className="flex items-center justify-between">
          <p className="text-[12.5px] font-bold text-ink-800">‘{v}’ 관찰 기준</p>
          <button onClick={() => setEditRubric((x) => !x)} className="text-[12px] font-bold text-ink-500 hover:text-ink-900">
            {editRubric ? "닫기" : "기준 고치기"}
          </button>
        </div>
        <ul className="mt-1.5 grid gap-1 text-[12.5px] sm:grid-cols-3">
          {[3, 2, 1].map((st) => (
            <li key={st} className="rounded-btn bg-white px-2.5 py-1.5 ring-1 ring-ink-200">
              <b className="block text-[11.5px] text-ink-500">{STAR_LABEL[st]}</b>
              {editRubric ? (
                <textarea
                  defaultValue={rubric[st - 1]}
                  rows={2}
                  onBlur={(e) => {
                    const next = [...rubric] as [string, string, string];
                    next[st - 1] = e.target.value.trim() || DEFAULT_RUBRIC[v][st - 1];
                    if (next[st - 1] !== rubric[st - 1]) void setRubric(v, next);
                  }}
                  className="mt-0.5 w-full resize-none rounded border border-ink-300 px-1.5 py-1 text-[12.5px]"
                  aria-label={`${v} ${STAR_LABEL[st]} 기준`}
                />
              ) : (
                <span className="text-ink-800">{rubric[st - 1]}</span>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-1.5 text-[11.5px] font-bold text-ink-500">
          ⭐3 {threes}{noCap ? "명" : `/${cap}명`}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button onClick={() => fillDrafts("one")} className="press h-8 rounded-full bg-ink-900 px-3 text-[12px] font-bold text-white">
            ✍️ ‘{v}’ 빈 근거 채우기
          </button>
          <button onClick={() => fillDrafts("all")} className="press h-8 rounded-full bg-white px-3 text-[12px] font-bold text-ink-800 ring-1 ring-ink-200">
            5덕목 모두
          </button>
          <label className="flex items-center gap-1 text-[11.5px] font-bold text-ink-600">
            <input type="checkbox" checked={withTwo} onChange={(e) => setWithTwo(e.target.checked)} />
            ⭐2도 채우기
          </label>
          <span className="text-[11px] text-ink-400">매긴 ⭐에 맞는 한 줄 초안 — 이미 쓴 근거는 그대로 둬요</span>
        </div>
      </div>

      {/* 학생 25명 */}
      <ul className="mt-3 divide-y divide-ink-100">
        {active.map((s) => {
          const st = stars[String(s.id)] ?? 2;
          const r = refs?.get(s.id);
          const need = st !== 2 && !(why[String(s.id)] ?? "").trim();
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
              <span className={`w-24 shrink-0 text-[13.5px] font-bold ${String(s.id) in ex ? "text-ink-400 line-through" : "text-ink-900"}`}>
                {s.id}. {s.name}
              </span>
              <span className="flex gap-1" role="radiogroup" aria-label={`${s.name} ${v}`}>
                {[1, 2, 3].map((n) => (
                  <button
                    key={n}
                    role="radio"
                    aria-checked={st === n}
                    onClick={() => pick(s.id, n)}
                    className={`press h-9 w-11 rounded-full text-[13px] font-bold ${
                      st === n
                        ? n === 3
                          ? "bg-success text-white"
                          : n === 1
                            ? "bg-danger text-white"
                            : "bg-ink-900 text-white"
                        : "bg-white text-ink-500 ring-1 ring-ink-200"
                    }`}
                  >
                    ⭐{n}
                  </button>
                ))}
              </span>
              <input
                key={`${v}-${s.id}-${why[String(s.id)] ?? ""}`}
                defaultValue={why[String(s.id)] ?? ""}
                onBlur={(e) => {
                  const t = e.target.value.trim();
                  if (t !== (why[String(s.id)] ?? "")) void setWhy(v, s.id, t).catch(() => toast("근거를 저장하지 못했어요.", "error"));
                }}
                placeholder={st === 2 ? "근거 (선택)" : "근거 — 떠오르는 장면 한 줄 (필수)"}
                aria-label={`${s.name} ${v} 근거`}
                className={`h-9 min-w-[12rem] flex-1 rounded-btn border px-2.5 text-[13px] focus:border-brand focus:outline-none ${
                  need ? "border-warn bg-warn-weak" : "border-ink-300"
                }`}
              />
              <button
                onClick={() => {
                  if (String(s.id) in ex) {
                    void setExclude(s.id, null).catch(() => toast("저장하지 못했어요.", "error"));
                    return;
                  }
                  const reason = window.prompt(
                    `${s.name} 학생을 후보에서 제외할까요?\n사유(선생님만 봐요): 문제 행동 — 예) 11월 친구 괴롭힘, 지도 후에도 반복`
                  );
                  if (reason && reason.trim()) void setExclude(s.id, reason.trim()).catch(() => toast("저장하지 못했어요.", "error"));
                }}
                title={String(s.id) in ex ? `제외 사유: ${ex[String(s.id)]} (누르면 해제)` : "선생님 판단으로 후보에서 제외"}
                className={`press h-8 rounded-full px-2.5 text-[11.5px] font-bold ${
                  String(s.id) in ex ? "bg-danger-weak text-danger" : "text-ink-400 ring-1 ring-ink-200 hover:text-danger"
                }`}
              >
                {String(s.id) in ex ? "제외됨 ✕" : "제외"}
              </button>
              {r && (
                <span className="flex flex-wrap gap-1 text-[11px] font-bold text-ink-500">
                  <span className="rounded-full bg-ink-100 px-2 py-0.5" title="할 일 완주한 날 ÷ 출석한 학사일">
                    📌 완주 {pct(r.done)}
                  </span>
                  <span className="rounded-full bg-ink-100 px-2 py-0.5" title="부서장 평가 O 비율">
                    📋 O {pct(r.peer)}
                  </span>
                  {r.late > 0 && <span className="rounded-full bg-danger-weak px-2 py-0.5 text-danger">📚 연체 {r.late}일</span>}
                  {r.hidden > 0 && <span className="rounded-full bg-success-weak px-2 py-0.5 text-success">🙋 숨은 기여 {r.hidden}</span>}
                  <span className="rounded-full bg-ink-100 px-2 py-0.5">💌 칭찬 {r.recv}</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
