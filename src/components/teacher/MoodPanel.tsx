"use client";
// 🙂 감정 돌아보기 (교사) — 오늘 한눈에 + 살펴볼 친구 + 학생별 추이 + 교사 관찰(선택).
// 트래킹의 핵심은 '오늘 0을 누른 아이'가 아니라 '저조가 이어지는 아이'다 —
// 아이들은 장난으로도 0을 누르므로 단일 값으로 판단하면 틀린다.
import { useMemo, useState } from "react";
import Link from "next/link";
import { students, studentById } from "@/lib/roster";
import { todayKST } from "@/lib/date";
import Card from "@/components/ui/Card";
import EmptyState from "@/components/ui/EmptyState";
import { Textarea } from "@/components/ui/Field";
import { useFeedback } from "@/components/ui/Feedback";
import { revealPanel } from "@/lib/revealPanel";
import { brandHeader, esc, openPrintWindow } from "@/lib/exportDoc";
import MoodStats from "@/components/teacher/MoodStats";
import MoodMap from "@/components/teacher/MoodMap";
import MoodTodayBody, { useLiveMoodHist } from "@/components/teacher/MoodToday";
import StudentLetterBox, { focusLetterBox, useLetterDrafts } from "@/components/teacher/StudentLetterBox";
import { moodLetterText } from "@/lib/letterIntent";
import {
  LOW_STREAK_DAYS,
  MOOD_FACES,
  MOOD_LABELS,
  lowStreak,
  recentMoods,
  useSaveTeacherMood,
} from "@/lib/query/mood";

const nm = (id: number) => studentById.get(id)?.name ?? `${id}번`;
const fmtDay = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const LETTER_TEXT_ID = "mood-letter-text";

export default function MoodPanel() {
  const { toast } = useFeedback();
  const today = todayKST();
  // 감정 기록 + 오늘 치 덧씌우기 — 마음 나누기의 선생님 칸과 같은 캐시 (MoodToday)
  const { hist, isLoading, error, refetchToday, todayFetching } = useLiveMoodHist(today);
  const saveTeacherMood = useSaveTeacherMood();

  const active = useMemo(() => students.filter((s) => !s.inactive), []);
  const [sel, setSel] = useState<number | null>(null);
  const drafts = useLetterDrafts(); // 💌 학생마다 따로 쓰던 편지

  // 교사 관찰 입력 (선택 — 매번 하는 게 아니라 필요할 때만)
  const [obsDate, setObsDate] = useState(today);
  const [obsV, setObsV] = useState<number | null>(null);
  const [obsNote, setObsNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function saveObs() {
    if (sel == null || busy) return;
    setBusy(true);
    try {
      await saveTeacherMood(obsDate, sel, obsV, obsNote);
      toast("관찰을 기록했어요.", "success");
      setObsNote("");
    } catch (e) {
      toast(e instanceof Error ? e.message : "기록 실패", "error");
    } finally {
      setBusy(false);
    }
  }

  // 🖨️ 학부모·상담용 — 최근 60회 자기보고 + 선생님 관찰을 한 장으로 (점수 없음)
  function printStudent(id: number) {
    const rows = recentMoods(hist, id, 60);
    const obs = Object.entries(hist?.teacher ?? {})
      .map(([date, m]) => ({ date, o: m?.[String(id)] }))
      .filter((x) => x.o && (x.o.v != null || x.o.note));
    const dates = [...new Set([...rows.map((r) => r.date), ...obs.map((o) => o.date)])].sort();
    const avg = rows.length ? rows.reduce((a, b) => a + b.v, 0) / rows.length : null;
    const body =
      brandHeader(`${esc(nm(id))} 감정 기록`, `자기보고 ${rows.length}회 · 평균 ${avg == null ? "–" : avg.toFixed(1)} / 5`) +
      `<table><thead><tr><th>날짜</th><th>스스로 고른 기분</th><th>선생님 관찰</th></tr></thead><tbody>` +
      dates
        .map((d) => {
          const r = rows.find((x) => x.date === d);
          const o = obs.find((x) => x.date === d)?.o;
          return `<tr><td>${esc(fmtDay(d))}</td><td>${r ? `${MOOD_FACES[r.v]} ${esc(MOOD_LABELS[r.v])}` : ""}</td><td>${
            o ? `${o.v != null ? `${MOOD_FACES[o.v]} ` : ""}${esc(o.note ?? "")}` : ""
          }</td></tr>`;
        })
        .join("") +
      `</tbody></table>`;
    openPrintWindow(`${nm(id)} 감정 기록`, body);
  }

  // 💌 이모티콘을 누르면 그 아이가 골라지고, 그 기분이 담긴 첫 문장과 함께 아래 편지 칸으로.
  //    (2026-10-12 사용자 요청 → 2026-12 "여기에 편지 보내기도 있어야 하는데 학생 클릭하면":
  //     예전엔 편지함으로 건너갔다. 이제 이 화면에서 바로 쓰고 보낸다)
  function writeLetter(id: number, v: number) {
    setSel(id);
    drafts.seed(id, moodLetterText(v));
    focusLetterBox(LETTER_TEXT_ID);
  }

  const trend = sel != null ? recentMoods(hist, sel, 30) : [];
  const selObs = sel != null ? hist?.teacher?.[obsDate]?.[String(sel)] : undefined;

  return (
    <>
      <Card
        title="🙂 오늘의 감정"
        desc="아이들이 모둠 활동을 시작하며 고른 기분이에요. 점수와는 무관해요."
        action={
          <button
            onClick={() => void refetchToday()}
            disabled={todayFetching}
            className="press rounded-btn bg-ink-100 px-3 py-1.5 text-xs font-bold text-ink-600 disabled:opacity-50"
          >
            {todayFetching ? "…" : "새로고침"}
          </button>
        }
      >
        <MoodTodayBody
          hist={hist}
          today={today}
          isLoading={isLoading}
          error={error}
          sel={sel}
          onPick={setSel}
          onLetter={writeLetter}
        />
        <p className="mt-2 text-[11px] text-ink-400">
          💌 <b>이모티콘을 누르면</b> 그 기분이 담긴 첫 문장과 함께 아래 &lsquo;학생별 돌아보기&rsquo;의 편지 칸으로, 이름을
          누르면 그 아이 흐름 보기로 가요.
          <br />
          🔒 아이들은 <b>서로의 기분을 볼 수 없어요</b> — 비교·놀림이 생기면 솔직하게 고르지
          못하니까요. 기분은 점수·할 일 완주에 들어가지 않습니다. 학생 화면엔 이름 없는
          &lsquo;반 마음 날씨&rsquo;만 보여요 ·{" "}
          <Link href="/us" className="font-bold text-brand-strong underline">🌈 마음 담벼락 보기</Link>
        </p>
      </Card>

      <MoodMap
        hist={hist}
        today={today}
        onPick={(id) => {
          setSel(id);
          document.getElementById("mood-student")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
      />

      <MoodStats
        hist={hist}
        today={today}
        onPick={(id) => {
          setSel(id);
          document.getElementById("mood-student")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
      />

      <Card
        className="scroll-mt-28"
        title={<span id="mood-student">📈 학생별 돌아보기</span>}
        desc="이름을 고르면 최근 30일 흐름과 선생님 관찰을 함께 볼 수 있어요."
      >
        <select
          value={sel ?? ""}
          onChange={(e) => setSel(e.target.value ? Number(e.target.value) : null)}
          className="mt-3 rounded-btn border border-ink-300 px-3 py-2 text-sm"
        >
          <option value="">학생 선택…</option>
          {active.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        {sel != null && (
          <button
            onClick={() => printStudent(sel)}
            className="press ml-2 rounded-btn bg-white px-3 py-2 text-sm font-bold text-ink-600 ring-1 ring-ink-200"
          >
            🖨️ 상담용 인쇄
          </button>
        )}
        {sel == null ? (
          <EmptyState emoji="📈" title="학생을 고르면 흐름이 보여요" />
        ) : (
          <>
            {trend.length === 0 ? (
              <p className="mt-3 text-sm text-ink-400">아직 기록이 없어요.</p>
            ) : (
              <>
                {/* 막대 그래프 — 날짜별 자기보고. 낮을수록 붉게 */}
                <div className="mt-3 flex items-end gap-1 overflow-x-auto rounded-btn bg-ink-50 p-3">
                  {trend.map((t) => (
                    <span
                      key={t.date}
                      title={`${t.date} · ${MOOD_LABELS[t.v]}`}
                      className="flex shrink-0 flex-col items-center gap-1"
                    >
                      <span
                        className={`w-5 rounded-t ${
                          t.v <= 1 ? "bg-rose-400" : t.v <= 2 ? "bg-amber-400" : "bg-emerald-400"
                        }`}
                        style={{ height: `${8 + t.v * 12}px` }}
                      />
                      <span className="tnum text-[9px] text-ink-400">{fmtDay(t.date)}</span>
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-xs text-ink-600">
                  최근 {trend.length}회 평균{" "}
                  <b className="tnum">
                    {(trend.reduce((a, b) => a + b.v, 0) / trend.length).toFixed(1)}
                  </b>
                  {lowStreak(hist, sel) >= LOW_STREAK_DAYS && (
                    <span className="ml-2 font-bold text-rose-700">
                      · 🔴 {lowStreak(hist, sel)}회 연속 힘들어하고 있어요
                    </span>
                  )}
                </p>
              </>
            )}

            {/* 교사 관찰 — 선택. 매번 적을 필요 없고, 눈에 밟히는 날만 남긴다 */}
            <div className="mt-4 rounded-btn bg-ink-50 p-3">
              <p className="text-[13px] font-bold text-ink-700">
                👩‍🏫 선생님 관찰{" "}
                <span className="font-normal text-ink-500">— 선생님만 봐요 · 필요할 때만 남기세요</span>
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={obsDate}
                  max={today}
                  onChange={(e) => setObsDate(e.target.value)}
                  className="rounded-btn border border-ink-300 px-2 py-1.5 text-sm"
                />
                <div className="flex gap-1">
                  {MOOD_FACES.map((f, v) => (
                    <button
                      key={v}
                      onClick={() => setObsV(obsV === v ? null : v)}
                      className={`press rounded-btn px-2 py-1 text-lg leading-none ring-1 ${
                        obsV === v ? "bg-brand-weak ring-brand" : "bg-white ring-ink-200"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
              {selObs?.v != null && (
                <p className="mt-1.5 text-xs text-ink-500">
                  이 날 기록해 둔 관찰: {MOOD_FACES[selObs.v]} {MOOD_LABELS[selObs.v]}
                  {selObs.note ? ` — ${selObs.note}` : ""}
                </p>
              )}
              <div className="mt-2">
                <Textarea
                  value={obsNote}
                  onChange={(e) => setObsNote(e.target.value)}
                  rows={3}
                  placeholder="무엇이 눈에 밟혔나요? (예: 쉬는 시간에 혼자 있음. 아이는 괜찮다고 함)"
                />
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  onClick={() => void saveObs()}
                  disabled={busy || (obsV == null && !obsNote.trim())}
                  className="press rounded-btn bg-brand px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
                >
                  {busy ? "기록 중…" : "관찰 기록"}
                </button>
                <button
                  onClick={() => revealPanel("panel-log")}
                  className="press rounded-btn bg-white px-4 py-2 text-sm font-bold text-ink-600 ring-1 ring-ink-200"
                >
                  📔 일지에 자세히 쓰기
                </button>
              </div>
            </div>

            {/* 💌 이 아이에게 바로 편지 — 관찰(선생님만 봄)과 헷갈리지 않게 칸을 따로, 받는 사람 이름을 버튼에 */}
            <StudentLetterBox
              key={sel}
              sid={sel}
              text={drafts.textOf(sel)}
              onText={(t) => drafts.setText(sel, t)}
              textId={LETTER_TEXT_ID}
              className="mt-3 rounded-btn p-3 ring-1 ring-ink-200"
            />
          </>
        )}
      </Card>
    </>
  );
}
