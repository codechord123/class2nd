"use client";
// 📦 기록관 첫 화면 — 학기가 끝난 뒤 학생의 '오늘' 자리 (lib/archive.ts).
// 사용자 2026-12: "올해 아이들이 접속하면 자기들 기록을 영원히 볼 수 있게". 오늘 할 일(평가·투표·칭찬)은 없으니
// 대신 '무엇을 볼 수 있는지'를 한 화면에 — 누르면 그 기록으로 간다. 읽기는 각 화면이 원래 읽던 만큼만.
import Link from "next/link";
import { useSession } from "@/stores/session";
import { studentById } from "@/lib/roster";
import MyStatus from "@/components/home/MyStatus";

const DOORS: { href: string; title: string; desc: string }[] = [
  { href: "/team", title: "내 점수와 받은 마음", desc: "날마다의 점수 · 받은 칭찬 · 모둠 기록" },
  { href: "/reading", title: "감상문", desc: "내가 쓴 글과 친구들의 글 · 댓글" },
  { href: "/letters", title: "우체통", desc: "선생님과 주고받은 편지" },
  { href: "/seats", title: "자리", desc: "우리가 앉았던 자리표" },
  { href: "/rules", title: "법전", desc: "우리 반이 함께 만든 헌법과 법률" },
  { href: "/vote", title: "투표·건의", desc: "우리가 정한 것들 · 게시판 글" },
];

export default function ArchiveHome() {
  const { studentId } = useSession();
  const name = studentById.get(studentId ?? 0)?.name;
  return (
    <div className="space-y-5">
      <section className="rounded-card border border-ink-200 bg-white p-6">
        <p className="text-[13px] font-bold text-ink-500">5학년 2학기 기록관</p>
        <h2 className="mt-1 text-[22px] font-bold leading-snug tracking-tight text-ink-900">
          {name ? `${name}, ` : ""}한 학기 동안 수고했어요.
        </h2>
        <p className="mt-2 text-[14px] leading-relaxed text-ink-600">
          학기가 끝나서 새로 쓰는 것(평가·칭찬·상점·자리·감상문)은 닫혔어요. 그동안 쌓은 기록은 그대로 남아 있어서 언제든 다시 볼 수 있어요.
        </p>
      </section>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {DOORS.map((d) => (
          <li key={d.href}>
            <Link
              href={d.href}
              className="press flex h-full min-h-[84px] items-center justify-between gap-3 rounded-card border border-ink-200 bg-white px-5 py-4 hover:border-ink-300"
            >
              <span className="min-w-0">
                <span className="block text-[16px] font-bold text-ink-900">{d.title}</span>
                <span className="mt-0.5 block text-[13px] leading-snug text-ink-500">{d.desc}</span>
              </span>
              <span aria-hidden className="shrink-0 text-[15px] text-ink-300">
                →
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <MyStatus variant="aside" />
    </div>
  );
}
