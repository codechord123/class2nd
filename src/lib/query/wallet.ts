"use client";
// 지갑/상점 — 두 지갑을 완전 격리 (요구사항 §D):
//   · 2학기 실버: coinTxns 원장 + coinTxns/0_balances 잔액 문서(교사만 갱신)
//   · 1학기 이월: 정적 JSON(불변) - s1Spends/0_balances 사용량 문서(교사만 갱신)
// 학생 구매는 "신청 → 교사 승인" 흐름 (1학기와 동일).
// 잔액 표시는 문서 1개 읽기, 신청 목록은 studentId/status 단일 조건 쿼리.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  runTransaction,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { pingInbox } from "@/lib/query/inbox";
import { studentById } from "@/lib/roster";
import { getS1WalletOf } from "@/lib/staticData";
import { classGoldLeft } from "@/lib/gold";
import { assertWritable } from "@/lib/archive";

export type WalletKind = "s2" | "s1"; // 2학기 실버 | 1학기 이월

export interface SpendRequest {
  id: string;
  studentId: number;
  amount: number;
  item: string;
  status: "pending" | "approved" | "rejected";
  createdAt: number;
  type?: string;
  reserved?: boolean; // 신청 시간창 밖 '예약 담기'로 접수됨 (승인 흐름은 동일)
}

/** 받은 것(+)/쓴 것(−)은 금액 부호가 아니라 기록 종류로 판단 — 지급 유형만 양수 */
const EARN_TYPES = new Set(["earn", "mvp", "milestone"]);
export function signedAmount(type: string | undefined, amount: number): number {
  return EARN_TYPES.has(type ?? "") ? Math.abs(amount) : -Math.abs(amount);
}

const COLL: Record<WalletKind, string> = { s2: "coinTxns", s1: "s1Spends" };

/** 잔액/사용량 문서 — 컬렉션당 1개 (교사만 갱신, 전원 조회 가능) */
export function useBalances(kind: WalletKind) {
  return useQuery({
    queryKey: ["balances", kind],
    queryFn: async (): Promise<Record<string, number>> => {
      const snap = await getDoc(doc(db(), COLL[kind], "0_balances"));
      return snap.exists() ? (snap.data() as Record<string, number>) : {};
    },
    staleTime: 10 * 60 * 1000,
  });
}

export function useMyRequests(kind: WalletKind, myId: number | null) {
  return useQuery({
    queryKey: ["spendRequests", kind, myId],
    enabled: myId != null,
    queryFn: async (): Promise<SpendRequest[]> => {
      // 단일 조건(studentId)만 — where+orderBy 복합 쿼리는 콘솔에 복합 색인이 없으면
      // failed-precondition으로 통째로 실패한다 (실사례: 프로덕션에서 내역이 빈 목록으로
      // 보이고 잔액 홀드도 0이 됨). 정렬은 클라이언트에서 (booklet.ts와 같은 컨벤션).
      const q = query(collection(db(), COLL[kind]), where("studentId", "==", myId));
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SpendRequest, "id">) }))
        .sort((a, b) => b.createdAt - a.createdAt);
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useCreateSpendRequest(kind: WalletKind, myId: number | null) {
  const qc = useQueryClient();
  return async (
    amount: number,
    item: string,
    type: "spend" | "gold" = "spend",
    opts?: { reserved?: boolean } // 시간창 밖 예약 담기 — 승인 흐름은 동일, 표시만 구분
  ) => {
    assertWritable(); // 📦 기록관이면 학생 쓰기를 막는다 (lib/archive)
    if (myId == null) throw new Error("로그인이 필요해요.");
    if (!item.trim()) throw new Error("사고 싶은 것을 적어주세요.");
    if (!Number.isInteger(amount) || amount <= 0) throw new Error("개수를 확인해주세요.");
    const docBody = {
      studentId: myId,
      amount,
      item: item.trim(),
      type,
      status: "pending" as const,
      createdAt: Date.now(),
      reserved: opts?.reserved ?? false,
    };
    const ref = await addDoc(collection(db(), COLL[kind]), docBody);
    pingInbox(myId, "shop"); // 📬 교사 종
    // 낙관적 캐시 반영 — 재조회가 끝나기 전에 연달아 신청해도 잔액 홀드에 즉시 잡힌다
    // (invalidate만으로는 refetch 공백 동안 이중 신청이 통과하는 버그가 있었음)
    qc.setQueryData<SpendRequest[]>(["spendRequests", kind, myId], (old) =>
      old ? [{ id: ref.id, ...docBody }, ...old] : old
    );
    void qc.invalidateQueries({ queryKey: ["spendRequests", kind, myId] });
  };
}

// ── 교사 전용 ────────────────────────────────────────────────────
export function usePendingRequests(kind: WalletKind, enabled: boolean) {
  return useQuery({
    queryKey: ["pendingRequests", kind],
    enabled,
    queryFn: async (): Promise<SpendRequest[]> => {
      const q = query(collection(db(), COLL[kind]), where("status", "==", "pending"));
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SpendRequest, "id">) }))
        .sort((a, b) => a.createdAt - b.createdAt); // 선착순
    },
    staleTime: 60 * 1000,
    // ⚠️ 앱 기본값은 창 전환 재조회 OFF라, 교사 화면을 열어둔 동안 들어온 신청이 새로고침
    //    전까지 안 보였다 (2026-10-20 실사례: 조수아 신청이 저장됐는데 승인 대기에 안 뜸).
    //    대기 목록만 예외 — 대기 문서만 걸러 읽어 1회 몇 건 수준이라 1분 폴링도 하루 수백 읽기.
    refetchOnWindowFocus: true,
    refetchInterval: 60 * 1000, // 탭이 백그라운드면 멈춘다(기본값)
  });
}

/**
 * 승인/반려 — runTransaction으로 원자 처리 (이중차감·음수잔액 방지):
 *   ① 요청 문서를 다시 읽어 아직 pending일 때만 진행 (더블클릭·낡은 목록 재승인 차단)
 *   ② 승인이면 잔액 문서를 읽어 부족하지 않을 때만 상태 갱신 + 잔액 반영
 * s1 이월·골드도 정적 JSON(silverRemaining·classGold)이 클라이언트에 있으므로
 * 트랜잭션 안에서 상한을 검증한다 — 대기 신청 2건 연속 승인으로 음수가 되는 것 방지.
 */
export function useDecideRequest(kind: WalletKind) {
  const qc = useQueryClient();
  return async (req: SpendRequest, approve: boolean) => {
    const d = db();
    const reqRef = doc(d, COLL[kind], req.id);
    const balRef = doc(d, COLL[kind], "0_balances");

    await runTransaction(d, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) throw new Error("신청을 찾을 수 없어요.");
      if (reqSnap.data().status !== "pending") throw new Error("이미 처리된 신청이에요.");

      if (!approve) {
        tx.update(reqRef, { status: "rejected", decidedAt: Date.now() });
        return;
      }

      if (req.type === "gold") {
        const balSnap = await tx.get(balRef);
        const bal = (balSnap.exists() ? balSnap.data() : {}) as Record<string, number>;
        const left = classGoldLeft(bal);
        if (left < req.amount)
          throw new Error(`학급 골드 부족으로 승인할 수 없어요 (남은 ${left}개).`);
        tx.set(balRef, { classGoldUsed: increment(req.amount) }, { merge: true });
      } else if (kind === "s2") {
        const balSnap = await tx.get(balRef);
        const cur = (balSnap.exists() ? (balSnap.data()[String(req.studentId)] as number) : 0) ?? 0;
        if (cur < req.amount) throw new Error(`잔액 부족 (현재 ${cur}개).`);
        tx.set(balRef, { [req.studentId]: increment(-req.amount) }, { merge: true });
      } else {
        // s1 이월: 잔여 = 정적 이월분 − 사용량 — 넘으면 승인 불가
        const balSnap = await tx.get(balRef);
        const used =
          (balSnap.exists() ? (balSnap.data()[String(req.studentId)] as number) : 0) ?? 0;
        const remaining = (getS1WalletOf(req.studentId)?.silverRemaining ?? 0) - used;
        if (remaining < req.amount)
          throw new Error(`이월 실버 부족으로 승인할 수 없어요 (남은 ${remaining}개).`);
        tx.set(balRef, { [req.studentId]: increment(req.amount) }, { merge: true });
      }
      tx.update(reqRef, { status: "approved", decidedAt: Date.now() });
    });

    void qc.invalidateQueries({ queryKey: ["pendingRequests", kind] });
    void qc.invalidateQueries({ queryKey: ["shopDecidedRecent"] });
    void qc.invalidateQueries({ queryKey: ["balances", kind] });
  };
}

/** 교사 수동 지급(적립): 여러 명 동시 지급 — 원장(인당 1건)·잔액·골드 재료를 한 트랜잭션으로.
 *  순차 쓰기였을 땐 중간에 끊기면 원장과 잔액이 어긋나고 재시도 시 이중 지급 위험이 있었다.
 *  (승인·차감과 동일한 원자성 — 전부 반영되거나 전부 안 되거나) */
export function useGrantSilver() {
  const qc = useQueryClient();
  return async (studentIds: number[], amount: number, note: string) => {
    if (!studentIds.length) throw new Error("지급할 학생을 골라주세요.");
    if (!Number.isInteger(amount) || amount <= 0) throw new Error("개수를 확인해주세요.");
    const d = db();
    await runTransaction(d, async (tx) => {
      for (const studentId of studentIds)
        tx.set(doc(collection(d, "coinTxns")), {
          studentId,
          amount,
          item: note || "교사 지급",
          type: "earn",
          status: "approved",
          createdAt: Date.now(),
        });
      tx.set(
        doc(d, "coinTxns", "0_balances"),
        Object.fromEntries(studentIds.map((sid) => [sid, increment(amount)])),
        { merge: true }
      );
      // 교사 수동 지급도 '학급 실버 25개 → 골드 1개' 적립 재료에 포함 (사용자 확정).
      // silverEarned에 누적해 두면 다음 자동 집계·정산의 grantMilestones가 골드로 환산한다.
      tx.set(
        doc(d, "dailyScores", "_cumulative"),
        {
          silverEarned: Object.fromEntries(
            studentIds.map((sid) => [String(sid), increment(amount)])
          ),
        },
        { merge: true }
      );
    });
    void qc.invalidateQueries({ queryKey: ["balances", "s2"] });
  };
}

/** 교사 실버 차감(−) — 잘못 지급 회수·규칙 위반 차감용.
 *  트랜잭션으로 잔액을 읽어 음수를 막고, 원장(type "adjust" = 차감 표시)과
 *  silverEarned(골드 적립 재료)도 함께 델타 반영해 지급의 완전한 역연산이 되게 한다. */
export function useDeductSilver() {
  const qc = useQueryClient();
  return async (studentId: number, amount: number, note: string) => {
    if (!Number.isInteger(amount) || amount <= 0) throw new Error("개수를 확인해주세요.");
    const d = db();
    const balRef = doc(d, "coinTxns", "0_balances");
    await runTransaction(d, async (tx) => {
      const snap = await tx.get(balRef);
      const cur = (snap.exists() ? (snap.data()[String(studentId)] as number) : 0) ?? 0;
      if (cur < amount) throw new Error(`잔액 부족 (현재 ${cur}개) — 차감할 수 없어요.`);
      tx.set(balRef, { [studentId]: increment(-amount) }, { merge: true });
      tx.set(doc(collection(d, "coinTxns")), {
        studentId,
        amount,
        item: note || "교사 차감",
        type: "adjust",
        status: "approved",
        createdAt: Date.now(),
      });
      tx.set(
        doc(d, "dailyScores", "_cumulative"),
        { silverEarned: { [String(studentId)]: increment(-amount) } },
        { merge: true }
      );
    });
    void qc.invalidateQueries({ queryKey: ["balances", "s2"] });
  };
}

/** 교사 실버 '사용' 차감 (여러 명 동시) — 상점 사용을 수동으로 기록·차감할 때.
 *  useDeductSilver(단일·s2·회수)와 달리 '구매(사용)' 의미라 silverEarned(골드 적립 재료)는
 *  건드리지 않는다(쓴 것은 번 것을 줄이지 않음). 지갑 선택:
 *   · s2(2학기): coinTxns/0_balances 잔액을 −amount (음수 방지)
 *   · s1(이월):  s1Spends/0_balances 사용량을 +amount (원장 원본은 정적 JSON — 남은 한도 초과 방지)
 *  한 트랜잭션에서 전원 검증 후 반영 — 한 명이라도 잔액 부족이면 전체 취소(원자적). */
export function useDeductMany() {
  const qc = useQueryClient();
  return async (
    kind: WalletKind,
    items: { studentId: number; amount: number }[],
    note: string
  ) => {
    const valid = items.filter((i) => Number.isInteger(i.amount) && i.amount > 0);
    if (!valid.length) throw new Error("차감할 학생과 개수를 입력해주세요.");
    const d = db();
    const coll = COLL[kind];
    const balRef = doc(d, coll, "0_balances");
    await runTransaction(d, async (tx) => {
      const snap = await tx.get(balRef);
      const bal = (snap.exists() ? snap.data() : {}) as Record<string, number>;
      // 1) 전원 잔액 검증 (쓰기 전에 모두 확인 — 한 명이라도 부족하면 전체 취소)
      for (const { studentId, amount } of valid) {
        const nm = studentById.get(studentId)?.name ?? `${studentId}번`;
        if (kind === "s2") {
          const cur = Number(bal[String(studentId)] ?? 0);
          if (cur < amount) throw new Error(`${nm}의 2학기 실버가 부족해요 (잔액 ${cur}개).`);
        } else {
          const original = getS1WalletOf(studentId)?.silverRemaining ?? 0;
          const used = Number(bal[String(studentId)] ?? 0);
          if (original - used < amount)
            throw new Error(`${nm}의 이월 실버가 부족해요 (남은 ${original - used}개).`);
        }
      }
      // 2) 원장 기록 (사용 = type "spend", 즉시 승인 상태)
      for (const { studentId, amount } of valid) {
        tx.set(doc(collection(d, coll)), {
          studentId,
          amount,
          item: note || "교사 차감(사용)",
          type: "spend",
          status: "approved",
          createdAt: Date.now(),
        });
      }
      // 3) 잔액 문서 반영 — s2는 잔액 −, s1은 사용량 +
      tx.set(
        balRef,
        Object.fromEntries(
          valid.map((i) => [String(i.studentId), increment(kind === "s2" ? -i.amount : i.amount)])
        ),
        { merge: true }
      );
    });
    void qc.invalidateQueries({ queryKey: ["balances", kind] });
    void qc.invalidateQueries({ queryKey: ["spendRequests"] });
  };
}

/** 교사 학급 골드 수동 조정(±) — 자동 적립과 별개로 classGoldBonus에 누적.
 *  트랜잭션으로 잔량을 읽어 음수(과다 감점)를 막는다. */
export function useAdjustClassGold() {
  const qc = useQueryClient();
  return async (delta: number) => {
    const d = db();
    const balRef = doc(d, "s1Spends", "0_balances");
    await runTransaction(d, async (tx) => {
      const snap = await tx.get(balRef);
      const u = (snap.exists() ? snap.data() : {}) as Record<string, number>;
      if (classGoldLeft(u) + delta < 0)
        throw new Error(`학급 골드가 부족해요 (현재 ${classGoldLeft(u)}개).`);
      tx.set(balRef, { classGoldBonus: increment(delta) }, { merge: true });
    });
    void qc.invalidateQueries({ queryKey: ["balances", "s1"] });
  };
}

/** 📬 알림 게시판용 — 최근 n일 안에 승인·반려한 신청 (decidedAt 단일 필드 범위 → 자동 색인으로 충분) */
export function useRecentDecided(days: number, enabled: boolean) {
  return useQuery({
    queryKey: ["shopDecidedRecent", days],
    enabled,
    queryFn: async (): Promise<(SpendRequest & { wallet: WalletKind; decidedAt?: number })[]> => {
      const since = Date.now() - days * 86400000;
      const make = (coll: string) => query(collection(db(), coll), where("decidedAt", ">=", since));
      const [a, b] = await Promise.all([getDocs(make("coinTxns")), getDocs(make("s1Spends"))]);
      const map = (snap: typeof a, wallet: WalletKind) =>
        snap.docs.map((d) => ({ id: d.id, wallet, ...(d.data() as Omit<SpendRequest, "id"> & { decidedAt?: number }) }));
      return [...map(a, "s2"), ...map(b, "s1")];
    },
    staleTime: 60 * 1000,
  });
}
