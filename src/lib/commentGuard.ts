// 💬 감상문 댓글 자동 검수 (사용자 2026-12: "댓글은 20자 이상. 같은 글을 반복하거나, 기타 이상한 내용을 작성하면
//    자동 검수 프로그램으로 걸러내기. 복붙도 못하게") — 댓글 하나에 +1점이 붙으면서 '점수 벌이용 댓글'을 막는다.
// 학생 댓글만 검사한다 (선생님 댓글은 자유). 통과 못 하면 아이가 이해할 말로 이유를 돌려준다.
// 비속어·외국 글자는 textGuard가 따로 막는다. 클라이언트 검사라 우회될 수 있어 선생님은 댓글을 지워
// 점수를 거둘 수 있다(지우면 그날 점수도 빠진다).

export const COMMENT_MIN = 20; // 띄어쓰기 뺀 글자 수

const core = (t: string) => t.replace(/\s+/g, "");
const JAMO = /[ㄱ-ㆎ]/g; // ㄱ-ㅎ·ㅏ-ㅣ 낱자 (ㅋㅋ·ㅎㅎ·ㅠㅠ)
const HANGUL = /[가-힣]/g; // 완성된 한글 글자

/** 두 글이 얼마나 비슷한지 (글자 두 개씩 묶음의 겹침, 0~1) */
function similarity(a: string, b: string): number {
  const grams = (s: string) => {
    const m = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1);
    return m;
  };
  const A = grams(a);
  const B = grams(b);
  let inter = 0;
  for (const [g, n] of A) inter += Math.min(n, B.get(g) ?? 0);
  const total = Math.max(1, Math.max(a.length, b.length) - 1);
  return inter / total;
}

/** 문제가 있으면 아이에게 보여 줄 이유, 괜찮으면 null. recent = 내가 전에 쓴 댓글들 */
export function commentProblem(text: string, recent: string[] = []): string | null {
  const c = core(text);
  if (c.length < COMMENT_MIN)
    return `댓글은 띄어쓰기 빼고 ${COMMENT_MIN}자 이상 써 주세요 (지금 ${c.length}자). 친구 글의 어떤 점이 좋았는지 써 보세요!`;
  if ((c.match(JAMO)?.length ?? 0) / c.length > 0.2)
    return "ㅋㅋ·ㅎㅎ·ㅠㅠ 같은 자음·모음 말고 문장으로 써 주세요.";
  if (/(.)\1{4,}/u.test(c)) return "같은 글자를 계속 이어 쓰지 말고 문장으로 써 주세요.";
  if (/(.{2,8})\1{2,}/u.test(c)) return "같은 말을 되풀이했어요 — 친구 글에 대한 생각을 써 주세요.";
  if (new Set(c).size / c.length < 0.35) return "같은 글자를 너무 많이 반복했어요 — 문장으로 써 주세요.";
  if ((c.match(HANGUL)?.length ?? 0) / c.length < 0.5) return "우리말 문장으로 써 주세요.";
  for (const r of recent) {
    const rc = core(r);
    if (rc && (rc === c || similarity(rc, c) >= 0.75))
      return "전에 쓴 댓글과 거의 같아요 — 이 감상문에 맞는 말로 새로 써 주세요.";
  }
  return null;
}

// 내가 쓴 최근 댓글 — 같은 댓글 돌려쓰기 판정용 (이 기기에 30개)
const LS = "class2nd-my-comments";
export function myRecentComments(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(LS) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
export function rememberComment(text: string) {
  try {
    localStorage.setItem(LS, JSON.stringify([text, ...myRecentComments()].slice(0, 30)));
  } catch {}
}
