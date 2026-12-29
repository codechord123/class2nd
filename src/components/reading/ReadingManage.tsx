"use client";
// 🐢 독서 › 관리 (선생님만) — 독서에 관한 선생님 일을 독서 화면 한 곳에.
// 2026-12 사용자: "거북이 독서 글자수 조절 어디서 했지?", "경로를 찾아가는 경우가 많아… 계열의 정리가 필요".
// 예전엔 규칙 = 설정 › 운영 규칙, 권수 보정·중복 = 학생·점수 › 점수 보정, 감상문집 = 설정 › 인쇄,
// 거북이 이벤트 = 설정 › 기타 — 네 곳에 흩어져 있었다. 패널은 그대로 옮기기만 했다(읽기·쓰기 변화 없음).
import { useState } from "react";
import Link from "next/link";
import { useSettings, usePatchSettings } from "@/lib/query/settings";
import { useEventBoost } from "@/lib/query/classMeta";
import { todayKST } from "@/lib/date";
import { teacherUrl } from "@/lib/navIndex";
import SideSections from "@/components/ui/SideSections";
import Card from "@/components/ui/Card";
import NumberStepper from "@/components/ui/NumberStepper";
import ReadingAdjustPanel from "@/components/teacher/ReadingAdjustPanel";
import DuplicateReportPanel from "@/components/teacher/DuplicateReportPanel";
import BookletExportPanel from "@/components/teacher/BookletExportPanel";
import TurtleEventPanel from "@/components/teacher/TurtleEventPanel";

export const READING_MANAGE_SECTIONS = ["rules", "adjust", "print", "boost", "event"] as const;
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
        // 독서 점수 배수는 칭찬·MVP 배수와 한 칸(점수 보정 › 이벤트 점수)이라 여기엔 지금 상태와 가는 길만 둔다
        { key: "boost", label: "독서 점수 이벤트", desc: "기간 동안 독서 점수 2배 등" },
        { key: "event", label: "거북이 응원 이벤트", desc: "응원 누르기 깜짝 이벤트 (점수와 무관)" },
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
      {section === "boost" && <ReadBoostCard />}
      {section === "event" && <TurtleEventPanel />}
    </SideSections>
  );
}

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

/**
 * 🎉 독서 점수 이벤트 — 지금 상태 + 고치러 가는 길.
 * 2026-12 사용자 "거북이 독서 점수 등 이벤트 점수 수정 메뉴가 안 보이는데": 독서 일은 독서 › 관리에 모았는데
 * 독서 점수 배수만 학생·점수 › 점수 보정 안에 있어 여기서는 길이 없었다. 배수는 칭찬·MVP·페어플레이와 한 칸에서
 * 같이 저장·재집계하므로 패널을 두 곳에 두지 않고 상태만 보여 준다 (읽기: 이벤트 문서 1건 — 배너와 같은 캐시).
 */
function ReadBoostCard() {
  const { data: ev, isLoading } = useEventBoost();
  const today = todayKST();
  const hasPeriod = !!ev?.active && !!ev.from && !!ev.to;
  const read = ev?.read || 1;
  const state = !ev
    ? null
    : !hasPeriod
      ? { tone: "bg-ink-50 text-ink-700 ring-ink-200", text: "⚪ 지금은 이벤트가 꺼져 있어요 — 독서 점수는 권당 2점 그대로예요." }
      : today < ev.from
        ? { tone: "bg-amber-50 text-amber-700 ring-amber-200", text: `🗓 ${md(ev.from)}부터 시작해요 (${md(ev.from)}~${md(ev.to)}) · 독서 ×${read}` }
        : today > ev.to
          ? { tone: "bg-ink-50 text-ink-700 ring-ink-200", text: `⚪ ${md(ev.to)}에 끝났어요 (${md(ev.from)}~${md(ev.to)}) · 독서 ×${read}` }
          : read > 1
            ? { tone: "bg-emerald-50 text-emerald-700 ring-emerald-200", text: `🟢 진행 중 (${md(ev.from)}~${md(ev.to)}) · 독서 점수 ×${read} — 감상문 한 편에 ${2 * read}점` }
            : { tone: "bg-ink-50 text-ink-700 ring-ink-200", text: `🟢 이벤트는 진행 중인데(${md(ev.from)}~${md(ev.to)}) 독서 배수는 ×1이에요.` };
  return (
    <Card
      title="🎉 독서 점수 이벤트"
      desc="정한 기간 동안 감상문 점수를 배수로 올려요. 칭찬·MVP·페어플레이 배수와 한 칸에서 같이 정해요."
    >
      {isLoading || !state ? (
        <p className="mt-3 text-[13px] text-ink-500">불러오는 중…</p>
      ) : (
        <p className={`mt-3 rounded-btn px-3 py-2.5 text-[13.5px] font-bold ring-1 ${state.tone}`}>
          {ev?.name?.trim() ? `「${ev.name.trim()}」 ` : ""}
          {state.text}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link
          href={teacherUrl("students", "adjust", "event")}
          className="press inline-flex min-h-10 items-center rounded-btn bg-brand px-4 text-sm font-bold text-white"
        >
          이벤트 점수 고치러 가기 →
        </Link>
        <span className="text-[12px] text-ink-500">선생님 › 학생·점수 › 점수 보정 › 이벤트 점수</span>
      </div>
      <p className="mt-3 text-[12px] leading-relaxed text-ink-500">
        저장하면 그 기간의 점수를 바로 다시 계산해요. 주말·공휴일 감상문은 배수가 붙어도 개인 점수에만 들어가요.
      </p>
    </Card>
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
