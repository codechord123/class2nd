"use client";
// 🎒 학기말 마무리 — 방학식 전 할 일을 순서대로 (선생님 › 할 일 › 학기말).
// 사용자 2026-12 "학기말 마무리 화면" (범위: 표준 — 자동 확인 + 바로 가기 + 직접 체크).
// 여기서는 '무엇이 남았는지'만 보여 주고 실행(정산·백업·잠금)은 그 화면으로 보낸다 — 되돌리기 어려운 일을
// 버튼 하나에 묶지 않는다. 데이터·읽기 예산은 lib/query/wrapup.ts.
import Link from "next/link";
import { useWrapup, type WrapupItem } from "@/lib/query/wrapup";
import { useFeedback } from "@/components/ui/Feedback";
import { SkeletonCard } from "@/components/ui/Skeleton";

const GROUPS = ["미리 해 둘 것", "방학식 날", "마무리"] as const;
const fmtDay = (d: string) =>
  `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일(${"일월화수목금토"[new Date(d + "T12:00:00+09:00").getDay()]})`;

export default function WrapupPanel() {
  const w = useWrapup(true);
  const { toast } = useFeedback();
  if (!w.ready) return <SkeletonCard />;
  const dTxt = w.daysLeft > 0 ? `D-${w.daysLeft}` : w.daysLeft === 0 ? "오늘" : `${-w.daysLeft}일 지남`;
  const pct = Math.round((w.doneCount / w.total) * 100);
  return (
    <div className="space-y-5">
      <section className="rounded-card border border-ink-200 bg-white p-5">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <p className="text-[13px] font-bold text-ink-500">방학식 {fmtDay(w.lastDay)}</p>
            <p className="mt-0.5 text-[28px] font-bold leading-none tracking-tight text-ink-900">{dTxt}</p>
          </div>
          <p className="text-[14px] text-ink-600">
            <b className="tnum text-[17px] text-ink-900">{w.doneCount}</b> / {w.total} 끝남
            {w.nowCount > 0 && (
              <span className="ml-2 rounded-full bg-warn-weak px-2 py-0.5 text-[12px] font-bold text-warn">지금 할 일 {w.nowCount}개</span>
            )}
          </p>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink-100" aria-hidden>
          <div className="h-full rounded-full bg-ink-900" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink-500">
          남은 신청·책·정산·잠금은 자동으로 확인해요. 나머지는 끝낸 뒤 ‘했어요’를 눌러 표시해요. 실행은 각 화면에서 해요.
        </p>
      </section>

      {GROUPS.map((g) => (
        <section key={g}>
          <h2 className="mb-2 text-[15px] font-bold text-ink-900">{g}</h2>
          <ul className="overflow-hidden rounded-card border border-ink-200 bg-white">
            {w.items
              .filter((i) => i.group === g)
              .map((i, n) => (
                <Row
                  key={i.key}
                  item={i}
                  first={n === 0}
                  checked={w.checked(i.key)}
                  onToggle={(on) => void w.setDone(i.key, on).catch(() => toast("저장하지 못했어요. 인터넷 연결을 확인해 주세요.", "error"))}
                />
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Row({ item, first, checked, onToggle }: { item: WrapupItem; first: boolean; checked: boolean; onToggle: (on: boolean) => void }) {
  const done = item.state === "done";
  const later = item.state === "later";
  return (
    <li className={`flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3.5 sm:flex-nowrap ${first ? "" : "border-t border-ink-100"}`}>
      {/* 상태 — 끝남 ✓ / 지금 / 아직 */}
      <span
        className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[13px] font-bold ${
          done ? "bg-success text-white" : later ? "border border-ink-200 bg-white text-ink-300" : "border-2 border-ink-900 bg-white text-ink-900"
        }`}
        aria-label={done ? "끝남" : later ? "아직 때가 아님" : "지금 할 수 있음"}
      >
        {done ? "✓" : ""}
      </span>
      <div className="min-w-0 flex-1 basis-[240px]">
        <p className={`text-[15px] font-bold ${done ? "text-ink-500" : "text-ink-900"}`}>
          {item.title}
          {later && <span className="ml-2 rounded bg-ink-100 px-1.5 py-0.5 text-[11px] font-bold text-ink-500">그날 해요</span>}
        </p>
        <p className="mt-0.5 text-[13px] leading-relaxed text-ink-600">{item.detail}</p>
        {item.warn && <p className="mt-1 text-[12.5px] leading-relaxed text-warn">⚠ {item.warn}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-10 sm:pl-0">
        {item.links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className="press inline-flex h-9 items-center rounded-full border border-ink-200 bg-white px-3.5 text-[13px] font-bold text-ink-800 hover:border-ink-300"
          >
            {l.label} →
          </Link>
        ))}
        {item.manual && (
          <button
            onClick={() => onToggle(!checked)}
            aria-pressed={checked}
            className={`press inline-flex h-9 items-center rounded-full px-3.5 text-[13px] font-bold ${
              checked ? "bg-ink-100 text-ink-600" : "bg-ink-900 text-white"
            }`}
          >
            {checked ? "했어요 ✓ (취소)" : "했어요"}
          </button>
        )}
      </div>
    </li>
  );
}

/** 오늘 운영 맨 위 한 줄 — 방학식 3주 전부터 2주 뒤까지만 (lib/query/wrapup.wrapupSeason) */
export function WrapupStrip() {
  const w = useWrapup(true);
  if (!w.ready) return null;
  const dTxt = w.daysLeft > 0 ? `D-${w.daysLeft}` : w.daysLeft === 0 ? "오늘" : `${-w.daysLeft}일 지남`;
  return (
    <Link
      href="/inbox?v=wrapup"
      className="press flex flex-wrap items-center justify-between gap-2 rounded-card border border-ink-200 bg-white px-4 py-3 hover:border-ink-300"
    >
      <span className="text-[14px] text-ink-800">
        <b className="text-ink-900">방학식 {dTxt}</b>
        <span className="mx-2 text-ink-300">·</span>
        학기말 마무리 <b className="tnum text-ink-900">{w.doneCount}</b>/{w.total}
        {w.nowCount > 0 && <span className="ml-2 rounded-full bg-warn-weak px-2 py-0.5 text-[12px] font-bold text-warn">지금 할 일 {w.nowCount}개</span>}
      </span>
      <span className="text-[13px] font-bold text-ink-500">보기 →</span>
    </Link>
  );
}
