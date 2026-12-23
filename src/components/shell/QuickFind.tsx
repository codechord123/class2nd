"use client";
// 🔎 찾기 — 화면·설정 칸을 이름으로 찾아 바로 간다 (선생님만).
// 2026-12 사용자: "내가 사용하면서 경로를 찾아가는 경우가 많아, 직관적으로 연결이 안 되어 있어서".
//   메뉴를 다시 옮기면 또 익혀야 한다(지난 재배치 뒤 "모둠 점수 주던 칸이 없어졌는데") — 위치는 그대로 두고
//   '이름을 치면 그 칸까지' 데려다주는 길을 하나 더 낸다. 레퍼런스: Linear·Notion의 빠른 찾기(Ctrl+K).
// 목록은 lib/navIndex.ts에 적어 둔 이름표 — Firebase 읽기·쓰기 0건.
// 칠판·일지에 '쓴 글'은 선생님이 그 줄을 눌렀을 때만 읽어 와 찾는다 (lib/contentFind.ts — 읽기 예산·일지 본문 비공개).
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { create } from "zustand";
import Icon from "@/components/shell/Icon";
import { useUiText } from "@/lib/uiText";
import { applyTabConfig } from "@/components/TabNav";
import { FIND_ENTRIES, findEntries, type FindEntry } from "@/lib/navIndex";
import { goHref } from "@/lib/goHref";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { loadFindContent, searchContent, type ContentHit } from "@/lib/contentFind";

const useFind = create<{ open: boolean; setOpen: (v: boolean) => void }>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

const RECENT_KEY = "class2nd-find-recent"; // 이 기기에서 최근에 찾아간 곳 (편의용 — 없어도 된다)
const RECENT_MAX = 5;
function loadRecent(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}
function pushRecent(href: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([href, ...loadRecent().filter((h) => h !== href)].slice(0, RECENT_MAX)));
  } catch {
    /* 저장 못 해도 찾기는 된다 */
  }
}

/** 사이드바 머리(로고 줄 오른쪽)의 찾기 단추 — 메뉴 높이를 더 쓰지 않는다 (860px 화면에서 맨 아래 메뉴가 밀려났었다) */
export function FindField() {
  const setOpen = useFind((s) => s.setOpen);
  return (
    <button
      onClick={() => setOpen(true)}
      title="화면·설정 찾기 (Ctrl+K 또는 /)"
      aria-label="화면·설정 찾기 (Ctrl+K)"
      className="press flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-ink-200 bg-white pl-2.5 pr-3 text-[13px] font-bold text-ink-600 hover:border-ink-300 hover:text-ink-900"
    >
      <Icon name="search" className="h-4 w-4" />
      찾기
    </button>
  );
}

/** 휴대폰 머리의 찾기 단추 */
export function FindButton() {
  const setOpen = useFind((s) => s.setOpen);
  return (
    <button onClick={() => setOpen(true)} aria-label="화면·설정 찾기" className="press grid h-9 w-9 place-items-center rounded-full text-ink-700 hover:bg-ink-200">
      <Icon name="search" className="h-[19px] w-[19px]" />
    </button>
  );
}

type Row = FindEntry & { path: string };
// 목록 한 줄 — 화면·칸(nav) / '쓴 글에서 찾기' 단추(load) / 칠판·일지에서 찾은 글(hit)
type Item = { k: "nav"; r: Row } | { k: "load" } | { k: "hit"; h: ContentHit };

/** 찾기 창 — AppShell이 선생님 화면에 한 번만 둔다 */
export default function QuickFind() {
  const { open, setOpen } = useFind();

  // Ctrl+K(⌘K) 어디서나 · '/'는 글을 쓰는 중이 아닐 때만
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && k === "k") {
        e.preventDefault();
        setOpen(!useFind.getState().open);
        return;
      }
      if (k === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const el = e.target as HTMLElement | null;
        const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
        if (!typing && !useFind.getState().open) {
          e.preventDefault();
          setOpen(true);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);

  if (!open) return null;
  return <FindDialog onClose={() => setOpen(false)} />;
}

function FindDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { data: uiText } = useUiText();
  const [q, setQ] = useState("");
  const [cur, setCur] = useState(0);
  const [recent] = useState(loadRecent);
  const listRef = useRef<HTMLUListElement>(null);

  // 경로 표시는 선생님이 바꾼 메뉴 이름을 따른다 ('선생님 › 설정 › 운영 규칙')
  const rows = useMemo<Row[]>(() => {
    const where = new Map<string, string[]>();
    for (const g of applyTabConfig(uiText, "teacher")) {
      where.set(g.href, [g.label]);
      for (const c of g.children ?? []) where.set(c.href, [g.label, c.label]);
    }
    return FIND_ENTRIES.map((e) => ({
      ...e,
      path: [...(where.get(e.nav) ?? []), ...(e.sub ?? [])].filter((x) => x !== e.label).join(" › "),
    }));
  }, [uiText]);

  const typed = q.trim().length > 0;
  const hits = useMemo(() => findEntries(q, rows, (r) => r.path), [q, rows]);
  const recents = useMemo(
    () => recent.map((h) => rows.find((r) => r.href === h)).filter((r): r is Row => !!r),
    [recent, rows]
  );

  // 📝 칠판·일지에 쓴 글 — 이 창을 연 동안 '쓴 글에서 찾기'를 한 번 눌러야 읽고 보여 준다
  //   (읽기 예산 + 일지는 큰 화면에 저절로 뜨면 안 된다). 읽어 온 것은 5분 동안 다시 읽지 않는다.
  const qc = useQueryClient();
  const [ask, setAsk] = useState(false);
  const canContent = q.replace(/\s/g, "").length >= 2;
  const content = useQuery({
    queryKey: ["findContent"],
    queryFn: () => loadFindContent(qc),
    enabled: ask,
    staleTime: 5 * 60 * 1000,
  });
  const showContent = ask && canContent;
  const contentHits = useMemo(
    () => (showContent && content.data ? searchContent(q, content.data) : []),
    [showContent, content.data, q]
  );

  // 아무것도 안 쳤을 땐 최근 찾은 곳 + 전체 목록 (한눈에 보는 지도)
  const items: Item[] = typed
    ? [
        ...hits.map((r): Item => ({ k: "nav", r })),
        ...(canContent && !ask ? [{ k: "load" } as Item] : []),
        ...contentHits.map((h): Item => ({ k: "hit", h })),
      ]
    : [...recents, ...rows].map((r): Item => ({ k: "nav", r }));
  const at = Math.min(cur, Math.max(0, items.length - 1));
  const firstHit = items.findIndex((it) => it.k === "hit");

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${at}"]`)?.scrollIntoView({ block: "nearest" });
  }, [at]);

  function pick(it: Item) {
    if (it.k === "load") return setAsk(true); // 창은 그대로 — 읽어 오면 이 자리에 찾은 글이 뜬다
    onClose();
    if (it.k === "nav") {
      pushRecent(it.r.href);
      goHref(router, it.r.href); // 그 칸(#)까지 — 그려질 때까지 기다렸다가 스크롤·강조
    } else goHref(router, it.h.href, { reveal: false }); // 칠판의 #은 칠판 id
  }

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="화면·설정 찾기">
      <button aria-label="닫기" className="absolute inset-0 cursor-default bg-ink-900/30" onClick={onClose} />
      <div className="relative mx-auto mt-[10vh] flex max-h-[76vh] w-[min(580px,calc(100vw-24px))] flex-col overflow-hidden rounded-[14px] border border-ink-200 bg-white shadow-pop">
        <div className="flex items-center gap-2.5 border-b border-ink-200 px-4">
          <Icon name="search" className="h-[18px] w-[18px] shrink-0 text-ink-400" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setCur(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") return onClose();
              if (e.nativeEvent.isComposing) return; // 한글 조합 중 Enter·화살표는 글자 확정용
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setCur(Math.min(at + 1, items.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setCur(Math.max(at - 1, 0));
              } else if (e.key === "Enter" && items[at]) {
                e.preventDefault();
                pick(items[at]);
              }
            }}
            placeholder="어디로 갈까요? 예: 글자 수, 실버, 자리 바꾸기"
            aria-label="찾을 이름"
            // 전역 :focus-visible 테두리는 레이어 밖 규칙이라 유틸리티로 못 끈다 — 창 자체가 포커스 맥락이라 인라인으로 끔
            style={{ outline: "none" }}
            className="h-[52px] min-w-0 flex-1 bg-transparent text-[16px] text-ink-900 placeholder:text-ink-400"
          />
          <button onClick={onClose} className="press shrink-0 rounded-[6px] border border-ink-200 bg-ink-50 px-1.5 py-0.5 text-[11px] font-bold text-ink-500">
            Esc
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {typed && hits.length === 0 && (
            <p className="px-5 pb-2 pt-5 text-center text-[14px] leading-relaxed text-ink-500">
              <b className="text-ink-800">‘{q.trim()}’</b>(이)라는 화면·설정은 없어요.
              {!canContent && <span className="mt-1 block text-[12.5px]">두 글자 넘게 치면 칠판·일지에 쓴 글에서도 찾을 수 있어요.</span>}
            </p>
          )}
          <ul ref={listRef} className="py-1.5">
            {items.map((it, i) => {
              const on = i === at;
              return (
                <li key={it.k === "nav" ? `n-${i}-${it.r.href}` : it.k === "hit" ? `h-${it.h.kind}-${it.h.id}` : "load"}>
                  {!typed && i === 0 && recents.length > 0 && <Heading>최근 찾은 곳</Heading>}
                  {!typed && i === recents.length && <Heading>전체</Heading>}
                  {i === firstHit && <Heading>칠판·일지에 쓴 글 · 일지는 날짜만 보여요 (누르면 열려요)</Heading>}
                  <button
                    data-i={i}
                    onClick={() => pick(it)}
                    onMouseMove={() => !on && setCur(i)}
                    aria-current={on ? "true" : undefined}
                    className={`flex w-full items-center gap-3 px-4 py-2 text-left ${on ? "bg-ink-100" : ""} ${
                      it.k === "load" ? "mt-1 border-t border-ink-200 pt-3" : ""
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      {it.k === "nav" && (
                        <>
                          <span className="block truncate text-[15px] font-bold text-ink-900">{it.r.label}</span>
                          {it.r.path && <span className="block truncate text-[12.5px] text-ink-500">{it.r.path}</span>}
                        </>
                      )}
                      {it.k === "load" && (
                        <>
                          <span className="block truncate text-[15px] font-bold text-ink-900">
                            칠판·일지에 쓴 글에서 ‘{q.trim()}’ 찾기
                          </span>
                          <span className="block truncate text-[12.5px] text-ink-500">
                            칠판에 친 글자와 담임 일지를 읽어 와 찾아요 · 펜으로 쓴 글씨는 못 찾아요
                          </span>
                        </>
                      )}
                      {it.k === "hit" && (
                        <>
                          <span className="block truncate text-[15px] font-bold text-ink-900">{it.h.label}</span>
                          <span className="block truncate text-[12.5px] text-ink-500">{it.h.where}</span>
                          {it.h.snip && (
                            <span className="mt-0.5 block truncate text-[13px] text-ink-700">
                              {it.h.snip.pre}
                              <mark className="rounded-[3px] bg-warn-weak px-0.5 font-bold text-ink-900">{it.h.snip.hit}</mark>
                              {it.h.snip.post}
                            </span>
                          )}
                        </>
                      )}
                    </span>
                    {on && <span className="shrink-0 text-[12px] font-bold text-ink-400">Enter ↵</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          {showContent && content.isLoading && (
            <p className="px-4 pb-4 pt-1 text-[13px] text-ink-500">칠판·일지를 읽어 오는 중…</p>
          )}
          {showContent && content.isError && (
            <p className="px-4 pb-4 pt-1 text-[13px] text-danger">칠판·일지를 읽지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.</p>
          )}
          {showContent && content.data && contentHits.length === 0 && (
            <p className="px-4 pb-4 pt-1 text-[13px] leading-relaxed text-ink-500">
              칠판·일지에 쓴 글에도 <b className="text-ink-800">‘{q.trim()}’</b>은(는) 없어요.
              <span className="block text-[12px]">
                펜으로 쓴 글씨는 찾지 못해요{content.data.logsFailed ? " · 일지는 읽지 못해 칠판만 찾았어요" : ""}.
              </span>
            </p>
          )}
          {showContent && content.data?.logsFailed && contentHits.length > 0 && (
            <p className="px-4 pb-3 text-[12px] text-ink-500">일지는 읽지 못해 칠판에서만 찾았어요.</p>
          )}
        </div>
        <p className="hidden border-t border-ink-200 bg-ink-50 px-4 py-2 text-[11.5px] text-ink-500 md:block">
          ↑↓ 고르기 · Enter 이동 · Esc 닫기 · Ctrl+K로 열기 · 첫소리만 쳐도 돼요 (ㄱㅈㅅ → 글자 수)
        </p>
      </div>
    </div>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return <p className="px-4 pb-1 pt-2.5 text-[11.5px] font-bold text-ink-400">{children}</p>;
}
