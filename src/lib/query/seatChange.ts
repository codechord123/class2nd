"use client";
// 토큰(실버) 자리 변경 신청 (요구사항 §B):
//   · 기한: 자리 바꿈 주(週) 시작 전주 수요일 자정(KST)
//   · 동일 자리 신청 몰림 → 선착순 (createdAt 오름차순)
//   · 승인 시 교사가 classData/seatSwaps-{week} 문서에 swap 기록 + 실버 차감
// 자리표 원본은 정적 JSON 불변 — swap만 DB에 쌓고 렌더 시 합성한다.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  runTransaction,
  setDoc,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { pingInbox } from "@/lib/query/inbox";
import { periodLabel, scheduleOfWeek, SEMESTER_START, TOTAL_WEEKS } from "@/lib/schedule";
import { isWeekend, shiftDate, todayKST, weekOfDate } from "@/lib/date";
import { studentById } from "@/lib/roster";
import type { RoleKey, WeekSchedule, GroupAssignment } from "@/types";
import { assertWritable } from "@/lib/archive";

export interface SeatChangeRequest {
  id: string;
  studentId: number;
  week: number;
  targetGroup: number;
  targetRole: RoleKey | "소통";
  status: "pending" | "approved" | "rejected";
  createdAt: number;
  /** 📅 하루 자리 바꾸기면 그 날짜("YYYY-MM-DD") — 없으면 2주(기) 신청 */
  date?: string;
}

export interface SeatSwap {
  a: number; // 신청 학생
  b: number; // 원래 그 자리 학생 (서로 자리 교환)
  at: number;
}

/** 신청 마감: 해당 주(월요일 시작) 전주 수요일 23:59:59 KST */
export function seatChangeDeadline(weekStart: string): Date {
  const d = new Date(weekStart + "T23:59:59+09:00");
  d.setDate(d.getDate() - 5); // 월요일 - 5일 = 전주 수요일
  return d;
}

async function fetchWeekRequests(week: number): Promise<SeatChangeRequest[]> {
  const q = query(collection(db(), "seatChangeRequests"), where("week", "==", week));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<SeatChangeRequest, "id">) }))
    .filter((r) => !r.date) // 하루 신청은 따로 (fetchDayRequests) — 기 신청의 선착순·잠금에 섞이지 않게
    .sort((a, b) => a.createdAt - b.createdAt); // 선착순
}

// ── 📅 하루 자리 바꾸기 신청 (사용자 2026-11: "하루 자리 바꾸기도 아이들이 자리를 선택해서") ──
// 내일(다음 등교일) 하루만 · 실버 seatDayCost(기본 5) · 선생님 승인 → classData/seatSwapsDay-{날짜}.
// 기 신청과 같은 컬렉션에 date 필드만 더해 쓴다 (규칙 게시 불필요). 날짜 하나로 조회 — 단일 필드 색인.
async function fetchDayRequests(date: string): Promise<SeatChangeRequest[]> {
  const snap = await getDocs(query(collection(db(), "seatChangeRequests"), where("date", "==", date)));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<SeatChangeRequest, "id">) }))
    .sort((a, b) => a.createdAt - b.createdAt);
}
export function useDayRequests(date: string) {
  return useQuery({
    enabled: !!date,
    queryKey: ["seatDayRequests", date],
    queryFn: () => fetchDayRequests(date),
    staleTime: 2 * 60 * 1000,
  });
}

/** 다음 등교일 — 주말·공휴일은 건너뛴다 (금요일 → 월요일) */
export function nextSchoolDay(from: string, holidays: string[] = []): string {
  let d = shiftDate(from, 1);
  for (let i = 0; i < 14 && (isWeekend(d) || holidays.includes(d)); i++) d = shiftDate(d, 1);
  return d;
}
/** 날짜 → 학기 주차 */
export const weekOfDay = (date: string) => weekOfDate(date, SEMESTER_START, TOTAL_WEEKS);
/** "11/18(수)" */
export function dayLabel(date: string): string {
  const d = new Date(date + "T00:00:00Z");
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${"일월화수목금토"[d.getUTCDay()]})`;
}
/** 신청 하나를 사람이 읽는 말로 — 기 신청은 "8기 (15·16주)", 하루 신청은 "📅 11/18(수) 하루" */
export const requestWhen = (r: Pick<SeatChangeRequest, "week" | "date">) =>
  r.date ? `📅 ${dayLabel(r.date)} 하루` : periodLabel(r.week);


export function useWeekRequests(week: number) {
  return useQuery({
    queryKey: ["seatRequests", week],
    queryFn: () => fetchWeekRequests(week),
    staleTime: 2 * 60 * 1000,
  });
}

/**
 * 🔒 이번 기에 '신청해서' 자리를 바꾼 학생 — 그 자리는 다른 친구가 신청·승인으로 빼앗을 수 없다
 * (사용자 확정 2026-11-09). 신청은 모두 기의 첫 주(week)로 저장되므로 그 주의 승인 건이 곧 이번 기.
 * 실사례 위험: 같은 자리에 거의 동시에 두 명이 신청(화면 목록이 몇 분 묵어 중복 검사를 통과) →
 * 둘 다 승인하면 두 번째가 먼저 옮겨 온 아이를 다시 밀어냈다.
 */
export function lockedSeatHolders(reqs: SeatChangeRequest[] | undefined): Set<number> {
  return new Set((reqs ?? []).filter((r) => r.status === "approved").map((r) => r.studentId));
}

const nameOf = (id: number) => studentById.get(id)?.name ?? `${id}번`;

export function useCreateSeatRequest(myId: number | null) {
  const qc = useQueryClient();
  return async (req: {
    week: number;
    weekStart: string;
    targetGroup: number;
    targetRole: RoleKey | "소통";
    existing: SeatChangeRequest[];
    occupant?: number | null; // 지금 그 자리의 주인 (화면에서 swap 반영해 계산)
    date?: string; // 📅 하루 신청이면 그 날짜 (내일)
  }) => {
    assertWritable(); // 📦 기록관이면 학생 쓰기를 막는다 (lib/archive)
    if (myId == null) throw new Error("로그인이 필요해요.");
    if (req.date) {
      if (req.date <= todayKST()) throw new Error("하루 자리 바꾸기는 내일 자리만 신청할 수 있어요.");
    } else if (new Date() > seatChangeDeadline(req.weekStart))
      throw new Error("신청 기한(전주 수요일 자정)이 지났어요.");
    const pairErr = chairPairError(await isChairSeat(req.week, myId, req.date), req.targetRole);
    if (pairErr) throw new Error(pairErr);
    // 판정은 서버의 지금 목록으로 — 화면 목록은 몇 분 묵어 동시 신청을 놓친다
    // 🔒 기 신청으로 먼저 옮겨 온 친구의 자리는 하루라도 빼앗지 않는다 (그 기의 승인 목록으로 판정)
    const sessionReqs = await fetchWeekRequests(swapWeekOf(req.week)).catch(() => (req.date ? [] : req.existing));
    const existing = req.date ? await fetchDayRequests(req.date).catch(() => req.existing) : sessionReqs;
    if (req.occupant != null && req.occupant !== myId && lockedSeatHolders(sessionReqs).has(req.occupant))
      throw new Error(
        `🔒 ${nameOf(req.occupant)}이(가) 먼저 신청해서 바꾼 자리예요 — 이번 기에는 바꿀 수 없어요.`
      );
    // 선착순: 같은 자리에 먼저 대기 중인 신청이 있으면 안내
    const taken = existing.find(
      (r) =>
        r.status !== "rejected" &&
        r.targetGroup === req.targetGroup &&
        r.targetRole === req.targetRole
    );
    if (taken) throw new Error("이미 먼저 신청한 친구가 있어요. (선착순)");
    if (existing.some((r) => r.studentId === myId && r.status === "pending"))
      throw new Error(req.date ? "내일 자리는 이미 신청했어요." : "이 주차에 이미 신청했어요.");
    const docBody = {
      studentId: myId,
      week: req.week,
      targetGroup: req.targetGroup,
      targetRole: req.targetRole,
      status: "pending" as const,
      createdAt: Date.now(),
      ...(req.date ? { date: req.date } : {}),
    };
    const ref = await addDoc(collection(db(), "seatChangeRequests"), docBody);
    pingInbox(myId, "seat"); // 📬 교사 종
    // 낙관적 캐시 반영 — 재조회 공백 동안의 연속 신청도 홀드·중복 검사에 바로 잡히게
    const listKey = req.date ? ["seatDayRequests", req.date] : ["seatRequests", req.week];
    qc.setQueryData<SeatChangeRequest[]>(listKey, (old) => (old ? [...old, { id: ref.id, ...docBody }] : old));
    void qc.invalidateQueries({ queryKey: listKey });
  };
}

// ── swap 합성: 정적 자리표 + DB overrides ───────────────────────
/** 자리는 2주(기) 단위로 유지되므로 스왑도 '기의 첫 주' 문서 하나에 모은다.
 *  (예전엔 보고 있는 주차 문서를 읽어, 3주차에 바꾼 자리가 4주차엔 원위치로 보였다 —
 *   학생 신청은 이미 기 첫 주에 저장하고 있었다. 2026-08-28 수정) */
export const swapWeekOf = (week: number) => Math.max(1, (Math.ceil(week / 2) - 1) * 2 + 1);

export function useWeekSwaps(week: number) {
  const key = swapWeekOf(week);
  return useQuery({
    queryKey: ["seatSwaps", key],
    queryFn: async (): Promise<SeatSwap[]> => {
      const snap = await getDoc(doc(db(), "classData", `seatSwaps-${key}`));
      return snap.exists() ? ((snap.data().swaps as SeatSwap[] | undefined) ?? []) : [];
    },
    staleTime: 10 * 60 * 1000,
  });
}

/** 정적 자리표에 swap 목록을 순서대로 적용한 사본을 돌려준다 */
export function applySwaps(schedule: WeekSchedule, swaps: SeatSwap[]): WeekSchedule {
  if (!swaps.length) return schedule;
  const groups: GroupAssignment[] = structuredClone(schedule.groups);
  const swap = (x: number, y: number) => {
    for (const g of groups) {
      if (g.chair === x) g.chair = y;
      else if (g.chair === y) g.chair = x;
      for (const m of g.members) {
        if (m.studentId === x) m.studentId = y;
        else if (m.studentId === y) m.studentId = x;
      }
    }
  };
  for (const s of swaps) swap(s.a, s.b);
  return { ...schedule, groups };
}

/** 해당 주차·자리의 현재 점유자 (기존 swap까지 반영해 조회 — 승인 시 사용) */
async function readSwaps(key: string): Promise<SeatSwap[]> {
  const snap = await getDoc(doc(db(), "classData", key));
  return snap.exists() ? ((snap.data().swaps as SeatSwap[] | undefined) ?? []) : [];
}
/** 그 주(그리고 date가 있으면 그날 하루 교환까지)의 실제 자리표 — 서버에서 새로 읽는다 */
async function freshSchedule(week: number, date?: string): Promise<WeekSchedule> {
  const [ws, ds] = await Promise.all([
    readSwaps(`seatSwaps-${swapWeekOf(week)}`),
    date ? readSwaps(`seatSwapsDay-${date}`) : Promise.resolve([]),
  ]);
  return applySwaps(scheduleOfWeek(week), [...ws, ...ds]);
}

export async function findOccupant(
  week: number,
  group: number,
  role: RoleKey | "소통",
  date?: string
): Promise<number | null> {
  const sched = await freshSchedule(week, date);
  const g = sched.groups.find((x) => x.groupId === group);
  if (!g) return null;
  if (role === "소통") return g.chair;
  return g.members.find((m) => m.role === role)?.studentId ?? null;
}

/** 그 주차에 이 학생이 의장 자리(소통)에 앉아 있나 — 교환까지 반영 */
export async function isChairSeat(week: number, sid: number, date?: string): Promise<boolean> {
  return (await freshSchedule(week, date)).groups.some((g) => g.chair === sid);
}

/**
 * 🪑 의장은 의장끼리 (사용자 확정 2026-11-10): 의장 자리(소통)는 의장끼리만 맞바꾼다.
 * 의장이 모둠원 자리로 가거나, 모둠원이 의장 자리로 오면 모둠에 의장이 없거나 둘이 된다.
 */
export function chairPairError(requesterIsChair: boolean, targetRole: RoleKey | "소통"): string | null {
  if (requesterIsChair && targetRole !== "소통") return "의장은 다른 모둠의 의장 자리와만 바꿀 수 있어요.";
  if (!requesterIsChair && targetRole === "소통") return "의장 자리는 의장끼리만 바꿀 수 있어요.";
  return null;
}

// ── 교사: 승인 → swap 기록 + 실버 차감 신청 흐름과 연결 ─────────
export function usePendingSeatRequests(enabled: boolean) {
  return useQuery({
    queryKey: ["pendingSeatRequests"],
    enabled,
    queryFn: async (): Promise<SeatChangeRequest[]> => {
      const q = query(collection(db(), "seatChangeRequests"), where("status", "==", "pending"));
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SeatChangeRequest, "id">) }))
        .sort((a, b) => a.createdAt - b.createdAt);
    },
    staleTime: 60 * 1000,
  });
}

export function useDecideSeatRequest() {
  const qc = useQueryClient();
  // cost: 승인 시 신청 학생에게서 자동 차감할 2학기 실버 (0이면 차감 없음)
  return async (
    req: SeatChangeRequest,
    approve: boolean,
    occupantId?: number,
    cost = 0
  ) => {
    const d = db();
    const reqRef = doc(d, "seatChangeRequests", req.id);
    const balRef = doc(d, "coinTxns", "0_balances");

    // 🪑 의장은 의장끼리 — 승인 시점의 실제 자리로 다시 판정 (신청 뒤 교사가 자리를 바꿨을 수도)
    if (approve && req.date && req.date < todayKST())
      throw new Error(`${dayLabel(req.date)} 자리 신청인데 그날이 지났어요 — 반려해 주세요.`);
    if (approve) {
      const pairErr = chairPairError(await isChairSeat(req.week, req.studentId, req.date), req.targetRole);
      if (pairErr) throw new Error(`${pairErr} — 반려해 주세요.`);
    }
    // 🔒 먼저 신청해서 그 자리로 옮겨 온 친구는 다시 밀어낼 수 없다 (사용자 확정 2026-11-09) — 하루 신청도 마찬가지
    if (approve && occupantId != null && occupantId !== req.studentId) {
      const others = (await fetchWeekRequests(swapWeekOf(req.week))).filter((r) => r.id !== req.id);
      if (lockedSeatHolders(others).has(occupantId))
        throw new Error(
          `🔒 ${nameOf(occupantId)}이(가) 먼저 신청해서 바꾼 자리라 승인할 수 없어요 — 반려해 주세요.`
        );
    }

    // 승인/반려 상태 전환을 '신청 문서'를 트랜잭션 안에서 읽고 검사해 원자 처리.
    // 이전에는 잔액 문서만 읽어(신청 문서는 읽지 않고 update만) 더블클릭·이중 실행 시
    // 충돌 검출이 안 돼 실버가 두 번 빠지고, 스왑도 두 번 쌓여(arrayUnion at 값이 달라
    // 중복 제거 안 됨) 같은 교환을 두 번 적용 → 원위치로 되돌아가는 사고가 있었다.
    // 이제 pending이 아닌 신청은 트랜잭션이 무처리(false)로 끝내 side-effect도 안 돈다.
    const didApprove = await runTransaction(d, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists() || reqSnap.data().status !== "pending") return false; // 이미 처리됨
      if (approve && cost > 0) {
        const balSnap = await tx.get(balRef);
        const cur = (balSnap.exists() ? (balSnap.data()[String(req.studentId)] as number) : 0) ?? 0;
        if (cur < cost) throw new Error(`실버 부족으로 승인할 수 없어요 (현재 ${cur}개, 필요 ${cost}개).`);
        tx.set(balRef, { [req.studentId]: increment(-cost) }, { merge: true });
      }
      tx.update(reqRef, { status: approve ? "approved" : "rejected", decidedAt: Date.now() });
      return approve; // 이 호출이 pending→승인 전환에 성공했을 때만 true
    });

    // 아래는 이 호출이 실제로 '승인 전환'에 성공했을 때만 1회 실행 (이중 차감·이중 스왑 원천 차단)
    if (didApprove) {
      if (cost > 0) {
        await addDoc(collection(d, "coinTxns"), {
          studentId: req.studentId,
          amount: cost,
          item: req.date
            ? `하루 자리 (${dayLabel(req.date)} ${req.targetGroup}모둠 ${req.targetRole})`
            : `자리 변경 (${periodLabel(req.week)} ${req.targetGroup}모둠 ${req.targetRole})`,
          type: "spend",
          status: "approved",
          createdAt: Date.now(),
        });
      }
      if (occupantId != null && occupantId !== req.studentId) {
        await setDoc(
          doc(d, "classData", req.date ? `seatSwapsDay-${req.date}` : `seatSwaps-${swapWeekOf(req.week)}`),
          { swaps: arrayUnion({ a: req.studentId, b: occupantId, at: Date.now() }) },
          { merge: true }
        );
      }
    }
    if (req.date) {
      void qc.invalidateQueries({ queryKey: ["seatSwapsDay", req.date] });
      void qc.invalidateQueries({ queryKey: ["seatDayRequests", req.date] });
    }
    void qc.invalidateQueries({ queryKey: ["pendingSeatRequests"] });
    void qc.invalidateQueries({ queryKey: ["seatSwaps", swapWeekOf(req.week)] });
    void qc.invalidateQueries({ queryKey: ["seatRequests", req.week] });
    void qc.invalidateQueries({ queryKey: ["balances", "s2"] });
    // 이 호출이 실제로 승인 전환에 성공했는지 — UI가 이미 처리된 신청에 가짜 성공 토스트를 안 띄우게
    return didApprove;
  };
}

// ── 📅 하루짜리 자리 교환 (교사 전용) ────────────────────────────
// 사용자 요청 2026-08-28: "싸웠을 때" 같은 상황에 그날만 떼어놓을 수 있어야 한다.
// 기(2주) 스왑과 별개 문서(classData/seatSwapsDay-{YYYY-MM-DD})에 쌓고,
// 적용 순서는 [정적 자리표] → [기 스왑] → [그날 스왑] — 그날 것이 가장 마지막에 덮는다.
export function useDaySwaps(date: string) {
  return useQuery({
    enabled: !!date, // 날짜가 없으면 조회하지 않는다 (useSchedule의 기 단위 모드)
    queryKey: ["seatSwapsDay", date],
    queryFn: async (): Promise<SeatSwap[]> => {
      const snap = await getDoc(doc(db(), "classData", `seatSwapsDay-${date}`));
      return snap.exists() ? ((snap.data().swaps as SeatSwap[] | undefined) ?? []) : [];
    },
    staleTime: 10 * 60 * 1000,
  });
}

/** 교사: 두 학생의 자리를 맞바꾼다. scope="session"이면 그 기 내내, "day"면 그날 하루만. */
export function useTeacherSwapSeats() {
  const qc = useQueryClient();
  return async (opts: { a: number; b: number; scope: "session" | "day"; week: number; date: string }) => {
    const { a, b, scope, week, date } = opts;
    if (a === b) throw new Error("서로 다른 두 학생을 골라주세요.");
    const key = scope === "day" ? `seatSwapsDay-${date}` : `seatSwaps-${swapWeekOf(week)}`;
    await setDoc(
      doc(db(), "classData", key),
      { swaps: arrayUnion({ a, b, at: Date.now() }) },
      { merge: true }
    );
    if (scope === "day") void qc.invalidateQueries({ queryKey: ["seatSwapsDay", date] });
    else void qc.invalidateQueries({ queryKey: ["seatSwaps", swapWeekOf(week)] });
  };
}

/**
 * 교사: 교환 하나만 되돌린다 (2026-11 실사례: 의장끼리 바꾸려던 신청이 의장 아닌 학생과 승인돼 버림 —
 * '모두 되돌리기'는 다른 학생의 정상 교환까지 지운다). 읽어 온 항목 그대로 빼므로 at까지 같아야 지워진다.
 */
export function useRemoveSwap() {
  const qc = useQueryClient();
  return async (opts: { swap: SeatSwap; scope: "session" | "day"; week: number; date: string }) => {
    const { swap, scope, week, date } = opts;
    const key = scope === "day" ? `seatSwapsDay-${date}` : `seatSwaps-${swapWeekOf(week)}`;
    await setDoc(doc(db(), "classData", key), { swaps: arrayRemove(swap) }, { merge: true });
    if (scope === "day") void qc.invalidateQueries({ queryKey: ["seatSwapsDay", date] });
    else void qc.invalidateQueries({ queryKey: ["seatSwaps", swapWeekOf(week)] });
  };
}

/** 교사: 그날/그 기의 자리 교환을 모두 되돌린다 (원래 자리표로 복귀) */
export function useClearSwaps() {
  const qc = useQueryClient();
  return async (opts: { scope: "session" | "day"; week: number; date: string }) => {
    const { scope, week, date } = opts;
    const key = scope === "day" ? `seatSwapsDay-${date}` : `seatSwaps-${swapWeekOf(week)}`;
    await setDoc(doc(db(), "classData", key), { swaps: [] }, { merge: true });
    if (scope === "day") void qc.invalidateQueries({ queryKey: ["seatSwapsDay", date] });
    else void qc.invalidateQueries({ queryKey: ["seatSwaps", swapWeekOf(week)] });
  };
}

/** 🪑 그 주(그리고 그날)의 '실제' 자리표 — 정적 자리표에 승인된 교환을 합성해 돌려준다.
 *  화면마다 scheduleOfWeek()를 직접 부르면 자리 탭만 교환을 반영하고 모둠 평가·통계·
 *  교사 화면은 옛 모둠을 보여줘 서로 어긋난다 (2026-08-31 사용자 지적). 자리표를 읽는
 *  화면은 모두 이 훅을 쓴다 — 스왑 문서는 쿼리 캐시를 공유해 화면당 추가 읽기는 사실상 0.
 *  date를 주면 그날 하루 교환까지 반영(오늘 화면), 생략하면 기 단위 교환만 반영. */
export function useSchedule(week: number, date?: string) {
  const { data: weekSwaps } = useWeekSwaps(week);
  const { data: daySwaps } = useDaySwaps(date ?? "");
  return applySwaps(scheduleOfWeek(week), [
    ...(weekSwaps ?? []),
    ...(date ? (daySwaps ?? []) : []),
  ]);
}
