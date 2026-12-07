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
  // 읽기 예산 (2026-12 무료 한도 초과 뒤, 사용자 "더 줄여야 해"): 예전엔 25명 × 5초 = 분당 300읽기였다.
  //   · 질문이 열려 있을 때만 15초마다 (25명 = 분당 100읽기). 보낼 땐 서버를 다시 확인하므로 늦게 따라와도 안전.
  //   · 질문이 없거나 닫혔거나 30분 넘게 그대로면(끝내기를 잊음) 주기 확인을 아예 안 한다 — 화면을 다시 볼 때와
  //     '새 질문 확인' 버튼으로만. 켜 둔 채 둔 기기는 읽기 0.
  const { data: liveNow } = useMentiLive(false);
  const active = isLiveActive(liveNow);
  const { data: live, isLoading, refetch, isFetching } = useMentiLive(role === "student" && active ? 15000 : false);
  const checkBtn = (label: string) => (
    <button
      onClick={() => void refetch()}
      disabled={isFetching}
      className="press mx-auto mt-3 block h-10 rounded-full bg-ink-100 px-4 text-[13px] font-bold text-ink-700 disabled:opacity-50"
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
            <p className="mt-4 text-center text-[12px] text-ink-400">선생님이 다음 질문으로 넘기면 15초 안에 바뀌어요</p>
            {checkBtn("🔄 다음 질문 지금 확인")}
          </>
        ) : (
          <>
            <EmptyState emoji="💬" title="지금 열린 질문이 없어요" desc="선생님이 질문을 띄우면 아래 버튼을 눌러 주세요." />
            {checkBtn("🔄 새 질문 확인")}
          </>
        )}
      </Card>
    </div>
  );
}
