// 📦 기록관(보관 모드) — 학기가 끝나면 학생은 '보기만'. 새로 쓰는 것은 닫는다.
// 사용자 2026-12: "올해 아이들이 접속하면 자기들 기록을 영원히 볼 수 있게 해주고 싶어. 내년에는 새 반으로 계속 쓰긴 할 테지만."
//   → 올해 자료는 이 주소·이 Firebase에 그대로 두고, 방학식 다음 날부터 학생 쓰기를 닫는다 (내년 반은 새 공간).
// 같이 풀리는 빈틈: 평가·칭찬 잠금이 주말·공휴일·개학 전만 봐서 방학 평일엔 열려 있었다 (점수가 쌓일 수 있었다).
//
// 켜지는 때 = settings.archiveMode
//   "auto"(기본, 값 없음 포함) : 방학식(SEMESTER_LAST_DAY) **다음 날부터** 자동
//   "on"  : 지금 바로 (미리 닫기)        "off" : 끔 (방학식 뒤에도 열어 둠 — 2월 등교 등)
// 선생님은 잠기지 않는다(로그인 역할 teacher). 미리보기는 학생처럼 잠긴다(같은 화면을 확인하라고).
//
// 막는 방법 두 겹:
//   ① 화면 — 오늘 화면을 기록관 첫 화면으로, 쓰기 탭·신청·댓글 칸 대신 안내 (useArchived)
//   ② 자료 계층 — 학생 쓰기 함수 맨 앞의 assertWritable(): 화면에서 놓친 길도 저장 직전에 막는다
// ⚠ 보안 규칙(firestore.rules)은 건드리지 않았다 — 규칙은 콘솔에서 직접 게시해야 해서. 화면·앱 단계 잠금이다.
import { useEffect } from "react";
import { useSession } from "@/stores/session";
import { useSettings } from "@/lib/query/settings";
import { todayKST } from "@/lib/date";
import { SEMESTER_LAST_DAY } from "@/lib/schedule";
import type { ClassSettings } from "@/types";

export type ArchiveMode = "auto" | "on" | "off";
export const ARCHIVE_MESSAGE = "기록관이에요 — 학기가 끝나 새로 쓰는 것은 닫혔어요. 지난 기록은 언제든 볼 수 있어요.";

export const archiveModeOf = (s: Pick<ClassSettings, "archiveMode"> | null | undefined): ArchiveMode =>
  s?.archiveMode === "on" || s?.archiveMode === "off" ? s.archiveMode : "auto";

/** 그 날짜에 기록관인가 (역할과 무관한 '반 전체' 상태) */
export function isArchived(s: Pick<ClassSettings, "archiveMode"> | null | undefined, date: string = todayKST()): boolean {
  const m = archiveModeOf(s);
  return m === "on" || (m === "auto" && date > SEMESTER_LAST_DAY);
}

let archivedNow = false; // useArchiveSync가 맞춰 둔다 — 자료 계층(assertWritable)이 훅 밖에서 읽는다

/** 앱 뼈대(AppShell)가 한 번 부른다 — 설정이 바뀌면 자료 계층의 잠금 표시도 따라간다 */
export function useArchiveSync(): void {
  const { data: settings } = useSettings();
  const on = isArchived(settings);
  useEffect(() => {
    archivedNow = on;
  }, [on]);
}

/** 학생 화면이 기록관인가 — 쓰기 칸을 숨기고 안내를 보여 줄 때 */
export function useArchived(): boolean {
  const { role } = useSession();
  const { data: settings } = useSettings();
  return role === "student" && isArchived(settings);
}

/** 학생 쓰기 함수 맨 앞에서 — 기록관이면 저장하지 않고 알린다 (선생님은 통과) */
export function assertWritable(): void {
  if (archivedNow && useSession.getState().role === "student") throw new Error(ARCHIVE_MESSAGE);
}
