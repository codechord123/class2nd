// 💌 편지 첫 문장 — 감정 칩·마음 담벼락에서 "이 아이에게 편지 쓰기"를 누르면 채워 주는 글 (2026-10-12 사용자 요청).
// 예전엔 받는 사람·첫 문장을 쪽지(sessionStorage)에 담아 편지함으로 건너갔다. 2026-12부터는 학생을 고른
// 그 화면의 편지 칸(teacher/StudentLetterBox)에서 바로 쓰므로 쪽지는 없애고 첫 문장 만들기만 남겼다.
import { MOOD_FACES, MOOD_LABELS } from "@/lib/query/mood";

/** 오늘 고른 기분(0~5)으로 편지 첫머리 — 선생님이 이어 쓰거나 고쳐 쓴다 */
export function moodLetterText(v: number): string {
  // 라벨이 전부 'ㅁ' 받침(나쁨·그저 그럼·좋음…)이라 '이었구나'가 자연스럽다
  const head = `${MOOD_FACES[v]} 오늘 기분이 '${MOOD_LABELS[v]}'이었구나.\n`;
  if (v <= 1) return head + "선생님이 많이 마음이 쓰여. 무슨 일이 있었는지 편하게 이야기해 줄래? 언제든 기다릴게.";
  if (v <= 2) return head + "오늘 하루가 조금 힘들었니? 선생님한테 이야기하고 싶은 게 있으면 언제든 답장해 줘.";
  if (v === 3) return head + "오늘 하루는 어땠는지 궁금하다. ";
  return head + "좋은 일이 있었나 보네! 선생님도 덩달아 기분이 좋아. 무슨 일이었는지 알려 줄래?";
}

/** 마음 담벼락 카드(감정 단어)로 편지 첫머리 */
export function wordLetterText(word: string): string {
  // 감정 단어는 전부 '~요'로 끝나서(설레요·지쳐요…) '라고'가 맞다
  return `오늘 마음 담벼락에 "${word}"라고 남긴 걸 봤어.\n`;
}
