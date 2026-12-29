"use client";
// 👩‍🏫 마음 나누기의 선생님 칸 — 학생별 오늘 감정 + 우체통 (사용자 2026-12: 날씨 아래가 비어 있었다 —
//   "여기 빈칸에 감정을 넣고, 우체통도 같이 넣어주면 좋겠는데").
// 학생을 한 번 고르면(이름 칩·달력·담벼락의 '편지 쓰기') 달력과 편지 칸이 같이 그 아이로 바뀐다.
//
// 🔒 이름이 붙은 감정은 아이들끼리 보면 안 된다(감정 체크는 비공개 — 사용자 확정 2026-10-07).
//    이 화면은 교실 큰 화면에 띄우기도 하므로 '펼치기'를 눌렀을 때만 읽고 보여 준다 —
//    화면을 열 때마다 접힌 채로 시작한다(기억해 두지 않는다).
// 읽기: 펼칠 때 감정 기록 1 + 오늘 제출 문서(최대 25, 오늘 운영과 같은 캐시) · 학생을 고르면 우체통 표지 1.
import { useState } from "react";
import Link from "next/link";
import { students } from "@/lib/roster";
import { teacherUrl } from "@/lib/navIndex";
import { moodLetterText } from "@/lib/letterIntent";
import Card from "@/components/ui/Card";
import MoodTodayBody, { useLiveMoodHist } from "@/components/teacher/MoodToday";
import StudentLetterBox, { focusLetterBox, type useLetterDrafts } from "@/components/teacher/StudentLetterBox";

export const US_LETTER_TEXT_ID = "us-letter-text";

export default function TeacherDesk({
  today,
  pick,
  onPick,
  drafts,
}: {
  today: string;
  pick: number | null;
  onPick: (id: number | null) => void;
  drafts: ReturnType<typeof useLetterDrafts>;
}) {
  const [open, setOpen] = useState(false);
  const active = students.filter((s) => !s.inactive);

  return (
    <>
      <div id="us-mood" className="scroll-mt-28">
      <Card
        title="🙂 학생별 오늘 감정"
        desc="선생님만 보는 칸이에요. 아이들 이름이 나오니 큰 화면에 띄웠을 땐 펼치지 마세요."
        action={
          <button
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className={`press min-h-10 rounded-btn px-4 text-sm font-bold ${
              open ? "bg-ink-100 text-ink-700" : "bg-brand text-white"
            }`}
          >
            {open ? "접기" : "펼치기"}
          </button>
        }
      >
        {open && (
          <MoodDesk
            today={today}
            pick={pick}
            onPick={onPick}
            onLetter={(id, v) => {
              onPick(id);
              drafts.seed(id, moodLetterText(v));
              focusLetterBox(US_LETTER_TEXT_ID);
            }}
          />
        )}
      </Card>
      </div>

      <div id="us-letters" className="scroll-mt-28">
      <Card
        title="💌 우체통"
        desc="학생을 고르면 그 아이에게 바로 편지를 쓰고, 주고받은 편지도 볼 수 있어요."
        action={
          <Link
            href="/inbox?v=letters"
            className="press inline-flex min-h-10 items-center rounded-btn bg-ink-100 px-3.5 text-[13px] font-bold text-ink-700"
          >
            편지함 전체 →
          </Link>
        }
      >
        <select
          value={pick ?? ""}
          onChange={(e) => onPick(e.target.value ? Number(e.target.value) : null)}
          className="mt-3 min-h-11 w-full rounded-btn border border-ink-300 px-3 text-sm font-bold"
          aria-label="편지를 받을 학생"
        >
          <option value="">학생 선택…</option>
          {active.map((s) => (
            <option key={s.id} value={s.id}>
              {s.id}번 {s.name}
            </option>
          ))}
        </select>
        {pick == null ? (
          <p className="mt-3 rounded-btn bg-ink-50 px-3 py-3 text-[13px] text-ink-500">
            학생을 고르면 편지 칸이 열려요. 담벼락 카드의 &lsquo;편지 쓰기&rsquo;나 위 감정 칩을 눌러도 돼요.
          </p>
        ) : (
          <StudentLetterBox
            key={pick}
            sid={pick}
            text={drafts.textOf(pick)}
            onText={(t) => drafts.setText(pick, t)}
            textId={US_LETTER_TEXT_ID}
            className="mt-3"
          />
        )}
      </Card>
      </div>
    </>
  );
}

/** 펼쳤을 때만 그려진다 — 감정 기록을 읽는 훅이 여기 있어서, 접혀 있는 동안은 읽지 않는다 */
function MoodDesk({
  today,
  pick,
  onPick,
  onLetter,
}: {
  today: string;
  pick: number | null;
  onPick: (id: number) => void;
  onLetter: (id: number, v: number) => void;
}) {
  const { hist, isLoading, error, refetchToday, todayFetching } = useLiveMoodHist(today);
  return (
    <>
      <MoodTodayBody
        hist={hist}
        today={today}
        isLoading={isLoading}
        error={error}
        sel={pick}
        onPick={onPick}
        onLetter={onLetter}
      />
      <p className="mt-3 text-[12px] leading-relaxed text-ink-500">
        이름을 누르면 그 아이의 달력과 편지 칸으로, <b>이모티콘을 누르면</b> 그 기분이 담긴 첫 문장으로 편지를 써요.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          onClick={() => void refetchToday()}
          disabled={todayFetching}
          className="press min-h-10 rounded-btn bg-ink-100 px-3.5 text-[13px] font-bold text-ink-700 disabled:opacity-50"
        >
          {todayFetching ? "불러오는 중…" : "새로고침"}
        </button>
        <Link
          href={teacherUrl("log", "mood")}
          className="press inline-flex min-h-10 items-center rounded-btn bg-white px-3.5 text-[13px] font-bold text-ink-700 ring-1 ring-ink-200"
        >
          감정 통계·관찰 기록 →
        </Link>
      </div>
    </>
  );
}
