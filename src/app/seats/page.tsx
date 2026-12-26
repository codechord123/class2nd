"use client";
// 자리 배치 및 일정 — 21주 사전계산 자리표(정적 JSON) + 승인된 swap 합성.
// 실버 자리변경 신청: 전주 수요일 자정 마감 · 동일 자리 선착순.
import { friendlyWriteError } from "@/lib/auth";
import { useEffect, useState } from "react";
import { useSession } from "@/stores/session";
import {
  schedules,
  scheduleOfWeek,
  currentWeekNum,
  SEMESTER_START,
} from "@/lib/schedule";
import SeatGrid from "@/components/seats/SeatGrid";
import { chairsProvisional, studentById, ROLE_INFO } from "@/lib/roster";
import { todayKST } from "@/lib/date";
import { useSettings } from "@/lib/query/settings";
import { useFeedback } from "@/components/ui/Feedback";
import JuiceBurst from "@/components/ui/Juice";
import {
  useWeekSwaps,
  useDaySwaps,
  applySwaps,
  useWeekRequests,
  useCreateSeatRequest,
  lockedSeatHolders,
  seatChangeDeadline,
  useDayRequests,
  useSchedule,
  nextSchoolDay,
  weekOfDay,
  dayLabel,
  swapWeekOf,
} from "@/lib/query/seatChange";
import SegmentedControl from "@/components/ui/SegmentedControl";
import SeatManage from "@/components/seats/SeatManage";
import { revealHashOnMount } from "@/lib/revealPanel";
import { useArchived } from "@/lib/archive";
import { useBalances, useMyRequests } from "@/lib/query/wallet";
import type { RoleKey } from "@/types";

export default function SeatsPage() {
  const { role, studentId } = useSession();
  const archived = useArchived(); // 📦 기록관 — 자리표는 보이고 신청은 닫힌다
  const nowWeek = currentWeekNum();
  const [week, setWeek] = useState(nowWeek);
  const beforeSemester = new Date() < new Date(SEMESTER_START + "T00:00:00+09:00");

  const { data: swaps } = useWeekSwaps(week);
  // 📅 오늘 하루짜리 교환(교사 조정)도 함께 반영 — 지금 주차를 보고 있을 때만 의미가 있다
  const today = todayKST();
  const { data: daySwaps } = useDaySwaps(today);
  const showDay = week === nowWeek; // 지난/다음 주 자리표엔 오늘 임시 교환을 섞지 않는다
  const schedule = applySwaps(scheduleOfWeek(week), [
    ...(swaps ?? []),
    ...(showDay ? (daySwaps ?? []) : []),
  ]);

  // ── 📅 내일 하루 자리 바꾸기 (사용자 2026-11) — 내일(다음 등교일) 자리표 기준으로 고른다
  const { data: settingsEarly } = useSettings();
  const [mode, setMode] = useState<"session" | "day">("session");
  const dayMode = mode === "day";
  const dayDate = nextSchoolDay(today, settingsEarly?.holidays ?? []);
  const dayWeek = weekOfDay(dayDate);
  const daySchedule = useSchedule(dayWeek, dayDate);
  const { data: dayReqs } = useDayRequests(role === "student" ? dayDate : "");
  const { data: daySessionReqs } = useWeekRequests(swapWeekOf(dayWeek));
  const reqSchedule = dayMode ? daySchedule : schedule;

  const myGroup = studentId
    ? schedule.groups.find(
        (g) => g.chair === studentId || g.members.some((m) => m.studentId === studentId)
      )
    : undefined;
  const myRole =
    myGroup &&
    (myGroup.chair === studentId
      ? "소통"
      : myGroup.members.find((m) => m.studentId === studentId)?.role);

  // ── 자리변경 신청 — 2주(기) 단위로만 적용 (사용자 확정) ────────
  // 어느 주를 보고 있든 신청 대상은 그 '기의 첫 주' 자리표 — 주 중간 교체는 없다.
  const selPeriodNo = scheduleOfWeek(week).period;
  const sessionStartWeek = Math.min(selPeriodNo * 2 - 1, schedules.weeks.length);
  const sessionMeta = schedules.weeks[sessionStartWeek - 1];

  const { data: settings } = useSettings();
  const { data: weekRequests } = useWeekRequests(sessionStartWeek);
  const createRequest = useCreateSeatRequest(studentId);
  const [showRequest, setShowRequest] = useState(false);
  const [targetGroup, setTargetGroup] = useState(1);
  const [targetRoleSel, setTargetRole] = useState<RoleKey>("질서");
  // 🪑 의장은 의장끼리 (사용자 확정 2026-11-10) — 의장이면 고를 수 있는 자리는 다른 모둠의 의장 자리뿐
  //    (하루 신청은 내일 자리표에서 내가 의장인지로)
  const iAmChair = dayMode
    ? !!studentId && reqSchedule.groups.some((g) => g.chair === studentId)
    : myRole === "소통";
  const targetRole: RoleKey | "소통" = iAmChair ? "소통" : targetRoleSel;
  const [busy, setBusy] = useState(false);
  const [seatBurst, setSeatBurst] = useState(0); // 신청 성공 juice
  // 홈 '자리 결과' 배너 읽음 처리 — 자리 탭을 연 순간 본 것으로
  useEffect(() => {
    if (role === "student" && studentId)
      try {
        localStorage.setItem(`seat-decided-seen-${studentId}`, String(Date.now()));
      } catch {}
  }, [role, studentId]);
  // /seats#seat-swap 처럼 칸까지 지정해 들어오면 그 칸으로 (찾기 칸·옮긴 자리 안내)
  useEffect(() => revealHashOnMount(), []);
  const { toast, confirm } = useFeedback();

  const deadline = seatChangeDeadline(sessionMeta.weekStart);
  const deadlinePassed = !dayMode && new Date() > deadline;
  const lockRequests = dayMode ? daySessionReqs : weekRequests;

  // 고른 자리의 현재 주인 미리보기 — '누구와 바뀌는지'가 아이에겐 핵심 정보
  const tg = reqSchedule.groups.find((g) => g.groupId === targetGroup);
  const targetSid = targetRole === "소통" ? tg?.chair : tg?.members.find((m) => m.role === targetRole)?.studentId;
  const targetName = targetSid ? studentById.get(targetSid)?.name : null;
  const isMySeat = targetSid != null && targetSid === studentId;
  // 🈳 빈 역할 — 4명 모둠(전출로 24명이 되며 생김)에는 역할 하나가 공석이다.
  // 자리 변경은 '두 사람이 맞바꾸는' 방식이라 상대가 없으면 성립하지 않는다
  // (예전엔 신청·승인이 되면서 실버만 빠지고 자리는 그대로였음 — 2026-08-19 차단).
  const isVacant = targetSid == null;
  // 🔒 이번 기에 먼저 신청해서 그 자리로 옮겨 온 친구의 자리는 신청할 수 없다
  const isLocked =
    targetSid != null && targetSid !== studentId && lockedSeatHolders(lockRequests).has(targetSid);

  // 잔액 홀드 — 상점 승인 대기분 + 내 자리 신청 대기분을 이미 쓴 것으로 계산
  // (잔액 1개로 상점·자리 이중 신청 방지. 문서는 모두 캐시 공유 — 추가 읽기 거의 0)
  const { data: s2Bal } = useBalances("s2");
  const { data: myS2 } = useMyRequests("s2", role === "student" ? studentId : null);

  async function submitRequest() {
    if (busy) return;
    // 🔒 교사 사용 잠금 — 재화 사용(자리 신청)도 상점과 함께 막는다 (방학 등 수동 잠금)
    if (archived) {
      toast("📦 기록관이에요 — 학기가 끝나 자리 신청은 닫혔어요.", "warn");
      return;
    }
    if (role === "student" && settings?.usageLocked) {
      toast(`🔒 ${settings.usageLockNote?.trim() || "지금은 신청을 잠가 두었어요."}`, "warn");
      return;
    }
    if (isVacant) {
      toast("🈳 비어 있는 자리예요 — 친구와 맞바꾸는 신청만 할 수 있어요.", "warn");
      return;
    }
    if (isLocked) {
      toast(`🔒 ${targetName}이(가) 먼저 신청해서 바꾼 자리예요 — 이번 기에는 바꿀 수 없어요.`, "warn");
      return;
    }
    const sessionCost = settings?.seatChangeCost ?? 10;
    const dayCost = settings?.seatDayCost ?? 5;
    const cost = dayMode ? dayCost : sessionCost;
    if (role === "student" && studentId) {
      const balance = s2Bal?.[String(studentId)] ?? 0;
      const shopHold = (myS2 ?? [])
        .filter((r) => r.status === "pending" && r.type !== "gold")
        .reduce((a, r) => a + r.amount, 0);
      const mine = (list?: { studentId: number; status: string }[]) =>
        (list ?? []).filter((r) => r.studentId === studentId && r.status === "pending").length;
      const seatHold = mine(weekRequests) * sessionCost + mine(dayReqs) * dayCost;
      if (balance - shopHold - seatHold < cost) {
        toast(
          shopHold + seatHold > 0
            ? `실버가 모자라요 — 승인 대기 중인 신청(${shopHold + seatHold}개)까지 계산했어요.`
            : "실버가 모자라요. 먼저 실버를 모아주세요!",
          "warn"
        );
        return;
      }
    }
    const ok = await confirm({
      title: dayMode ? `${dayLabel(dayDate)} 하루만 자리를 바꿀까요?` : "자리를 바꿀까요?",
      body: `${targetGroup}모둠 · ${targetRole === "소통" ? "의장" : `${targetRole} 지킴이`}${
        targetName ? ` (그날 ${targetName} 자리)` : ""
      }로 신청해요. 실버 ${cost}개가 들어요 (선생님 승인 후 차감).${dayMode ? " 다음 날엔 원래 자리로 돌아가요." : ""}`,
      confirmLabel: "신청",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await createRequest({
        week: dayMode ? dayWeek : sessionStartWeek, // 기 신청은 기의 첫 주 자리표에 적용 — 2주 단위 유지
        weekStart: sessionMeta.weekStart,
        targetGroup,
        targetRole,
        existing: (dayMode ? dayReqs : weekRequests) ?? [],
        occupant: targetSid ?? null,
        ...(dayMode ? { date: dayDate } : {}),
      });
      setSeatBurst((k) => k + 1);
      toast("✅ 신청 완료! 선생님 승인 후 자리가 바뀌어요.", "success");
      setShowRequest(false);
    } catch (e) {
      toast(`⚠️ ${friendlyWriteError(e, "신청 실패")}`, "error");
    } finally {
      setBusy(false);
    }
  }

  // 자리는 2주 단위(기)로 교체 — 기별 대표(첫 주)만 노출
  const periods = [...new Set(schedules.weeks.map((w) => w.period))].map((p) => {
    const ws = schedules.weeks.filter((w) => w.period === p);
    return { period: p, first: ws[0], weeks: ws.map((w) => w.week) };
  });
  const selPeriod = scheduleOfWeek(week).period;
  const nowPeriod = scheduleOfWeek(nowWeek).period;

  return (
    <div className="space-y-4">
      <section className="rounded-card border border-ink-200 bg-white p-4 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">💺 자리 배치 및 일정</h2>
          <span className="text-xs text-ink-400">
            {beforeSemester
              ? `개학(${SEMESTER_START}) 전 — 미리보기`
              : `현재 ${nowPeriod}기 (${nowWeek}주차)`}{" "}
            · 2주마다 자동 교체
          </span>
        </div>
        {myGroup && (
          <p className="mt-2 rounded-btn bg-brand-weak px-3 py-2 text-sm text-brand-strong">
            {selPeriod}기의 나: <b>{myGroup.groupId}모둠</b> · <b>{myRole} 부서장</b>
          </p>
        )}
        {chairsProvisional && (
          <p className="mt-2 rounded-btn bg-amber-50 px-3 py-2 text-xs text-amber-700">
            ⚠️ 지금 의장(소통 지킴이)은 1학기 회장단 기준 임시 배치예요. 2학기 회장단 선거
            후 새 명단으로 자리표가 다시 만들어집니다.
          </p>
        )}
      </section>

      {/* 기(2주 단위) 선택 */}
      <div className="-mx-4 overflow-x-auto px-4">
        <div className="flex gap-1 pb-1">
          {periods.map((pd) => {
            const active = pd.weeks.includes(week);
            const isNow = pd.weeks.includes(nowWeek) && !beforeSemester;
            const lastWeek = pd.weeks[pd.weeks.length - 1];
            return (
              <button
                key={pd.period}
                onClick={() => setWeek(pd.first.week)}
                className={`press shrink-0 rounded-btn px-2.5 py-1.5 text-center text-xs font-medium ${
                  active
                    ? "bg-brand text-white"
                    : isNow
                      ? "bg-amber-100 text-amber-800"
                      : "border border-ink-200 bg-white text-ink-500"
                }`}
              >
                {pd.period}기
                <span className="block text-[11.5px] opacity-70">
                  {pd.first.week === lastWeek ? `${pd.first.week}주` : `${pd.first.week}·${lastWeek}주`}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {dayMode && role === "student" && (
        <p className="text-[13px] font-bold text-ink-600">📅 {dayLabel(dayDate)} 자리표 — 여기서 하루 바꿀 자리를 골라요</p>
      )}
      <SeatGrid schedule={dayMode && role === "student" ? daySchedule : schedule} myStudentId={studentId} />

      {/* 실버 자리변경 신청 */}
      {role === "student" && archived && (
        <p className="rounded-card border border-ink-200 bg-white px-4 py-3 text-[13.5px] text-ink-600">
          기록관이라 자리 신청은 닫혔어요. 위에서 기(2주)를 눌러 그동안의 자리표를 볼 수 있어요.
        </p>
      )}
      {role === "student" && !archived && (
        <section className="relative rounded-card border border-ink-200 bg-white p-4 shadow-card">
          <JuiceBurst fireKey={seatBurst} emojis={["💺", "✨", "🎫"]} className="left-1/2 top-2" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold">🎫 실버로 자리 바꾸기</h3>
            <div className="w-full sm:w-72">
              <SegmentedControl
                tabs={[
                  { key: "session", label: `${selPeriod}기 (2주)` },
                  { key: "day", label: `📅 내일 하루` },
                ]}
                active={mode}
                onChange={(k) => {
                  setMode(k);
                  setShowRequest(false);
                }}
              />
            </div>
          </div>
          <p className="mt-2 text-xs text-ink-500">
            {dayMode ? (
              <>
                <b className="text-ink-700">{dayLabel(dayDate)}</b> 하루만 · 비용 {settings?.seatDayCost ?? 5}실버 ·
                선생님 승인 후 그날만 바뀌고 다음 날엔 원래 자리로 · 선착순
              </>
            ) : (
              <>
                비용 {settings?.seatChangeCost ?? 10}실버 · <b>2주(기) 단위 적용</b> · 마감{" "}
                {deadline.toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" })} 수요일
                자정 · 선착순
              </>
            )}
          </p>

          {deadlinePassed ? (
            <p className="mt-2 text-sm text-ink-400">이 주차는 신청 기한이 지났어요.</p>
          ) : (
            <>
              <button
                onClick={() => setShowRequest((v) => !v)}
                className="mt-2 rounded-btn border border-ink-300 px-3 py-1.5 text-sm text-ink-600 hover:bg-ink-50"
              >
                {showRequest ? "닫기" : dayMode ? `+ ${dayLabel(dayDate)} 자리 신청` : "+ 자리 변경 신청"}
              </button>
              {showRequest && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <select
                    value={targetGroup}
                    onChange={(e) => setTargetGroup(Number(e.target.value))}
                    className="rounded-btn border border-ink-300 px-3 py-2 text-sm"
                  >
                    {[1, 2, 3, 4, 5].map((g) => (
                      <option key={g} value={g}>
                        {g}모둠
                      </option>
                    ))}
                  </select>
                  {iAmChair ? (
                    <span className="rounded-btn bg-ink-100 px-3 py-2 text-sm font-bold text-ink-700">
                      의장 자리 (의장끼리만 바꿔요)
                    </span>
                  ) : (
                    <select
                      value={targetRoleSel}
                      onChange={(e) => setTargetRole(e.target.value as RoleKey)}
                      className="rounded-btn border border-ink-300 px-3 py-2 text-sm"
                    >
                      {ROLE_INFO.filter((r) => r.key !== "소통").map((r) => (
                        <option key={r.key} value={r.key}>
                          {r.emoji} {r.key} 지킴이
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    onClick={() => void submitRequest()}
                    disabled={busy || isMySeat || isVacant || isLocked}
                    className="press rounded-btn bg-brand px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                  >
                    {busy ? "신청 중…" : "신청하기"}
                  </button>
                  {/* 고른 자리의 현재 주인 — 승인되면 서로 자리가 바뀐다는 것을 미리 알림 */}
                  <p className="w-full text-xs text-ink-500">
                    {isMySeat ? (
                      <>✋ 지금 내 자리예요 — 다른 자리를 골라주세요!</>
                    ) : isLocked ? (
                      <>
                        🔒 <b className="text-ink-700">{targetName}</b>이(가) 먼저 신청해서 바꾼
                        자리예요 — 이번 기에는 바꿀 수 없어요. 다른 자리를 골라주세요!
                      </>
                    ) : targetName ? (
                      <>
                        {dayMode ? "그날" : "지금"} 그 자리엔 <b className="text-ink-700">{targetName}</b> — 승인되면
                        {dayMode ? " 그날 하루" : ""} 서로 자리가 바뀌어요 🤝
                      </>
                    ) : (
                      <>
                        🈳 지금 <b className="text-ink-700">비어 있는 자리</b>예요 — 자리 변경은
                        친구와 맞바꾸는 것이라 빈자리로는 신청할 수 없어요. 다른 자리를 골라주세요!
                      </>
                    )}
                  </p>
                </div>
              )}
            </>
          )}

          {((dayMode ? dayReqs : weekRequests)?.length ?? 0) > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {(dayMode ? dayReqs : weekRequests)!.map((r) => (
                <li key={r.id} className="flex justify-between rounded-btn bg-ink-50 px-3 py-1.5">
                  <span>
                    {studentById.get(r.studentId)?.name} → {r.targetGroup}모둠 {r.targetRole}
                  </span>
                  <span className="text-xs">
                    {r.status === "pending" ? "⏳ 대기" : r.status === "approved" ? "✅ 승인" : "❌ 반려"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* 선생님: 승인·직접 바꾸기·비용을 자리표 바로 아래에서 (예전엔 오늘 운영·설정에 흩어져 있었다) */}
      {role === "teacher" && <SeatManage />}
    </div>
  );
}
