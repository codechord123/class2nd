"use client";
// 거북이 독서 — 하위탭 구조 리빌드:
//   상단 히어로(배너+경고+마라톤)는 항상, 나머지는 [쓰기|감상문|순위|1학기] 탭으로 분리.
//   감상문에는 친구 댓글(레드팀 만장일치 차용). 목표는 1학기와 이어서 진행.
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSettings } from "@/lib/query/settings";
import { aggregateDate } from "@/lib/aggregate";
import { useSession } from "@/stores/session";
import { COMMENT_MIN } from "@/lib/commentGuard";
import { nameInitial, studentById } from "@/lib/roster";
import { loadS1TurtleReading } from "@/lib/staticData";
import { kstDateOf, todayKST, weekOfDate } from "@/lib/date";
import { SEMESTER_START, TOTAL_WEEKS } from "@/lib/schedule";
import {
  useReadingStats,
  useRecentReports,
  useSearchReports,
  useMyDrafts,
  useDeleteReport,
  useDeleteDraft,
  useAddReportComment,
  recordCommentPoint,
  CommentPointError,
  useTodayCommentPoints,
  useCommentScoredToday,
  useDeleteReportComment,
  reportSuspicion,
  BOOK_TAGS,
  type ReportForm,
  type ReadingReport2,
} from "@/lib/query/reading";
import { withReauth } from "@/components/ReauthDialog";
import ReadingAlert from "@/components/reading/ReadingAlert";
import RankCarousel from "@/components/reading/RankCarousel";
import TurtleMarathon from "@/components/reading/TurtleMarathon";
import WriteSheet, { EMPTY_REPORT_FORM, type WriteInitial } from "@/components/reading/WriteSheet";
import LibraryPanel from "@/components/reading/LibraryPanel";
import ClassBanner from "@/components/ClassBanner";
import SubTabs from "@/components/ui/SubTabs";
import Pager from "@/components/ui/Pager";
import EmptyState from "@/components/ui/EmptyState";
import { SkeletonList, SkeletonPage } from "@/components/ui/Skeleton";
import ReadingManage, { READING_MANAGE_SECTIONS, type ReadingManageSection } from "@/components/reading/ReadingManage";
import { revealHashOnMount } from "@/lib/revealPanel";
import { useArchived } from "@/lib/archive";
import Linkify from "@/components/ui/Linkify";
import { useFeedback } from "@/components/ui/Feedback";

type Tab = "write" | "list" | "library" | "manage"; // manage = 선생님 전용 관리 (규칙·보정·감상문집·이벤트)

// 게시판 통합용 — 1학기 정적 감상문을 2학기 형태에 얹은 것 (s1=true면 수정·삭제·댓글 없음)
type ListReport = ReadingReport2 & { s1?: boolean; s1Date?: string };

// 교사 저자 센티넬 — 학생 번호는 1~25이므로 0을 '선생님'으로 쓴다 (권수·마라톤엔 미포함)
const TEACHER_READER_ID = 0;
const authorNameOf = (id: number) =>
  id === TEACHER_READER_ID ? "선생님" : (studentById.get(id)?.name ?? "?");

// ── 감상문 본문 + 댓글 ───────────────────────────────────────────
function ReportBody({
  r,
  onEdit,
  onDelete,
  noComments,
}: {
  r: ReadingReport2;
  onEdit?: () => void;
  onDelete?: () => void;
  noComments?: boolean; // 1학기 기록은 보관용 — 댓글 없음
}) {
  const { role, studentId } = useSession();
  const { toast, confirm } = useFeedback();
  const addComment = useAddReportComment(role === "teacher" ? "teacher" : studentId);
  const archived = useArchived(); // 📦 기록관 — 댓글·수정·삭제 닫음
  const scoredToday = useCommentScoredToday(r.id); // 💬 오늘 이 글 댓글 점수를 받았는지 (이 기기 기록)
  const deleteComment = useDeleteReportComment();
  const [text, setText] = useState("");
  // 댓글 칸은 쓰는 만큼 아래로 늘어난다 (사용자 2026-12) — 한 줄로 시작, 최대 8줄쯤에서 스크롤
  const cmtBox = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = cmtBox.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);
  const sendingRef = useRef(false); // 같은 틱 더블클릭(또는 Enter+클릭) 이중 댓글 차단
  const sendComment = () => {
    if (sendingRef.current || !text.trim()) return;
    sendingRef.current = true;
    void addComment(r, text)
      .then(
        (scored) => {
          setText("");
          // '+1점'만 보고 바로 오르길 기다리다 "점수가 안 올라가요"가 됐다 — 언제 더해지는지를 같이 말한다 (2026-12)
          if (scored) toast("💬 댓글 +1점! 선생님이 집계할 때 내 점수에 더해져요", "success");
          else if (role === "student" && r.studentId !== studentId)
            toast("이 감상문 댓글 점수는 오늘 이미 받았어요 — 감상문 하나에 하루 1점이에요", "warn");
        },
        (err: Error) => {
          if (!(err instanceof CommentPointError) || typeof studentId !== "number") {
            toast(err.message, "error");
            return;
          }
          // 댓글은 올라갔고 점수 기록만 막힘 → 비밀번호 한 번 확인 후 다시 (기기 연결이 풀린 경우)
          setText("");
          void withReauth(() => recordCommentPoint(studentId, err.reportId)).then(
            () => toast("💬 댓글 +1점! 선생님이 집계할 때 내 점수에 더해져요", "success"),
            () => toast("댓글은 올라갔지만 점수 기록에 실패했어요. 선생님께 알려 주세요.", "error")
          );
        }
      )
      .finally(() => {
        sendingRef.current = false;
      });
  };

  const name = (id: number | "teacher") =>
    id === "teacher" ? "선생님" : (studentById.get(id)?.name ?? "?");

  // 복붙·속성 작성 신호 — 선생님에게만 (학생 화면엔 안 보임)
  const suspicion = role === "teacher" ? reportSuspicion(r) : null;
  const pasteCount = r.pasteCount ?? 0;

  return (
    <>
      {suspicion &&
        (() => {
          const selfN = r.selfPasteCount ?? 0;
          const secs = Math.round((r.writeMs ?? 0) / 1000);
          // 작성 시간 — 의심 여부와 무관하게 표기 (90초 이상은 분 단위)
          const timeStr =
            (r.writeMs ?? 0) > 0 ? (secs >= 90 ? `작성 ${Math.round(secs / 60)}분` : `작성 ${secs}초`) : "";
          // 자기 글 복사(분량 채우기) — 외부 복붙과 분리해서 별도 표시
          const selfLine =
            selfN > 0 ? (
              <div className="mb-3 rounded-btn bg-sky-50 px-3 py-2 text-[13px] text-sky-700">
                ♻️ 자기 글 복사 <b>{selfN}회 · {r.selfPastedChars ?? 0}자</b>
                <span className="ml-1 text-ink-400">— 자기 글을 다시 붙여 분량을 채운 흔적 (외부 복붙과 구분).</span>
              </div>
            ) : null;
          const main =
            suspicion.paste || suspicion.fast ? (
              <div className="mb-3 rounded-btn bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
                🚩 <b>확인이 필요한 글일 수 있어요</b> —{" "}
                {[
                  (pasteCount > 0 || (r.pastedChars ?? 0) > 0) &&
                    `붙여넣기 시도 ${pasteCount}회 · ${r.pastedChars ?? 0}자(차단됨)`,
                  suspicion.fast && "빠른 작성(자동 타이핑 의심)",
                  timeStr,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                <span className="ml-1 text-ink-400">— 복붙·AI 작성 의심 신호예요.</span>
              </div>
            ) : pasteCount > 0 ? (
              <div className="mb-3 rounded-btn bg-amber-50 px-3 py-2 text-[13px] text-amber-700">
                🚫 붙여넣기 시도 <b>{pasteCount}회 · {r.pastedChars ?? 0}자</b> (차단됨)
                {timeStr && <span className="ml-1">· {timeStr}</span>}
                <span className="ml-1 text-ink-400">— 직접 쓴 글인지 확인해보세요.</span>
              </div>
            ) : suspicion.measured ? (
              <div className="mb-3 rounded-btn bg-emerald-50 px-3 py-1.5 text-[12px] text-emerald-700">
                ✍️ 직접 작성한 것으로 보여요{timeStr && ` — ${timeStr}`} · 붙여넣기 시도 0회
              </div>
            ) : (
              <div className="mb-3 rounded-btn bg-ink-50 px-3 py-1.5 text-[12px] text-ink-400">
                ℹ️ 복붙·작성 기록이 없는 글이에요 (감지 기능 적용 전 작성).
              </div>
            );
          return (
            <>
              {main}
              {selfLine}
            </>
          );
        })()}
      {r.reason && <ReportSection label="이 책을 고른 이유" text={r.reason} />}
      {/* 📝 책소개는 줄거리 앞 — 서평 순서(책소개→줄거리→인상적인 부분과 까닭→평가) */}
      {r.bookIntro && <ReportSection label="책소개" text={r.bookIntro} />}
      {r.summary && <ReportSection label="줄거리" text={r.summary} />}
      {r.characters && <ReportSection label="등장인물 소개" text={r.characters} />}
      {r.scene && <ReportSection label="인상 깊은 장면" text={r.scene} />}
      {r.impressive && <ReportSection label="인상적인 부분과 그 까닭" text={r.impressive} />}
      {r.quote && (
        <div className="mt-4">
          <p className="mb-1.5 text-[13px] font-bold text-emerald-700">마음에 남은 문장 (인용)</p>
          <div className="rounded-btn border border-emerald-200 bg-emerald-50 px-3.5 py-3">
            <p className="whitespace-pre-wrap text-[15px] italic leading-[1.9] text-emerald-900 [overflow-wrap:anywhere]">
              ❝ {r.quote}
            </p>
          </div>
        </div>
      )}
      {r.thoughts && <ReportSection label="읽고 난 생각" text={r.thoughts} />}
      {r.critique && <ReportSection label="책에 대한 평가" text={r.critique} />}
      {r.authorIntent && <ReportSection label="작가는 왜 이 글을 썼을까?" text={r.authorIntent} />}
      {r.connect && <ReportSection label="이 책을 나와 연결하면?" text={r.connect} />}
      {r.recommend && <ReportSection label="누구에게 추천할까?" text={r.recommend} />}
      {r.freeText && <ReportSection label="자유롭게 쓰기" text={r.freeText} />}
      {(onEdit || onDelete) && (
        <div className="mt-5 flex gap-2">
          {onEdit && !archived && (
            <button
              onClick={onEdit}
              className="press rounded-btn bg-brand-weak px-3.5 py-1.5 text-[13px] font-bold text-brand-strong"
            >
              수정
            </button>
          )}
          {onDelete && !archived && (
            <button
              onClick={onDelete}
              className="press rounded-btn bg-danger-weak px-3.5 py-1.5 text-[13px] font-bold text-danger"
            >
              삭제
            </button>
          )}
        </div>
      )}

      {/* 친구 댓글 — 말풍선 */}
      {!noComments && (
      <div className="mt-5 border-t border-ink-100 pt-3">
        <p className="text-[13px] font-bold text-ink-500">
          응원 댓글 {(r.comments?.length ?? 0) > 0 && `${r.comments!.length}개`}
        </p>
        {(r.comments ?? []).map((c) => (
          <div key={c.id} className="mt-2 flex items-start gap-2">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-emerald-100 text-xs font-extrabold text-emerald-700">
              {nameInitial(name(c.studentId))}
            </span>
            <div className="min-w-0 rounded-2xl rounded-tl-sm bg-ink-100 px-3 py-2">
              <span className="text-xs font-bold text-ink-500">{name(c.studentId)}</span>
              <p className="text-sm leading-6 text-ink-800 [overflow-wrap:anywhere]">{c.text}</p>
            </div>
            {(role === "teacher" || c.studentId === studentId) && (
              <button
                onClick={() =>
                  void confirm({ title: "댓글을 삭제할까요?", confirmLabel: "삭제", danger: true }).then(
                    (ok) => ok && void deleteComment(r, c.id)
                  )
                }
                className="shrink-0 self-center text-[12px] text-ink-400 hover:text-danger"
              >
                삭제
              </button>
            )}
          </div>
        ))}
        {archived ? (
          <p className="mt-2.5 rounded-btn bg-ink-50 px-3 py-2 text-[12.5px] text-ink-500">기록관이라 새 댓글은 닫혀 있어요.</p>
        ) : (
        <div className="mt-2.5 flex items-end gap-1.5">
          <textarea
            ref={cmtBox}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            // 복붙 금지 (사용자 2026-12) — 학생 댓글은 직접 쓴다
            onPaste={(e) => {
              if (role === "teacher") return;
              e.preventDefault();
              toast("댓글은 붙여넣기 말고 직접 써 주세요 ✍️", "warn");
            }}
            onDrop={(e) => {
              if (role !== "teacher") e.preventDefault();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                sendComment();
              }
            }}
            placeholder={
              role === "teacher"
                ? "댓글 달기…"
                : r.studentId === studentId
                  ? "친구 댓글에 답글 달기…"
                  : `친구 글의 좋은 점을 ${COMMENT_MIN}자 이상 — 감상문마다 하루 +1점`
            }
            className="block min-w-0 flex-1 resize-none overflow-y-auto rounded-btn border border-ink-300 px-3 py-2 text-sm leading-6 focus:border-brand focus:outline-none"
          />
          {role !== "teacher" && text.trim() && (
            <span
              className={`shrink-0 self-center text-[12px] font-bold tabular-nums ${
                text.replace(/\s+/g, "").length >= COMMENT_MIN ? "text-success" : "text-ink-400"
              }`}
            >
              {text.replace(/\s+/g, "").length}/{COMMENT_MIN}
            </span>
          )}
          <button
            onClick={sendComment}
            disabled={!text.trim()}
            className="press shrink-0 rounded-btn bg-brand px-3.5 py-2 text-sm font-bold text-white disabled:opacity-40"
          >
            등록
          </button>
        </div>
        )}
        {/* 💬 이 글 댓글 점수를 받았는지 — 토스트는 금방 사라져 "점수가 안 올라가요"가 됐다. 댓글 칸 아래에 남겨 둔다 */}
        {!archived && role === "student" && r.studentId !== studentId && scoredToday && (
          <p className="mt-1.5 text-[12.5px] font-medium text-sky-700">
            💬 이 감상문 댓글 점수(+1)는 오늘 받았어요 · 선생님이 집계할 때 내 점수에 더해져요
          </p>
        )}
      </div>
      )}
    </>
  );
}

// 작성일 라벨 — "7.4"는 평점처럼 읽혀서 "7월 4일"로 (실화면 검수에서 발견)
function dateLabel(ms: number): string {
  const d = new Date(ms);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

// 감상문 본문 섹션 — 쓰기 화면과 같은 문법: 진한 라벨 + 테두리 상자 (읽기 전용판)
// [overflow-wrap:anywhere]: 띄어쓰기 없는 긴 글이 카드 밖으로 넘치지 않게
function ReportSection({ label, text }: { label: string; text: string }) {
  return (
    <div className="mt-4 first:mt-0">
      <p className="mb-1.5 text-[13px] font-bold text-ink-700">{label}</p>
      <div className="rounded-btn border border-ink-200 bg-ink-50/40 px-3.5 py-3">
        <p className="whitespace-pre-wrap text-[15px] leading-[1.9] text-ink-800 [overflow-wrap:anywhere]">
          <Linkify text={text} />
        </p>
      </div>
    </div>
  );
}

// 장르별 표지 색·아이콘 — 실제 독서 앱(밀리의서재 등)처럼 '표지'가 책의 첫인상을 만든다.
// 표지 이미지가 없으니 장르 색 + 아이콘 + 책등(왼쪽 어두운 줄)으로 표지를 생성.
const COVER_STYLE: Record<string, { grad: string; emoji: string }> = {
  그림책: { grad: "from-amber-400 to-orange-500", emoji: "🎨" },
  동화: { grad: "from-rose-400 to-pink-500", emoji: "🏰" },
  소설: { grad: "from-violet-500 to-purple-600", emoji: "📖" },
  과학: { grad: "from-sky-400 to-blue-600", emoji: "🔬" },
  역사: { grad: "from-yellow-600 to-amber-700", emoji: "🏛️" },
  인물: { grad: "from-red-400 to-rose-600", emoji: "👤" },
  시: { grad: "from-fuchsia-400 to-pink-600", emoji: "🌙" },
  만화: { grad: "from-orange-400 to-amber-500", emoji: "💥" },
  "지식·정보": { grad: "from-cyan-500 to-teal-600", emoji: "💡" },
  기타: { grad: "from-emerald-400 to-teal-600", emoji: "📚" },
};

function BookCover({ r, size, locked }: { r: ReadingReport2; size: "sm" | "lg"; locked?: boolean }) {
  const c = locked
    ? { grad: "from-slate-300 to-slate-400", emoji: "🔒" }
    : (COVER_STYLE[r.tags?.[0] ?? "기타"] ?? COVER_STYLE.기타);
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-r-md rounded-l-[3px] border-l-4 border-black/20 bg-gradient-to-br shadow-card ${c.grad} ${
        size === "lg" ? "h-24 w-[4.5rem] text-3xl" : "h-12 w-9 text-lg"
      }`}
    >
      {c.emoji}
    </span>
  );
}


// useSearchParams는 Suspense 안에서 (정적 빌드 요구사항)
export default function ReadingPageRoute() {
  return (
    <Suspense fallback={<SkeletonPage />}>
      <ReadingPage />
    </Suspense>
  );
}

function ReadingPage() {
  const { role, studentId, preview } = useSession();
  const { toast, confirm } = useFeedback();
  const week = weekOfDate(todayKST(), SEMESTER_START, TOTAL_WEEKS);
  // 교사도 독서 감상문을 쓸 수 있게 — 저자 id 0(=선생님) 센티넬. 학생 권수·마라톤엔 안 섞인다.
  const authorId = role === "teacher" ? TEACHER_READER_ID : studentId;
  const cmtToday = useTodayCommentPoints(); // 💬 오늘 이 기기에서 점수가 된 댓글 수

  const { data: stats } = useReadingStats();
  // 게시판형 페이지네이션 — n개씩 보기 + 페이지 번호 (fetch는 현재 페이지까지 +1로 다음 페이지 존재 탐지)
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const { data: reports } = useRecentReports(page * pageSize + 1);
  const { data: myDrafts } = useMyDrafts(authorId);
  const deleteReport = useDeleteReport();
  const deleteDraft = useDeleteDraft(authorId);
  const { data: settings } = useSettings();
  const qc = useQueryClient();

  // 교사 삭제는 그 자리에서 그날 점수까지 재계산 (사용자 요청 — 예약만 걸면 리포트에 옛 점수가 남음).
  // 학생 화면 '미리보기' 중에도 Firebase 인증은 교사라 재계산이 가능하다 — role만 보면
  // 미리보기 삭제가 조용히 예약 경로로 빠져 점수가 한동안 옛값으로 남는다 (실사례: 중복 삭제 후 +4 잔존).
  // 학생 삭제는 규칙상 집계 쓰기가 안 되므로 기존 예약(redoDates → 다음 교사 접속) 경로 유지.
  async function reaggAfterDelete(createdAt: number) {
    if ((role !== "teacher" && !preview) || !settings) return false;
    const d = kstDateOf(createdAt);
    try {
      await aggregateDate(d, settings);
      void qc.invalidateQueries({ queryKey: ["dailyScores", d] });
      void qc.invalidateQueries({ queryKey: ["cumulativeScores"] });
      return true;
    } catch {
      return false; // 실패해도 삭제는 완료 — redoDates 예약이 다음 접속 때 처리 (autoRun이 실패를 큐에 되돌림)
    }
  }

  // 탭 — 평소엔 화면 안 상태. 주소에 ?v= 가 있으면 그 탭이 이긴다:
  //   ?v=manage (선생님 관리 · &s=분류) · ?v=library (학급문고) — 찾기 칸·옮긴 자리 안내·알림에서 바로 온다.
  const sp = useSearchParams();
  const vParam = sp.get("v");
  const isTeacher = role === "teacher";
  const [tabState, setTabState] = useState<Exclude<Tab, "manage">>(isTeacher ? "list" : "write");
  const archivedStudent = useArchived(); // 📦 기록관 — 학생은 쓰기 탭 없이 감상문 목록부터
  const tab: Tab =
    isTeacher && vParam === "manage"
      ? "manage"
      : vParam === "library"
        ? "library"
        : archivedStudent && tabState === "write"
          ? "list"
          : tabState;
  const manageSec: ReadingManageSection = (READING_MANAGE_SECTIONS as readonly string[]).includes(sp.get("s") ?? "")
    ? (sp.get("s") as ReadingManageSection)
    : "rules";
  const setTab = (k: Tab) => {
    if (k === "manage") return window.history.pushState(null, "", "/reading?v=manage");
    setTabState(k);
    if (vParam) window.history.pushState(null, "", "/reading"); // 주소의 탭 지정을 걷어야 고른 탭이 보인다
  };
  // /reading#library — 옛 주소(교사 개요의 연체 알림 등)도 학급문고로. 그 밖의 #칸 은 그 칸까지 스크롤.
  useEffect(() => {
    if (window.location.hash !== "#library") return revealHashOnMount();
    const t = requestAnimationFrame(() => setTabState("library"));
    return () => cancelAnimationFrame(t);
  }, []);
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [onlyS2, setOnlyS2] = useState(false); // 2학기 글만 보기 (1학기 112건 스킵)
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // 전체화면 쓰기 시트
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetInitial, setSheetInitial] = useState<WriteInitial | null>(null);

  function toForm(r: ReadingReport2): ReportForm {
    return {
      title: r.title, author: r.author ?? "", publisher: r.publisher ?? "",
      summary: r.summary ?? "", scene: r.scene ?? "", quote: r.quote ?? "",
      thoughts: r.thoughts ?? "", authorIntent: r.authorIntent ?? "", connect: r.connect ?? "",
      reason: r.reason ?? "", characters: r.characters ?? "", recommend: r.recommend ?? "",
      freeText: r.freeText ?? "",
      bookIntro: r.bookIntro ?? "", impressive: r.impressive ?? "", critique: r.critique ?? "",
      tags: r.tags ?? [], isPrivate: r.isPrivate ?? false,
    };
  }
  const openSheet = (initial: WriteInitial | null) => {
    setSheetInitial(initial);
    setSheetOpen(true);
  };
  const openNew = () => openSheet(null);
  // prior: 이전 세션까지의 복붙·작성 신호를 승계 (이어쓰기 시 누적 유지)
  const priorOf = (r: ReadingReport2) => ({
    pastedChars: r.pastedChars,
    pasteCount: r.pasteCount,
    selfPastedChars: r.selfPastedChars,
    selfPasteCount: r.selfPasteCount,
    writeMs: r.writeMs,
  });
  const editDraft = (r: ReadingReport2) => openSheet({ form: toForm(r), draftId: r.id, prior: priorOf(r) });
  const editReport = (r: ReadingReport2) => openSheet({ form: toForm(r), reportId: r.id, prior: priorOf(r) });

  // 📚 1·2학기 통합 게시판 (사용자 결정: 별도 '1학기' 탭 없이 여기서 함께) —
  // 1학기 정적 백업(313KB)은 감상문 탭을 열 때만 동적 로드 (Firestore 읽기 0회)
  const { data: s1Data } = useQuery({
    queryKey: ["s1-turtle"],
    queryFn: loadS1TurtleReading,
    staleTime: Infinity,
    enabled: tab === "list",
  });
  const s1Items: ListReport[] = useMemo(
    () =>
      (s1Data?.readingReports ?? [])
        .filter((r) => !(r as { isDraft?: boolean }).isDraft)
        .map((r) => ({
          id: `s1-${r.docId}`,
          studentId: r.studentId,
          title: r.title,
          author: r.author ?? "",
          publisher: r.publisher ?? "",
          summary: r.summary ?? "",
          scene: r.scene ?? "",
          quote: r.quote ?? "",
          thoughts: r.thoughts ?? "",
          isDraft: false,
          week: 0,
          createdAt: Number(r.docId.split("_")[0]) || 0,
          s1: true,
          s1Date: r.date.split(" ").slice(0, 2).join(" "), // "6월 11일 오후 10:13" → "6월 11일"
        }))
        .sort((a, b) => b.createdAt - a.createdAt),
    [s1Data]
  );
  // 2학기(최신)가 앞, 1학기가 뒤 — 최신순 게시판이 자연히 학기 역순이 된다
  // 검색·태그 필터 중에는 전체(최근 1000건)를 넓게 읽어 찾는다 — 최근 N건 창만 뒤지면
  // 옛 글이 검색에서 새는 버그 (실사례: 같은 날 두 번째 글·중복 글이 안 잡힘)
  const filtering = Boolean(search.trim() || tagFilter);
  const { data: searchPool } = useSearchReports(filtering);
  const allReports: ListReport[] = useMemo(
    () => [...((filtering ? (searchPool ?? reports) : reports) ?? []), ...s1Items],
    [reports, s1Items, filtering, searchPool]
  );

  // 🔒 비공개 글: 작성자 본인·교사만 내용 열람 가능
  const isLocked = (r: ListReport) =>
    !!r.isPrivate && role !== "teacher" && r.studentId !== studentId;

  const visible = allReports
    .filter((r) => (onlyS2 ? !r.s1 : true))
    // 잠긴 글은 태그 필터 결과에서 제외 — 장르 메타데이터도 새지 않게
    .filter((r) => (tagFilter ? !isLocked(r) && (r.tags ?? []).includes(tagFilter) : true))
    .filter((r) => {
      const kw = search.trim().toLowerCase();
      if (!kw) return true;
      // 잠긴 글은 내용이 검색으로 새어나가지 않게 이름만 대상
      const hay = isLocked(r)
        ? (studentById.get(r.studentId)?.name ?? "").toLowerCase()
        : `${r.title} ${r.author} ${r.summary} ${r.thoughts} ${(r.tags ?? []).join(" ")} ${authorNameOf(r.studentId)}`.toLowerCase();
      return hay.includes(kw);
    });

  // 페이지네이션: 검색·태그 필터 중에는 결과 전체를 그대로 (페이지 개념이 헷갈리지 않게)
  const knownPages = Math.max(
    1,
    Math.ceil(((reports?.length ?? 0) + (onlyS2 ? 0 : s1Items.length)) / pageSize)
  );
  const pageItems = filtering ? visible : visible.slice((page - 1) * pageSize, page * pageSize);

  // ── 상세 화면 (제목 클릭 진입) — 잠긴 글은 진입 불가 ──────────────
  const selectedReport = allReports.find((r) => r.id === selectedId && !isLocked(r));
  if (selectedId && selectedReport) {
    const r = selectedReport;
    return (
      // 긴 글 대응 — 데스크탑 2단: 왼쪽 책 카드가 고정(sticky)되어 아무리 긴 글을
      // 스크롤해도 "무슨 책, 누구 글"이라는 맥락이 화면에서 사라지지 않는다
      <div className="mx-auto w-full max-w-3xl space-y-3 lg:grid lg:max-w-none lg:grid-cols-[300px_1fr] lg:items-start lg:gap-4 lg:space-y-0">
        <div className="space-y-3 lg:sticky lg:top-32">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSelectedId(null)}
            className="press rounded-btn bg-ink-100 px-3 py-1.5 text-sm font-bold text-ink-600 hover:bg-ink-200"
          >
            ← 목록으로
          </button>
          {/* 원문 웹 검색 (선생님만) — 복붙 글은 원본이 그대로 떠서 소급 증거가 된다 */}
          {role === "teacher" &&
            (() => {
              const body = ((r.summary || r.scene || r.thoughts || "") as string).trim().slice(0, 50);
              if (body.length < 12) return null;
              const url = `https://www.google.com/search?q=${encodeURIComponent(`"${body}"`)}`;
              return (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="press inline-flex items-center gap-1 rounded-btn bg-amber-100 px-3 py-1.5 text-sm font-bold text-amber-800 hover:bg-amber-200"
                >
                  🔍 원문 검색
                </a>
              );
            })()}
        </div>
        {/* 책 정보 카드 — 독서 앱 문법: 표지가 왼쪽 앵커, 제목·저자가 그 옆 */}
        <section className="rounded-card border border-ink-200 bg-white p-4 shadow-card sm:p-5">
          {/* lg(2단)에서는 사이드 카드답게 표지를 위로 세로 배치 */}
          <div className="flex gap-4 lg:flex-col lg:items-center lg:gap-3 lg:text-center">
            <BookCover r={r} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 lg:justify-center">
                {r.s1 ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[12px] font-bold text-amber-700">
                    📚 1학기 기록
                  </span>
                ) : (r.tags?.length ?? 0) > 0 ? (
                  r.tags!.map((t) => (
                    <span
                      key={t}
                      className="rounded-full bg-emerald-100 px-2 py-0.5 text-[12px] font-bold text-emerald-700"
                    >
                      {t}
                    </span>
                  ))
                ) : (
                  <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[12px] font-bold text-ink-400">
                    미분류
                  </span>
                )}
                {r.isPrivate && (
                  <span className="rounded-full bg-warn-weak px-2 py-0.5 text-[12px] font-bold text-warn">
                    🔒 선생님만 보기
                  </span>
                )}
              </div>
              <h3 className="mt-1.5 text-2xl font-extrabold leading-snug text-ink-900 [overflow-wrap:anywhere]">
                {r.title}
              </h3>
              {(r.author || r.publisher) && (
                <p className="mt-1 text-[15px] text-ink-600 [overflow-wrap:anywhere]">
                  {r.author && (
                    <>
                      지은이 <b>{r.author}</b>
                    </>
                  )}
                  {r.author && r.publisher && " · "}
                  {r.publisher && (
                    <>
                      출판사 <b>{r.publisher}</b>
                    </>
                  )}
                </p>
              )}
              <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-ink-600 lg:justify-center">
                <span className="rounded bg-brand-weak px-1.5 py-0.5 text-[12px] font-bold text-brand-strong">
                  {authorNameOf(r.studentId)}
                </span>
                {r.s1 ? (
                  <span className="tnum">1학기 · {r.s1Date}</span>
                ) : (
                  <>
                    <span>{r.week}주차</span>
                    <span>·</span>
                    <span className="tnum">{dateLabel(r.createdAt)}</span>
                  </>
                )}
              </p>
            </div>
          </div>
        </section>
        </div>

        {/* 감상 카드 — 쓰기 화면 '2. 감상을 남겨요'와 같은 라벨+상자 구조 */}
        <section className="rounded-card border border-ink-200 bg-white p-4 shadow-card sm:p-5">
          <div>
            <ReportBody
              r={r}
              noComments={!!r.s1}
              onEdit={!r.s1 && r.studentId === studentId ? () => editReport(r) : undefined}
              onDelete={
                // 1학기 기록은 보관용(수정·삭제 불가). 본인 글은 언제든 삭제 가능 —
                // 당일 제한은 "내 글을 못 지운다"는 혼란만 낳아 해제 (사용자 결정)
                !r.s1 && (role === "teacher" || r.studentId === studentId)
                  ? async () => {
                      const ok = await confirm({
                        title: "이 감상문을 삭제할까요?",
                        body:
                          kstDateOf(r.createdAt) === todayKST()
                            ? "권수 1권도 함께 줄어들어요."
                            : "지난 글이에요 — 그 주의 권수 1권도 함께 줄어들어요.",
                        confirmLabel: "삭제",
                        danger: true,
                      });
                      if (ok)
                        void deleteReport(r)
                          .then(async () => {
                            setSelectedId(null);
                            const redone = await reaggAfterDelete(r.createdAt);
                            toast(
                              redone
                                ? "🗑 삭제 + 그날 점수 재계산 완료"
                                : "🗑 삭제 완료 — 점수는 다음 교사 접속 때 자동 재계산돼요",
                              "success"
                            );
                          })
                          .catch((e: Error) => toast(e.message, "error"));
                    }
                  : undefined
              }
            />
          </div>
        </section>
        {/* 전체화면 쓰기 시트 — 상세에서 수정 눌러도 열리도록 유지 */}
        {sheetOpen && authorId != null && (
          <WriteSheet
            studentId={authorId}
            week={week}
            initial={sheetInitial}
            onClose={() => setSheetOpen(false)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 히어로: 학급 목표(교사 편집) + 경고 + [마라톤·순위 한 카드] — 상단 다이어트.
          관리 탭에선 뺀다 — 설정을 고치러 왔는데 마라톤을 지나 내려가야 하면 안 된다. */}
      {tab !== "manage" && (
        <>
          <ClassBanner compact />
          <ReadingAlert />
          <section className="rounded-card border border-ink-200 bg-white p-4 shadow-card">
            <TurtleMarathon bare />
            <div className="mt-3 border-t border-ink-100 pt-2.5">
              <h3 className="text-sm font-bold text-emerald-900">🏁 독서 순위 (1·2학기 합산)</h3>
              <div className="mt-1">
                <RankCarousel stats={stats} />
              </div>
            </div>
          </section>
        </>
      )}

      <SubTabs<Tab>
        tabs={[
          ...(archivedStudent ? [] : [{ key: "write" as const, label: "✍️ 쓰기" }]),
          { key: "list", label: `📖 감상문 (1·2학기)` },
          { key: "library", label: "📚 학급문고" },
          // 선생님만 — 독서 규칙·권수 보정·감상문집·이벤트를 독서 화면에서 (2026-12 주제별 정리)
          ...(isTeacher ? [{ key: "manage" as const, label: "관리" }] : []),
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === "manage" && isTeacher && (
        <ReadingManage
          section={manageSec}
          onSection={(s) => window.history.pushState(null, "", `/reading?v=manage&s=${s}`)}
        />
      )}

      {/* 📚 학급문고 — 대출 기록(사서) · 내가 빌린 책. 돌려준 책은 제목이 채워진 감상문 쓰기로 */}
      {tab === "library" && (
        <LibraryPanel
          onWrite={(title, author) => {
            setTab("write");
            openSheet({ form: { ...EMPTY_REPORT_FORM, title, author } });
          }}
        />
      )}

      {/* ✍️ 쓰기 — 런처(버튼) + 내 임시저장. 실제 작성은 전체화면 시트 (교사도 작성 가능) */}
      {tab === "write" && authorId != null && (
        <section className="rounded-card border border-ink-200 bg-white p-4 shadow-card">
          <button
            onClick={openNew}
            className="press flex w-full items-center justify-center gap-2 rounded-card bg-brand py-6 text-base font-extrabold text-white shadow-card"
          >
            ✍️ 감상문 쓰기 ({todayKST() < SEMESTER_START ? "🏖️ 방학 — 쓴 만큼 누적!" : `${week}주차`})
          </button>
          <p className="mt-2 text-center text-xs text-ink-400">
            버튼을 누르면 넓은 쓰기 화면이 열려요. 길게 써도 편해요!
          </p>

          {/* 내 임시저장 */}
          {(myDrafts?.length ?? 0) > 0 && (
            <div className="mt-4 rounded-card border border-ink-200 bg-ink-50/60 p-3">
              <p className="text-xs font-bold text-ink-600">💾 내 임시저장 ({myDrafts!.length})</p>
              <ul className="mt-1 space-y-1 text-sm">
                {myDrafts!.map((r) => (
                  <li key={r.id} className="flex justify-between gap-2">
                    <span className="truncate">{r.title || "(제목 없음)"}</span>
                    <span className="flex shrink-0 gap-2">
                      <button onClick={() => editDraft(r)} className="text-xs text-amber-600 underline">
                        이어쓰기
                      </button>
                      <button
                        onClick={async () => {
                          const ok = await confirm({
                            title: "이 임시저장을 삭제할까요?",
                            body: r.title || "(제목 없음)",
                            confirmLabel: "삭제",
                            danger: true,
                          });
                          if (ok) void deleteDraft(r.id).catch((e: Error) => toast(e.message, "error"));
                        }}
                        className="text-xs text-danger underline"
                      >
                        삭제
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
      {tab === "write" && !studentId && (
        <p className="text-sm text-ink-400">감상문 쓰기는 학생 로그인에서 가능해요.</p>
      )}

      {/* 📖 감상문 목록 (커뮤니티 게시판형) */}
      {tab === "list" && (
        <section className="rounded-card border border-ink-200 bg-white shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 p-4">
            <h3 className="text-lg font-bold">📖 친구들의 감상문</h3>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="🔍 제목·내용·이름 검색"
              className="w-44 rounded-btn border border-ink-200 px-3 py-1.5 text-sm"
            />
          </div>
          {/* 💬 오늘 받은 댓글 점수 — 달자마자 여기 숫자가 오른다 (이 기기 기록, DB 읽기 없음). 내 점수에는 집계 때 더해진다 */}
          {role === "student" && cmtToday > 0 && (
            <p className="border-b border-ink-100 bg-sky-50 px-4 py-2 text-[12.5px] font-medium text-sky-700">
              💬 오늘 댓글로 +{cmtToday}점 받았어요 · 선생님이 집계할 때 내 점수에 더해져요
            </p>
          )}
          <div className="flex flex-wrap gap-1.5 border-b border-ink-100 p-3">
            <button
              onClick={() => setTagFilter(null)}
              className={`press rounded-full px-2.5 py-1 text-xs font-medium ${
                tagFilter === null ? "bg-brand text-white" : "bg-ink-100 text-ink-500"
              }`}
            >
              전체
            </button>
            <button
              onClick={() => {
                setOnlyS2((v) => !v);
                setPage(1);
              }}
              className={`press rounded-full px-2.5 py-1 text-xs font-medium ${
                onlyS2 ? "bg-brand text-white" : "bg-ink-100 text-ink-500"
              }`}
            >
              2학기만
            </button>
            {BOOK_TAGS.map((t) => (
              <button
                key={t}
                onClick={() => setTagFilter(tagFilter === t ? null : t)}
                className={`press rounded-full px-2.5 py-1 text-xs font-medium ${
                  tagFilter === t ? "bg-brand text-white" : "bg-ink-100 text-ink-500"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {!reports ? (
            <SkeletonList rows={5} />
          ) : (
            !visible.length &&
            (search || tagFilter ? (
              <EmptyState emoji="🔍" title="조건에 맞는 감상문이 없어요" />
            ) : (
              <EmptyState emoji="🐢" title="아직 감상문이 없어요" desc="첫 번째 주인공이 되어보세요!" />
            ))
          )}
          {/* 2칼럼 목록 — 한 화면에 더 많은 감상문이 보이게 (사용자 요청). 모바일은 1칼럼 */}
          <ul className="grid grid-cols-1 sm:grid-cols-2 sm:gap-x-2 [&>li]:border-b [&>li]:border-ink-100">
            {pageItems.map((r) =>
              isLocked(r) ? (
                // 🔒 잠긴 행 — 제목·내용 비노출, 클릭해도 펼쳐지지 않음
                <li key={r.id}>
                  <div className="flex w-full items-center gap-3 px-4 py-2.5">
                    <BookCover r={r} size="sm" locked />
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="shrink-0 rounded bg-ink-100 px-1.5 py-0.5 text-[12px] font-bold text-ink-500">
                        {authorNameOf(r.studentId)}
                      </span>
                      <span className="text-sm font-bold text-ink-400">🔒 비공개 글</span>
                    </span>
                    <span className="shrink-0 tnum text-xs text-ink-400">{dateLabel(r.createdAt)}</span>
                  </div>
                </li>
              ) : (
                <li key={r.id}>
                  <button
                    onClick={() => setSelectedId(r.id)}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-ink-50"
                  >
                    {/* 미니 표지 — 장르 색으로 목록이 '서재'처럼 스캔되게 */}
                    <BookCover r={r} size="sm" />
                    <span className="min-w-0 flex-1">
                      {/* 1줄: 책 제목 + 잠금 */}
                      <span className="flex items-center gap-1.5">
                        {r.isPrivate && <span className="shrink-0 text-xs">🔒</span>}
                        {/* 선생님만 — 복붙·자동타이핑 신호를 색 배지로. 강한 의심 🚩빨강 · 시도 🚫노랑 */}
                        {role === "teacher" &&
                          (() => {
                            const sp = reportSuspicion(r);
                            if (sp.paste || sp.fast)
                              return (
                                <span
                                  className="shrink-0 rounded-full bg-rose-100 px-1.5 py-0.5 text-[12px] font-bold text-rose-700"
                                  title={`복붙·AI 작성 의심${sp.fast ? " (빠른 작성)" : ""}`}
                                >
                                  🚩 의심
                                </span>
                              );
                            if ((r.pasteCount ?? 0) > 0)
                              return (
                                <span
                                  className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[12px] font-bold text-amber-700"
                                  title={`붙여넣기 시도 ${r.pasteCount}회 · ${r.pastedChars ?? 0}자 (차단됨)`}
                                >
                                  🚫 붙여넣기
                                </span>
                              );
                            if ((r.selfPasteCount ?? 0) > 0)
                              return (
                                <span
                                  className="shrink-0 rounded-full bg-sky-100 px-1.5 py-0.5 text-[12px] font-bold text-sky-700"
                                  title={`자기 글 복사 ${r.selfPasteCount}회 · ${r.selfPastedChars ?? 0}자`}
                                >
                                  ♻️
                                </span>
                              );
                            return null;
                          })()}
                        <b className="truncate text-[15px] text-ink-900">{r.title}</b>
                      </span>
                      {/* 2줄: 작가 · 작성자 칩 · 작성일 (1학기 기록은 학기 배지) */}
                      <span className="mt-1 flex items-center gap-1.5 text-xs text-ink-600">
                        {r.author && <span className="max-w-[9rem] truncate">{r.author}</span>}
                        {r.author && <span>·</span>}
                        <span className="shrink-0 rounded bg-brand-weak px-1.5 py-0.5 text-[12px] font-bold text-brand-strong">
                          {authorNameOf(r.studentId)}
                        </span>
                        {r.s1 ? (
                          <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[12px] font-bold text-amber-700">
                            1학기
                          </span>
                        ) : (
                          <span className="shrink-0 tnum">{dateLabel(r.createdAt)}</span>
                        )}
                      </span>
                    </span>
                    {(r.comments?.length ?? 0) > 0 && (
                      <span className="shrink-0 rounded-full bg-ink-100 px-2 py-0.5 text-xs font-bold text-ink-600">
                        💬 {r.comments!.length}
                      </span>
                    )}
                    <span className="shrink-0 self-center text-sm text-ink-300">›</span>
                  </button>
                </li>
              )
            )}
          </ul>

          {/* 게시판식 하단: n개씩 보기 + 페이지 번호 (검색·필터 중에는 숨김) */}
          {!filtering && allReports.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 px-4 py-2.5">
              <div className="flex items-center gap-1">
                {[10, 20].map((n) => (
                  <button
                    key={n}
                    onClick={() => {
                      setPageSize(n);
                      setPage(1);
                    }}
                    className={`press h-9 rounded-btn px-3 text-[13px] font-bold ${
                      pageSize === n ? "bg-ink-700 text-white" : "bg-ink-100 text-ink-600"
                    }`}
                  >
                    {n}개
                  </button>
                ))}
              </div>
              <Pager page={page} totalPages={knownPages} onChange={setPage} />
            </div>
          )}
        </section>
      )}

      {/* 전체화면 쓰기 시트 */}
      {sheetOpen && authorId != null && (
        <WriteSheet
          studentId={authorId}
          week={week}
          initial={sheetInitial}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </div>
  );
}
