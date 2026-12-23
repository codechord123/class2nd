// 21주 자리표 조회 — 정적 JSON(사전계산 결과)에서 읽는다. DB 읽기 0회.
// 재생성: node scripts/generate-schedules.mjs
import schedulesJson from "../../data/static/schedules-21w.json";
import type { WeekSchedule, GroupAssignment } from "@/types";

interface SchedulesFile {
  meta: {
    semesterStart: string;
    totalWeeks: number;
    rotationWeeks: number;
    periods: number;
    quality: Record<string, number>;
  };
  weeks: (WeekSchedule & { period: number })[];
}

export const schedules = schedulesJson as unknown as SchedulesFile;

export const SEMESTER_START = schedules.meta.semesterStart;
export const TOTAL_WEEKS = schedules.meta.totalWeeks;
/** 실제 개학일 (사용자 확정: 2026-08-18 화요일).
 *  SEMESTER_START(8/17 월)는 주차 계산용 '월요일 앵커'라 하루 다르다 — D-day 표시는 이 값으로. */
export const FIRST_SCHOOL_DAY = "2026-08-18";

/** 🐢 거북이 독서 마라톤의 출발선과 결승선 — 목표(readingGoal)는 '한 학년 전체' 권수라
 *  페이스 토끼도 1학기 개학일부터 재야 한다. 2학기 개학(SEMESTER_START)을 출발선으로
 *  쓰면 1학기 5개월이 통째로 빠져 토끼가 실제보다 한참 뒤에 선다 (사용자 지적 2026-09-16).
 *  학년이 바뀌면 이 두 값만 고치면 된다. */
export const READING_START = "2026-03-02"; // 1학기 개학
export const READING_DEADLINE = "2027-01-08"; // 방학식(2학기 마지막 등교일)
/** 방학식 = 2학기 마지막 등교일 — 학기말 마무리(lib/query/wrapup)·D-day 표시가 쓴다 */
export const SEMESTER_LAST_DAY = READING_DEADLINE;
/** 마지막 기(세션) 번호 — 21주짜리 자리표에서 11기 */
export const LAST_PERIOD = schedules.meta.periods;

/** 오늘 날짜 기준 현재 주차 (1~21로 클램프). 개학 전이면 1. */
export function currentWeekNum(now: Date = new Date()): number {
  const start = new Date(SEMESTER_START + "T00:00:00+09:00");
  const diffDays = Math.floor((now.getTime() - start.getTime()) / 86400000);
  const week = Math.floor(diffDays / 7) + 1;
  return Math.min(Math.max(week, 1), TOTAL_WEEKS);
}

export function scheduleOfWeek(week: number): WeekSchedule & { period: number } {
  return schedules.weeks[Math.min(Math.max(week, 1), TOTAL_WEEKS) - 1];
}

/** 자리 신청 표시용 — "8기 (15·16주)" · 마지막 1주짜리 기는 "11기 (21주)".
 *  사용자 2026-11: 승인 목록의 '21주차'만 보고는 없는 자리로 오해했다 → 학생 화면의 기 단추와 같은 말로. */
export function periodLabel(week: number): string {
  const p = scheduleOfWeek(week).period;
  const ws = schedules.weeks.filter((w) => w.period === p).map((w) => w.week);
  return `${p}기 (${ws.join("·")}주)`;
}

/** 해당 주차에서 학생이 속한 모둠 (의장 포함 조회) */
export function groupOf(week: number, studentId: number): GroupAssignment | undefined {
  const s = scheduleOfWeek(week);
  return s.groups.find(
    (g) => g.chair === studentId || g.members.some((m) => m.studentId === studentId)
  );
}

/** 해당 주차에서 학생의 역할 ("소통"=의장) */
export function roleOf(week: number, studentId: number): string | undefined {
  const g = groupOf(week, studentId);
  if (!g) return undefined;
  if (g.chair === studentId) return "소통";
  return g.members.find((m) => m.studentId === studentId)?.role;
}
