// 🗄 일일 자동 백업 — '이 기기가 오늘 무엇을 할지' 판정만 떼어 낸 순수 함수 (Firebase·브라우저 의존 없음 → 따로 검증 가능).
// 쓰는 곳: lib/backup.ts runDailyAutoBackup (classData/autoBackup 트랜잭션 안에서 부른다).
//   daily : 오늘 몫이 아직 — 이 기기가 맡는다 (전 문서 읽기)
//   wait  : 다른 기기가 맡은 지 10분이 안 됨 — 이번엔 넘어가고 다음 접속 때 다시 확인
//   extra : 오늘 몫은 끝났지만 이 기기 백업이 7일 넘게 묵었고(없음 포함), 반 전체 둘째 사본도 7일 넘음 — 한 번 더
//   skip  : 오늘은 이 기기가 할 일 없음
export const CLAIM_MS = 10 * 60 * 1000;
export const EXTRA_DAYS = 7;

/** 반 전체 자동 백업 표지 (classData/autoBackup) */
export interface AutoBackupMarker {
  day?: string; // 마지막으로 끝난 날 (YYYY-MM-DD, KST)
  at?: number;
  device?: string; // 기기 종류 ("윈도우 컴퓨터" 등)
  deviceId?: string;
  docCount?: number;
  claimDay?: string; // 누가 오늘 몫을 맡는 중
  claimAt?: number;
  extraDay?: string; // 마지막 둘째 사본
  extraDevice?: string;
  extraDeviceId?: string;
}

export type AutoBackupRole = "daily" | "extra" | "wait" | "skip";

/** "YYYY-MM-DD" 두 날짜 사이 날수 (to − from) */
export const dayGap = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/**
 * @param m      지금 표지 문서
 * @param today  오늘 (KST, YYYY-MM-DD)
 * @param now    지금 (ms)
 * @param myGap  이 기기에 남은 가장 최근 스냅샷이 며칠 전 것인지 (없으면 Infinity)
 */
export function autoBackupRole(m: AutoBackupMarker, today: string, now: number, myGap: number): AutoBackupRole {
  if (m.day !== today) {
    if (m.claimDay === today && now - (m.claimAt ?? 0) < CLAIM_MS) return "wait";
    return "daily";
  }
  if (myGap >= EXTRA_DAYS && (!m.extraDay || dayGap(m.extraDay, today) >= EXTRA_DAYS)) return "extra";
  return "skip";
}
