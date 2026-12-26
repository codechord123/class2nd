"use client";
// 🪟 오늘 화면 맨 위 요약 카드 — 내 점수 · 우리 모둠 · 독서 · 실버 · 마음을 한 줄에.
// 사용자 2026-12: "학생 화면 메인 대시보드 구성이 깔끔하면 좋겠는데, 전체 내용을 한눈에", "마음과 관련된 것도 포함해서 예쁘게 한눈에".
//   예전엔 왼쪽 아래 작은 '내 현황' 3줄뿐이라 점수·모둠·독서·마음을 보려면 화면 네 곳을 돌아야 했다.
//   카드마다 큰 숫자 하나 + 한 줄 설명, 누르면 그 화면으로. 할 일은 바로 아래에서 지금처럼 그 자리에서 한다.
// 읽기: 오늘 화면(MyStatus·TeamScreen)이 이미 읽는 문서를 같은 캐시로 다시 쓴다 — 추가는 마음 날씨 문서 1건(1분 캐시)뿐.
//   25명 × 하루 서너 번 ≈ 하루 100건 안팎 (한도의 0.2%).
// 🔒 마음 카드는 '우리 반 날씨(이름 없는 비율)'와 '내가 골랐는지'만 — 내가 고른 얼굴은 옆자리에서 보일 수 있어 여기엔 띄우지 않는다.
import Link from "next/link";
import { useSession } from "@/stores/session";
import { useSettings } from "@/lib/query/settings";
import { useReadingStats, todayCommentPoints } from "@/lib/query/reading";
import { useBalances, useMyRequests } from "@/lib/query/wallet";
import { useCumulativeScores, useDailyScores, useMyEvaluation } from "@/lib/query/evaluation";
import { useSchedule } from "@/lib/query/seatChange";
import { useWeather, weatherSplit } from "@/lib/query/moodShare";
import { getS1WalletOf, s1BooksOf } from "@/lib/staticData";
import { todayKST, weekOfDate } from "@/lib/date";
import { weekBooks } from "@/lib/readingStreak";
import { SEMESTER_START, TOTAL_WEEKS } from "@/lib/schedule";
import { studentById } from "@/lib/roster";
import Icon from "@/components/shell/Icon";

const SILVER_EVERY = 25; // 누적 25점마다 실버 1개 (모둠 화면의 게이지와 같은 기준)
const WEATHER_MIN = 5; // 이보다 적게 고르면 날씨를 숨긴다 (누가 골랐는지 짐작되지 않게 — 마음 나누기와 같은 기준)

export default function TodaySummary() {
  const { studentId } = useSession();
  const sid = String(studentId ?? 0);
  const today = todayKST();
  const week = weekOfDate(today, SEMESTER_START, TOTAL_WEEKS);
  const vacation = today < SEMESTER_START;
  const { data: settings } = useSettings();
  const { data: stats } = useReadingStats();
  const { data: s2Bal } = useBalances("s2");
  const { data: s1Used } = useBalances("s1");
  const { data: cum } = useCumulativeScores();
  const { data: todayScores } = useDailyScores(today);
  const { data: myEval } = useMyEvaluation(today, studentId);
  const { data: myS2Reqs } = useMyRequests("s2", studentId);
  const { data: myS1Reqs } = useMyRequests("s1", studentId);
  const { data: weather } = useWeather(today, studentId != null);
  const schedule = useSchedule(week, today);
  if (studentId == null) return null;

  // ── 내 점수 ──
  const cumMap = (cum ?? {}) as Record<string, unknown>;
  const score = typeof cumMap[sid] === "number" ? (cumMap[sid] as number) : 0;
  const todayRow = (todayScores as Record<string, { total?: number; cmt?: number } | undefined> | null | undefined)?.[sid];
  const prog = Math.max(score, 0) % SILVER_EVERY;
  // 💬 오늘 단 댓글 점수 — 집계 전이라 누적에 아직 없는 몫 (이 기기 기록·내 평가 문서 − 오늘 집계에 들어간 몫)
  const evalRec = (myEval ?? {}) as Record<string, unknown>;
  const cmtDone = Math.max(todayCommentPoints(), Array.isArray(evalRec._cmt) ? new Set(evalRec._cmt as string[]).size : 0);
  const cmtPending = Math.max(0, cmtDone - (todayRow?.cmt ?? 0));

  // ── 우리 모둠 (자리 교환을 반영한 오늘 배치) ──
  const myGroup = schedule.groups.find((g) => g.chair === studentId || g.members.some((m) => m.studentId === studentId));
  const myRole = myGroup ? (myGroup.chair === studentId ? "소통" : myGroup.members.find((m) => m.studentId === studentId)?.role) : undefined;
  let groupCum = (cumMap.groupCum ?? {}) as Record<string, number>;
  if (!Object.keys(groupCum).length && cum) {
    // 모둠 누적이 아직 없으면(초기화 직후 등) 개인 누적 합으로 — 모둠 화면과 같은 폴백
    groupCum = Object.fromEntries(
      schedule.groups.map((g) => [
        String(g.groupId),
        [g.chair, ...g.members.map((m) => m.studentId)]
          .filter((id) => !studentById.get(id)?.inactive)
          .reduce((a, id) => a + (typeof cumMap[String(id)] === "number" ? (cumMap[String(id)] as number) : 0), 0),
      ])
    );
  }
  const ranked = Object.entries(groupCum).sort((a, b) => b[1] - a[1]);
  const gid = String(myGroup?.groupId ?? "");
  const rank = ranked.findIndex(([k]) => k === gid) + 1; // 0 = 아직 모름
  const gap = rank > 1 ? (ranked[0]?.[1] ?? 0) - (groupCum[gid] ?? 0) : 0;

  // ── 독서 ──
  const quota = settings?.weeklyReadingQuota ?? 3;
  const weekRead = weekBooks(stats, studentId, vacation ? 0 : week);
  const totalBooks = s1BooksOf(stats, studentId) + (stats?.total?.[sid] ?? 0);

  // ── 실버 ──
  const silver = s2Bal?.[sid] ?? 0;
  const carry = (getS1WalletOf(studentId)?.silverRemaining ?? 0) - ((s1Used?.[sid] as number | undefined) ?? 0);
  const waiting = [...(myS2Reqs ?? []), ...(myS1Reqs ?? [])].filter((r) => r.status === "pending").length;

  // ── 마음 ──
  const w = weatherSplit(weather);
  const showWeather = (weather?.total ?? 0) >= WEATHER_MIN;
  const picked = evalRec._mood != null;

  const cards: CardProps[] = [
    {
      href: "/team",
      icon: "score",
      label: "내 점수",
      value: score,
      unit: "점",
      sub: cmtPending > 0 ? `💬 오늘 댓글 +${cmtPending}점 · 집계 뒤 더해져요` : typeof todayRow?.total === "number" ? `오늘 ${todayRow.total > 0 ? "+" : ""}${todayRow.total}점` : "오늘 점수는 집계 뒤에",
      bar: { ratio: prog / SILVER_EVERY, note: `다음 실버까지 ${SILVER_EVERY - prog}점` },
    },
    {
      href: "/team",
      icon: "team",
      label: "우리 모둠",
      value: myGroup ? myGroup.groupId : "–",
      unit: myGroup ? "모둠" : "",
      note: myRole ? `내 역할 · ${myRole}` : undefined,
      sub: !myGroup ? "이번 주 자리가 없어요" : rank === 1 ? "누적 1위" : rank > 1 ? `누적 ${rank}위 · 1위까지 ${gap}점` : "모둠 점수는 집계 뒤에",
    },
    {
      href: "/reading",
      icon: "read",
      label: vacation ? "독서 · 방학" : "독서 · 이번 주",
      value: weekRead,
      unit: vacation ? "권" : `/ ${quota}권`,
      sub: `지금까지 ${totalBooks}권 읽었어요`,
      bar: vacation ? undefined : { ratio: quota > 0 ? Math.min(weekRead / quota, 1) : 0, note: weekRead >= quota ? "이번 주 목표 달성" : `목표까지 ${quota - weekRead}권`, done: weekRead >= quota },
    },
    {
      href: "/shop",
      icon: "shop",
      label: "실버",
      value: silver,
      unit: "개",
      note: carry > 0 ? `이월 실버 ${carry}개 더` : undefined,
      sub: waiting > 0 ? `승인 기다리는 신청 ${waiting}건` : "상점에서 쓸 수 있어요",
    },
    {
      href: "/us",
      icon: "life",
      label: "마음",
      value: showWeather ? w.icon : "🌫️",
      unit: showWeather ? w.label : "",
      sub: picked ? "오늘 내 기분을 골랐어요" : "오늘 기분은 아직 안 골랐어요",
      note: showWeather ? "우리 반 마음 날씨" : `반 날씨는 ${WEATHER_MIN}명부터 보여요`,
      wide: true,
    },
  ];

  return (
    // 휴대폰: 옆으로 미는 한 줄(할 일이 화면 아래로 밀리지 않게) · 태블릿 세로: 3칸 두 줄 · 그보다 넓으면 5칸 한 줄
    <section
      aria-label="한눈에 보기"
      className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0 md:pb-0 xl:grid-cols-5"
    >
      {cards.map((c) => (
        <SummaryCard key={c.label} {...c} />
      ))}
    </section>
  );
}

interface CardProps {
  href: string;
  icon: string;
  label: string;
  value: number | string;
  unit?: string;
  sub: string;
  note?: string;
  bar?: { ratio: number; note: string; done?: boolean };
  wide?: boolean; // 3칸 줄에서 마지막 줄이 비지 않게 두 칸 (5칸 한 줄·휴대폰 가로 줄에선 한 칸)
}

function SummaryCard({ href, icon, label, value, unit, sub, note, bar, wide }: CardProps) {
  return (
    <Link
      href={href}
      className={`press group flex min-h-[132px] w-[164px] shrink-0 snap-start flex-col rounded-card border border-ink-200 bg-white p-4 transition-colors hover:border-ink-300 md:w-auto ${
        wide ? "md:col-span-2 xl:col-span-1" : ""
      }`}
    >
      <span className="flex items-center justify-between">
        <span className="text-[13px] font-bold text-ink-500">{label}</span>
        <span className="grid h-7 w-7 place-items-center rounded-[8px] bg-ink-100 text-ink-600 transition-colors group-hover:bg-ink-200">
          <Icon name={icon} className="h-4 w-4" />
        </span>
      </span>
      <span className="mt-1.5 flex items-baseline gap-1">
        <span className="tnum text-[30px] font-bold leading-none tracking-[-0.03em] text-ink-900">{value}</span>
        {unit && <span className="text-[13px] font-bold text-ink-500">{unit}</span>}
      </span>
      <span className="mt-auto pt-2.5">
        {bar ? (
          <>
            <span className="block h-1.5 overflow-hidden rounded-full bg-ink-100" aria-hidden>
              <span
                className={`block h-full rounded-full ${bar.done ? "bg-success" : "bg-ink-900"}`}
                style={{ width: `${Math.max(bar.ratio * 100, bar.ratio > 0 ? 6 : 0)}%` }}
              />
            </span>
            <span className="mt-1.5 block text-[12.5px] leading-snug text-ink-600">{bar.note}</span>
          </>
        ) : (
          note && <span className="block text-[12.5px] leading-snug text-ink-500">{note}</span>
        )}
        <span className="block text-[12.5px] leading-snug text-ink-600">{sub}</span>
      </span>
    </Link>
  );
}
