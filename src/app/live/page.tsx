"use client";
// 💬 실시간 질문 — 학생 화면 (생활 › 실시간 질문). 선생님이 띄운 질문에 답한다.
// 이 화면에 있는 동안만 5초마다 '지금 질문' 문서 하나를 다시 읽는다 → 선생님이 넘기면 따라 넘어간다.
// 선생님이 오면 교실 도구 › 실시간 질문(발표 화면)으로.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/stores/session";
import { useMentiLive } from "@/lib/query/menti";
import Card from "@/components/ui/Card";
import EmptyState from "@/components/ui/EmptyState";
import MentiAnswerForm from "@/components/menti/MentiAnswerForm";

export default function LivePage() {
  const { role, studentId } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (role === "teacher") router.replace("/tools/menti");
  }, [role, router]);
  const { data: live, isLoading } = useMentiLive(role === "student" ? 5000 : false);
  if (role !== "student" || studentId == null) return null;
  return (
    <div className="mx-auto max-w-xl">
      <Card>
        {isLoading ? (
          <p className="py-10 text-center text-[14px] text-ink-400">불러오는 중…</p>
        ) : live?.run && live.q ? (
          <MentiAnswerForm live={live} sid={studentId} />
        ) : (
          <EmptyState emoji="💬" title="지금 열린 질문이 없어요" desc="선생님이 질문을 띄우면 여기에 바로 나와요." />
        )}
      </Card>
    </div>
  );
}
