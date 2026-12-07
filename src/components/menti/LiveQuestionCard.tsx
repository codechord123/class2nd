"use client";
// 💬 오늘 화면 맨 위 — 선생님이 질문을 띄워 두었으면 여기서 바로 답한다 (사용자 2026-12 '오늘 화면 카드 + 메뉴').
// 오늘 화면은 하루 종일 켜져 있을 수 있어 주기적으로 읽지 않는다 — 열 때·창으로 돌아올 때만(1분 캐시).
// 수업 중 계속 따라가려면 '실시간 질문' 화면(5초마다 따라 넘어감)으로.
import Link from "next/link";
import { useSession } from "@/stores/session";
import { isLiveActive, useMentiLive } from "@/lib/query/menti";
import MentiAnswerForm from "@/components/menti/MentiAnswerForm";

export default function LiveQuestionCard() {
  const { studentId } = useSession();
  const { data: live } = useMentiLive(false);
  if (studentId == null || !live || !isLiveActive(live)) return null;
  return (
    <section className="rise rounded-card border-2 border-ink-900 bg-white p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-[13px] font-bold text-ink-500">💬 선생님 질문이 열려 있어요</p>
        <Link href="/live" className="press text-[12.5px] font-bold text-ink-500 underline-offset-2 hover:underline">
          실시간 질문 화면으로 →
        </Link>
      </div>
      <MentiAnswerForm live={live} sid={studentId} />
    </section>
  );
}
