"use client";
// 🎫 자리 변경 승인 — 학생 자리 신청(기 2주 / 내일 하루)을 승인·반려한다.
// 예전엔 선생님 화면(teacher/page.tsx) 안에 그대로 적혀 있었다. 2026-12 '주제별 정리'로 떼어 내
//   · 오늘 운영 — 대기가 있을 때만 (매일 처리하는 일)
//   · 생활 › 자리 › 관리 — 늘 (자리에 관한 건 자리 화면에서 다 되게)
// 두 곳이 같은 캐시(pendingSeatRequests)를 쓴다 — 추가 읽기는 대기 건수만큼(보통 0~3건).
import { useSettings } from "@/lib/query/settings";
import { studentById } from "@/lib/roster";
import { usePendingSeatRequests, useDecideSeatRequest, findOccupant, requestWhen } from "@/lib/query/seatChange";
import { useFeedback } from "@/components/ui/Feedback";

export default function SeatApprovePanel({ id, always = false }: { id?: string; always?: boolean }) {
  const { data: settings } = useSettings();
  const { data: pendSeat } = usePendingSeatRequests(true);
  const decideSeat = useDecideSeatRequest();
  const { toast } = useFeedback();
  if (!always && !pendSeat?.length) return null;
  return (
    <section id={id} className="rounded-card border border-ink-200 bg-white p-5">
      <h2 className="text-lg font-bold">
        🎫 자리 변경 승인 대기{" "}
        <span className="text-sm font-normal text-ink-400">({pendSeat?.length ?? 0}건)</span>
      </h2>
      {!pendSeat?.length && <p className="mt-2 text-sm text-ink-400">대기 중인 신청이 없어요.</p>}
      <ul className={pendSeat?.length ? "mt-3 space-y-2" : "hidden"}>
        {pendSeat?.map((r) => {
          // 같은 자리를 먼저 신청한 친구가 있으면 순서를 알려 준다 (승인 순서가 곧 결과)
          const earlier = pendSeat.find(
            (x) =>
              x.id !== r.id &&
              x.week === r.week &&
              x.date === r.date &&
              x.targetGroup === r.targetGroup &&
              x.targetRole === r.targetRole &&
              x.createdAt < r.createdAt
          );
          return (
            <li
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-btn border border-ink-200 bg-white px-3.5 py-2.5"
            >
              <span className="flex min-w-0 items-center gap-2 text-[15px]">
                <span className="shrink-0 rounded bg-brand-weak px-1.5 py-0.5 text-[12px] font-bold text-brand-strong">
                  {studentById.get(r.studentId)?.name}
                </span>
                <span className="truncate text-ink-800">
                  → <b>{requestWhen(r)} {r.targetGroup}모둠</b> {r.targetRole} 지킴이
                </span>
                {earlier && (
                  <span className="shrink-0 rounded bg-warn-weak px-1.5 py-0.5 text-[11px] font-bold text-warn">
                    ⚠️ 같은 자리 먼저 신청: {studentById.get(earlier.studentId)?.name}
                  </span>
                )}
              </span>
              <span className="flex gap-1.5">
                <button
                  onClick={() =>
                    void (async () => {
                      if (!settings) return;
                      try {
                        const occ = await findOccupant(r.week, r.targetGroup, r.targetRole, r.date);
                        // 🈳 빈 역할(4명 모둠의 공석)은 맞바꿀 상대가 없다 — 승인하면 실버만
                        // 빠지고 자리는 그대로이므로 승인 자체를 막는다 (2026-08-19).
                        if (occ == null) {
                          toast(
                            `🈳 ${r.targetGroup}모둠 ${r.targetRole} 자리는 비어 있어요 — 맞바꿀 친구가 없어 승인할 수 없습니다. 반려해주세요.`,
                            "warn"
                          );
                          return;
                        }
                        const cost = r.date ? (settings.seatDayCost ?? 5) : settings.seatChangeCost;
                        const done = await decideSeat(r, true, occ ?? undefined, cost);
                        toast(
                          done
                            ? `✅ 승인${r.date ? ` (${requestWhen(r)})` : ""}: ${studentById.get(r.studentId)?.name} ↔ ${occ ? studentById.get(occ)?.name : "빈자리"} 교환 · 실버 ${cost}개 차감`
                            : "이미 처리된 신청이에요."
                        );
                      } catch (e) {
                        toast(`⚠️ ${e instanceof Error ? e.message : "승인 실패"}`, "error");
                      }
                    })()
                  }
                  className="press rounded-btn bg-success px-4 py-2 text-sm font-bold text-white"
                >
                  승인(자리 교환)
                </button>
                <button
                  onClick={() =>
                    void decideSeat(r, false).then(
                      () => toast("반려 처리했어요."),
                      (e: Error) => toast(`⚠️ ${e.message}`, "error")
                    )
                  }
                  className="press rounded-btn border border-danger/40 bg-white px-4 py-2 text-sm font-bold text-danger"
                >
                  반려
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
