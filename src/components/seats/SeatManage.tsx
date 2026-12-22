"use client";
// 💺 자리 › 관리 (선생님만) — 자리에 관한 선생님 일을 자리 화면 한 곳에.
// 2026-12 사용자: "경로를 찾아가는 경우가 많아… 계열의 정리가 필요". 예전엔 승인 = 오늘 운영,
// 직접 바꾸기 = 설정, 비용 = 설정 › 운영 규칙에 흩어져 있었다. 자리표 바로 아래에서 다 한다.
// 읽기: 승인 대기 목록(대기 건수만큼) + 교환 목록 문서 — 자리표가 이미 읽는 문서라 사실상 추가 0~3건.
import { useState } from "react";
import { useSettings, usePatchSettings } from "@/lib/query/settings";
import SeatApprovePanel from "@/components/teacher/SeatApprovePanel";
import SeatSwapPanel from "@/components/teacher/SeatSwapPanel";
import Card from "@/components/ui/Card";
import NumberStepper from "@/components/ui/NumberStepper";

export default function SeatManage() {
  return (
    <div className="space-y-4 border-t border-ink-200 pt-5">
      <div>
        <h2 className="text-[19px] font-bold tracking-tight text-ink-900">관리</h2>
        <p className="mt-0.5 text-[13px] text-ink-500">신청 승인 · 직접 바꾸기 · 신청 비용 — 선생님에게만 보여요</p>
      </div>
      <SeatApprovePanel id="seat-approve" always />
      <div id="seat-swap">
        <SeatSwapPanel />
      </div>
      <SeatCostCard />
    </div>
  );
}

/** 🎫 자리 신청 비용 — 누르는 대로 바로 저장 (바꾼 키만) */
function SeatCostCard() {
  const { data: settings } = useSettings();
  const patch = usePatchSettings();
  const [note, setNote] = useState("");
  if (!settings) return null;
  const save = (p: { seatChangeCost?: number; seatDayCost?: number }) => {
    setNote("저장 중…");
    patch(p).then(
      () => setNote("✓ 저장됨"),
      (e: unknown) => setNote(`⚠️ 저장 실패: ${e instanceof Error ? e.message : String(e)}`)
    );
  };
  const row = "flex items-center justify-between gap-3 rounded-card bg-ink-50 p-4";
  return (
    <div id="seat-cost">
      <Card
        title="🎫 자리 신청 비용"
        desc="학생이 자리를 신청할 때 내는 실버 — 선생님이 승인하면 빠져요. 누르는 대로 바로 저장돼요."
        action={note ? <span className="text-[12.5px] font-bold text-ink-500">{note}</span> : undefined}
      >
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className={row}>
            <span className="text-sm font-bold text-ink-800">기(2주) 자리 바꾸기</span>
            <NumberStepper value={settings.seatChangeCost} min={0} max={20} onChange={(v) => save({ seatChangeCost: v })} />
          </div>
          <div className={row}>
            <span className="text-sm font-bold text-ink-800">내일 하루 자리 바꾸기</span>
            <NumberStepper value={settings.seatDayCost ?? 5} min={0} max={20} onChange={(v) => save({ seatDayCost: v })} />
          </div>
        </div>
      </Card>
    </div>
  );
}
