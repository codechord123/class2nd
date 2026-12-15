"use client";
// 🏅 모범어린이 선정 (사용자 2026-12: "모범어린이 8명을 학급 점수랑 성적 기준으로 — 학급 점수만으로 하면 독서가 과평가돼서
//    페어플레이 등 항목별로 가중치를 두고 싶다", "독서는 이벤트 점수를 빼고").
// · 학급 점수는 총점이 아니라 항목별로 따로 보고, 각 항목을 '반 안에서의 순위(0~100)'로 바꾼 뒤 가중치로 합친다
//   → 점수 폭이 큰 항목(독서)이 혼자 결과를 좌우하지 못한다.
// · 이벤트 배수가 붙는 항목(독서·칭찬·MVP·페어플레이·미션)은 점수 대신 '횟수'(권수·받은 날 수)로 센다 → 이벤트 영향 0.
// · 성적은 선생님이 올린 엑셀을 이 브라우저에서만 읽는다 — DB에 올리지 않는다(쓰기 0, 성적이 서버에 남지 않음).
// · Firebase: 볼 때 기간 일일 점수 문서(학기 약 80~115개)를 한 번 읽는다(5분 캐시), 가중치는 이 기기에 저장(쓰기 0).
import { useMemo, useState } from "react";
import { useCumulativeScores, useRangeReport } from "@/lib/query/evaluation";
import { useEventBoost } from "@/lib/query/classMeta";
import { eventMultipliers } from "@/lib/eventBoost";
import { useReadingStats } from "@/lib/query/reading";
import { students } from "@/lib/roster";
import { todayKST } from "@/lib/date";
import { SEMESTER_START } from "@/lib/schedule";
import { openPrintWindow } from "@/lib/exportDoc";
import SegmentedControl from "@/components/ui/SegmentedControl";
import ModelEvalBoard, { type EvalRef } from "@/components/teacher/ModelEvalBoard";
import { evalAvg, useModelEval } from "@/lib/query/modelEval";
import { useAttendance } from "@/lib/query/classMeta";
import { useHiddenNominations } from "@/lib/query/board";

type MetricKey =
  | "fair" | "recv" | "peer" | "mvp" | "boss" | "allDone" | "give" | "groupRank"
  | "mission" | "best" | "bonus" | "read" | "cmt" | "late";

const METRICS: { key: MetricKey; label: string; unit: string; desc: string; dir?: -1 }[] = [
  { key: "fair", label: "🤝 페어플레이", unit: "회", desc: "배려왕으로 뽑힌 날 수" },
  { key: "recv", label: "💌 칭찬 받음", unit: "개", desc: "친구에게 받은 칭찬 수" },
  { key: "peer", label: "📋 부서장 평가", unit: "점", desc: "부서장 O/X 평가 점수 합" },
  { key: "mvp", label: "⭐ MVP", unit: "회", desc: "MVP로 뽑힌 횟수" },
  { key: "boss", label: "🙌 오늘의 부서장", unit: "점", desc: "부서장 투표로 뽑힌 점수" },
  { key: "allDone", label: "📌 할 일 완주", unit: "일", desc: "할 일 5개를 다 한 날 수" },
  { key: "give", label: "💬 칭찬 보냄", unit: "개", desc: "친구에게 보낸 칭찬 수" },
  { key: "groupRank", label: "🏆 모둠 순위", unit: "점", desc: "선생님이 준 모둠 순위 점수 합" },
  { key: "mission", label: "🎯 칭찬 미션", unit: "일", desc: "모둠 칭찬 미션 달성 날 수" },
  { key: "best", label: "👑 오늘의 모둠", unit: "일", desc: "오늘의 모둠에 든 날 수" },
  { key: "bonus", label: "🎁 선생님 보너스", unit: "점", desc: "선생님이 준 보너스 합" },
  { key: "read", label: "🐢 독서", unit: "권", desc: "2학기 감상문 권수 (이벤트 배수 무관)" },
  { key: "cmt", label: "💬 감상문 댓글", unit: "점", desc: "친구 감상문 댓글 점수" },
  { key: "late", label: "📚 학급문고 연체", unit: "일", desc: "연체한 날 수 — 적을수록 높게", dir: -1 },
];
// 관계·태도 중심 기본값 — 독서·댓글은 낮게
const DEFAULT_W: Record<MetricKey, number> = {
  fair: 3, recv: 3, peer: 3, mvp: 2, boss: 2, allDone: 2, give: 1.5, groupRank: 1,
  mission: 1, best: 1, bonus: 1, read: 1, cmt: 0.5, late: 1,
};
const LS = "class2nd-model-student";

type Mode = "score" | "weights";
interface Saved {
  mode: Mode; // score = 지금 누적 점수에서 이벤트 몫만 뺀 점수(사용자 2026-12 기본) / weights = 항목별 가중
  w: Record<MetricKey, number>;
  classPct: number; // (옛 저장본) 학급 비율
  /** 학급·추천·성적 비율 (합으로 나눠 씀) — 사용자 2026-12 "아이들이 직접 추천한 득표 + 학습 프로그램 점수" */
  mix: { cls: number; vote: number; grade: number; teacher: number };
  pick: number;
  starCap: number; // 정성 평가 ⭐3 상한 (반의 %, 100 = 제한 없음 — 사용자 2026-12 "8명 제한 없애줘")
  gate: boolean; // 최소 자격: 추천 1표 이상 또는 정성 평가 평균 2.4 이상
  blind: boolean; // 평가하는 동안 결과 표 가리기
}
const DEFAULT_MIX = { cls: 30, vote: 30, grade: 0, teacher: 40 };
function loadSaved(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(LS) ?? "null") as Partial<Saved> | null;
    return {
      mode: v?.mode ?? "score",
      w: { ...DEFAULT_W, ...(v?.w ?? {}) },
      classPct: v?.classPct ?? 70,
      mix: { ...DEFAULT_MIX, ...(v?.mix ?? {}) },
      pick: v?.pick ?? 8,
      starCap: v?.starCap ?? 100,
      gate: v?.gate ?? true,
      blind: v?.blind ?? true,
    };
  } catch {
    return { mode: "score", w: { ...DEFAULT_W }, classPct: 70, mix: { ...DEFAULT_MIX }, pick: 8, starCap: 100, gate: true, blind: true };
  }
}

/** 반 안에서의 백분위(0~100) — 같은 값은 같은 점수(평균 순위) */
function percentile(vals: Map<number, number>): Map<number, number> {
  const arr = [...vals.entries()].sort((a, b) => a[1] - b[1]);
  const out = new Map<number, number>();
  const n = arr.length;
  if (n <= 1) {
    for (const [id] of arr) out.set(id, 50);
    return out;
  }
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && arr[j + 1][1] === arr[i][1]) j++;
    const p = (((i + j) / 2) / (n - 1)) * 100;
    for (let k = i; k <= j; k++) out.set(arr[k][0], p);
    i = j + 1;
  }
  return out;
}

// ── 성적 엑셀 읽기 (브라우저 안에서만) ──
interface GradeSheet {
  name: string;
  tests: number; // 평가 칸 수
  avg: Map<number, number>; // 번호 → 그 시트 평균
}
async function readGrades(file: File): Promise<GradeSheet[]> {
  const { default: readXlsxFile, readSheetNames } = await import("read-excel-file");
  const names = await readSheetNames(file);
  const out: GradeSheet[] = [];
  for (const name of names) {
    const rows = (await readXlsxFile(file, { sheet: name })) as unknown[][];
    if (!rows.length) continue;
    // 첫 줄에 글자 제목이 있는 칸만 '평가 칸' (평균 칸·빈 칸·정렬용 시트는 건너뜀)
    const head = rows[0];
    const cols: number[] = [];
    head.forEach((h, c) => {
      if (c > 0 && typeof h === "string" && h.trim()) cols.push(c);
    });
    if (!cols.length) continue;
    const avg = new Map<number, number>();
    let started = false;
    for (const row of rows.slice(1)) {
      const id = typeof row[0] === "number" ? row[0] : Number(row[0]);
      if (!Number.isInteger(id) || id < 1 || id > 40) {
        if (started) break; // 학생 줄이 끝나면 그 아래(평균·표준편차·다른 표)는 읽지 않는다
        continue;
      }
      started = true;
      const nums = cols.map((c) => row[c]).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      if (nums.length) avg.set(id, nums.reduce((a, b) => a + b, 0) / nums.length);
    }
    if (avg.size) out.push({ name, tests: cols.length, avg });
  }
  return out;
}

/** 붙여 넣은 추천 결과에서 '이름 … 득표수'를 찾는다 (표·줄글 모두 — 줄마다 명단에 있는 이름 + 그 뒤 마지막 숫자) */
function parseVotes(text: string): { votes: Map<number, number>; unknown: string[] } {
  const votes = new Map<number, number>();
  const unknown: string[] = [];
  const byName = new Map(students.map((s) => [s.name.replace(/\s|\(전출\)/g, ""), s.id]));
  for (const line of text.split(/\n/)) {
    const t = line.trim();
    if (!t) continue;
    const hit = [...byName.keys()].filter((n) => t.includes(n)).sort((a, b) => b.length - a.length)[0];
    if (!hit) {
      if (/[가-힣]{2,4}/.test(t) && /\d/.test(t) && !/순위|총계|합계|이름/.test(t)) unknown.push(t);
      continue;
    }
    const after = t.slice(t.indexOf(hit) + hit.length);
    const n = after.match(/\d+/g);
    if (n) votes.set(byName.get(hit)!, Number(n[n.length - 1]));
  }
  return { votes, unknown };
}
const VOTE_LS = "class2nd-model-votes";

export default function ModelStudentPanel() {
  const [from, setFrom] = useState(SEMESTER_START);
  const [to, setTo] = useState(todayKST());
  const [saved, setSaved] = useState<Saved>(loadSaved);
  // 🗳 학생 추천 득표 — 붙여 넣은 글을 이 기기에만 기억 (DB 저장 없음)
  const [voteText, setVoteText0] = useState(() => {
    try {
      return localStorage.getItem(VOTE_LS) ?? "";
    } catch {
      return "";
    }
  });
  const setVoteText = (v: string) => {
    setVoteText0(v);
    try {
      localStorage.setItem(VOTE_LS, v);
    } catch {}
  };
  const parsedVotes = useMemo(() => parseVotes(voteText), [voteText]);
  const [grades, setGrades] = useState<GradeSheet[] | null>(null);
  const [gradeErr, setGradeErr] = useState("");
  // 성적에 넣을 시트 — 기본은 '수학'이 들어간 시트만 (사용자 2026-12 "수학 점수로만")
  const [useSheets, setUseSheets] = useState<Set<string>>(new Set());
  const [show, setShow] = useState(false);
  // 기간 리포트 — 항목별 가중 방식 + 정성 평가 참고 자료(완주율·부서장 O·연체·칭찬)에 쓴다 (학기 약 80~115건 한 번, 5분 캐시)
  const { data: rep, isFetching } = useRangeReport(from, to, show);
  const { data: evalData } = useModelEval(show);
  const { data: attendance } = useAttendance();
  const { data: hiddenNoms } = useHiddenNominations(show);
  // '이벤트 뺀 점수' — 누적 점수(_cumulative)에서 이벤트 기간에 배수로 더 붙은 몫만 뺀다.
  //   이벤트 설정을 바꾸면 이전·새 기간이 재집계되므로(EventBoostPanel) 데이터에 남은 배수는 '지금 이벤트 설정'뿐이다.
  //   읽기: 누적 1 + 이벤트 기간의 일일 점수 문서만(보통 1~2주 = 5~14건).
  const { data: cum } = useCumulativeScores();
  const { data: ev } = useEventBoost();
  const today = todayKST();
  const evOn = !!(ev?.active && ev.from && ev.to && ev.from <= today);
  const evTo = ev?.to && ev.to < today ? ev.to : today;
  const { data: evRep, isFetching: evFetching } = useRangeReport(ev?.from ?? "", evTo, show && saved.mode === "score" && evOn);
  const { data: stats } = useReadingStats();

  const save = (s: Saved) => {
    setSaved(s);
    try {
      localStorage.setItem(LS, JSON.stringify(s));
    } catch {}
  };

  const active = useMemo(() => students.filter((s) => !s.inactive), []);

  // 정성 평가 참고 자료 (추가 읽기 없음 — 이미 불러온 기간 리포트·출결·숨은 기여)
  const evalRefs = useMemo(() => {
    if (!rep) return null;
    const m = new Map<number, EvalRef>();
    const att = (attendance ?? {}) as Record<string, number[]>;
    for (const s of active) {
      const k = String(s.id);
      const attended = rep.schoolDays.filter((d) => !(att[d] ?? []).map(Number).includes(s.id)).length;
      const n = rep.peerN[k] ?? 0;
      m.set(s.id, {
        done: attended ? Math.min(1, (rep.dayCount[k]?.allDone ?? 0) / attended) : undefined,
        peer: n ? (rep.peerO[k] ?? 0) / n : undefined,
        late: rep.dayCount[k]?.late ?? 0,
        hidden: (hiddenNoms ?? []).filter((h) => (h as { targetId?: number }).targetId === s.id).length,
        recv: rep.receivedCount[k] ?? 0,
      });
    }
    return m;
  }, [rep, attendance, hiddenNoms, active]);

  const result = useMemo(() => {
    const scoreMode = saved.mode === "score";
    if (scoreMode ? !cum || (evOn && !evRep) : !rep) return null;
    // 이벤트 뺀 점수
    const scoreInfo = new Map<number, { now: number; extra: number; free: number }>();
    if (scoreMode) {
      const extra = new Map<number, number>();
      if (evOn && evRep && ev)
        for (const [date, bySid] of Object.entries(evRep.boostable)) {
          const m = eventMultipliers(ev, date);
          for (const [sid, cats] of Object.entries(bySid)) {
            let x = 0;
            for (const [c, v] of Object.entries(cats)) {
              const k = m[c as keyof typeof m] ?? 1;
              if (k > 0 && k !== 1) x += v - v / k; // 배수로 더 붙은 몫
            }
            if (x) extra.set(Number(sid), (extra.get(Number(sid)) ?? 0) + x);
          }
        }
      for (const s of active) {
        const now = Number((cum as Record<string, unknown>)[String(s.id)]) || 0;
        const ex = Math.round((extra.get(s.id) ?? 0) * 10) / 10;
        scoreInfo.set(s.id, { now, extra: ex, free: Math.round((now - ex) * 10) / 10 });
      }
    }
    const freePct = percentile(new Map([...scoreInfo].map(([id, v]) => [id, v.free])));
    // 2학기 권수 — 주차 1 이상만 (방학 0주차 제외), 이벤트 배수와 무관한 '권수'
    const books = new Map<number, number>();
    for (const [wk, m] of Object.entries(stats?.byWeek ?? {}))
      if (Number(wk) >= 1) for (const [sid, n] of Object.entries(m)) books.set(Number(sid), (books.get(Number(sid)) ?? 0) + n);

    const raw: Record<MetricKey, Map<number, number>> = Object.fromEntries(METRICS.map((m) => [m.key, new Map()])) as never;
    for (const s of rep ? active : []) {
      const k = String(s.id);
      const sum = rep!.sumByCat[k] ?? {};
      const cnt = rep!.dayCount[k] ?? {};
      raw.fair.set(s.id, cnt.fair ?? 0);
      raw.recv.set(s.id, rep!.receivedCount[k] ?? 0);
      raw.peer.set(s.id, sum.peer ?? 0);
      raw.mvp.set(s.id, rep!.mvpCount[k] ?? 0);
      raw.boss.set(s.id, sum.boss ?? 0);
      raw.allDone.set(s.id, cnt.allDone ?? 0);
      raw.give.set(s.id, rep!.givenCount[k] ?? 0);
      raw.groupRank.set(s.id, sum.groupRank ?? 0);
      raw.mission.set(s.id, cnt.mission ?? 0);
      raw.best.set(s.id, cnt.best ?? 0);
      raw.bonus.set(s.id, sum.bonus ?? 0);
      raw.read.set(s.id, books.get(s.id) ?? 0);
      raw.cmt.set(s.id, sum.cmt ?? 0);
      raw.late.set(s.id, cnt.late ?? 0);
    }
    const pct = Object.fromEntries(
      METRICS.map((m) => {
        const p = percentile(raw[m.key]);
        if (m.dir === -1) for (const [id, v] of p) p.set(id, 100 - v);
        return [m.key, p];
      })
    ) as Record<MetricKey, Map<number, number>>;
    const wSum = METRICS.reduce((a, m) => a + Math.max(0, saved.w[m.key]), 0) || 1;

    // 성적: 시트(과목)마다 평균 → 과목 평균들의 평균 → 반 안 백분위
    let gradePct: Map<number, number> | null = null;
    const gradeAvg = new Map<number, number>();
    const usedGrades = (grades ?? []).filter((g) => useSheets.has(g.name));
    if (usedGrades.length) {
      for (const s of active) {
        const vals = usedGrades.map((g) => g.avg.get(s.id)).filter((v): v is number => v != null);
        if (vals.length) gradeAvg.set(s.id, vals.reduce((a, b) => a + b, 0) / vals.length);
      }
      gradePct = percentile(gradeAvg);
    }
    // 추천 득표 → 반 안 백분위 (명단에 없으면 0표)
    const hasVote = parsedVotes.votes.size > 0;
    const voteRaw = new Map(active.map((s) => [s.id, parsedVotes.votes.get(s.id) ?? 0]));
    const votePct = percentile(voteRaw);
    // ⭐ 선생님 정성 평가 → 평균(1~3) → 반 안 백분위. 아직 아무도 매기지 않았으면 빼고 계산
    const hasTeacher = !!evalData && Object.values(evalData.r).some((m) => m && Object.values(m).some((x) => x !== 2));
    const tAvg = new Map(active.map((s) => [s.id, evalAvg(evalData, s.id)]));
    const tPct = percentile(tAvg);
    // 비율 — 쓰지 않는 재료(득표 없음·성적 없음·평가 없음)는 0으로 빼고 나머지 합으로 나눈다
    const mw = {
      cls: Math.max(0, saved.mix.cls),
      vote: hasVote ? Math.max(0, saved.mix.vote) : 0,
      grade: gradePct ? Math.max(0, saved.mix.grade) : 0,
      teacher: hasTeacher ? Math.max(0, saved.mix.teacher) : 0,
    };
    const mSum = mw.cls + mw.vote + mw.grade + mw.teacher || 1;
    const rows = active.map((s) => {
      const cls = scoreMode
        ? (freePct.get(s.id) ?? 0)
        : METRICS.reduce((a, m) => a + Math.max(0, saved.w[m.key]) * (pct[m.key].get(s.id) ?? 0), 0) / wSum;
      const gp = gradePct?.get(s.id);
      const vp = votePct.get(s.id) ?? 0;
      const tp = tPct.get(s.id) ?? 0;
      const ta = tAvg.get(s.id) ?? 2;
      const finalOf = (mx: typeof mw) => {
        const sum = mx.cls + mx.vote + mx.grade + mx.teacher || 1;
        return (mx.cls * cls + mx.vote * vp + mx.grade * (gp ?? 50) + mx.teacher * tp) / sum;
      };
      const final = finalOf(mw);
      // 최소 자격 — 친구 추천 1표 이상, 또는 선생님 평가 평균 2.4 이상(조용히 성실한 학생의 통로)
      const vote = voteRaw.get(s.id) ?? 0;
      const excluded = String(s.id) in (evalData?.ex ?? {}); // 선생님 판단으로 제외(문제 행동) — 자격과 무관하게 빠짐
      const eligible = !excluded && (!saved.gate || !hasVote || vote > 0 || (hasTeacher && ta >= 2.4));
      // ⚠️ 엇갈림 — 선생님 평가와 다른 두 눈(추천·학급)의 평균이 반 안 순위로 50 이상 벌어짐
      const others = hasVote ? (vp + cls) / 2 : cls;
      const gap = hasTeacher ? tp - others : 0;
      return { s, cls, gp, ga: gradeAvg.get(s.id), final, sc: scoreInfo.get(s.id), vote, vp, tp, ta, eligible, excluded, gap, finalOf };
    });
    // 동점 규칙(미리 정한 순서): 최종 → 선생님 평가 → 추천 득표 → 학급 점수. 자격 없는 학생은 아래로
    const order = (list: typeof rows, f: (r: (typeof rows)[number]) => number) =>
      [...list].sort(
        (a, b) =>
          Number(b.eligible) - Number(a.eligible) ||
          f(b) - f(a) ||
          b.ta - a.ta ||
          b.vote - a.vote ||
          b.cls - a.cls
      );
    const sorted = order(rows, (r) => r.final);
    // 확정/경계 — 비율을 ±10씩 흔들어도(학급↔추천, 정성 평가 ±10) 계속 상위 N명이면 '확정'
    const variants = [
      { ...mw, cls: mw.cls + 10, vote: Math.max(0, mw.vote - 10) },
      { ...mw, cls: Math.max(0, mw.cls - 10), vote: mw.vote + 10 },
      ...(mw.teacher ? [{ ...mw, teacher: mw.teacher + 10 }, { ...mw, teacher: Math.max(0, mw.teacher - 10) }] : []),
    ];
    const topSets = variants.map((mx) => new Set(order(rows, (r) => r.finalOf(mx)).slice(0, saved.pick).map((r) => r.s.id)));
    const stable = new Set(sorted.slice(0, saved.pick).filter((r) => topSets.every((t) => t.has(r.s.id))).map((r) => r.s.id));
    const borderline = new Set(rows.filter((r) => topSets.some((t) => t.has(r.s.id)) || sorted.slice(0, saved.pick).includes(r)).map((r) => r.s.id).filter((id) => !stable.has(id)));
    // 치우침 점검 — 선생님 평가 평균을 성별로
    const byGender = (["M", "F"] as const).map((g) => {
      const xs = active.filter((s) => s.gender === g).map((s) => tAvg.get(s.id) ?? 2);
      return { g, n: xs.length, avg: xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0 };
    });
    rows.splice(0, rows.length, ...sorted);
    const gradeNames = usedGrades.map((g) => g.name).join("·");
    const mixLabel = [
      `학급 ${Math.round((mw.cls / mSum) * 100)}%`,
      ...(mw.vote ? [`추천 ${Math.round((mw.vote / mSum) * 100)}%`] : []),
      ...(mw.grade ? [`성적(${gradeNames}) ${Math.round((mw.grade / mSum) * 100)}%`] : []),
      ...(mw.teacher ? [`선생님 평가 ${Math.round((mw.teacher / mSum) * 100)}%`] : []),
    ].join(" + ");
    return {
      rows, raw, pct, hasGrade: usedGrades.length > 0 && mw.grade > 0, gradeNames, scoreMode, hasVote, mixLabel,
      hasTeacher, stable, borderline, byGender,
    };
  }, [rep, stats, grades, useSheets, saved, active, cum, ev, evOn, evRep, parsedVotes, evalData]);

  const metricCols = result?.scoreMode ? [] : METRICS.filter((m) => saved.w[m.key] > 0);
  const print = () => {
    if (!result) return;
    const head = ["순위", "이름", "판정", "최종", "학급", ...(result.hasVote ? ["추천 득표"] : []), ...(result.hasTeacher ? ["선생님 평가"] : []), ...(result.hasGrade ? ["성적"] : []), ...(result.scoreMode ? ["지금 점수", "이벤트 몫", "이벤트 뺀 점수"] : []), ...metricCols.map((m) => m.label.replace(/^\S+\s/, ""))];
    const body = result.rows
      .map((r, i) => {
        const cells = [
          String(i + 1),
          r.s.name,
          r.excluded ? "제외" : !r.eligible ? "자격 밖" : result.stable.has(r.s.id) ? "확정" : result.borderline.has(r.s.id) ? "경계" : "",
          r.final.toFixed(1),
          r.cls.toFixed(1),
          ...(result.hasVote ? [String(r.vote)] : []),
          ...(result.hasTeacher ? [r.ta.toFixed(2)] : []),
          ...(result.hasGrade ? [r.ga != null ? r.ga.toFixed(1) : "-"] : []),
          ...(result.scoreMode && r.sc ? [String(r.sc.now), String(r.sc.extra), String(r.sc.free)] : []),
          ...metricCols.map((m) => String(result.raw[m.key].get(r.s.id) ?? 0)),
        ];
        return `<tr${i < saved.pick ? ' style="background:#f3eee6;font-weight:700"' : ""}>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
      })
      .join("");
    const weights = METRICS.filter((m) => saved.w[m.key] > 0).map((m) => `${m.label.replace(/^\S+\s/, "")} ×${saved.w[m.key]}`).join(" · ");
    openPrintWindow(
      `모범어린이 선정 자료 (${from} ~ ${to})`,
      `<h1>모범어린이 선정 자료</h1><p>기간 ${from} ~ ${to} · 상위 ${saved.pick}명 강조 · 최종 = ${result.mixLabel} (각각 반 안 순위 0~100)</p>
       <p style="font-size:11px">동점 규칙: 최종 → 선생님 평가 → 추천 득표 → 학급 점수${saved.gate ? " · 후보 자격: 추천 1표 이상 또는 선생님 평가 평균 2.4 이상" : ""} · 확정 = 비율을 ±10 바꿔도 상위 ${saved.pick}명 안</p>
       <p style="font-size:11px">${result.scoreMode ? "학급 = 지금 누적 점수에서 이벤트 배수로 더 붙은 몫을 뺀 점수의 반 안 순위(0~100)" : `항목마다 반 안의 순위(0~100)로 바꿔 가중 평균 — 가중치: ${weights}`}</p>
       <table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>`
    );
  };

  return (
    <section className="rounded-card border border-ink-200 bg-white p-5">
      <h2 className="text-[17px] font-bold text-ink-900">🏅 모범어린이 선정</h2>
      <div className="mt-3 max-w-md">
        <SegmentedControl
          tabs={[
            { key: "score", label: "지금 점수 − 이벤트" },
            { key: "weights", label: "항목별 가중치" },
          ]}
          active={saved.mode}
          onChange={(m) => save({ ...saved, mode: m })}
        />
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-500">
        {saved.mode === "score" ? (
          <>
            학급 점수 = <b>지금 누적 점수에서 이벤트 배수로 더 붙은 몫만 뺀 점수</b>
            {evOn && ev ? ` (이벤트 ‘${ev.name || "이벤트"}’ ${ev.from} ~ ${ev.to})` : " (지금 켜진 이벤트가 없어 누적 점수 그대로)"}. 이것을 반 안
            순위(0~100)로 바꿔 성적과 합쳐요.
          </>
        ) : (
          <>
            항목마다 <b>반 안에서의 순위(0~100)</b>로 바꾼 뒤 가중치로 합쳐요 — 점수 폭이 큰 독서가 혼자 결과를 좌우하지 못해요.
            독서·칭찬·MVP·페어플레이·미션은 <b>점수가 아니라 횟수</b>로 세서 이벤트 배수가 빠져요.
          </>
        )}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px]">
        <span className={`font-bold text-ink-600 ${saved.mode === "score" ? "hidden" : ""}`}>기간</span>
        {saved.mode === "weights" && (
          <>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-btn border border-ink-300 px-2 py-1.5" />
            ~
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-btn border border-ink-300 px-2 py-1.5" />
          </>
        )}
        {!show && (
          <button onClick={() => setShow(true)} className="press h-9 rounded-full bg-brand px-4 font-bold text-white">
            학급 점수 불러오기
          </button>
        )}
        {(isFetching || evFetching) && <span className="text-ink-400">불러오는 중…</span>}
      </div>

      <div className="mt-4 rounded-card bg-ink-50 p-4">
        <p className="text-[13px] font-bold text-ink-800">🗳 학생 추천 득표 (붙여 넣기)</p>
        <p className="mt-0.5 text-[12px] text-ink-500">
          엑셀·표를 그대로 복사해 붙여 넣으세요 — 줄마다 이름과 그 뒤 마지막 숫자(득표수)를 읽어요. 없는 학생은 0표. 이 기기에만 기억하고 DB에 올리지 않아요.
        </p>
        <textarea
          value={voteText}
          onChange={(e) => setVoteText(e.target.value)}
          rows={4}
          placeholder={"1\t이다인\t13\n2\t가동민\t9 …"}
          className="mt-2 block w-full rounded-btn border border-ink-300 bg-white px-3 py-2 text-[13px] focus:border-brand focus:outline-none"
        />
        {voteText.trim() && (
          <p className={`mt-1 text-[12px] font-bold ${parsedVotes.unknown.length ? "text-warn" : "text-success"}`}>
            ✓ {parsedVotes.votes.size}명 · 합계 {[...parsedVotes.votes.values()].reduce((a, b) => a + b, 0)}표
            {parsedVotes.unknown.length > 0 && ` · 명단에서 못 찾은 줄: ${parsedVotes.unknown.slice(0, 3).join(" / ")}`}
          </p>
        )}
      </div>

      <div className="mt-4 rounded-card bg-ink-50 p-4">
        <p className="text-[13px] font-bold text-ink-800">📄 성적 엑셀 (선택)</p>
        <p className="mt-0.5 text-[12px] text-ink-500">
          시트마다 첫 줄에 제목이 있는 칸을 평가로 보고, 학번(A열)별 평균 → 과목 평균들의 평균을 써요. 빈 칸·#DIV/0!는 빼고 계산.
          <b> 이 브라우저에서만 읽고 어디에도 저장하지 않아요</b> (새로고침하면 다시 올려 주세요).
        </p>
        <input
          type="file"
          accept=".xlsx"
          className="mt-2 block text-[13px]"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setGradeErr("");
            readGrades(f).then(
              (g) => {
                if (!g.length) return setGradeErr("성적 칸을 찾지 못했어요. 첫 줄에 평가 이름이 있는지 확인해 주세요.");
                setGrades(g);
                const math = g.filter((x) => x.name.includes("수학")).map((x) => x.name);
                setUseSheets(new Set(math.length ? math : g.map((x) => x.name)));
              },
              () => setGradeErr("엑셀을 읽지 못했어요 (.xlsx 파일인지 확인해 주세요).")
            );
          }}
        />
        {gradeErr && <p className="mt-1 text-[12px] font-bold text-danger">{gradeErr}</p>}
        {grades && (
          <div className="mt-2">
            <p className="text-[12px] font-bold text-ink-700">성적에 넣을 시트 (기본: 수학만)</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {grades.map((g) => {
                const on = useSheets.has(g.name);
                return (
                  <button
                    key={g.name}
                    onClick={() =>
                      setUseSheets((prev) => {
                        const n = new Set(prev);
                        if (on) n.delete(g.name);
                        else n.add(g.name);
                        return n;
                      })
                    }
                    aria-pressed={on}
                    className={`press rounded-full px-3 py-1 text-[12px] font-bold ${
                      on ? "bg-ink-900 text-white" : "bg-white text-ink-500 ring-1 ring-ink-200"
                    }`}
                  >
                    {on ? "✓ " : ""}
                    {g.name} · 평가 {g.tests}개
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {show && (
        <div className="mt-4">
          <ModelEvalBoard data={evalData} refs={evalRefs} capPct={saved.starCap} onCapPct={(n) => save({ ...saved, starCap: n })} />
          <label className="mt-2 flex items-center gap-1.5 text-[12.5px] font-bold text-ink-700">
            <input type="checkbox" checked={saved.blind} onChange={(e) => save({ ...saved, blind: e.target.checked })} />
            평가하는 동안 결과 표 가리기 (점수·추천에 끌려가지 않게 — 평가를 마치면 끄세요)
          </label>
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="space-y-2">
          <div className="rounded-card border border-ink-200 p-3">
            <p className="text-[13px] font-bold text-ink-800">반영 비율 (합으로 나눠요)</p>
            {(
              [
                ["cls", "학급 점수"],
                ["vote", "학생 추천"],
                ["teacher", "선생님 평가"],
                ["grade", "성적"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="mt-1 flex items-center gap-2 text-[12.5px] font-bold text-ink-700">
                <span className="w-16 shrink-0">{label}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={saved.mix[k]}
                  onChange={(e) => save({ ...saved, mix: { ...saved.mix, [k]: Number(e.target.value) } })}
                  className="min-w-0 flex-1"
                  aria-label={`${label} 비율`}
                />
                <span className="w-8 text-right tabular-nums">{saved.mix[k]}</span>
              </label>
            ))}
            {result && <p className="mt-1 text-[11px] text-ink-500">지금: {result.mixLabel}</p>}
            <label className="mt-2 flex items-start gap-1.5 text-[12px] font-bold text-ink-700">
              <input type="checkbox" checked={saved.gate} onChange={(e) => save({ ...saved, gate: e.target.checked })} className="mt-0.5" />
              <span>
                후보 자격: 추천 1표 이상
                <span className="block font-normal text-ink-500">또는 선생님 평가 평균 ⭐2.4 이상 (조용히 성실한 학생의 길)</span>
              </span>
            </label>
            <label className="mt-1 flex items-center justify-between text-[13px] font-bold text-ink-800">
              뽑을 인원
              <input
                type="number"
                min={1}
                max={25}
                value={saved.pick}
                onChange={(e) => save({ ...saved, pick: Math.max(1, Math.min(25, Number(e.target.value) || 1)) })}
                className="w-16 rounded-btn border border-ink-300 px-2 py-1 text-right"
              />
            </label>
          </div>
          <div className={`rounded-card border border-ink-200 p-3 ${saved.mode === "score" ? "hidden" : ""}`}>
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-bold text-ink-800">항목별 가중치</p>
              <button onClick={() => save({ ...saved, w: { ...DEFAULT_W } })} className="text-[12px] font-bold text-ink-500 hover:text-ink-900">
                기본값
              </button>
            </div>
            <ul className="mt-2 space-y-1.5">
              {METRICS.map((m) => (
                <li key={m.key} title={m.desc}>
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className="font-bold text-ink-700">{m.label}</span>
                    <span className="tabular-nums text-ink-500">×{saved.w[m.key]}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={5}
                    step={0.5}
                    value={saved.w[m.key]}
                    onChange={(e) => save({ ...saved, w: { ...saved.w, [m.key]: Number(e.target.value) } })}
                    className="w-full"
                    aria-label={`${m.label} 가중치`}
                  />
                </li>
              ))}
            </ul>
            <p className="mt-1 text-[11px] text-ink-400">0이면 그 항목은 빼요. 연체는 적을수록 높게 쳐요.</p>
          </div>
        </div>

        <div className="min-w-0">
          {!show ? (
            <p className="rounded-card border border-dashed border-ink-300 p-8 text-center text-[13px] text-ink-500">
              ‘학급 점수 불러오기’를 누르면 점수를 한 번 읽어 계산해요.
            </p>
          ) : !result ? (
            <p className="p-8 text-center text-[13px] text-ink-400">계산 중…</p>
          ) : saved.blind ? (
            <p className="rounded-card border border-dashed border-ink-300 p-8 text-center text-[13px] text-ink-500">
              🙈 평가하는 동안 결과 표를 가려 두었어요. 위 ‘결과 표 가리기’를 끄면 보여요.
            </p>
          ) : (
            <>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[13px] text-ink-500">
                  {result.scoreMode ? "지금 누적 점수 기준" : `${rep?.days ?? 0}일치 집계`} · 상위 <b className="text-ink-900">{saved.pick}명</b> 강조
                </p>
                <button onClick={print} className="press h-9 rounded-full bg-ink-100 px-4 text-[13px] font-bold text-ink-800">
                  인쇄
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[12.5px]">
                  <thead>
                    <tr className="border-b border-ink-200 text-left text-ink-500">
                      <th className="py-1.5 pr-2">순위</th>
                      <th className="pr-2">이름</th>
                      <th className="pr-2">판정</th>
                      <th className="pr-2 text-right">최종</th>
                      <th className="pr-2 text-right">학급</th>
                      {result.hasVote && <th className="pr-2 text-right">추천 득표</th>}
                      {result.hasTeacher && <th className="pr-2 text-right">선생님 평가</th>}
                      {result.hasGrade && <th className="pr-2 text-right">성적 평균</th>}
                      {result.scoreMode && (
                        <>
                          <th className="px-1 text-right">지금 점수</th>
                          <th className="px-1 text-right">이벤트 몫</th>
                          <th className="px-1 text-right">이벤트 뺀 점수</th>
                        </>
                      )}
                      {metricCols.map((m) => (
                        <th key={m.key} className="whitespace-nowrap px-1 text-right" title={m.desc}>
                          {m.label.split(" ")[0]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((r, i) => (
                      <tr
                        key={r.s.id}
                        className={`border-b border-ink-100 ${i < saved.pick ? "bg-brand-weak font-bold" : ""} ${r.eligible ? "" : "text-ink-400"}`}
                      >
                        <td className="py-1.5 pr-2 tabular-nums">{i + 1}</td>
                        <td className="whitespace-nowrap pr-2">
                          {r.s.id}. {r.s.name}
                          {Math.abs(r.gap) >= 50 && (
                            <span
                              className="ml-1 text-warn"
                              title={`선생님 평가(반 안 ${Math.round(r.tp)}점)와 추천·학급 점수가 크게 엇갈려요 — 한 번 더 확인`}
                            >
                              ⚠️
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap pr-2 text-[11.5px]">
                          {r.excluded ? (
                            <span className="rounded-full bg-danger-weak px-2 py-0.5 text-danger" title={`사유: ${evalData?.ex?.[String(r.s.id)] ?? ""}`}>
                              제외
                            </span>
                          ) : !r.eligible ? (
                            <span className="text-ink-400">자격 밖</span>
                          ) : result.stable.has(r.s.id) ? (
                            <span className="rounded-full bg-success-weak px-2 py-0.5 text-success">확정</span>
                          ) : result.borderline.has(r.s.id) ? (
                            <span className="rounded-full bg-warn-weak px-2 py-0.5 text-warn">경계</span>
                          ) : null}
                        </td>
                        <td className="pr-2 text-right tabular-nums text-ink-900">{r.final.toFixed(1)}</td>
                        <td className="pr-2 text-right tabular-nums">{r.cls.toFixed(1)}</td>
                        {result.hasVote && (
                          <td className="pr-2 text-right tabular-nums" title={`반 안 ${Math.round(r.vp)}점`}>
                            {r.vote}
                          </td>
                        )}
                        {result.hasTeacher && <td className="pr-2 text-right tabular-nums">{r.ta.toFixed(2)}</td>}
                        {result.hasGrade && <td className="pr-2 text-right tabular-nums">{r.ga != null ? r.ga.toFixed(1) : "-"}</td>}
                        {result.scoreMode && r.sc && (
                          <>
                            <td className="px-1 text-right tabular-nums font-normal text-ink-600">{r.sc.now}</td>
                            <td className="px-1 text-right tabular-nums font-normal text-ink-400">{r.sc.extra ? `−${r.sc.extra}` : "0"}</td>
                            <td className="px-1 text-right tabular-nums text-ink-900">{r.sc.free}</td>
                          </>
                        )}
                        {metricCols.map((m) => (
                          <td
                            key={m.key}
                            className="px-1 text-right tabular-nums font-normal text-ink-600"
                            title={`${m.desc}: ${result.raw[m.key].get(r.s.id) ?? 0}${m.unit} (반 안 ${Math.round(result.pct[m.key].get(r.s.id) ?? 0)}점)`}
                          >
                            {result.raw[m.key].get(r.s.id) ?? 0}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[11px] text-ink-400">
                {result.scoreMode ? "학급 = 이벤트 뺀 점수의 반 안 순위(0~100)." : "항목 칸의 숫자는 실제 횟수·점수예요(마우스를 올리면 반 안 순위 점수)."} 최종 = {result.mixLabel} — 각각 반 안 순위(0~100)로 바꿔 합쳐요.
                동점이면 선생님 평가 → 추천 득표 → 학급 점수 순. <b>확정</b> = 비율을 ±10 바꿔도 상위 {saved.pick}명 안, <b>경계</b> = 비율에 따라 들락날락
                (경계 학생만 다시 살펴보세요). ⚠️ = 선생님 평가와 다른 두 눈이 크게 엇갈림.
              </p>
              {result.hasTeacher && (
                <p className="mt-1 text-[11px] text-ink-500">
                  치우침 점검 — 선생님 평가 평균: {result.byGender.map((g) => `${g.g === "M" ? "남" : "여"} ${g.avg.toFixed(2)} (${g.n}명)`).join(" · ")}
                  {Math.abs((result.byGender[0]?.avg ?? 0) - (result.byGender[1]?.avg ?? 0)) >= 0.3 && (
                    <b className="ml-1 text-warn">— 차이가 커요(0.3↑). 한쪽에 후하지 않았는지 살펴보세요.</b>
                  )}
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
