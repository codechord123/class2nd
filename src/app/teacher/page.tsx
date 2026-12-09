"use client";
// 교사 탭 — 평가 척도 설정(요구사항 Q3: 교사가 수정 가능) + 일일 집계 실행.
// 집계는 교사만 원시 평가(하루 최대 50문서)를 읽고, 학생들은 결과 문서만 읽는다.
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "@/stores/session";
import { useSettings, usePatchSettings, fetchFreshSettings } from "@/lib/query/settings";
import { DEFAULT_LIBRARIANS } from "@/lib/query/library";
import { useQueryClient } from "@tanstack/react-query";
import { aggregateDate, payVacationReading, type AggregateResult } from "@/lib/aggregate";
import { teacherPermissionHint } from "@/lib/auth";
import { runAutoTasks } from "@/lib/autoRun";
import { runDailyAutoBackup } from "@/lib/backup";
import { todayKST, weekOfDate } from "@/lib/date";
import { studentById, students } from "@/lib/roster";
import {
  usePendingSeatRequests,
  useDecideSeatRequest,
  findOccupant,
  useSchedule,
  requestWhen,
} from "@/lib/query/seatChange";
import { useBestGroups, useSetBestGroup } from "@/lib/query/classMeta";
import LinksEditor from "@/components/teacher/LinksEditor";
import { TeacherMemoWidget, BiweeklySettlePanel, BonusPanel } from "@/components/teacher/MemoAndSettle";
import PasswordResetPanel from "@/components/teacher/PasswordResetPanel";
import ReadingAdjustPanel from "@/components/teacher/ReadingAdjustPanel";
import { SilverAdjustPanel, GoldAdjustPanel } from "@/components/teacher/AdjustPanels";
import TransferPanel from "@/components/teacher/TransferPanel";
import SeatSwapPanel from "@/components/teacher/SeatSwapPanel";
import CoinAuditPanel from "@/components/teacher/CoinAuditPanel";
import TurtleEventPanel from "@/components/teacher/TurtleEventPanel";
import ClassDashboard from "@/components/teacher/ClassDashboard";
import UiTextPanel from "@/components/teacher/UiTextPanel";
import TabConfigPanel from "@/components/teacher/TabConfigPanel";
import BackupPanel from "@/components/teacher/BackupPanel";
import BookletExportPanel from "@/components/teacher/BookletExportPanel";
import StudyPrintPanel from "@/components/teacher/StudyPrintPanel";
import CsvExportPanel from "@/components/teacher/CsvExportPanel";
import DailyReportPanel from "@/components/teacher/DailyReportPanel";
import TodaySubmissionsPanel from "@/components/teacher/TodaySubmissionsPanel";
import SampleDataPanel from "@/components/teacher/SampleDataPanel";
import BetaResetPanel from "@/components/teacher/BetaResetPanel";
import BannerEditor from "@/components/teacher/BannerEditor";
import { BETA_END } from "@/components/BetaBanner";
import ScoreDiagnosisPanel from "@/components/teacher/ScoreDiagnosisPanel";
import BulkRecalcPanel from "@/components/teacher/BulkRecalcPanel";
import { SkeletonPage } from "@/components/ui/Skeleton";
import Card from "@/components/ui/Card";
import SegmentedControl from "@/components/ui/SegmentedControl";
import ModelStudentPanel from "@/components/teacher/ModelStudentPanel";
import SideSections from "@/components/ui/SideSections";
import Button from "@/components/ui/Button";
import NumberStepper from "@/components/ui/NumberStepper";
import { RankPointsEditor } from "@/components/teacher/SettingsEditors";
import PeerCriteriaEditor from "@/components/teacher/PeerCriteriaEditor";
import AppealPanel from "@/components/teacher/AppealPanel";
import ComplimentModerationPanel from "@/components/teacher/ComplimentModerationPanel";
import EventBoostPanel from "@/components/teacher/EventBoostPanel";
import BestPlayerRecalcPanel from "@/components/teacher/BestPlayerRecalcPanel";
import HiddenContributionPanel from "@/components/teacher/HiddenContributionPanel";
import TodayBriefing from "@/components/teacher/TodayBriefing";
import AttendancePanel from "@/components/team/AttendancePanel";
import S1MergePanel from "@/components/teacher/S1MergePanel";
import TeacherLogPanel from "@/components/teacher/TeacherLogPanel";
import MoodPanel from "@/components/teacher/MoodPanel";
import { revealPanel } from "@/lib/revealPanel";
import DuplicateReportPanel from "@/components/teacher/DuplicateReportPanel";
import { requestWindowLabel } from "@/lib/requestWindow";
import { useFeedback } from "@/components/ui/Feedback";
import { SEMESTER_START, TOTAL_WEEKS } from "@/lib/schedule";
import type { ClassSettings } from "@/types";

type TTab = "today" | "students" | "log" | "settings";

// useSearchParams는 Suspense 안에서 (정적 빌드 요구사항)
export default function TeacherPageRoute() {
  return (
    <Suspense fallback={<SkeletonPage />}>
      <TeacherPage />
    </Suspense>
  );
}

function TeacherPage() {
  const { role } = useSession();
  const { data: settings } = useSettings();
  const patchSettings = usePatchSettings();
  const qc = useQueryClient();

  // 교사 화면 — 2026-11 재설계: 탭 줄 대신 사이드바 '선생님' 메뉴가 ?t= 로 고른다.
  //   오늘 운영(출결·자리 승인·제출·순위·집계) / 학생·점수(현황판·리포트·보정 전부) / 일지·감정 / 설정
  //   편지는 '할 일(/inbox)'로 옮겼다 — 받은 편지·보내기·태그가 한 곳에.
  const router = useRouter();
  const tParam = useSearchParams().get("t");
  const tTab: TTab = tParam === "students" || tParam === "log" || tParam === "settings" ? tParam : "today";
  const tabUrl = (x: string) => {
    const k = x === "status" || x === "manage" ? "students" : x;
    return k === "today" ? "/teacher" : `/teacher?t=${k}`;
  };
  const setTTab = (x: string) => router.push(tabUrl(x));
  // 학생·점수 안의 3단 — 이의제기·숨은 기여로 들어오면 '점수 보정'을 먼저
  const hash0 = typeof window !== "undefined" ? window.location.hash : "";
  const [setSec, setSetSec] = useState<"rules" | "eval" | "notice" | "accounts" | "seats" | "export" | "backup" | "etc">(() =>
    hash0 === "#panel-password" ? "accounts" : "rules"
  );
  const [adjSec, setAdjSec] = useState<"appeal" | "bonus" | "reading" | "money" | "settle">("appeal");
  const [logView, setLogView] = useState<"log" | "mood">(() => (hash0 === "#panel-mood" ? "mood" : "log"));
  const [sView, setSView] = useState<"board" | "report" | "adjust" | "check" | "award">(() =>
    typeof window !== "undefined" && /panel-(appeal|hidden)/.test(window.location.hash) ? "adjust" : "board"
  );
  const [date, setDate] = useState(todayKST());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AggregateResult | null>(null);
  const [msg, setMsg] = useState("");
  const { toast, confirm } = useFeedback();

  // 설정 드래프트 — null이면 서버값 사용, 편집 시 모듈형 컨트롤이 직접 값 조작
  const [dRank, setDRank] = useState<number[] | null>(null);
  const [dQuota, setDQuota] = useState<number | null>(null);
  const [dCharLimit, setDCharLimit] = useState<number | null>(null);
  const [dSeat, setDSeat] = useState<number | null>(null);
  const [dSeatDay, setDSeatDay] = useState<number | null>(null);
  const [dOpen, setDOpen] = useState<number | null>(null);
  const [dClose, setDClose] = useState<number | null>(null);
  const [dPresident, setDPresident] = useState<number | null | undefined>(undefined); // undefined=미편집
  const [dHolidays, setDHolidays] = useState<string | null>(null); // 공휴일 목록 편집 (줄바꿈 구분)
  const [dLockNote, setDLockNote] = useState<string | null>(null); // 사용 잠금 안내 문구 편집
  const [lockBusy, setLockBusy] = useState(false);
  const [lettersBusy, setLettersBusy] = useState(false);
  const [themeBusy, setThemeBusy] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  const isTeacher = role === "teacher";
  const { data: pendSeat } = usePendingSeatRequests(isTeacher);
  const decideSeat = useDecideSeatRequest();


  // 자리 교환을 반영한 오늘 배치 — 순위 저장 시 기록하는 의장이 실제 자리와 맞게
  const todaySchedule = useSchedule(weekOfDate(date, SEMESTER_START, TOTAL_WEEKS), date);
  const { data: bestGroups } = useBestGroups();
  const setBestGroup = useSetBestGroup();
  const [bestRanking, setBestRanking] = useState<number[]>([]); // 누른 순서 = 1위→5위

  // 개요 카드 등에서 /teacher#panel-... 로 들어오면 그 패널까지 데려다준다
  // (탭만 맞춰도 접힌 <details> 안이거나 화면 밖이면 아무 일도 없어 보인다)
  const HASH_TAB: Record<string, TTab | "inbox"> = {
    "panel-letters": "inbox",
    "panel-log": "log",
    "panel-mood": "log",
    "panel-appeal": "students",
    "panel-hidden": "students",
    "panel-seat-approve": "today",
    "panel-password": "settings",
  };
  useEffect(() => {
    if (role !== "teacher") return;
    const id = window.location.hash.replace(/^#/, "");
    const tab = HASH_TAB[id];
    if (!tab) return;
    // 렌더 중 동기 setState를 피해 다음 프레임에 — revealPanel도 그때 패널을 찾는다
    const t = requestAnimationFrame(() => {
      if (tab === "inbox") return router.replace("/inbox#letters");
      if (tab !== tTab) router.replace(`${tabUrl(tab)}#${id}`);
      revealPanel(id);
    });
    return () => cancelAnimationFrame(t);
    // 마운트 시 한 번만 — 해시는 그대로 두어 새로고침해도 같은 자리로 온다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  // 📚 사서 명단 자가 치유 — 화면은 기본값(이다인·이채연)을 보여 주지만 설정 문서에 librarians가
  // 없으면 규칙(isLibrarian)이 사서의 빌려주기·반납을 전부 거부했다 (2026-11 '반납이 안 돼요' 원인).
  // 교사 화면이 열릴 때 비어 있으면 기본값을 한 번 저장한다 (규칙 쪽에도 같은 기본값 폴백 있음).
  // 🛒 같은 이유로 usageLocked가 문서에 없으면 (게시 전) 규칙이 학생 상점 신청을 '전부' 거부했다 —
  //    화면은 '열림'인데 저장이 막혀 "신청이 안 돼요"가 됐다. 비어 있으면 false를 한 번 저장한다.
  useEffect(() => {
    if (role !== "teacher" || !settings || settings.usageLocked !== undefined) return;
    void patchSettings({ usageLocked: false }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, settings]);
  useEffect(() => {
    if (role !== "teacher" || !settings || settings.librarians !== undefined) return;
    void patchSettings({ librarians: DEFAULT_LIBRARIANS }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, settings]);

  // 자동 집계·정산: 교사 화면이 열리면 밀린 하루 집계(자정 기준)와 끝난 세션 정산을 자동 처리
  const autoRan = useRef(false);
  useEffect(() => {
    if (!settings || role !== "teacher" || autoRan.current) return;
    autoRan.current = true;
    // 🗄 일일 자동 백업 — 그날 첫 교사 접속이면 이 기기에 JSON 스냅샷 저장 (최근 14일 보관).
    // 집계와 독립(병렬) 실행, 실패는 조용히 넘어감(다음 접속 때 재시도) — 수동 버튼 상시 가능.
    void runDailyAutoBackup()
      .then((meta) => {
        if (meta)
          toast(
            `🗄 오늘의 자동 백업 완료 — 문서 ${meta.docCount}개를 이 기기에 저장했어요 (관리 도구 → 전체 백업에서 파일로 내려받기 가능)`,
            "success"
          );
      })
      .catch(() => {});
    runAutoTasks(settings)
      .then((r) => {
        if (!r) return;
        if (r.aggregatedDates.length) {
          for (const dt of r.aggregatedDates)
            void qc.invalidateQueries({ queryKey: ["dailyScores", dt] });
          void qc.invalidateQueries({ queryKey: ["cumulativeScores"] });
          toast(
            `🤖 밀린 일일 집계 자동 완료: ${r.aggregatedDates.map((dt) => dt.slice(5)).join(", ")}`,
            "success"
          );
        }
        if (r.settledPeriods.length) {
          void qc.invalidateQueries({ queryKey: ["balances", "s2"] });
          void qc.invalidateQueries({ queryKey: ["cumulativeScores"] });
          toast(
            `🏆 ${r.settledPeriods.map((p) => `${p}기`).join("·")} 세션 보상 자동 정산 완료!`,
            "success"
          );
        }
        if (r.redoneDates.length) {
          for (const dt of r.redoneDates)
            void qc.invalidateQueries({ queryKey: ["dailyScores", dt] });
          void qc.invalidateQueries({ queryKey: ["cumulativeScores"] });
          // 자가 점검이 찾은 날짜는 아래 🩺 토스트로 따로 알림 — 여기선 삭제 예약분만
          const deleted = r.redoneDates.filter((dt) => !(r.healedDates ?? []).includes(dt));
          if (deleted.length)
            toast(
              `♻️ 감상문 삭제 반영 재집계: ${deleted.map((dt) => dt.slice(5)).join(", ")}`,
              "success"
            );
        }
        if (r.healedDates?.length)
          toast(
            `🔍 독서 점수 자가 점검: ${r.healedDates.map((dt) => dt.slice(5)).join(", ")}에서 감상문 수와 점수가 안 맞아 자동으로 바로잡았어요`,
            "success"
          );
        if (r.cumDrift?.length)
          toast(
            `⚖️ 주간 정합 점검: ${r.cumDrift.map((x) => `${x.name}(${x.diff > 0 ? "+" : ""}${x.diff})`).join(", ")} — 누적이 일별 합계와 달라요. 점수 관리 → 점수 진단에서 확인·보정해주세요`,
            "warn"
          );
        if (r.missedRankDates.length)
          toast(
            `⚠️ 순위 미선정으로 순위 점수 0점 처리된 날: ${r.missedRankDates
              .map((dt) => dt.slice(5))
              .join(", ")} — 점수·집계에서 날짜 선택 후 순위 저장→재집계하면 반영돼요`,
            "warn"
          );
        if (r.clickGold)
          toast(
            `🎉 거북이 응원 10,000번 달성 — 깜짝 이벤트! 학급 골드 +${r.clickGold} 지급 (아이들에게 발표해 주세요)`,
            "success"
          );
        if (r.vacationRead) {
          void qc.invalidateQueries({ queryKey: ["cumulativeScores"] });
          void qc.invalidateQueries({ queryKey: ["balances", "s2"] });
          toast(
            `🐢 독서 점수 방식 전환: 예전 방학 적립분(${r.vacationRead.students}명 ${r.vacationRead.points}점)을 정리하고 일일 점수(+2/편)로 다시 넣었어요`,
            "success"
          );
        }
        if (r.readMigratedDates?.length) {
          for (const dt of r.readMigratedDates)
            void qc.invalidateQueries({ queryKey: ["dailyScores", dt] });
          void qc.invalidateQueries({ queryKey: ["cumulativeScores"] });
          toast(
            `🐢 독서 점수 재계산 완료 (${r.readMigratedDates.length}일): ${r.readMigratedDates.map((dt) => dt.slice(5)).join(", ")} — 감상문 +2/편이 그날 점수에 들어갔어요`,
            "success"
          );
        }
        if (r.groupCumMigrated) {
          void qc.invalidateQueries({ queryKey: ["cumulativeScores"] });
          void qc.invalidateQueries({ queryKey: ["dailyScores", todayKST()] });
          toast("📊 모둠 대항전 누적이 새 회계(누적 모둠 점수)로 자동 전환됐어요.", "success");
        }
        if (r.skippedRange)
          toast(
            `⚠️ ${r.skippedRange.days}일치(${r.skippedRange.from}~${r.skippedRange.to})는 소급 상한(14일)을 넘어 자동 집계에서 제외됐어요 — 필요하면 날짜별 수동 집계로 처리하세요`,
            "warn"
          );
      })
      .catch((e: unknown) => {
        // 자동 집계 실패를 조용히 삼키면 점수가 밀린 채 아무도 모른다 — 반드시 알린다
        toast(
          `⚠️ 자동 집계·정산 실패: ${
            teacherPermissionHint(e) ?? `${e instanceof Error ? e.message : String(e)} — 점수·집계 탭에서 수동 실행해주세요`
          }`,
          "error"
        );
      });
  }, [settings, role, qc, toast]);

  if (role !== "teacher") {
    return (
      <section className="rounded-card border border-ink-200 bg-white p-4 shadow-card">
        <p className="text-sm text-ink-500">🔒 선생님만 들어올 수 있는 곳이에요.</p>
      </section>
    );
  }
  if (!settings) return <SkeletonPage />;

  async function runAggregate() {
    setBusy(true);
    setMsg("");
    try {
      const r = (await aggregateDate(date, settings!))!; // 수동 실행은 skipIfEmpty 없음 — 항상 결과 반환
      // 독서 점수(총 권수×2)도 이때 함께 자동 반영 — 감상문 쓴 날짜를 따로 집계할 필요 없음
      await payVacationReading().catch(() => null);
      setResult(r);
      // 집계 결과 캐시 무효화 — 다음 조회 때 새 문서를 읽는다
      void qc.invalidateQueries({ queryKey: ["dailyScores", date] });
      void qc.invalidateQueries({ queryKey: ["cumulativeScores"] });
      const noBest = Object.keys(r.groupRanks).length === 0;
      const streakNames = Object.entries(r.missionStreakBonus ?? {})
        .map(([gid, n]) => `${gid}모둠 +${n}`)
        .join(", ");
      setMsg(
        `✅ ${date} 집계 완료 — 평가 ${r.evaluatorCount}명 제출` +
          (noBest ? " · ⚠️ 오늘의 모둠 미선정(순위 점수 0점) — 아래에서 선정 후 재집계하세요" : "") +
          (streakNames ? ` · 🔥 미션 연속 팀 보너스: ${streakNames}점` : "")
      );
    } catch (e) {
      setMsg(
        `⚠️ 집계 실패: ${teacherPermissionHint(e) ?? (e instanceof Error ? e.message : String(e))}`
      );
    } finally {
      setBusy(false);
    }
  }

  // 🔒 사용 잠금 즉시 토글 — 전체 설정 저장을 기다리지 않고 바로 반영 (급한 잠금/해제)
  async function toggleUsageLock() {
    if (lockBusy || !settings) return;
    setLockBusy(true);
    try {
      // 서버의 지금 값 기준으로 뒤집는다 — 다른 기기에서 바꿨는데 이 화면이 낡았으면
      // 화면 표시와 반대로 저장되는 일이 있었다(실사례). 바꾼 키만 저장(전체 덮어쓰기 금지).
      const fresh = await fetchFreshSettings(qc);
      const usageLocked = !fresh.usageLocked;
      const note = (dLockNote ?? fresh.usageLockNote ?? "").trim();
      await patchSettings(note ? { usageLocked, usageLockNote: note } : { usageLocked });
      setMsg(usageLocked ? "🔒 학생 사용을 잠갔어요." : "🔓 학생 사용을 다시 열었어요.");
    } catch (e) {
      setMsg(`⚠️ 저장 실패: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setLockBusy(false);
    }
  }

  // 🎨 학급 화면 테마 — 행사에 맞춰 켜고 끈다 (학생 화면은 다음에 열 때 바뀜)
  async function setClassTheme(theme: "default" | "riviera") {
    if (!settings || themeBusy || (settings.theme ?? "default") === theme) return;
    setThemeBusy(true);
    try {
      await patchSettings({ theme });
      setMsg(theme === "riviera" ? "🌊 바닷마을 테마를 켰어요." : "기본 테마로 돌렸어요.");
    } catch (e) {
      setMsg(`⚠️ 저장 실패: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setThemeBusy(false);
    }
  }

  async function toggleLetters() {
    if (!settings || lettersBusy) return;
    setLettersBusy(true);
    try {
      const fresh = await fetchFreshSettings(qc);
      const lettersOpen = fresh.lettersOpen === false;
      await patchSettings({ lettersOpen });
      setMsg(lettersOpen ? "💌 우체통을 열었어요." : "🔒 우체통을 닫았어요.");
    } catch (e) {
      setMsg(`⚠️ 저장 실패: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setLettersBusy(false);
    }
  }

  async function saveAll() {
    // 이 폼이 다루는 키만 저장 — 전체를 다시 쓰면 다른 기기에서 바꾼 잠금·우체통·테마 등이
    // 이 화면의 낡은 값으로 되돌아간다 (2026-11 실사례: '잠금/우체통 스위치가 잘 안 돼')
    const next: Partial<ClassSettings> = {
      rankPoints: dRank ?? settings!.rankPoints,
      weeklyReadingQuota: dQuota ?? settings!.weeklyReadingQuota,
      readingCharLimit: dCharLimit ?? settings!.readingCharLimit,
      seatChangeCost: dSeat ?? settings!.seatChangeCost,
      seatDayCost: dSeatDay ?? settings!.seatDayCost ?? 5,
      requestOpenHour: dOpen ?? settings!.requestOpenHour,
      requestCloseHour: dClose ?? settings!.requestCloseHour,
      presidentId: dPresident !== undefined ? dPresident : (settings!.presidentId ?? null),
      holidays:
        dHolidays != null
          ? dHolidays
              .split(/[\n,]/)
              .map((s) => s.trim())
              .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s))
              .sort()
          : (settings!.holidays ?? []),
    };
    try {
      await patchSettings(next);
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1600);
      setMsg("✅ 설정이 저장되었습니다.");
    } catch (e) {
      setMsg(`⚠️ 저장 실패: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return (
    <div className="space-y-4">

      {/* 👥 학생·점수 — 현황판(학생 표·상세) → 리포트 → 점수 보정 전부 → 진단·재계산 (예전 '현황·리포트'+'점수 관리') */}
      {tTab === "students" && (<>
        <SegmentedControl
          tabs={[
            { key: "board", label: "현황판" },
            { key: "report", label: "리포트" },
            { key: "adjust", label: "점수 보정" },
            { key: "check", label: "점검·재계산" },
            { key: "award", label: "모범어린이" },
          ]}
          active={sView}
          onChange={setSView}
        />
        {sView === "board" && <ClassDashboard view="status" />}
        {sView === "award" && <ModelStudentPanel />}
        {sView === "report" && <DailyReportPanel date={date} onDateChange={setDate} />}
        {sView === "adjust" && (
          <SideSections
            sections={[
              { key: "appeal", label: "이의제기·숨은 기여", desc: "학생이 올린 것 처리" },
              { key: "bonus", label: "보너스·이벤트", desc: "개인 보너스·점수 배수·베플" },
              { key: "reading", label: "독서 보정", desc: "권수 보정·중복 감상문" },
              { key: "money", label: "실버·골드", desc: "지급·차감·학급 골드" },
              { key: "settle", label: "정산·이관", desc: "2주 정산·1학기 실버 합치기" },
            ]}
            active={adjSec}
            onChange={setAdjSec}
          >
            {adjSec === "appeal" && (
              <>
                <div id="panel-appeal">
                  <AppealPanel />
                </div>
                <div id="panel-hidden">
                  <HiddenContributionPanel />
                </div>
              </>
            )}
            {adjSec === "bonus" && (
              <>
                <BonusPanel />
                <EventBoostPanel />
                <BestPlayerRecalcPanel />
              </>
            )}
            {adjSec === "reading" && (
              <>
                <ReadingAdjustPanel />
                <DuplicateReportPanel />
              </>
            )}
            {adjSec === "money" && (
              <>
                {/* 현황판에 섞여 있던 골드 ±·전원 지급·여러 명 차감을 여기로 — 현황판은 '보기'만 */}
                <ClassDashboard view="money" />
                <SilverAdjustPanel />
                <GoldAdjustPanel />
              </>
            )}
            {adjSec === "settle" && (
              <>
                <BiweeklySettlePanel />
                <S1MergePanel />
              </>
            )}
          </SideSections>
        )}
        {sView === "check" && (
          <>
            <ScoreDiagnosisPanel />
            <BulkRecalcPanel />
          </>
        )}
      </>)}

      {/* 📔 일지·감정 — 일지(쓰기·모아보기·메모장) / 감정(오늘·지도·통계) 두 일을 나눠서 (예전엔 한 줄로 2,700px) */}
      {tTab === "log" && (
        <div className="space-y-4">
          <SegmentedControl
            tabs={[
              { key: "log", label: "일지" },
              { key: "mood", label: "감정" },
            ]}
            active={logView}
            onChange={setLogView}
          />
          {logView === "mood" && (
            <div id="panel-mood" className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
              <MoodPanel onGoLetters={() => router.push("/inbox#letters")} />
            </div>
          )}
          {logView === "log" && (
            // 넓은 화면: 쓰기 | 모아보기 나란히 (한 화면에), 메모장은 아래 전체 폭
            <div id="panel-log" className="grid items-start gap-4 xl:grid-cols-2">
              <TeacherLogPanel />
              <div className="xl:col-span-2">
                <TeacherMemoWidget />
              </div>
            </div>
          )}
        </div>
      )}

      {tTab === "today" && (<>
      {/* 📋 오늘 할 일 — 흩어진 대기 항목 한 줄 요약 + 규칙 미게시·순위 미선정 경고 */}
      <TodayBriefing
        onGo={(t, anchor) => {
          if (anchor && /panel-(appeal|hidden)/.test(anchor)) {
            setSView("adjust");
            setAdjSec("appeal");
          }
          if (anchor === "panel-password") setSetSec("accounts");
          setTTab(t);
          if (anchor) revealPanel(anchor); // 탭 렌더를 기다렸다가 펼치고 스크롤
        }}
      />


      {/* 하루 흐름: 왼쪽(아침) 출결·자리 승인 / 오른쪽(종회) 순위 저장·집계 — 한 화면에 */}
      <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="space-y-4">
      {/* 🙋 출결 — 결석을 먼저 찍어야 할 일 완주·모둠 보너스·뽑기가 맞는다 (예전엔 모둠 화면에 있었다) */}
      <AttendancePanel />
      {/* 🎫 자리 변경 승인 — 매일 처리하는 일이라 오늘 운영으로 (예전엔 설정·기타 맨 아래에 숨어 있었다) */}
      {!!pendSeat?.length && (
      <section id="panel-seat-approve" className="rounded-card border border-ink-200 bg-white p-5">
        <h2 className="text-lg font-bold">
          🎫 자리 변경 승인 대기{" "}
          <span className="text-sm font-normal text-ink-400">({pendSeat?.length ?? 0}건)</span>
        </h2>
        {!pendSeat?.length && <p className="mt-2 text-sm text-ink-400">대기 중인 신청이 없어요.</p>}
        <ul className="mt-3 space-y-2">
          {pendSeat?.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-btn border border-ink-200 bg-white px-3.5 py-2.5"
            >
              <span className="flex min-w-0 items-center gap-2 text-[15px]">
                <span className="shrink-0 rounded bg-brand-weak px-1.5 py-0.5 text-[12px] font-bold text-brand-strong">
                  {studentById.get(r.studentId)?.name}
                </span>
                <span className="truncate text-ink-800">
                  → <b>{requestWhen(r)} {r.targetGroup}모둠</b> {r.targetRole} 지킴이
                </span>
                {(() => {
                  // 같은 자리를 먼저 신청한 친구가 있으면 순서를 알려 준다 (승인 순서가 곧 결과)
                  const earlier = pendSeat.find(
                    (x) =>
                      x.id !== r.id &&
                      x.week === r.week &&
                      x.date === r.date &&
                      x.targetGroup === r.targetGroup &&
                      x.targetRole === r.targetRole &&
                      x.createdAt < r.createdAt
                  );
                  return earlier ? (
                    <span className="shrink-0 rounded bg-warn-weak px-1.5 py-0.5 text-[11px] font-bold text-warn">
                      ⚠️ 같은 자리 먼저 신청: {studentById.get(earlier.studentId)?.name}
                    </span>
                  ) : null;
                })()}
              </span>
              <span className="flex gap-1.5">
                <button
                  onClick={() =>
                    void (async () => {
                      try {
                        const occ = await findOccupant(r.week, r.targetGroup, r.targetRole, r.date);
                        // 🈳 빈 역할(4명 모둠의 공석)은 맞바꿀 상대가 없다 — 승인하면 실버만
                        // 빠지고 자리는 그대로이므로 승인 자체를 막는다 (2026-08-19).
                        if (occ == null) {
                          toast(
                            `🈳 ${r.targetGroup}모둠 ${r.targetRole} 자리는 비어 있어요 — 맞바꿀 친구가 없어 승인할 수 없습니다. 반려해주세요.`,
                            "warn"
                          );
                          return;
                        }
                        const cost = r.date ? (settings!.seatDayCost ?? 5) : settings!.seatChangeCost;
                        const done = await decideSeat(r, true, occ ?? undefined, cost);
                        toast(
                          done
                            ? `✅ 승인${r.date ? ` (${requestWhen(r)})` : ""}: ${studentById.get(r.studentId)?.name} ↔ ${occ ? studentById.get(occ)?.name : "빈자리"} 교환 · 실버 ${cost}개 차감`
                            : "이미 처리된 신청이에요."
                        );
                      } catch (e) {
                        toast(`⚠️ ${e instanceof Error ? e.message : "승인 실패"}`, "error");
                      }
                    })()
                  }
                  className="press rounded-btn bg-success px-4 py-2 text-sm font-bold text-white"
                >
                  승인(자리 교환)
                </button>
                <button
                  onClick={() =>
                    void decideSeat(r, false).then(
                      () => toast("반려 처리했어요."),
                      (e: Error) => toast(`⚠️ ${e.message}`, "error")
                    )
                  }
                  className="press rounded-btn border border-danger/40 bg-white px-4 py-2 text-sm font-bold text-danger"
                >
                  반려
                </button>
              </span>
            </li>
          ))}
        </ul>
      </section>

      )}

      </div>
      {/* 종회 루틴: ① 순위 저장 → ② 집계 실행 */}
      <div className="space-y-4">

      {/* 오늘의 모둠 순위(1~5위) 선정 */}
      <section className="rounded-card border border-ink-200 bg-white p-4 shadow-card">
        <h2 className="text-lg font-bold">👑 오늘의 모둠 순위</h2>
        <p className="mt-1 text-xs text-ink-600">
          잘한 순서대로 눌러주세요 (1위→5위) — 순위대로 5·4·3·2·1점, <b>1위는 +1점 더</b>.
          <b>저장하면 그날 집계까지 자동 실행</b>돼 바로 점수에 반영돼요.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {[1, 2, 3, 4, 5].map((g) => {
            const pos = bestRanking.indexOf(g);
            return (
              <button
                key={g}
                onClick={() =>
                  setBestRanking(
                    pos >= 0 ? bestRanking.filter((x) => x !== g) : [...bestRanking, g]
                  )
                }
                className={`press rounded-btn border px-3 py-2 text-sm font-bold ${
                  pos === 0
                    ? "border-warn bg-warn text-white"
                    : pos > 0
                      ? "border-brand bg-brand text-white"
                      : "border-ink-200 bg-white text-ink-600"
                }`}
              >
                {pos >= 0 && `${pos + 1}위 · `}
                {g}모둠
              </button>
            );
          })}
          <button
            onClick={() =>
              void (async () => {
                if (bestRanking.length === 0) {
                  toast("먼저 모둠을 순서대로 눌러주세요.", "warn");
                  return;
                }
                // 5개 미만 저장은 나머지 모둠 순위 점수 0점 — 실수(누락)인지 확인
                if (bestRanking.length < 5) {
                  const missing = [1, 2, 3, 4, 5].filter((g) => !bestRanking.includes(g));
                  const ok = await confirm({
                    title: `${bestRanking.length}개 모둠만 저장할까요?`,
                    body: `${missing.join("·")}모둠은 순위 점수를 받지 못해요 (0점). 전체 순위를 매기려면 취소 후 모둠을 더 눌러주세요.`,
                    confirmLabel: "이대로 저장",
                    danger: true,
                  });
                  if (!ok) return;
                }
                try {
                  const chairId =
                    todaySchedule.groups.find((g) => g.groupId === bestRanking[0])?.chair ?? 0;
                  await setBestGroup(date, bestRanking, chairId);
                  // 저장 후 곧바로 그날 집계까지 — "저장했는데 점수에 반영이 안 돼요"
                  // (저장→집계 2단계를 잊는 문제) 방지. 사용자 보고로 1단계로 통합.
                  setBusy(true);
                  try {
                    await aggregateDate(date, settings!);
                    void qc.invalidateQueries({ queryKey: ["dailyScores", date] });
                    void qc.invalidateQueries({ queryKey: ["cumulativeScores"] });
                    toast(
                      `✅ ${date} 순위 저장 + 점수 반영 완료: ${bestRanking.map((g, i) => `${i + 1}위 ${g}모둠`).join(" · ")}`
                    );
                  } finally {
                    setBusy(false);
                  }
                } catch (e) {
                  toast(`⚠️ 저장 실패: ${e instanceof Error ? e.message : String(e)}`, "error");
                }
              })()
            }
            className="press rounded-btn bg-warn px-4 py-2 text-sm font-bold text-white"
          >
            순위 저장
          </button>
        </div>
        {bestGroups?.[date] && (
          <p className="mt-2 text-sm text-ink-600">
            {date} 저장된 순위:{" "}
            <b>
              {(bestGroups[date].ranking ?? [bestGroups[date].groupId])
                .map((g, i) => `${i + 1}위 ${g}모둠`)
                .join(" · ")}
            </b>{" "}
            (오늘의 모둠 의장 {studentById.get(bestGroups[date].chairId)?.name})
          </p>
        )}
      </section>

      {/* 일일 집계 */}
      <section className="rounded-card border border-ink-200 bg-white p-4 shadow-card">
        <h2 className="text-lg font-bold">📊 일일 평가 집계</h2>
        <p className="mt-1 text-xs text-ink-600">
          평가·MVP·칭찬을 모아 <b>오늘 점수를 계산</b>해요. 종회 때 1번 — 다시 눌러도
          안전해요. 🤖 <b>밀린 날은 자동 처리</b>되니 오늘 것만 직접!
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={date}
            max={todayKST()}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-btn border border-ink-300 px-3 py-2 text-sm"
          />
          <button
            onClick={() => void runAggregate()}
            disabled={busy}
            className="rounded-btn bg-brand px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          >
            {busy ? "집계 중…" : "집계 실행"}
          </button>
        </div>
        {result && (
          <p className="mt-2 text-sm text-ink-600">
            모둠 순위:{" "}
            {Object.entries(result.groupRanks)
              .sort((a, b) => a[1] - b[1])
              .map(([g, r]) => `${g}모둠 ${r}위`)
              .join(" · ")}
          </p>
        )}
      </section>
      </div>
      </div>

      {/* 오늘 제출 현황 — 집계 전 원시 데이터 확인 (저장되고 있는지 즉시 확인) */}
      <TodaySubmissionsPanel date={date} />

      {/* 칭찬 점검 — 매일 필수는 아니고, 복붙·무관 칭찬을 지울 때만. 그래서 집계 아래로 내렸다.
          (예전엔 제출현황과 집계 사이에 있어 매일 스크롤로 지나쳐야 했음 — 사용자 지적) */}
      <details className="rounded-card border border-ink-200 bg-white shadow-card">
        <summary className="cursor-pointer list-none px-4 py-3 text-lg font-bold">
          🧹 칭찬 점검 <span className="text-xs font-normal text-ink-400">— 눌러서 펼치기 (필요할 때만)</span>
        </summary>
        <div className="border-t border-ink-100 p-4 pt-3">
          <ComplimentModerationPanel initialDate={date} />
        </div>
      </details>
      </>)}

      {/* ⚙️ 설정 — 왼쪽 분류 목록 + 오른쪽 그 분류만 (예전엔 접힌 상자 2개 안에 20여 개 패널, 펼치면 6,700px) */}
      {tTab === "settings" && (
        <SideSections
          sections={[
            { key: "rules", label: "운영 규칙", desc: "점수·상점 시간·잠금·우체통·공휴일" },
            { key: "eval", label: "평가 기준", desc: "부서장 O/X 미션" },
            { key: "notice", label: "배너·문구·메뉴", desc: "학급 목표·바로가기·문구·메뉴 이름" },
            { key: "accounts", label: "학생 계정", desc: "비밀번호 초기화·전학·전출" },
            { key: "seats", label: "자리 직접 바꾸기", desc: "하루만 / 이번 기 내내" },
            { key: "export", label: "인쇄·내보내기", desc: "감상문집·CSV·헌법 인쇄" },
            { key: "backup", label: "백업·점검", desc: "전체 백업·코인 대사" },
            { key: "etc", label: "기타", desc: "거북이 이벤트·샘플 데이터" },
          ]}
          active={setSec}
          onChange={setSetSec}
        >
          {setSec === "rules" && (
      <Card title="⚙️ 점수 설정" desc="버튼으로 조절하고, 학생 화면 미리보기로 바로 확인하세요.">
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <RankPointsEditor value={dRank ?? settings.rankPoints} onChange={setDRank} />
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-card bg-ink-50 p-4">
              <span className="text-sm font-bold text-ink-800">🐢 주간 의무 권수</span>
              <NumberStepper
                value={dQuota ?? settings.weeklyReadingQuota}
                min={0}
                max={20}
                onChange={setDQuota}
              />
            </div>
            {/* 감상문 정식 등록 최소 글자 수 — 설정 문서엔 있었는데 고칠 화면이 없었다 (사용자 2026-12 "글자수 조절 어디서 했지?") */}
            <div className="flex items-center justify-between rounded-card bg-ink-50 p-4">
              <span className="text-sm font-bold text-ink-800">
                📝 감상문 최소 글자 수
                <span className="block text-[10px] font-normal text-ink-500">칸을 합친 글자 수 · 이보다 짧으면 임시저장만</span>
              </span>
              <select
                value={dCharLimit ?? settings.readingCharLimit}
                onChange={(e) => setDCharLimit(Number(e.target.value))}
                className="rounded-btn border border-ink-300 bg-white px-3 py-2 text-sm font-bold"
                aria-label="감상문 최소 글자 수"
              >
                {[...new Set([300, 400, 500, 600, 700, 800, 900, 1000, 1200, 1500, settings.readingCharLimit])]
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option key={n} value={n}>
                      {n}자
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex items-center justify-between rounded-card bg-ink-50 p-4">
              <span className="text-sm font-bold text-ink-800">🎫 자리 변경 비용(실버) · 2주</span>
              <NumberStepper
                value={dSeat ?? settings.seatChangeCost}
                min={0}
                max={20}
                onChange={setDSeat}
              />
            </div>
            <div className="flex items-center justify-between rounded-card bg-ink-50 p-4">
              <span className="text-sm font-bold text-ink-800">📅 하루 자리 바꾸기 비용(실버)</span>
              <NumberStepper
                value={dSeatDay ?? settings.seatDayCost ?? 5}
                min={0}
                max={20}
                onChange={setDSeatDay}
              />
            </div>
            <div className="flex items-center justify-between rounded-card bg-ink-50 p-4">
              <span className="text-sm font-bold text-ink-800">
                🥇 학급 회장 <span className="block text-[10px] font-normal text-ink-500">골드토큰 사용 신청 권한</span>
              </span>
              <select
                value={dPresident !== undefined ? (dPresident ?? "") : (settings.presidentId ?? "")}
                onChange={(e) => setDPresident(e.target.value ? Number(e.target.value) : null)}
                className="rounded-btn border border-ink-300 px-3 py-2 text-sm"
              >
                <option value="">미지정 (교사만)</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id}번 {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 🔒 학생 사용 잠금 — 방학 등 '혹시 모를' 기간에 상점·자리 신청을 즉시 막는 마스터 스위치.
              날짜 기반 방학·공휴일 설정과 별개이며, 거북이 독서·투표·칭찬은 잠기지 않는다. */}
          <div
            className={`rounded-card p-4 sm:col-span-2 ${
              settings.usageLocked ? "bg-rose-50 ring-1 ring-rose-200" : "bg-ink-50"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-ink-800">🔒 학생 사용 잠금 (상점·자리)</span>
              <button
                onClick={() => void toggleUsageLock()}
                disabled={lockBusy}
                className={`press rounded-btn px-4 py-2 text-sm font-bold text-white disabled:opacity-50 ${
                  settings.usageLocked ? "bg-rose-600" : "bg-ink-400"
                }`}
              >
                {settings.usageLocked ? "🔒 잠금 중 — 눌러서 열기" : "🔓 열림 — 눌러서 잠그기"}
              </button>
            </div>
            <p className="mt-1 text-xs text-ink-600">
              켜면 학생이 <b>실버·골드 사용(상점 신청)과 자리 신청</b>을 할 수 없어요. 날짜 설정과
              별개인 즉시 스위치예요 — 거북이 독서·투표·칭찬은 그대로 열려 있어요.
            </p>
            {/* 💌 우체통은 재화와 무관해서 상점 잠금과 분리한다 —
                방학에 상점만 잠그고 편지는 열어둘 수 있어야 한다 */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink-200/70 pt-3">
              <span className="text-sm font-bold text-ink-800">💌 비밀 우체통 (학생끼리 편지)</span>
              <button
                onClick={() => void toggleLetters()}
                disabled={lettersBusy}
                className={`press rounded-btn px-4 py-2 text-sm font-bold text-white disabled:opacity-50 ${
                  settings.lettersOpen === false ? "bg-rose-600" : "bg-ink-400"
                }`}
              >
                {settings.lettersOpen === false
                  ? "🔒 닫힘 — 눌러서 열기"
                  : "🔓 열림 — 눌러서 닫기"}
              </button>
            </div>
            <p className="mt-1 text-xs text-ink-600">
              닫으면 <b>학생끼리 편지 보내기</b>가 막혀요 (이미 받은 편지는 그대로 볼 수 있고,
              <b> 선생님 편지는 언제나</b> 보낼 수 있어요).
            </p>
            {/* 🎨 화면 테마 — 반 전체 분위기 바꾸기 (점수·기능은 그대로) */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink-200/70 pt-3">
              <span className="text-sm font-bold text-ink-800">🎨 화면 테마</span>
              <div className="flex gap-1.5">
                {(
                  [
                    ["default", "기본"],
                    ["riviera", "🌊 바닷마을"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => void setClassTheme(key)}
                    disabled={themeBusy}
                    className={`press rounded-btn px-4 py-2 text-sm font-bold disabled:opacity-50 ${
                      (settings.theme ?? "default") === key
                        ? "bg-brand text-white"
                        : "bg-white text-ink-600 ring-1 ring-ink-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-1 text-xs text-ink-600">
              반 전체 화면의 색과 머리 장식이 바뀌어요 (기능·점수는 그대로). 학생 화면은 앱을 다시 열면 적용돼요.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input
                value={dLockNote ?? settings.usageLockNote ?? ""}
                onChange={(e) => setDLockNote(e.target.value)}
                placeholder="학생에게 보일 안내 (선택) — 예: 방학이라 상점을 잠시 닫았어요"
                className="min-w-0 flex-1 rounded-btn border border-ink-300 px-3 py-1.5 text-sm"
              />
              {settings.usageLocked && (
                <button
                  onClick={() => void toggleUsageLock()}
                  disabled={lockBusy}
                  className="press rounded-btn border border-ink-300 bg-white px-3 py-1.5 text-xs font-bold text-ink-600"
                >
                  문구 저장
                </button>
              )}
            </div>
          </div>

          {/* 토큰 신청 가능 시간대 — 아침 신청 러시 방지 */}
          <div className="rounded-card bg-ink-50 p-4 sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-ink-800">🕓 토큰 신청 가능 시간</span>
              <span className="rounded-full bg-brand-weak px-2.5 py-0.5 text-xs font-bold text-brand-strong">
                {requestWindowLabel(
                  dOpen ?? settings.requestOpenHour,
                  dClose ?? settings.requestCloseHour
                )}
              </span>
            </div>
            <p className="mt-1 text-xs text-ink-600">
              학생은 이 시간에만 실버·골드 사용을 신청할 수 있어요. (승인은 선생님이 다음 날 아침에)
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-ink-600">시작</span>
                <NumberStepper
                  value={dOpen ?? settings.requestOpenHour}
                  min={0}
                  max={23}
                  onChange={setDOpen}
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-ink-600">마감</span>
                <NumberStepper
                  value={dClose ?? settings.requestCloseHour}
                  min={1}
                  max={24}
                  onChange={setDClose}
                />
              </div>
            </div>
          </div>

          {/* 공휴일·재량휴업일 — 주말과 함께 모둠 평가·칭찬이 잠기는 날 */}
          <div className="rounded-card bg-ink-50 p-4 sm:col-span-2">
            <span className="text-sm font-bold text-ink-800">🏖️ 공휴일·재량휴업일</span>
            <p className="mt-1 text-xs text-ink-600">
              이 날짜(+주말)엔 학생 화면의 부서장 평가·칭찬이 잠겨요. 한 줄에 하나씩
              YYYY-MM-DD로 적어주세요 (재량휴업일도 여기에 추가).
            </p>
            <textarea
              value={dHolidays ?? (settings.holidays ?? []).join("\n")}
              onChange={(e) => setDHolidays(e.target.value)}
              rows={4}
              placeholder={"2026-09-24\n2026-09-25"}
              className="tnum mt-2 w-full rounded-btn border border-ink-300 bg-white px-3 py-2 text-sm focus:border-brand focus:outline-none"
            />
          </div>
        </div>
        <Button
          variant={savedFlash ? "success" : "primary"}
          onClick={() => void saveAll()}
          className="mt-4"
        >
          {savedFlash ? "✓ 저장됨" : "설정 저장"}
        </Button>
      </Card>
          )}
          {setSec === "eval" && (
      <Card title="🤝 부서장 평가 미션" desc="부서장이 모둠원을 평가할 미션. 미션당 0.5점 — 둘 다 하면 +1, 하나만 +0.5, 안 하면 0 (마이너스 없음).">
        <PeerCriteriaEditor />
      </Card>
          )}
          {setSec === "notice" && (
            <>
              <BannerEditor />
              <LinksEditor />
              <UiTextPanel />
              <TabConfigPanel />
            </>
          )}
          {setSec === "accounts" && (
            <>
              <div id="panel-password">
                <PasswordResetPanel />
              </div>
              <TransferPanel />
            </>
          )}
          {setSec === "seats" && <SeatSwapPanel />}
          {setSec === "export" && (
            <>
              <BookletExportPanel />
              <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
                <CsvExportPanel />
                <StudyPrintPanel />
              </div>
            </>
          )}
          {setSec === "backup" && (
            <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
              <BackupPanel />
              <CoinAuditPanel />
            </div>
          )}
          {setSec === "etc" && (
            <>
              <TurtleEventPanel />
              <SampleDataPanel date={date} />
              {/* 베타 테스트 초기화 — 베타 기간에만 노출 (개학 후 실데이터 보호) */}
              {todayKST() <= BETA_END && <BetaResetPanel />}
            </>
          )}
        </SideSections>
      )}


      {msg && <p className="text-sm">{msg}</p>}
    </div>
  );
}
