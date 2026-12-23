"use client";
// 🎒 학기말 마무리 — 방학식 전에 할 일을 한 화면에 (사용자 2026-12 "학기말 마무리 화면", 범위 '표준').
// 정산·감상문집·백업·잠금이 선생님 화면 여기저기에 있어 학기 끝에 하나씩 찾아가야 했다 → 순서대로 한 줄씩,
//   · 자동 확인: 남은 신청 건수·미반납 책·마지막 날 집계·마지막 정산·기록관 상태 (선생님 화면이 이미 읽는 것 재사용)
//   · 직접 체크: 모범어린이·감상문집·파일 보관·내년 준비 (`classData/wrapup.done.{항목}` = 체크한 시각)
// 읽기: 이 화면을 열 때 대기 신청·대출 중 책 건수만큼 + 문서 3건(정산·마지막 날 점수·체크) ≈ 10~30건.
//   오늘 운영을 이미 열었다면 대부분 캐시에서 온다. 쓰기: 체크할 때 1건. 실행(정산·백업·잠금)은 여기서 하지 않고 그 화면으로 보낸다.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { collection, deleteField, doc, getDoc, getDocs, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { shiftDate, todayKST, isWeekend } from "@/lib/date";
import { LAST_PERIOD, SEMESTER_LAST_DAY } from "@/lib/schedule";
import { teacherUrl } from "@/lib/navIndex";
import { archiveModeOf, isArchived } from "@/lib/archive";
import { usePendingSeatRequests } from "@/lib/query/seatChange";
import { usePendingRequests } from "@/lib/query/wallet";
import { lateDays, useActiveLoans } from "@/lib/query/library";
import { useAllAppeals } from "@/lib/query/appeals";
import { useHiddenNominations } from "@/lib/query/board";
import { useBestGroups, useMenuRequests } from "@/lib/query/classMeta";
import { useSettings } from "@/lib/query/settings";

export type WrapupKey = "requests" | "books" | "award" | "booklet" | "lastDay" | "settle" | "files" | "lock" | "next";
/** done 끝남 · todo 지금 할 수 있음 · later 아직 때가 아님(방학식 날·뒤) */
export type WrapupState = "done" | "todo" | "later";

export interface WrapupItem {
  key: WrapupKey;
  group: "미리 해 둘 것" | "방학식 날" | "마무리";
  title: string;
  detail: string;
  state: WrapupState;
  manual: boolean; // 직접 체크하는 항목
  warn?: string; // 알아 둘 점 (빨간 줄)
  links: { label: string; href: string }[];
}

const WRAPUP_KEY = ["wrapup"];
const wrapRef = () => doc(db(), "classData", "wrapup");
const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const dday = (to: string, from: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/** 오늘 운영의 한 줄·학기말 화면을 보여 줄 때 — 방학식 3주 전부터 2주 뒤까지 */
export function wrapupSeason(today = todayKST()): boolean {
  const left = dday(SEMESTER_LAST_DAY, today);
  return left <= 21 && left >= -14;
}

export function useWrapup(enabled: boolean) {
  const qc = useQueryClient();
  const today = todayKST();
  const last = SEMESTER_LAST_DAY;
  const reached = today >= last; // 방학식 날이 됨
  const { data: settings } = useSettings();
  const { data: seat } = usePendingSeatRequests(enabled);
  const { data: pendS2 } = usePendingRequests("s2", enabled);
  const { data: pendS1 } = usePendingRequests("s1", enabled);
  const { data: menuReqs } = useMenuRequests(enabled);
  const { data: appeals } = useAllAppeals(enabled);
  const { data: noms } = useHiddenNominations(enabled);
  const { data: loans } = useActiveLoans(enabled);
  const { data: bestGroups } = useBestGroups();
  // 마지막 날 점수 문서 — 방학식 날부터만 읽는다 (그 전엔 있을 수 없다). useDailyScores와 같은 캐시 키·같은 모양.
  const lastScores = useQuery({
    queryKey: ["dailyScores", last],
    enabled: enabled && reached,
    queryFn: async () => {
      const snap = await getDoc(doc(db(), "dailyScores", last));
      return snap.exists() ? snap.data() : null;
    },
    staleTime: 10 * 60 * 1000,
  });
  const { data: resets } = useQuery({
    queryKey: ["resetRequests"], // TodayBriefing·PasswordResetPanel과 같은 캐시
    enabled,
    queryFn: async () => (await getDocs(collection(db(), "resetRequests"))).docs.length,
    staleTime: 2 * 60 * 1000,
  });
  const { data: settled } = useQuery({
    queryKey: ["sessionSettled", LAST_PERIOD],
    enabled: enabled && reached,
    queryFn: async () => (await getDoc(doc(db(), "biweeklyScores", `session-${LAST_PERIOD}`))).exists(),
    staleTime: 5 * 60 * 1000,
  });
  const { data: done } = useQuery({
    queryKey: WRAPUP_KEY,
    enabled,
    queryFn: async (): Promise<Record<string, number>> => {
      const snap = await getDoc(wrapRef());
      return (snap.exists() ? (snap.data().done as Record<string, number> | undefined) : undefined) ?? {};
    },
    staleTime: 5 * 60 * 1000,
  });

  const setDone = async (key: WrapupKey, on: boolean) => {
    const prev = qc.getQueryData<Record<string, number>>(WRAPUP_KEY) ?? {};
    const next = { ...prev };
    if (on) next[key] = Date.now();
    else delete next[key];
    qc.setQueryData(WRAPUP_KEY, next); // 누르는 즉시 표시 — 실패하면 되돌린다
    try {
      await setDoc(wrapRef(), { done: { [key]: on ? next[key] : deleteField() } }, { merge: true });
    } catch (e) {
      qc.setQueryData(WRAPUP_KEY, prev);
      throw e;
    }
  };

  const ready = !!settings && done !== undefined;
  const checked = (k: WrapupKey) => !!done?.[k];
  const manualState = (k: WrapupKey): WrapupState => (checked(k) ? "done" : "todo");

  const nShop = (pendS2?.length ?? 0) + (pendS1?.length ?? 0) + (menuReqs?.length ?? 0);
  const nSeat = seat?.length ?? 0;
  const nAppeal = (appeals ?? []).filter((a) => a.status === "pending").length;
  const nHidden = (noms ?? []).filter((n) => !n.resolved).length;
  const nReset = resets ?? 0;
  const waiting = [
    nShop ? `상점 ${nShop}건` : "",
    nSeat ? `자리 ${nSeat}건` : "",
    nAppeal ? `이의제기 ${nAppeal}건` : "",
    nHidden ? `숨은 기여 ${nHidden}건` : "",
    nReset ? `비밀번호 ${nReset}건` : "",
  ].filter(Boolean);
  const out = (loans ?? []).filter((l) => !l.lost);
  const late = out.filter((l) => lateDays(l, today, settings?.holidays ?? []) > 0).length;
  const rankSaved = !!bestGroups?.[last];
  const aggregated = !!lastScores.data;
  // 방학 첫 평일 — 기록관을 끄면(off) 그날부터 평가·칭찬이 다시 열린다 (경고 문구에 쓴다)
  let firstVacationDay = shiftDate(last, 1);
  while (isWeekend(firstVacationDay)) firstVacationDay = shiftDate(firstVacationDay, 1);
  const mode = archiveModeOf(settings);
  const archivedNow = isArchived(settings, today);

  const items: WrapupItem[] = [
    {
      key: "requests",
      group: "미리 해 둘 것",
      title: "밀린 신청 처리하기",
      detail: waiting.length ? `기다리는 것 — ${waiting.join(" · ")}` : "기다리는 신청이 없어요.",
      state: waiting.length ? "todo" : "done",
      manual: false,
      links: [{ label: "처리할 일", href: "/inbox" }],
    },
    {
      key: "books",
      group: "미리 해 둘 것",
      title: "학급문고 책 돌려받기",
      detail: out.length ? `아직 대출 중 ${out.length}권${late ? ` (연체 ${late}권)` : ""}` : "대출 중인 책이 없어요.",
      state: out.length ? "todo" : "done",
      manual: false,
      links: [{ label: "학급문고", href: "/reading?v=library" }],
    },
    {
      key: "award",
      group: "미리 해 둘 것",
      title: "모범어린이 선정 마치기",
      detail: "추천 득표·선생님 평가까지 넣고 순위표를 확정했으면 체크해요.",
      state: manualState("award"),
      manual: true,
      links: [{ label: "모범어린이", href: teacherUrl("students", "award") }],
    },
    {
      key: "booklet",
      group: "미리 해 둘 것",
      title: "감상문집 만들기",
      detail: "출판용 모음집을 만들어 파일로 받아 두었으면 체크해요.",
      state: manualState("booklet"),
      manual: true,
      links: [{ label: "감상문집", href: "/reading?v=manage&s=print" }],
    },
    {
      key: "lastDay",
      group: "방학식 날",
      title: `마지막 날(${md(last)}) 모둠 순위 저장·집계`,
      detail: !reached
        ? "방학식 날 종회 때 해요 — 순위를 저장하면 집계까지 한 번에 돼요."
        : aggregated && rankSaved
          ? "순위 저장과 집계가 끝났어요."
          : `${rankSaved ? "순위는 저장됨" : "순위 아직"} · ${aggregated ? "집계됨" : "집계 아직"}`,
      state: !reached ? "later" : aggregated && rankSaved ? "done" : "todo",
      manual: false,
      links: [{ label: "오늘 운영", href: "/teacher#today-rank" }],
    },
    {
      key: "settle",
      group: "방학식 날",
      title: `마지막 정산 (${LAST_PERIOD}기)`,
      detail: settled
        ? `${LAST_PERIOD}기 정산이 끝났어요.`
        : "그 주 일요일이 지나 선생님 화면을 열면 자동으로 정산돼요. 방학식 날 바로 주려면 직접 ‘정산 실행’을 눌러요.",
      state: settled ? "done" : reached ? "todo" : "later",
      manual: false,
      warn: settled || mode !== "off" ? undefined : "한 번 정산하면 다시 계산하지 않아요 — 방학식 날 직접 하면 그 주말에 쓴 감상문은 이 정산에 들어가지 않아요.",
      links: [{ label: "정산", href: teacherUrl("students", "adjust", "settle") }],
    },
    {
      key: "files",
      group: "마무리",
      title: "올해 자료를 파일로 보관하기",
      detail: "학급 현황 CSV와 전체 백업 파일을 내려받아 구글 드라이브 등에 넣어 두었으면 체크해요.",
      state: manualState("files"),
      manual: true,
      links: [
        { label: "전체 백업", href: teacherUrl("settings", undefined, "backup") },
        { label: "CSV", href: `${teacherUrl("settings", undefined, "export")}#set-csv` },
      ],
    },
    {
      key: "lock",
      group: "마무리",
      title: "방학 동안 닫기 — 기록관",
      detail:
        mode === "off"
          ? "기록관이 꺼져 있어요 — 방학에도 평가·칭찬·감상문 쓰기가 열려 있어요."
          : archivedNow
            ? `기록관이 켜졌어요 — 아이들은 보기만 해요.${settings?.usageLocked ? "" : " ‘사용 잠금’도 켜 두면 상점·자리는 규칙에서도 막혀요."}`
            : `${md(shiftDate(last, 1))}부터 자동으로 기록관이 돼요 — 평가·칭찬·상점·자리·감상문 쓰기가 닫히고, 아이들은 지난 기록을 계속 볼 수 있어요.`,
      state: mode === "off" ? "todo" : "done",
      manual: false,
      warn:
        mode === "off"
          ? `방학 평일(${md(firstVacationDay)}부터)에도 평가를 내면 점수가 쌓여요 — 기록관을 ‘자동’으로 돌리거나 공휴일 칸에 방학 날짜를 넣어 주세요.`
          : undefined,
      links: [
        { label: "기록관 설정", href: `${teacherUrl("settings", undefined, "rules")}#set-archive` },
        { label: "사용 잠금", href: `${teacherUrl("settings", undefined, "rules")}#set-lock` },
      ],
    },
    {
      key: "next",
      group: "마무리",
      title: "올해 기록 남기기 · 내년 준비",
      detail:
        "올해 아이들 기록은 이 주소에 그대로 남아, 아이들이 계속 들어와 볼 수 있어요. 내년 새 반은 새 공간(새 주소)에서 따로 시작해요 — 새 명단과 개학일이 정해지면 알려 주세요.",
      state: manualState("next"),
      manual: true,
      links: [],
    },
  ];

  const total = items.length;
  const doneCount = items.filter((i) => i.state === "done").length;
  const nowCount = items.filter((i) => i.state === "todo").length;
  return { ready, items, total, doneCount, nowCount, daysLeft: dday(last, today), lastDay: last, setDone, checked };
}
