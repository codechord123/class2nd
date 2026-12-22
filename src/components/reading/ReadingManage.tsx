"use client";
// 🐢 독서 › 관리 (선생님만) — 독서에 관한 선생님 일을 독서 화면 한 곳에.
// 2026-12 사용자: "거북이 독서 글자수 조절 어디서 했지?", "경로를 찾아가는 경우가 많아… 계열의 정리가 필요".
// 예전엔 규칙 = 설정 › 운영 규칙, 권수 보정·중복 = 학생·점수 › 점수 보정, 감상문집 = 설정 › 인쇄,
// 거북이 이벤트 = 설정 › 기타 — 네 곳에 흩어져 있었다. 패널은 그대로 옮기기만 했다(읽기·쓰기 변화 없음).
import { useState } from "react";
import { useSettings, usePatchSettings } from "@/lib/query/settings";
import SideSections from "@/components/ui/SideSections";
import Card from "@/components/ui/Card";
import NumberStepper from "@/components/ui/NumberStepper";
import ReadingAdjustPanel from "@/components/teacher/ReadingAdjustPanel";
import DuplicateReportPanel from "@/components/teacher/DuplicateReportPanel";
import BookletExportPanel from "@/components/teacher/BookletExportPanel";
import TurtleEventPanel from "@/components/teacher/TurtleEventPanel";

export const READING_MANAGE_SECTIONS = ["rules", "adjust", "print", "event"] as const;
export type ReadingManageSection = (typeof READING_MANAGE_SECTIONS)[number];

export default function ReadingManage({
  section,
  onSection,
}: {
  section: ReadingManageSection;
  onSection: (s: ReadingManageSection) => void;
}) {
  return (
    <SideSections
      sections={[
        { key: "rules", label: "독서 규칙", desc: "주간 의무 권수·감상문 최소 글자 수" },
        { key: "adjust", label: "권수 보정·중복", desc: "권수 고치기·중복 감상문 점검" },
        { key: "print", label: "감상문집", desc: "출판용 모음집 만들기" },
        { key: "event", label: "거북이 이벤트", desc: "응원 누르기 깜짝 이벤트" },
      ]}
      active={section}
      onChange={onSection}
    >
      {section === "rules" && <ReadingRulesCard />}
      {section === "adjust" && (
        <>
          <ReadingAdjustPanel />
          <div id="read-dup">
            <DuplicateReportPanel />
          </div>
        </>
      )}
      {section === "print" && <BookletExportPanel />}
      {section === "event" && <TurtleEventPanel />}
    </SideSections>
  );
}

/** 📝 독서 규칙 — 누르는 대로 바로 저장 (바꾼 키만, 다른 기기의 설정을 덮지 않게) */
function ReadingRulesCard() {
  const { data: settings } = useSettings();
  const patch = usePatchSettings();
  const [note, setNote] = useState("");
  if (!settings) return null;
  const save = (p: { weeklyReadingQuota?: number; readingCharLimit?: number }) => {
    setNote("저장 중…");
    patch(p).then(
      () => setNote("✓ 저장됨"),
      (e: unknown) => setNote(`⚠️ 저장 실패: ${e instanceof Error ? e.message : String(e)}`)
    );
  };
  const row = "flex items-center justify-between gap-3 rounded-card bg-ink-50 p-4";
  return (
    // 제목은 분류 머리('독서 규칙')가 이미 보여 준다 — 카드엔 안내 한 줄과 저장 상태만
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] leading-relaxed text-ink-500">
          누르는 대로 바로 저장돼요. 학생 화면은 다음에 열 때(길어도 3분 안에) 바뀌어요.
        </p>
        {note && <span className="text-[12.5px] font-bold text-ink-600">{note}</span>}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div id="read-charlimit" className={row}>
          <span className="text-sm font-bold text-ink-800">
            감상문 최소 글자 수
            <span className="mt-0.5 block text-[11.5px] font-normal text-ink-500">칸을 합친 글자 수 · 이보다 짧으면 임시저장만</span>
          </span>
          <select
            value={settings.readingCharLimit}
            onChange={(e) => save({ readingCharLimit: Number(e.target.value) })}
            className="h-10 rounded-btn border border-ink-300 bg-white px-3 text-sm font-bold"
            aria-label="감상문 최소 글자 수"
          >
            {[...new Set([300, 400, 500, 600, 700, 800, 900, 1000, 1200, 1500, settings.readingCharLimit])]
              .sort((a, b) => a - b)
              .map((n) => (
                <option key={n} value={n}>
                  {n}자
                </option>
              ))}
          </select>
        </div>
        <div id="read-quota" className={row}>
          <span className="text-sm font-bold text-ink-800">
            주간 의무 권수
            <span className="mt-0.5 block text-[11.5px] font-normal text-ink-500">한 주에 읽기로 한 권수</span>
          </span>
          <NumberStepper value={settings.weeklyReadingQuota} min={0} max={20} onChange={(v) => save({ weeklyReadingQuota: v })} />
        </div>
      </div>
    </Card>
  );
}
