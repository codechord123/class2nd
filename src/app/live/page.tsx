"use client";
// 💬 실시간 질문 — 학생 화면 (생활 › 실시간 질문). 선생님이 띄운 질문에 답한다.
// 이 화면에 있는 동안만 '지금 질문' 문서 하나를 다시 읽는다(열린 질문 8초·없으면 30초, 탭이 보일 때만) → 선생님이 넘기면 따라 넘어간다.
// 선생님이 오면 교실 도구 › 실시간 질문(발표 화면)으로.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/stores/session";
import { isLiveActive, useMentiLive } from "@/lib/query/menti";
import Card from "@/components/ui/Card";
import EmptyState from "@/components/ui/EmptyState";
import MentiAnswerForm from "@/components/menti/MentiAnswerForm";

export default function LivePage() {
  const { role, studentId } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (role === "teacher") router.replace("/tools/menti");
  }, [role, router]);
  // 읽기 예산 (2026-12 무료 한도 초과 뒤): 25명 × 5초 = 분당 300읽기였다 —
  // 질문이 열려 있을 땐 8초, 없거나 닫혔거나 30분 넘게 그대로면(끝내기를 잊음) 1분. 보낼 땐 서버를 다시 확인한다.
  const { data: liveNow } = useMentiLive(false);
  const active = isLiveActive(liveNow);
  const { data: live, isLoading } = useMentiLive(role === "student" ? (active ? 8000 : 60000) : false);
  if (role !== "student" || studentId == null) return null;
  return (
    <div className="mx-auto max-w-xl">
      <Card>
        {isLoading ? (
          <p className="py-10 text-center text-[14px] text-ink-400">불러오는 중…</p>
        ) : live && isLiveActive(live) ? (
          <MentiAnswerForm live={live} sid={studentId} />
        ) : (
          <EmptyState emoji="💬" title="지금 열린 질문이 없어요" desc="선생님이 질문을 띄우면 여기에 바로 나와요." />
        )}
      </Card>
    </div>
  );
}
