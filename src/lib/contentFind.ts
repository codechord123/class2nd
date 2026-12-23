// 🔎 칠판·일지에 '쓴 글' 찾기 — 찾기 창(shell/QuickFind)에서 선생님이 누를 때만 읽는다.
// 2026-12 사용자: "칠판에 꿈끼 관련 내용을 입력했던 것 같은데 못찾겠네" — 실제로는 담임 일지에 있었다.
//   어디에 썼는지 몰라도 한 번에 찾게 두 곳을 함께 뒤진다.
// 읽기 (누를 때만, 5~10분 캐시): 칠판 목록 1 + 칠판 글자 모음 1 + 일지 건수(지금 25건, 최대 200).
//   옛 칠판은 처음 한 번만 칠판 수만큼(30건) 더 읽어 글자 모음을 채운다. 쓰기는 그때 1건.
// 🔒 일지는 상담·생활지도 내용이라 찾기 창에 본문을 보여 주지 않는다 (큰 화면에 띄운 채 찾을 수 있다) —
//    날짜와 태그만 보여 주고, 누르면 일지 화면에서 연다.
import type { QueryClient } from "@tanstack/react-query";
import { fetchBoardTexts, snippetOf } from "@/lib/query/tools";
import { fetchTeacherLogsForFind, type TeacherLog } from "@/lib/query/teacherLog";

export interface FindContent {
  boards: { id: string; title: string; updatedAt: number; text: string }[];
  logs: TeacherLog[];
  logsFailed: boolean; // 일지를 못 읽음 (규칙 미게시·인증 문제) — 칠판만 찾는다
}

export async function loadFindContent(qc: QueryClient): Promise<FindContent> {
  const [b, logs] = await Promise.all([fetchBoardTexts(qc), fetchTeacherLogsForFind(qc).catch(() => null)]);
  return {
    boards: Object.entries(b.index).map(([id, m]) => ({ id, title: m.title, updatedAt: m.updatedAt, text: b.texts[id] ?? "" })),
    logs: logs ?? [],
    logsFailed: logs == null,
  };
}

export interface ContentHit {
  kind: "board" | "log";
  id: string;
  label: string;
  where: string;
  snip: { pre: string; hit: string; post: string } | null;
  href: string;
  t: number; // 최근 순 정렬용
}

const md = (t: number) => {
  const d = new Date(t);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
};

/** 띄어쓰기·대소문자 무시 — 최근 것부터 */
export function searchContent(query: string, c: FindContent, max = 30): ContentHit[] {
  const q = query.toLowerCase().replace(/\s/g, "");
  if (q.length < 2) return [];
  const has = (s: string) => s.toLowerCase().replace(/\s/g, "").includes(q);
  const out: ContentHit[] = [];
  for (const b of c.boards) {
    const snip = snippetOf(b.text, query);
    if (!snip && !has(b.title)) continue;
    out.push({
      kind: "board",
      id: b.id,
      label: b.title || "제목 없는 칠판",
      where: `칠판 · ${md(b.updatedAt)}`,
      snip,
      href: `/tools/board#${encodeURIComponent(b.id)}`,
      t: b.updatedAt,
    });
  }
  for (const l of c.logs) {
    if (!has(l.text) && !l.tags.some(has)) continue;
    const [y, m, d] = l.at.split("-").map(Number);
    out.push({
      kind: "log",
      id: l.id,
      label: `${m}월 ${d}일 일지`,
      where: ["담임 일지", ...l.tags.map((t) => `#${t}`)].join(" · "),
      snip: null,
      href: `/teacher?t=log&log=${encodeURIComponent(l.id)}`,
      t: new Date(y, (m || 1) - 1, d || 1, 12).getTime(),
    });
  }
  return out.sort((a, b) => b.t - a.t).slice(0, max);
}
