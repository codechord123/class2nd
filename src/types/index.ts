// ── 학생/학급 기본 ──────────────────────────────────────────────
export type Gender = "M" | "F";

export interface Student {
  id: number; // 1~25 (출석번호)
  name: string;
  gender: Gender;
  isChair: boolean; // 의장 여부 (학기초 고정 5명)
  chairOfGroup?: number; // 의장일 경우 담당 모둠 (1~5)
  isWildcard?: boolean;
  inactive?: boolean; // 전출 등으로 비활성 (classData/roster 오버라이드 — 평가·미션에서 제외)
}

// ── 자리배치 (정적 JSON: data/static/schedules-21w.json) ────────
export type RoleKey = "소통" | "질서" | "학습" | "건강" | "행정";

export interface GroupMember {
  studentId: number;
  role: RoleKey;
}

export interface GroupAssignment {
  groupId: number; // 1~5
  chair: number; // 의장 studentId
  members: GroupMember[]; // 위원 4명
}

export interface WeekSchedule {
  week: number; // 1~21
  weekStart: string; // "YYYY-MM-DD" (월요일)
  groups: GroupAssignment[];
}

// ── 평가 (Firestore) ────────────────────────────────────────────
/** 모둠 내 상호평가: evaluations/{date}/{evaluatorId} */
export type PeerEvaluation = Record<number, number>; // targetId → 점수(척도는 설정값)

/** 서버 사전집계 결과: dailyScores/{date} 문서 하나에 학생 전원 */
export interface DailyScoreRow {
  peer: number; // 모둠 내 받은 점수 합 (부서장 상호평가)
  groupRank: number; // 선생님이 매긴 오늘의 모둠 순위 → 개인 점수
  bonus: number; // 교사 보너스
  mission?: number; // 모둠 칭찬 미션(전원 칭찬받기) 달성 시 +1 (팀 점수)
  comp?: number; // 칭찬 개인 점수 — 내림(2×칭찬한수/present 모둠원수), 최대 2 (몰아주기 없이 전원 칭찬해야 만점)
  boss?: number; // 오늘의 부서장(최다 득표자) 고정 +1 (몰표 방지 — 득표수 비례 폐지)
  mvp?: number; // 그날 기본 점수 모둠 1위 +1 · 학급 1위 +1 추가 (합 +2, 동점 모두)
  fair?: number; // 🤝 페어플레이 — 모둠원 투표 '배려왕' 최다 득표자 +1 (동점 모두, 개인 전용)
  allDone?: number; // 📌 오늘 할 일 5개(평가·부서장·페어플레이·칭찬·독서) 완주 +1
  read?: number; // 그날 감상문 편수 (하루 2권까지만 점수 — 권수 기록은 캡 없음)
  best?: number; // 오늘의 모둠(모둠 점수 1위)에 뽑히면 +1 (판정 후 맨 마지막 가산 — 순환 없음)
  late?: number; // 📚 도서 연체 감점 (음수, 개인 전용 — 모둠 점수 미포함)
  cmt?: number; // 💬 친구 감상문에 단 댓글 (감상문 하나당 하루 +1, 개인 전용 — 모둠 점수·MVP 판정 미포함)
  total: number;
}
export type DailyScores = Record<number, DailyScoreRow>; // studentId → row

// ── 교사 설정 (Firestore: classData/settings — 소량 단일 문서) ──
export interface ClassSettings {
  /** 모둠 내 평가 척도 (기본 [-1, 0, 1]) — 교사가 설정에서 수정 */
  peerScale: number[];
  /** 모둠 간 평가 척도 (기본 [-1, 0, 1]) */
  groupScale: number[];
  /** 모둠 간 Dense Ranking → 개인 점수표 (기본 1위 5 … 5위 1) */
  rankPoints: number[];
  /** 거북이 독서 주간 의무 권수 (기본 3) */
  weeklyReadingQuota: number;
  /** 자리 변경 비용 (실버, 기본 1) */
  seatChangeCost: number;
  /** 📅 하루 자리 바꾸기 비용 (실버, 기본 5 — 사용자 2026-11) */
  seatDayCost?: number;
  /** 거북이 마라톤 학급 목표 권수 */
  readingGoal: number;
  /** 감상문 정식 등록 최소 글자수 (장면+인용+줄거리+느낀점 합산) */
  readingCharLimit: number;
  /** 학기 시작일 (주차 자동 계산 기준) */
  semesterStart: string; // "2026-08-17"
  semesterEnd: string; // "2027-01-08"
  /** 토큰(실버/골드) 사용 신청을 받는 시각(KST, 0~24). 기본 오후 4시~자정. */
  requestOpenHour: number;
  requestCloseHour: number;
  /** 학급 회장 학생 번호 — 골드토큰(학급 공용) 사용 신청 권한 (null = 미지정, 교사만) */
  presidentId?: number | null;
  /** 공휴일(YYYY-MM-DD) — 주말과 함께 모둠 평가·칭찬이 잠기는 날 (교사 편집) */
  holidays?: string[];
  /** 🔒 사용 잠금 — 켜면 학생의 재화 사용(상점 신청·자리 신청)을 즉시 막는다.
   *  날짜 기반 방학·공휴일 설정과 별개인 수동 마스터 스위치 (방학 등 '혹시 모를' 기간 잠금용).
   *  거북이 독서·투표·칭찬 등 다른 활동은 잠기지 않는다. */
  usageLocked?: boolean;
  /** 📦 기록관(보관 모드) — 학생은 보기만. "auto"(기본·값 없음) = 방학식 다음 날부터 자동, "on" = 지금, "off" = 끔 (lib/archive.ts) */
  archiveMode?: "auto" | "on" | "off";
  /** 잠금 안내 문구 (학생에게 표시) — 비우면 기본 문구 */
  usageLockNote?: string;
  /** 💌 비밀 우체통 열림 (기본 true) — 끄면 학생끼리 편지 발송이 막힌다.
   *  상점 잠금(usageLocked)과 분리한 이유: 잠금은 '재화를 못 쓰게' 하는 스위치이고
   *  편지는 재화와 무관해서, 방학에 상점만 잠그고 편지는 열어둘 수 있어야 한다.
   *  (선생님 발송은 이 값과 무관하게 항상 가능) */
  lettersOpen?: boolean;
  /** 🌈 마음 담벼락 열림 (기본 true) — 끄면 학생의 카드 올리기·반응이 막히고 담벼락이 가려진다.
   *  반에 갈등이 생겼을 때 즉시 멈추는 안전 스위치 (날씨·내 감정 달력은 그대로) */
  moodWallOpen?: boolean;
  /** 📚 학급문고 사서 학생 번호 — 대출·반납 기록 권한 (규칙이 대조). 비우면 기본 [이다인, 이채연] */
  librarians?: number[];
  /** 대출 기간(일, 기본 7) · 한 사람 최대 권수(기본 2) */
  loanDays?: number;
  loanMax?: number;
  /** 연체 감점(기본 5) · 방식: daily=연체한 학사일마다 / once=책마다 1회 (사용자 확정 2026-10-22) */
  latePenalty?: number;
  lateMode?: "daily" | "once";
  /** 🎨 학급 화면 테마 — 기본(토스 블루) / riviera(지중해 바닷마을). 교사가 행사에 맞춰 켜고 끈다 */
  theme?: "default" | "riviera";
}

export const DEFAULT_SETTINGS: ClassSettings = {
  presidentId: null,
  peerScale: [-1, 0, 1],
  groupScale: [-1, 0, 1],
  rankPoints: [5, 4, 3, 2, 1],
  weeklyReadingQuota: 3,
  seatChangeCost: 10,
  seatDayCost: 5,
  readingGoal: 1250,
  readingCharLimit: 700,
  semesterStart: "2026-08-17",
  semesterEnd: "2027-01-08",
  requestOpenHour: 16,
  requestCloseHour: 24,
  // 2학기(2026-08-17~2027-01-08) 공휴일 — 추석 연휴·개천절 대체·한글날·성탄절·신정
  holidays: [
    "2026-09-24", "2026-09-25", "2026-09-26",
    "2026-10-05", "2026-10-09", "2026-12-25", "2027-01-01",
  ],
};

// ── 1학기 이월 지갑 (정적 JSON — 별도 지갑 방식) ────────────────
export interface S1WalletStudent {
  id: number;
  name: string;
  /** 이월 실버 잔액 — 2학기에서 "1학기 이월분" 지갑으로만 사용 가능 */
  silverRemaining: number;
  // 이하 표시 전용 (2학기 연산과 격리)
  silverEarnedS1: number;
  silverUsedS1: number;
  cumulativeScoreS1: number;
  booksReadS1: number;
}

export interface S1Wallet {
  meta: {
    note: string;
    source: string;
    carryoverField: string;
    carryoverPolicy: string;
  };
  students: S1WalletStudent[];
  classGold: { remaining: number; note: string };
}

// ── 1학기 거북이 독서 백업 (정적 JSON — 표시 전용) ──────────────
export interface S1ReadingReport {
  docId: string;
  id: number;
  title: string;
  author: string;
  publisher: string;
  summary: string;
  thoughts: string;
  scene: string;
  quote: string;
  date: string;
  studentId: number;
  studentName: string;
  isAnonymous: boolean;
}

export interface S1TurtleReading {
  meta: { exportedAt: string; note: string };
  students: { id: number; name: string }[];
  readingReports: S1ReadingReport[];
  booksRead: {
    mainState: Record<string, number>;
    sharedRecords: Record<string, number>;
  };
}
