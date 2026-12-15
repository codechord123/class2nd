"use client";
// ⭐ 모범어린이 — 선생님 정성 평가 (사용자 2026-12: "점수·투표로는 갈등 없이 자기 일 열심히 한 친구가 드러나지 않아",
//    "5덕목 관찰 기준표 만들어서 넣어줘").
// 저장 = teacherLogs/_modelEval 문서 하나 — teacherLogs는 규칙상 선생님만 읽고 쓴다(학생은 절대 못 읽음),
//   일지 목록은 orderBy("at")라 'at' 없는 이 문서는 일지에 섞이지 않고, 매일 자동 백업에는 함께 들어간다.
// 읽기: 열 때 1건 · 쓰기: ⭐를 바꿀 때 1건, 근거는 칸을 벗어날 때 1건.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { useCallback } from "react";
import { db } from "@/lib/firebase";

export const VIRTUES = ["정직", "협력", "성실", "존중", "책임"] as const;
export type Virtue = (typeof VIRTUES)[number];

/** 관찰 기준표 — [⭐1, ⭐2, ⭐3] (선생님이 고칠 수 있음) */
export const DEFAULT_RUBRIC: Record<Virtue, [string, string, string]> = {
  정직: ["변명·남 탓이 반복됨", "물으면 솔직하게 말함", "잘못을 먼저 인정하고 고침, 점수·평가를 속이지 않음"],
  협력: ["모둠 활동에서 자주 빠지거나 다툼", "맡은 몫은 함께 함", "모둠에서 남는 일을 먼저 맡고, 어려운 친구를 도움"],
  성실: ["자주 미루거나 빠뜨림", "대체로 제때 함", "할 일·과제를 매일 빠짐없이, 시키지 않아도 함"],
  존중: ["친구를 놀리거나 무시하는 말이 반복됨", "큰 문제 없이 지냄", "말과 행동이 늘 바르고, 다른 의견을 끝까지 들음"],
  책임: ["맡은 일을 자주 잊거나 남에게 넘김", "맡은 일은 함", "맡은 역할(부서·당번)을 끝까지 하고 결과를 챙김"],
};

export interface ModelEval {
  r: Partial<Record<Virtue, Record<string, number>>>; // 덕목 → 번호 → 1~3 (없으면 ⭐2)
  why: Partial<Record<Virtue, Record<string, string>>>; // 근거 한 줄
  rubric?: Partial<Record<Virtue, [string, string, string]>>;
  /** 선생님 판단으로 제외 — 번호 → 사유(빈 문자열이면 제외 해제). 문제 행동(괴롭힘·반복된 지도 등)만, 상담·피해 여부는 기준 아님 */
  ex?: Record<string, string>;
}

const KEY = ["modelEval"];
const ref = () => doc(db(), "teacherLogs", "_modelEval");

export function useModelEval(enabled: boolean) {
  return useQuery({
    queryKey: KEY,
    enabled,
    queryFn: async (): Promise<ModelEval> => {
      const s = await getDoc(ref());
      const d = (s.exists() ? s.data() : {}) as Partial<ModelEval>;
      return { r: d.r ?? {}, why: d.why ?? {}, rubric: d.rubric, ex: d.ex ?? {} };
    },
    staleTime: Infinity, // 선생님 한 명이 쓰는 문서 — 캐시로 갱신
  });
}

export function useSaveModelEval() {
  const qc = useQueryClient();
  const patch = useCallback(
    (fn: (d: ModelEval) => ModelEval) => qc.setQueryData<ModelEval>(KEY, (d) => fn(d ?? { r: {}, why: {} })),
    [qc]
  );
  const setStar = useCallback(
    async (v: Virtue, sid: number, star: number) => {
      patch((d) => ({ ...d, r: { ...d.r, [v]: { ...(d.r[v] ?? {}), [sid]: star } } }));
      await setDoc(ref(), { r: { [v]: { [String(sid)]: star } }, updatedAt: Date.now() }, { merge: true });
    },
    [patch]
  );
  const setWhy = useCallback(
    async (v: Virtue, sid: number, text: string) => {
      patch((d) => ({ ...d, why: { ...d.why, [v]: { ...(d.why[v] ?? {}), [sid]: text } } }));
      await setDoc(ref(), { why: { [v]: { [String(sid)]: text } }, updatedAt: Date.now() }, { merge: true });
    },
    [patch]
  );
  /** 근거 여러 개를 한 번에 (쓰기 1건) — 빈 근거 채우기 */
  const setWhyMany = useCallback(
    async (items: { v: Virtue; sid: number; text: string }[]) => {
      if (!items.length) return;
      const body: Record<string, Record<string, string>> = {};
      for (const it of items) (body[it.v] ??= {})[String(it.sid)] = it.text;
      patch((d) => {
        const why = { ...d.why };
        for (const [v, m] of Object.entries(body)) why[v as Virtue] = { ...(why[v as Virtue] ?? {}), ...m };
        return { ...d, why };
      });
      await setDoc(ref(), { why: body, updatedAt: Date.now() }, { merge: true });
    },
    [patch]
  );
  const setRubric = useCallback(
    async (v: Virtue, lines: [string, string, string]) => {
      patch((d) => ({ ...d, rubric: { ...(d.rubric ?? {}), [v]: lines } }));
      await setDoc(ref(), { rubric: { [v]: lines }, updatedAt: Date.now() }, { merge: true });
    },
    [patch]
  );
  /** 제외 켜기(사유) / 끄기(null) */
  const setExclude = useCallback(
    async (sid: number, reason: string | null) => {
      const ex = { [String(sid)]: reason ?? "" };
      patch((d) => {
        const next = { ...(d.ex ?? {}) };
        if (reason == null) delete next[String(sid)];
        else next[String(sid)] = reason;
        return { ...d, ex: next };
      });
      if (reason == null) {
        const { deleteField } = await import("firebase/firestore");
        await setDoc(ref(), { ex: { [String(sid)]: deleteField() }, updatedAt: Date.now() }, { merge: true });
      } else await setDoc(ref(), { ex, updatedAt: Date.now() }, { merge: true });
    },
    [patch]
  );
  return { setStar, setWhy, setWhyMany, setRubric, setExclude };
}

/** 한 줄 기록평 초안 — 매긴 ⭐와 덕목에 맞는 생활기록 말투(~함) + 앱 기록 근거(있을 때). 선생님이 고쳐 쓰는 출발점. */
export interface EvalEvidence {
  done?: number; // 할 일 완주율 0~1
  peer?: number; // 부서장 평가 O 비율 0~1
  recv: number; // 칭찬 받은 수
  late: number; // 연체한 날
  hidden: number; // 숨은 기여 추천
}
const PHRASE: Record<Virtue, { 3: string[]; 2: string[]; 1: string[] }> = {
  정직: {
    3: ["잘못을 먼저 인정하고 스스로 바로잡으며, 평가와 점수를 정직하게 대함", "자신의 실수를 숨기지 않고 솔직하게 말한 뒤 고치려고 노력함"],
    2: ["물어보면 자신의 생각과 행동을 솔직하게 말함"],
    1: ["잘못을 인정하기보다 변명하거나 남 탓을 하는 모습이 반복되어 정직한 태도에 대한 지도가 필요함"],
  },
  협력: {
    3: ["모둠에서 남는 일을 먼저 맡고 어려워하는 친구를 기꺼이 도움", "모둠 활동에서 친구들의 의견을 모으고 함께 해내도록 이끎"],
    2: ["모둠 활동에서 맡은 몫을 친구들과 함께 해냄"],
    1: ["모둠 활동에 자주 빠지거나 친구와 부딪히는 일이 있어 함께하는 자세에 대한 지도가 필요함"],
  },
  성실: {
    3: ["할 일과 과제를 매일 빠짐없이, 시키지 않아도 스스로 해냄", "맡은 공부와 할 일을 꾸준히 챙기는 성실한 태도가 돋보임"],
    2: ["할 일과 과제를 대체로 제때 해냄"],
    1: ["할 일과 과제를 자주 미루거나 빠뜨려 꾸준히 챙기는 습관에 대한 지도가 필요함"],
  },
  존중: {
    3: ["바른 말과 행동으로 친구를 대하고 다른 사람의 의견을 끝까지 들어 줌", "친구의 마음을 헤아려 배려하는 말과 행동을 꾸준히 보임"],
    2: ["친구들과 큰 갈등 없이 바르게 지냄"],
    1: ["친구를 놀리거나 무시하는 말이 반복되어 서로 존중하는 태도에 대한 지도가 필요함"],
  },
  책임: {
    3: ["맡은 역할(부서·당번)을 끝까지 해내고 결과까지 꼼꼼히 챙김", "맡은 일을 미루지 않고 책임감 있게 끝마침"],
    2: ["맡은 일을 해냄"],
    1: ["맡은 일을 자주 잊거나 다른 친구에게 넘겨 책임감에 대한 지도가 필요함"],
  },
};
const pctTxt = (x?: number) => (x == null ? "" : `${Math.round(x * 100)}%`);
function evidenceOf(v: Virtue, star: number, e?: EvalEvidence): string {
  if (!e) return "";
  if (v === "성실" && e.done != null && (star === 3 ? e.done >= 0.7 : e.done < 0.6)) return `(할 일 완주 ${pctTxt(e.done)})`;
  if (v === "책임" && e.peer != null && (star === 3 ? e.peer >= 0.8 : e.peer < 0.6)) return `(부서장 평가 O ${pctTxt(e.peer)})`;
  if (v === "책임" && star === 1 && e.late > 0) return `(학급문고 연체 ${e.late}일)`;
  if ((v === "존중" || v === "협력") && star === 3 && e.recv >= 5) return `(친구에게 받은 칭찬 ${e.recv}개)`;
  if (v === "협력" && star === 3 && e.hidden > 0) return `(숨은 기여 추천 ${e.hidden}회)`;
  return "";
}
export function draftReason(v: Virtue, star: number, sid: number, e?: EvalEvidence): string {
  const list = PHRASE[v][(star as 1 | 2 | 3) ?? 2] ?? PHRASE[v][2];
  const base = list[sid % list.length]; // 같은 덕목에서도 학생마다 문장이 조금씩 다르게
  const ev = evidenceOf(v, star, e);
  return ev ? `${base} ${ev}` : base;
}

/** 학생의 정성 평가 평균 (매기지 않은 덕목은 ⭐2) */
export const evalAvg = (e: ModelEval | undefined, sid: number) =>
  VIRTUES.reduce((a, v) => a + (e?.r[v]?.[String(sid)] ?? 2), 0) / VIRTUES.length;
