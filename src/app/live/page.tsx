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
  // 읽기 예산 (2026-12 무료 한도 초과 뒤, 사용자 확정 "학생은 버튼으로만 확인"): 학생 기기는 주기적으로 읽지 않는다.
  //   예전엔 25명 × 5초 = 분당 300읽기. 지금은 화면을 열 때·다시 볼 때·'새 질문 받기'를 누를 때만 문서 하나.
  //   결과는 큰 화면(선생님)에서만 보므로 학생은 질문을 받아 답만 내면 된다. 보낼 땐 서버를 다시 확인한다.
  const { data: live, isLoading, refetch, isFetching } = useMentiLive(false);
  const checkBtn = (label: string) => (
    <button
      onClick={() => void refetch()}
      disabled={isFetching}
      className="press mx-auto mt-4 block h-12 rounded-full bg-brand px-6 text-[15px] font-bold text-white disabled:opacity-50"
    >
      {isFetching ? "확인 중…" : label}
    </button>
  );
  if (role !== "student" || studentId == null) return null;
  return (
    <div className="mx-auto max-w-xl">
      <Card>
        {isLoading ? (
          <p className="py-10 text-center text-[14px] text-ink-400">불러오는 중…</p>
        ) : live && isLiveActive(live) ? (
          <>
            <MentiAnswerForm live={live} sid={studentId} />
            <p className="mt-5 text-center text-[12.5px] text-ink-500">선생님이 다음 질문을 띄우면 아래 버튼을 눌러요</p>
            {checkBtn("🔄 다음 질문 받기")}
          </>
        ) : (
          <>
            <EmptyState emoji="💬" title="지금 열린 질문이 없어요" desc="선생님이 질문을 띄우면 아래 버튼을 눌러 주세요." />
            {checkBtn("🔄 새 질문 받기")}
          </>
        )}
      </Card>
    </div>
  );
}
