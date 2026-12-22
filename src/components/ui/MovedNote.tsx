// 📦 옮긴 자리 안내 — 패널을 주제 화면(독서·자리)으로 옮긴 뒤 옛 자리에 남기는 한 줄.
// 2026-12 사용자: "경로를 찾아가는 경우가 많아, 계열의 정리가 필요" — 손이 기억하는 옛 자리로 와도
// 길을 잃지 않게, 무엇이 어디로 갔는지와 바로 가는 버튼만 둔다 (같은 패널을 두 곳에 두지 않는다).
import Link from "next/link";

export default function MovedNote({ what, where, href }: { what: string; where: string; href: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-dashed border-ink-300 bg-ink-50 px-4 py-3">
      <p className="min-w-0 text-[13.5px] leading-snug text-ink-700">
        <b className="text-ink-900">{what}</b>
        <span className="text-ink-500"> — 이제 </span>
        <b className="text-ink-900">{where}</b>에 있어요.
      </p>
      <Link
        href={href}
        className="press inline-flex h-9 shrink-0 items-center rounded-full bg-ink-900 px-4 text-[13px] font-bold text-white"
      >
        바로 가기
      </Link>
    </div>
  );
}
