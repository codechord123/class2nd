"use client";
// 건의 게시판 — 커뮤니티 게시판형 리빌드:
//   목록(번호·제목·작성자·날짜·💬댓글수) → 클릭하면 상세 화면(본문+댓글 스레드).
//   공지 상단 고정 · 검색 · 글쓰기 접기 · 더보기 페이지네이션.
import { useArchived } from "@/lib/archive";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSession } from "@/stores/session";
import { friendlyWriteError } from "@/lib/auth";
import { ROLE_INFO, nameInitial, students, studentById } from "@/lib/roster";
import { CIRCLED_NUMS, serializeClauses } from "@/lib/lawText";
import Linkify from "@/components/ui/Linkify";
import VoteBoardTabs from "@/components/VoteBoardTabs";
import LawClause from "@/components/ui/LawClause";
import Pager from "@/components/ui/Pager";
import EmptyState from "@/components/ui/EmptyState";
import { SkeletonList } from "@/components/ui/Skeleton";
import { useFeedback } from "@/components/ui/Feedback";
import AutoTextarea from "@/components/ui/AutoTextarea";
import {
  clearBoardDraft,
  draftKeyOf,
  draftTimeLabel,
  hasDraftContent,
  loadBoardDraft,
  saveBoardDraft,
} from "@/lib/boardDraft";
import JuiceBurst from "@/components/ui/Juice";
import {
  useSuggestions,
  useAnnouncements,
  usePostSuggestion,
  useDeleteSuggestion,
  useDeleteSuggestions,
  useUpdateSuggestion,
  useAddComment,
  useDeleteComment,
  useToggleAnnouncement,
  useReactSuggestion,
  useSetAgendaStatus,
  useEnactLaw,
  useEnactLaws,
  useLawPosts,
  useNominateHidden,
  useHiddenNominations,
  reactionCounts,
  titleOf,
  AGENDA_STATUS,
  type AgendaStatus,
  type Suggestion,
} from "@/lib/query/board";

function authorName(id: number | "teacher"): string {
  return id === "teacher" ? "선생님" : (studentById.get(id)?.name ?? "?");
}

function dateLabel(ms: number): string {
  return new Date(ms).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" });
}

const STATUS_STYLE: Record<AgendaStatus, string> = {
  논의중: "bg-brand-weak text-brand-strong",
  채택: "bg-success-weak text-success",
  보류: "bg-ink-100 text-ink-500",
};

function StatusBadge({ sug }: { sug: Suggestion }) {
  const st = sug.status ?? "논의중";
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-bold ${STATUS_STYLE[st]}`}>
      {st}
    </span>
  );
}

// ── 상세 화면 (본문 + 댓글 스레드) ────────────────────────────────
function PostDetail({ sug, onBack }: { sug: Suggestion; onBack: () => void }) {
  const { role, studentId } = useSession();
  const addComment = useAddComment(role === "teacher" ? "teacher" : studentId);
  const deleteComment = useDeleteComment();
  const toggleAnnouncement = useToggleAnnouncement();
  const removeSuggestion = useDeleteSuggestion();
  const updateSuggestion = useUpdateSuggestion();
  const react = useReactSuggestion(studentId);
  const setStatus = useSetAgendaStatus();
  const enactLaw = useEnactLaw();
  const { toast, confirm } = useFeedback();
  const isMine =
    role === "teacher" ? sug.studentId === "teacher" : sug.studentId === studentId;
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [pickingDept, setPickingDept] = useState(false); // 법률 채택 시 부서 선택 중

  const { up, down } = reactionCounts(sug);
  const myReaction =
    studentId == null
      ? null
      : sug.agree?.[studentId]
        ? "agree"
        : sug.disagree?.[studentId]
          ? "disagree"
          : null;

  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<number | null>(null);
  const [posting, setPosting] = useState(false);
  const postingRef = useRef(false); // 같은 틱 더블클릭 이중 댓글 차단
  const [showAllComments, setShowAllComments] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // 답글 시작 — 답글의 답글은 같은 스레드에 @이름 멘션으로 (깊이 1 유지, 대화는 이어짐)
  function startReply(parentId: number, mentionSid?: number | "teacher") {
    setReplyTo(parentId);
    if (mentionSid != null) {
      const name = authorName(mentionSid);
      setText((t) => (t.startsWith("@") ? t : `@${name} ${t}`));
    }
    inputRef.current?.focus();
  }

  const comments = sug.comments ?? [];
  const parents = comments.filter((c) => c.replyTo == null);
  // 토론이 길어지면 최근 8개만 — 이전 것은 버튼으로 펼치기
  const VISIBLE = 8;
  const hiddenCount = showAllComments ? 0 : Math.max(0, parents.length - VISIBLE);
  const visibleParents = showAllComments ? parents : parents.slice(-VISIBLE);

  async function submitComment() {
    if (posting || postingRef.current || !text.trim()) return;
    postingRef.current = true;
    setPosting(true);
    try {
      await addComment(sug.id, text, replyTo ?? undefined);
      setText("");
      setReplyTo(null);
    } catch (e) {
      toast(`⚠️ ${friendlyWriteError(e, "실패")}`, "error");
    } finally {
      postingRef.current = false;
      setPosting(false);
    }
  }

  // 확인 다이얼로그 → 삭제 실행 → 실패 시 토스트 (3곳 공통)
  async function confirmDelete(title: string, run: () => Promise<void>) {
    if (!(await confirm({ title, danger: true }))) return;
    try {
      await run();
    } catch (e) {
      toast(`⚠️ ${friendlyWriteError(e, "삭제 실패")}`, "error");
    }
  }

  return (
    // 큰 팝업 패널 — 위(닫기 바)·아래(댓글 입력)는 고정, 가운데 본문·댓글만 스크롤
    <section className="flex min-h-0 w-full flex-col overflow-hidden rounded-card border border-ink-200 bg-white shadow-card">
      <div className="flex shrink-0 items-center justify-between border-b border-ink-100 px-4 py-2.5 sm:px-5">
        <p className="text-xs font-bold text-ink-400">📣 안건 · 💬 댓글 {comments.length}</p>
        <button
          onClick={onBack}
          className="press rounded-btn bg-ink-100 px-3 py-1.5 text-sm font-bold text-ink-600 hover:bg-ink-200"
        >
          ✕ 닫기
        </button>
      </div>

      {/* ── 스크롤 영역 (본문 + 댓글) ── */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
      <div className="border-b border-ink-100 pb-3">
        <div className="flex items-start gap-2">
          <StatusBadge sug={sug} />
          <h3 className="text-xl font-bold leading-snug [overflow-wrap:anywhere]">
            {sug.isAnnouncement && <span className="mr-1 text-amber-500">📌</span>}
            {titleOf(sug)}
          </h3>
        </div>
        {sug.kind === "law" && (
          <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-1 text-xs font-bold text-violet-700">
            📜 법률 제안
            {sug.lawDept && (
              <span className="font-medium">
                · {ROLE_INFO.find((r) => r.dept === sug.lawDept)?.emoji} {sug.lawDept} 담당
              </span>
            )}
          </p>
        )}
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-600">
          <span className="flex items-center gap-1.5">
            <span className="rounded bg-brand-weak px-1.5 py-0.5 text-[12px] font-bold text-brand-strong">
              {sug.isAnonymous
                ? role === "teacher"
                  ? `익명(${authorName(sug.studentId)})`
                  : "익명"
                : authorName(sug.studentId)}
            </span>
            <span className="tnum">
              {new Date(sug.createdAt).toLocaleString("ko-KR", {
                timeZone: "Asia/Seoul",
                month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit",
              })}
            </span>
            <span>· 💬 {comments.length}</span>
            {sug.editedByTeacher && (
              <span
                className="rounded bg-ink-100 px-1.5 py-0.5 text-[12px] font-bold text-ink-500"
                title={
                  sug.editedAt
                    ? new Date(sug.editedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })
                    : undefined
                }
              >
                ✏️ 선생님이 다듬음
              </span>
            )}
          </span>
          {isMine && role === "student" && (
            <span className="flex gap-2">
              <button
                onClick={() => {
                  setEditTitle(sug.title ?? ""); // 표시용 fallback(잘린 본문)이 아닌 원본 제목
                  setEditContent(sug.content);
                  setEditing(true);
                }}
                className="text-brand hover:opacity-80"
              >
                ✏️ 수정
              </button>
              <button
                onClick={() =>
                  void confirmDelete("내 안건을 삭제할까요? (댓글도 함께 지워져요)", async () => {
                    await removeSuggestion(sug.id);
                    onBack();
                  })
                }
                className="text-danger hover:opacity-80"
              >
                삭제
              </button>
            </span>
          )}
          {role === "teacher" && (
            <span className="flex gap-2">
              {/* 선생님은 학생 글도 다듬을 수 있다 (맞춤법·거친 표현 정리 등).
                  다만 남의 글을 고치는 일이라 한 번 확인받고, 고친 뒤엔 표시를 남긴다 —
                  말없이 바뀌면 아이가 "내가 쓴 게 아닌데?" 하고 신뢰를 잃는다. */}
              <button
                onClick={async () => {
                  if (
                    !isMine &&
                    !(await confirm({
                      title: `${authorName(sug.studentId)}의 글을 수정할까요?`,
                      body: "고친 글에는 '선생님이 다듬음' 표시가 남아요. 아이의 생각이 바뀌지 않게 표현만 다듬어 주세요.",
                      confirmLabel: "수정하기",
                    }))
                  )
                    return;
                  setEditTitle(sug.title ?? "");
                  setEditContent(sug.content);
                  setEditing(true);
                }}
                className="text-brand hover:opacity-80"
              >
                ✏️ 수정
              </button>
              <button
                onClick={async () => {
                  try {
                    await toggleAnnouncement(sug);
                    toast(sug.isAnnouncement ? "공지를 내렸어요." : "📌 공지로 올렸어요.");
                  } catch (e) {
                    toast(`⚠️ ${friendlyWriteError(e, "실패")}`, "error");
                  }
                }}
                className="text-warn hover:opacity-80"
              >
                {sug.isAnnouncement ? "공지 내리기" : "공지 올리기"}
              </button>
              <button
                onClick={() =>
                  void confirmDelete("이 글과 댓글을 모두 삭제할까요?", async () => {
                    await removeSuggestion(sug.id);
                    onBack();
                  })
                }
                className="text-danger hover:opacity-80"
              >
                삭제
              </button>
            </span>
          )}
        </div>
      </div>

      {editing ? (
        <div className="mt-3 space-y-2">
          <input
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            className="w-full rounded-btn border border-ink-300 px-3 py-2.5 text-[15px] font-bold focus:border-brand focus:outline-none"
          />
          <AutoTextarea
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            minRows={6}
            className="w-full rounded-btn border border-ink-300 px-3 py-2.5 text-[15px] focus:border-brand focus:outline-none"
          />
          <div className="flex gap-2">
            <button
              onClick={async () => {
                try {
                  await updateSuggestion(sug.id, editTitle, editContent, role === "teacher" && !isMine);
                  setEditing(false);
                  toast("✏️ 수정됐어요!", "success");
                } catch (e) {
                  toast(`⚠️ ${friendlyWriteError(e, "수정 실패")}`, "error");
                }
              }}
              className="press rounded-btn bg-brand px-4 py-2 text-sm font-bold text-white"
            >
              저장
            </button>
            <button
              onClick={() => setEditing(false)}
              className="press rounded-btn border border-ink-200 px-4 py-2 text-sm text-ink-500"
            >
              취소
            </button>
          </div>
        </div>
      ) : sug.kind === "law" ? (
        // 법률 제안 — 항(①②③) 구조로 렌더 (제목은 위 h3에 이미 표시)
        <div className="mt-3 rounded-card bg-violet-50/50 px-4 py-3">
          <LawClause text={sug.content} />
        </div>
      ) : (
        <p className="mt-3 whitespace-pre-wrap text-base leading-8 text-ink-800 [overflow-wrap:anywhere]">
          <Linkify text={sug.content} />
        </p>
      )}

      {/* 찬성/반대 — 안건에 대한 의사 표시 */}
      <div className="mt-4 flex items-center gap-2">
        <button
          onClick={() =>
            role === "student" &&
            void react(sug, "agree").catch((e: Error) => toast(`⚠️ ${e.message}`, "error"))
          }
          disabled={role !== "student"}
          className={`press flex items-center gap-1.5 rounded-btn border px-4 py-2 text-sm font-bold transition-colors ${
            myReaction === "agree"
              ? "border-success bg-success text-white"
              : "border-ink-200 bg-white text-ink-600"
          }`}
        >
          👍 찬성 <span className="tnum">{up}</span>
        </button>
        <button
          onClick={() =>
            role === "student" &&
            void react(sug, "disagree").catch((e: Error) => toast(`⚠️ ${e.message}`, "error"))
          }
          disabled={role !== "student"}
          className={`press flex items-center gap-1.5 rounded-btn border px-4 py-2 text-sm font-bold transition-colors ${
            myReaction === "disagree"
              ? "border-danger bg-danger text-white"
              : "border-ink-200 bg-white text-ink-600"
          }`}
        >
          👎 반대 <span className="tnum">{down}</span>
        </button>
      </div>

      {/* 교사: 안건 상태 결정 + 채택 → 법률 등록 (자치 루프 완결) */}
      {role === "teacher" && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-ink-100 pt-3">
          <span className="text-xs text-ink-400">안건 상태:</span>
          {AGENDA_STATUS.map((st) => {
            const active = (sug.status ?? "논의중") === st;
            return (
              <button
                key={st}
                onClick={() =>
                  void setStatus(sug, st).then(
                    () => toast(`상태를 '${st}'(으)로 바꿨어요.`),
                    (e: Error) => toast(`⚠️ ${e.message}`, "error")
                  )
                }
                className={`press rounded-full px-3 py-1 text-xs font-bold ${
                  active ? STATUS_STYLE[st] : "bg-ink-100 text-ink-400"
                }`}
              >
                {st}
              </button>
            );
          })}
          {sug.status === "채택" &&
            (sug.enactedAsLaw ? (
              <span className="rounded-full bg-success-weak px-3 py-1 text-xs font-bold text-success">
                📜 법률 등록됨
              </span>
            ) : (
              <button
                onClick={() => setPickingDept((v) => !v)}
                className="press rounded-full bg-ink-800 px-3 py-1 text-xs font-bold text-white"
              >
                📜 법률로 올리기{pickingDept ? " ▲" : ""}
              </button>
            ))}
        </div>
      )}

      {/* 법률 채택: 담당 부서 선택 — 법률은 부서별 관리 (헌법 탭 법률 그리드와 연결) */}
      {role === "teacher" && pickingDept && sug.status === "채택" && !sug.enactedAsLaw && (
        <div className="mt-2 rounded-btn bg-ink-50 px-3 py-2.5">
          <p className="text-xs font-bold text-ink-600">
            어느 부서의 법으로 등록할까요?
            {sug.lawDept && <span className="ml-1 text-violet-600">(제안 부서: {sug.lawDept})</span>}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {ROLE_INFO.map((r) => (
              <button
                key={r.dept}
                onClick={async () => {
                  if (
                    !(await confirm({
                      title: `${r.dept}의 법으로 올릴까요?`,
                      body: `"${titleOf(sug)}" 이(가) 헌법 탭 → 법률 → ${r.emoji} ${r.dept}에 추가돼요.`,
                      confirmLabel: "법률로 등록",
                    }))
                  )
                    return;
                  try {
                    const n = await enactLaw(sug, r.dept);
                    setPickingDept(false);
                    toast(`📜 ${r.emoji} ${r.dept} · ${r.key}법 제${n}조로 등록됐어요!`, "success");
                  } catch (e) {
                    toast(`⚠️ ${friendlyWriteError(e, "등록 실패")}`, "error");
                  }
                }}
                className={`press rounded-full px-3 py-1.5 text-xs font-bold ${
                  sug.lawDept === r.dept
                    ? "bg-violet-600 text-white ring-2 ring-violet-300" // 학생이 제안한 부서 — 기본 추천
                    : "border border-ink-200 bg-white text-ink-700 hover:border-brand hover:bg-brand-weak/40"
                }`}
              >
                {r.emoji} {r.dept}
                {sug.lawDept === r.dept && " ✓"}
              </button>
            ))}
            <button
              onClick={() => setPickingDept(false)}
              className="press rounded-full px-2 py-1.5 text-xs font-bold text-ink-400 hover:text-danger"
            >
              ✕ 취소
            </button>
          </div>
        </div>
      )}

      {/* 댓글 스레드 */}
      <div className="mt-4">
        <p className="text-xs font-bold text-ink-500">💬 댓글 {comments.length}</p>
        {hiddenCount > 0 && (
          <button
            onClick={() => setShowAllComments(true)}
            className="mt-2 w-full rounded-btn bg-ink-100 py-2 text-xs font-medium text-ink-500 hover:bg-ink-200"
          >
            ↑ 이전 댓글 {hiddenCount}개 보기
          </button>
        )}
        <ul className="mt-2 space-y-3">
          {visibleParents.map((c) => {
            const replies = comments.filter((r) => r.replyTo === c.id);
            const canDelete =
              role === "teacher" || (role === "student" && c.studentId === studentId);
            return (
              <li key={c.id} className="text-sm">
                {/* 아바타 + 말풍선 — 감상문 댓글과 동일 문법 (앱 전체 일관성) */}
                <div className="flex items-start gap-2">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-weak text-xs font-extrabold text-brand-strong">
                    {nameInitial(authorName(c.studentId))}
                  </span>
                  <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm bg-ink-100 px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <b className="text-xs font-bold text-ink-500">{authorName(c.studentId)}</b>
                      <span className="flex shrink-0 gap-2 text-xs">
                        <button
                          onClick={() =>
                            replyTo === c.id ? setReplyTo(null) : startReply(c.id)
                          }
                          className="font-medium text-brand hover:text-brand-strong"
                        >
                          답글
                        </button>
                        {canDelete && (
                          <button
                            onClick={() =>
                              void confirmDelete("댓글을 삭제할까요?", () => deleteComment(sug, c.id))
                            }
                            className="text-ink-400 hover:text-danger"
                          >
                            삭제
                          </button>
                        )}
                      </span>
                    </div>
                    <p className="mt-0.5 leading-6 text-ink-800 [overflow-wrap:anywhere]">
                      <Linkify text={c.text} />
                    </p>
                  </div>
                </div>
                {/* 답글 — 왼쪽 레일로 중첩 표현 */}
                {replies.length > 0 && (
                  <div className="mt-1.5 ml-11 space-y-1.5 border-l-2 border-ink-200 pl-3">
                    {replies.map((r) => (
                      <div key={r.id} className="flex items-start justify-between gap-2">
                        <p className="text-ink-700">
                          <b className="mr-1 text-xs font-bold text-ink-500">
                            {authorName(r.studentId)}
                          </b>
                          <Linkify text={r.text} />
                        </p>
                        <span className="flex shrink-0 gap-2 text-xs">
                          {/* 답글의 답글 — 같은 스레드에 @이름 멘션으로 이어진다 */}
                          <button
                            onClick={() => startReply(c.id, r.studentId)}
                            className="font-medium text-brand hover:text-brand-strong"
                          >
                            답글
                          </button>
                          {(role === "teacher" ||
                            (role === "student" && r.studentId === studentId)) && (
                            <button
                              onClick={() =>
                                void confirmDelete("답글을 삭제할까요?", () =>
                                  deleteComment(sug, r.id)
                                )
                              }
                              className="text-ink-400 hover:text-danger"
                            >
                              삭제
                            </button>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>

      </div>
      </div>
      {/* ── 스크롤 영역 끝 ── */}

      {/* 댓글 입력 — 팝업 하단 고정 (긴 토론을 읽다가도 바로 참여) */}
      <div className="shrink-0 border-t border-ink-100 px-4 py-3 sm:px-5">
        {replyTo != null && (
          <div className="mb-1.5 flex items-center gap-2 text-xs text-ink-500">
            <span>
              ↳ <b>{authorName(comments.find((c) => c.id === replyTo)?.studentId ?? 0)}</b>
              님에게 답글 다는 중
            </span>
            <button
              onClick={() => setReplyTo(null)}
              className="font-bold text-ink-400 hover:text-danger"
            >
              ✕ 취소
            </button>
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) void submitComment();
            }}
            placeholder={replyTo != null ? "답글 달기…" : "댓글 달기…"}
            className="min-w-0 flex-1 rounded-btn bg-ink-100 px-3 py-2.5 text-sm outline-none focus:bg-white focus:ring-2 focus:ring-brand/40"
          />
          <button
            onClick={() => void submitComment()}
            className="press shrink-0 rounded-btn bg-brand px-4 py-2.5 text-sm font-bold text-white"
          >
            등록
          </button>
        </div>
      </div>
    </section>
  );
}

// ── 목록 화면 ────────────────────────────────────────────────────
// view="laws"면 📜 법률 전용, view="hidden"이면 🕵️ 숨은 기여 전용 게시판으로 동작
// (/laws·/hidden 라우트가 이 컴포넌트를 재사용) — 제안·추천이 많아 일반 안건이 묻혀서 독립 (사용자 요청)
export default function BoardPage({ view = "board" }: { view?: "board" | "laws" | "hidden" }) {
  const { role, studentId } = useSession();
  const archived = useArchived(); // 📦 기록관 — 글쓰기 단추를 숨긴다 (댓글·공감은 자료 계층에서 막힘)
  // 게시판형 페이지네이션 — n개씩 보기 + 페이지 번호 (+1은 다음 페이지 존재 탐지)
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  // 건의 목록은 법률 글을 클라이언트에서 제외하므로, 최근 글이 법률로 가득하면
  // 가져온 창이 통째로 걸러져 페이지가 비어 보인다 — 법률 제외 글이 페이지를
  // 채울 때까지 가져오는 양을 늘린다 (컬렉션 끝에 닿으면 멈춤 = 읽기 상한 유지)
  const [fetchExtra, setFetchExtra] = useState(0);
  const need = page * pageSize + 1;
  const { data: posts } = useSuggestions(need + fetchExtra);
  useEffect(() => {
    if (!posts) return;
    // 건의 목록은 법률·숨은기여를 클라이언트에서 제외하므로, 최근 창이 그런 글로 가득하면
    // 통째로 걸러져 페이지가 빈다 — 일반 안건이 페이지를 채울 때까지 가져오는 양을 늘린다
    const nonBoard = posts.filter(
      (p) => !p.isAnnouncement && p.kind !== "law" && p.kind !== "hidden"
    ).length;
    if (nonBoard < need && posts.length >= need + fetchExtra) setFetchExtra((e) => e + 20);
  }, [posts, need, fetchExtra]);
  const { data: announcements } = useAnnouncements();
  const post = usePostSuggestion(role === "teacher" ? "teacher" : studentId);
  const nominateHidden = useNominateHidden(studentId);
  const { toast, confirm } = useFeedback();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [teacherOnly, setTeacherOnly] = useState(false); // 🔒 선생님만 보기 (익명 대체)
  const [announce, setAnnounce] = useState(false); // 교사: 쓰면서 바로 공지로
  const [postKind, setPostKind] = useState<"general" | "law" | "hidden">("general"); // 일반 | 법률 | 숨은 기여
  const [postDept, setPostDept] = useState<string | null>(null); // 법률 제안의 담당 부서
  const [lawTitle, setLawTitle] = useState(""); // 법률 제안: 조 제목
  const [lawClauses, setLawClauses] = useState<string[]>([""]); // 법률 제안: 항별 내용
  const [hiddenTarget, setHiddenTarget] = useState<number | null>(null); // 숨은 기여 추천 대상

  // ✏️ 임시저장 — 쓰다 만 글을 이 기기에 자동으로 남긴다(읽기·쓰기 0).
  //    아이들은 저장 버튼을 누르지 않는다 → 버튼 대신 '자동 저장 + 돌아오면 복원 제안'.
  const draftKey = draftKeyOf(role, studentId);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  // 복원 제안은 '글쓰기를 열기 전'에 띄운다 — 열자마자 남의 글이 채워져 있으면 당황한다
  const [pendingDraft, setPendingDraft] = useState<ReturnType<typeof loadBoardDraft>>(null);
  const draftLoaded = useRef(false);
  useEffect(() => {
    if (draftLoaded.current || !draftKey) return;
    draftLoaded.current = true;
    const d = loadBoardDraft(draftKey);
    if (!hasDraftContent(d)) return;
    // 렌더 중 동기 setState를 피해 다음 프레임에 — 복원 제안은 한 박자 늦어도 무해하다
    const t = requestAnimationFrame(() => setPendingDraft(d));
    return () => cancelAnimationFrame(t);
  }, [draftKey]);

  const draftSnapshot = useMemo(
    () => ({
      kind: postKind,
      title,
      content,
      teacherOnly,
      announce,
      dept: postDept,
      lawTitle,
      lawClauses,
      hiddenTarget,
    }),
    [postKind, title, content, teacherOnly, announce, postDept, lawTitle, lawClauses, hiddenTarget]
  );

  // 타이핑마다 쓰면 과하니 0.6초 멈췄을 때만 저장 (localStorage라 비용은 없지만 렌더 부담 최소화)
  useEffect(() => {
    if (!writing || !draftKey) return;
    const t = setTimeout(() => setSavedAt(saveBoardDraft(draftKey, draftSnapshot)), 600);
    return () => clearTimeout(t);
  }, [writing, draftKey, draftSnapshot]);

  // 탭을 닫거나 화면을 떠날 때는 디바운스를 기다리지 않고 즉시 저장.
  // ⚠️ 저장할 값은 반드시 ref에서 읽는다 — effect 정리(cleanup)는 '그 effect가 적용되던
  //    시점의' 스냅샷을 붙들고 있어서, 등록 직후 정리가 돌면 방금 지운 초안을 옛 내용으로
  //    되살려 버린다 (E2E에서 '등록했는데 쓰다 만 글이 또 뜸'으로 잡힌 버그).
  const snapRef = useRef(draftSnapshot);
  // ref 갱신은 렌더가 아니라 effect에서 — 렌더 중 ref를 건드리면 동시성 렌더에서
  // 두 번 실행되며 어긋날 수 있다. 이 effect가 매 변경마다 돌아 아래 cleanup이
  // 읽을 때는 항상 최신 값이다.
  useEffect(() => {
    snapRef.current = draftSnapshot;
  }, [draftSnapshot]);
  useEffect(() => {
    if (!writing || !draftKey) return;
    const flush = () => setSavedAt(saveBoardDraft(draftKey, snapRef.current));
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      flush();
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", flush);
    };
  }, [writing, draftKey]);

  function restoreDraft() {
    const d = pendingDraft;
    if (!d) return;
    setPostKind(d.kind);
    setTitle(d.title);
    setContent(d.content);
    setTeacherOnly(d.teacherOnly);
    setAnnounce(d.announce);
    setPostDept(d.dept);
    setLawTitle(d.lawTitle);
    setLawClauses(d.lawClauses.length ? d.lawClauses : [""]);
    setHiddenTarget(d.hiddenTarget);
    setSavedAt(d.at);
    setPendingDraft(null);
    setWriting(true);
  }

  function dropDraft() {
    clearBoardDraft(draftKey);
    setPendingDraft(null);
    setSavedAt(null);
  }
  const [search, setSearch] = useState("");
  // 📜 법률 탭 부서 필터 — ""=전 부서, "법무부" 등=그 부서만.
  // 부서별로 어떤 법이 올라와 통과(채택)됐는지/안 됐는지 한눈에 (사용자 요청)
  const [lawDeptFilter, setLawDeptFilter] = useState("");
  const { data: lawPosts } = useLawPosts(view === "laws");
  // 🕵️ 숨은 기여 탭 — kind:hidden 전용 조회 (필터 켠 탭에서만 — 읽기 예산)
  const { data: hiddenNoms } = useHiddenNominations(view === "hidden");
  const enactLaws = useEnactLaws();
  const [busy, setBusy] = useState(false);
  const submitRef = useRef(false); // 같은 틱 더블클릭 이중 등록 차단 (busy state는 리렌더 전 두 번째 클릭을 못 막음)
  const [postBurst, setPostBurst] = useState(0); // 등록 성공 juice
  // 교사 정리 모드 — 체크박스로 여러 안건 선택 후 일괄 삭제
  const [manage, setManage] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const deleteMany = useDeleteSuggestions();

  // (임시저장은 위쪽 boardDraft 블록이 담당 — 구버전은 제목·내용만 담고 화면 표시도
  //  없어서 아이들이 기능의 존재를 몰랐다. 법률 제안·숨은 기여까지 포함해 대체했다)

  // 딥링크: /laws#write (구 /board#law) → 헌법 탭 CTA에서 온 학생에게 법률 제안 폼을 바로 열어준다
  // /hidden#write → 숨은 기여 추천 폼을 바로 열어준다
  useEffect(() => {
    const wantWrite = ["#write", "#law"].includes(window.location.hash);
    if (view === "laws" && wantWrite) {
      setWriting(true);
      setPostKind("law");
    } else if (view === "hidden" && wantWrite) {
      setWriting(true);
      setPostKind("hidden");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 상세 모달 Escape 닫기 — 구형 데스크탑 키보드 사용자 배려
  useEffect(() => {
    if (!selectedId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId]);

  // 🔒 선생님만 보기 글: 작성자 본인과 교사 외에는 목록에서 완전히 숨긴다
  const canSee = (p: Suggestion) =>
    !p.teacherOnly || role === "teacher" || (role === "student" && p.studentId === studentId);

  // 법률·숨은기여 모아보기로 연 글은 최근 목록(posts)에 없을 수 있어 전용 쿼리도 상세 조회 대상에 포함
  const all = [
    ...(announcements ?? []),
    ...(posts ?? []).filter((p) => !p.isAnnouncement),
    ...(lawPosts ?? []),
    ...(hiddenNoms ?? []),
  ];
  const selected = all.find((p) => p.id === selectedId && canSee(p));

  async function submit() {
    // 오프라인이면 쓰기가 조용히 큐잉돼 버튼이 멈춘다 — 먼저 알림 (초안은 자동 보존되어 있음)
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      toast("📡 인터넷이 끊겨 있어요 — 연결 후 다시 눌러주세요. 쓴 글은 저장돼 있어요!", "warn");
      return;
    }
    // 🕵️ 숨은 기여 추천 — 대상+이유(10자↑)로 공개 글 등록 → 친구들이 👍👎로 결정
    if (postKind === "hidden") {
      if (hiddenTarget == null) {
        toast("추천할 친구를 골라주세요.", "warn");
        return;
      }
      if (content.trim().length < 10) {
        toast("무엇을 했는지 10글자 이상 적어주세요 — 이유가 공정함을 지켜요.", "warn");
        return;
      }
      if (submitRef.current) return;
      submitRef.current = true;
      setBusy(true);
      try {
        await nominateHidden(hiddenTarget, studentById.get(hiddenTarget)?.name ?? "?", content);
        setContent("");
        setHiddenTarget(null);
        setPostKind("general");
        setWriting(false);
        dropDraft(); // 등록됐으니 초안은 지운다 (다음에 열 때 옛 글이 안 뜨게)
        setPostBurst((k) => k + 1);
        toast("🕵️ 추천했어요! 친구들의 👍 투표를 거쳐 선생님이 금요일에 지급해요.", "success");
      } catch (e) {
        toast(`⚠️ ${friendlyWriteError(e, "등록 실패")}`, "error");
      } finally {
        submitRef.current = false;
        setBusy(false);
      }
      return;
    }
    // 법률 제안: 부서 필수 + 조 제목 + 최소 1개 항. 제목/항을 title/content로 담는다.
    let submitTitle = title;
    let submitContent = content;
    if (postKind === "law") {
      if (!postDept) {
        toast("어느 부서의 법인지 골라주세요! (제안이 채택되면 그 부서 법이 돼요)", "warn");
        return;
      }
      if (!lawTitle.trim()) {
        toast("조 제목을 적어주세요. (예: 복도 통행)", "warn");
        return;
      }
      const body = serializeClauses(lawClauses);
      if (!body) {
        toast("항 내용을 하나 이상 적어주세요.", "warn");
        return;
      }
      submitTitle = lawTitle.trim();
      submitContent = body; // "① … ② …"
    }
    if (submitRef.current) return;
    submitRef.current = true;
    setBusy(true);
    try {
      await post(
        submitTitle,
        submitContent,
        role === "student" && teacherOnly,
        role === "teacher" && announce,
        postKind === "law" && postDept ? { dept: postDept } : undefined
      );
      setTitle("");
      setContent("");
      setLawTitle("");
      setLawClauses([""]);
      setTeacherOnly(false);
      setAnnounce(false);
      setPostKind("general");
      setPostDept(null);
      setWriting(false);
      dropDraft(); // 등록됐으니 초안은 지운다
      setPostBurst((k) => k + 1);
      toast("✅ 등록되었어요!");
    } catch (e) {
      toast(`⚠️ ${friendlyWriteError(e, "등록 실패")}`, "error");
    } finally {
      submitRef.current = false;
      setBusy(false);
    }
  }

  const kw = search.trim().toLowerCase();
  const matches = (p: Suggestion) => {
    if (!kw) return true;
    const author = p.isAnonymous ? "익명" : authorName(p.studentId);
    const commentText = (p.comments ?? []).map((c) => c.text).join(" ");
    return `${titleOf(p)} ${p.content} ${author} ${commentText}`.toLowerCase().includes(kw);
  };
  // 📜 법률 탭 — 전용 쿼리 결과를 부서로 거른다 (공지·페이지네이션 대신 전체 표시)
  const lawMode = view === "laws";
  const hiddenMode = view === "hidden";
  const lawItems = lawMode
    ? (lawPosts ?? [])
        .filter(canSee)
        .filter(matches)
        .filter((p) => !lawDeptFilter || p.lawDept === lawDeptFilter)
    : [];
  // 🕵️ 숨은 기여 탭 — kind:hidden 전용 쿼리 결과 (최신순은 훅에서 이미 정렬)
  const hiddenItems = hiddenMode ? (hiddenNoms ?? []).filter(canSee).filter(matches) : [];
  // 아직 지급 안 된 추천 수 (금요일 지급 대기 — 학생·교사에게 진행 상황 표시)
  const hiddenPending = hiddenItems.filter((p) => !p.resolved).length;
  const lawCount = (st: AgendaStatus) =>
    lawItems.filter((p) => (p.status ?? "논의중") === st).length;
  // 채택됐지만 아직 헌법 탭에 등록 안 된 법률 — 교사 일괄 등록 대상 (현재 필터 범위)
  const enactables = lawItems.filter(
    (p) => (p.status ?? "논의중") === "채택" && !p.enactedAsLaw && p.lawDept
  );

  async function bulkEnact() {
    if (busy || !enactables.length) return;
    const depts = [...new Set(enactables.map((p) => p.lawDept!))];
    if (
      !(await confirm({
        title: `채택된 법률 ${enactables.length}개를 헌법 탭에 등록할까요?`,
        body: `${depts.join(" · ")} 부서에 조 번호가 이어서 붙어요. 등록 후엔 헌법 탭에서 수정할 수 있어요.`,
        confirmLabel: "일괄 등록",
      }))
    )
      return;
    setBusy(true);
    try {
      const n = await enactLaws(enactables);
      toast(`⚖️ 법률 ${n}개를 헌법 탭에 등록했어요!`, "success");
    } catch (e) {
      toast(`⚠️ ${friendlyWriteError(e, "일괄 등록 실패")}`, "error");
    } finally {
      setBusy(false);
    }
  }

  const pinned = lawMode || hiddenMode ? [] : (announcements ?? []).filter(matches);
  // 건의 탭에서는 법률·숨은기여 글을 뺀다 — 각각 📜 법률·🕵️ 숨은기여 탭이 전담 (일반 안건이 묻히지 않게)
  const normal = lawMode
    ? lawItems
    : hiddenMode
      ? hiddenItems
      : (posts ?? [])
          .filter((p) => !p.isAnnouncement && p.kind !== "law" && p.kind !== "hidden")
          .filter(canSee)
          .filter(matches);
  // 검색 중·법률·숨은기여 모드에는 결과 전체, 평소엔 현재 페이지 분량만
  const pageItems =
    kw || lawMode || hiddenMode ? normal : normal.slice((page - 1) * pageSize, page * pageSize);
  // 페이지 수는 법률 제외 후 실제 보이는 글 수 기준 (법률 포함으로 세면 빈 페이지가 생긴다)
  const knownPages = Math.max(1, Math.ceil(normal.length / pageSize));

  // 정리 모드: 현재 화면에 보이는 글(공지 + 현재 페이지) 대상 선택·삭제
  const manageTargets = [...pinned, ...pageItems];
  const allPicked = manageTargets.length > 0 && manageTargets.every((p) => picked.has(p.id));
  const togglePick = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  const toggleAll = () =>
    setPicked(allPicked ? new Set() : new Set(manageTargets.map((p) => p.id)));
  const exitManage = () => {
    setManage(false);
    setPicked(new Set());
  };
  async function deletePicked() {
    if (picked.size === 0) {
      toast("삭제할 안건을 골라주세요.", "warn");
      return;
    }
    if (
      !(await confirm({
        title: `선택한 ${picked.size}개 안건을 삭제할까요?`,
        body: "댓글도 함께 지워지고 되돌릴 수 없어요.",
        danger: true,
        confirmLabel: `${picked.size}개 삭제`,
      }))
    )
      return;
    try {
      await deleteMany([...picked]);
      toast(`🗑️ ${picked.size}개 안건을 삭제했어요.`);
      exitManage();
    } catch (e) {
      toast(`⚠️ ${friendlyWriteError(e, "삭제 실패")}`, "error");
    }
  }

  const Row = ({ p, pin }: { p: Suggestion; pin?: boolean }) => {
    const { up, down } = reactionCounts(p);
    const author = p.isAnonymous
      ? role === "teacher"
        ? `익명(${authorName(p.studentId)})`
        : "익명"
      : authorName(p.studentId);
    const checked = picked.has(p.id);
    return (
      <button
        onClick={() => (manage ? togglePick(p.id) : setSelectedId(p.id))}
        className={`flex w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-ink-50 ${
          manage && checked ? "bg-brand-weak/40" : pin ? "bg-amber-50/60" : ""
        }`}
      >
        {manage && (
          <span
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 text-xs font-bold ${
              checked ? "border-brand bg-brand text-white" : "border-ink-300 bg-white"
            }`}
          >
            {checked && "✓"}
          </span>
        )}
        <span className="min-w-0 flex-1">
          {/* 1줄: 상태 + 제목 */}
          <span className="flex items-center gap-1.5">
            {/* 공지 배지 — 빨강은 '오류/위험' 문법과 겹쳐서 브랜드 파랑으로 (디자이너 감사) */}
            {pin && (
              <span className="shrink-0 rounded bg-brand px-1.5 py-0.5 text-[11.5px] font-bold text-white">
                공지
              </span>
            )}
            {/* 숨은 기여는 안건 상태(논의중 등) 대신 추천/지급 상태로 표시 */}
            {!pin && p.kind === "hidden" ? (
              p.resolved ? (
                <span className="shrink-0 rounded-full bg-success-weak px-2 py-0.5 text-[11.5px] font-bold text-success">
                  ✅ 지급됨
                </span>
              ) : (
                <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-[11.5px] font-bold text-violet-700">
                  🕵️ 추천
                </span>
              )
            ) : (
              !pin && <StatusBadge sug={p} />
            )}
            {p.teacherOnly && (
              <span className="shrink-0 rounded bg-ink-700 px-1.5 py-0.5 text-[11.5px] font-bold text-white">
                🔒 선생님만
              </span>
            )}
            {p.kind === "law" && (
              <span className="shrink-0 rounded bg-violet-600 px-1.5 py-0.5 text-[11.5px] font-bold text-white">
                📜 법률
              </span>
            )}
            {p.kind === "law" && p.lawDept && (
              <span className="shrink-0 rounded bg-violet-50 px-1.5 py-0.5 text-[11.5px] font-bold text-violet-700">
                {p.lawDept}
              </span>
            )}
            <b className="truncate text-[15px] text-ink-900">{titleOf(p)}</b>
            {p.enactedAsLaw && <span className="shrink-0 text-xs">📜</span>}
          </span>
          {/* 2줄: 작성자 칩 · 날짜 · 찬반 */}
          <span className="mt-1 flex items-center gap-1.5 text-xs text-ink-600">
            <span className="shrink-0 rounded bg-brand-weak px-1.5 py-0.5 text-[12px] font-bold text-brand-strong">
              {author}
            </span>
            <span className="tnum shrink-0">{dateLabel(p.createdAt)}</span>
            {up + down > 0 && (
              <span className="shrink-0">
                👍{up} 👎{down}
              </span>
            )}
          </span>
        </span>
        {(p.comments?.length ?? 0) > 0 && (
          <span className="shrink-0 rounded-full bg-ink-100 px-2 py-0.5 text-xs font-bold text-ink-600">
            💬 {p.comments!.length}
          </span>
        )}
        {!manage && <span className="shrink-0 text-sm text-ink-300">›</span>}
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <VoteBoardTabs current={lawMode ? "laws" : hiddenMode ? "hidden" : "board"} />
      <section className="rounded-card border border-ink-200 bg-white shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 p-4">
          <h3 className="text-lg font-bold">
            {lawMode ? "📜 우리 반 법률" : hiddenMode ? "🕵️ 숨은 기여 추천" : "📬 안건·토론"}
          </h3>
          <div className="flex items-center gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="검색"
              className="w-32 rounded-btn border border-ink-300 px-3 py-1.5 text-sm focus:border-brand focus:outline-none"
            />
            {role === "teacher" &&
              (manage ? (
                <button
                  onClick={exitManage}
                  className="press rounded-btn border border-ink-300 bg-white px-3 py-1.5 text-sm font-bold text-ink-600"
                >
                  정리 끝
                </button>
              ) : (
                <button
                  onClick={() => {
                    setManage(true);
                    setWriting(false);
                  }}
                  className="press rounded-btn border border-ink-300 bg-white px-3 py-1.5 text-sm font-bold text-ink-600"
                >
                  🗑️ 정리
                </button>
              ))}
            {role != null && !manage && !archived && (
              <span className="relative">
                <button
                  onClick={() => {
                    // 법률·숨은기여 탭에서는 글 종류가 각각 고정
                    if (lawMode && !writing) setPostKind("law");
                    if (hiddenMode && !writing) setPostKind("hidden");
                    setWriting((v) => !v);
                  }}
                  className="press h-10 rounded-btn bg-brand px-4 text-sm font-bold text-white"
                >
                  {writing
                    ? "닫기"
                    : lawMode
                      ? "✍️ 법률 제안"
                      : hiddenMode
                        ? "🕵️ 추천하기"
                        : role === "teacher"
                          ? "✏️ 글 올리기"
                          : "✏️ 안건 올리기"}
                </button>
                <JuiceBurst fireKey={postBurst} emojis={["📬", "✨", "💙"]} className="left-1/2 top-0" />
              </span>
            )}
          </div>
        </div>

        {/* 📜 법률 탭 전용 — 부서 필터 + 통과(채택)/논의중/보류 요약 (사용자 요청) */}
        {lawMode && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-ink-100 px-4 py-2.5">
            <button
              onClick={() => setLawDeptFilter("")}
              className={`press rounded-full px-3 py-1 text-xs font-bold ${
                !lawDeptFilter ? "bg-violet-600 text-white" : "bg-ink-100 text-ink-500"
              }`}
            >
              전체
            </button>
            {ROLE_INFO.map((r) => (
              <button
                key={r.dept}
                onClick={() => setLawDeptFilter(r.dept)}
                className={`press rounded-full px-2.5 py-1 text-xs font-bold ${
                  lawDeptFilter === r.dept
                    ? "bg-violet-600 text-white"
                    : "bg-violet-50 text-violet-700"
                }`}
              >
                {r.emoji} {r.dept}
              </button>
            ))}
            {lawPosts && (
              <span className="ml-auto text-[12px] text-ink-500">
                ✅ 채택 <b className="tnum">{lawCount("채택")}</b> · 💬 논의중{" "}
                <b className="tnum">{lawCount("논의중")}</b> · ⏸ 보류{" "}
                <b className="tnum">{lawCount("보류")}</b>
              </span>
            )}
          </div>
        )}

        {/* 🕵️ 숨은 기여 탭 안내 — 추천 흐름 + 지급 대기 현황 (사용자 요청: 건의에서 독립) */}
        {hiddenMode && (
          <div className="border-b border-ink-100 bg-violet-50/60 px-4 py-2.5">
            <p className="text-xs leading-relaxed text-violet-800">
              🕵️ <b>드러나지 않게 학급을 도운 친구</b>를 추천해요. 친구들의 👍 투표로 응원하면,
              매주 <b>금요일 선생님이 확인해 실버 1개</b>를 지급해요. (자기 자신은 추천 못 해요)
            </p>
            {hiddenNoms && hiddenItems.length > 0 && (
              <p className="mt-1 text-[12px] text-violet-500">
                추천 <b className="tnum">{hiddenItems.length}</b>건 · 지급 대기{" "}
                <b className="tnum">{hiddenPending}</b>건
              </p>
            )}
          </div>
        )}

        {/* ⚖️ 채택 법률 일괄 등록 (교사) — 채택됐지만 헌법 탭에 아직 없는 법률을 한 번에 */}
        {lawMode && role === "teacher" && enactables.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 bg-violet-50/60 px-4 py-2.5">
            <span className="text-xs text-violet-800">
              ⚖️ 채택됐지만 아직 헌법 탭에 없는 법률 <b className="tnum">{enactables.length}개</b>
              {lawDeptFilter && ` (${lawDeptFilter})`}
            </span>
            <button
              onClick={() => void bulkEnact()}
              disabled={busy}
              className="press rounded-btn bg-violet-600 px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-50"
            >
              📥 헌법 탭에 일괄 등록
            </button>
          </div>
        )}

        {/* 정리 모드 액션 바 — 전체 선택 + 선택 삭제 */}
        {manage && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 bg-ink-50 px-4 py-2.5">
            <button
              onClick={toggleAll}
              className="press flex items-center gap-1.5 text-sm font-bold text-ink-600"
            >
              <span
                className={`flex h-5 w-5 items-center justify-center rounded border-2 text-xs ${
                  allPicked ? "border-brand bg-brand text-white" : "border-ink-300 bg-white"
                }`}
              >
                {allPicked && "✓"}
              </span>
              전체 선택
            </button>
            <button
              onClick={() => void deletePicked()}
              disabled={picked.size === 0}
              className="press rounded-btn bg-danger px-4 py-1.5 text-sm font-bold text-white disabled:opacity-40"
            >
              선택한 {picked.size}개 삭제
            </button>
          </div>
        )}

        {/* ✏️ 쓰다 만 글 — 글쓰기를 열기 전에 먼저 물어본다.
            말없이 채워 넣으면 아이가 "내가 안 쓴 글이 왜 있지?" 하고 당황한다. */}
        {!writing && pendingDraft && (
          <div className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-3">
            <span className="text-lg">✏️</span>
            <span className="min-w-0 flex-1 text-[13px] text-ink-800">
              <b>쓰다 만 글이 있어요</b>
              <span className="text-ink-500">
                {" "}
                — {draftTimeLabel(pendingDraft.at)} 저장
                {pendingDraft.kind === "law"
                  ? " · 📜 법률 제안"
                  : pendingDraft.kind === "hidden"
                    ? " · 🕵️ 숨은 기여"
                    : ""}
              </span>
              <span className="mt-0.5 block truncate text-xs text-ink-500">
                {(pendingDraft.title || pendingDraft.lawTitle || pendingDraft.content).slice(0, 60)}
              </span>
            </span>
            <button
              onClick={restoreDraft}
              className="press shrink-0 rounded-btn bg-amber-500 px-3 py-1.5 text-xs font-bold text-white"
            >
              이어서 쓰기
            </button>
            <button
              onClick={dropDraft}
              className="press shrink-0 rounded-btn bg-white px-3 py-1.5 text-xs font-bold text-ink-500 ring-1 ring-ink-200"
            >
              지우기
            </button>
          </div>
        )}

        {writing && (
          <div className="space-y-2 border-b border-ink-100 bg-ink-50/50 p-4">
            {/* 종류 안내 — 법률/숨은기여 탭은 각각 고정. 건의 탭은 일반 안건만이라 선택 UI 불필요
                (숨은 기여는 🕵️ 숨은기여 탭으로 독립 — 사용자 요청) */}
            {lawMode ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-violet-700">
                  📜 법률 제안 — 채택되면 그 부서의 법이 돼요 → 부서를 골라주세요
                </span>
              </div>
            ) : hiddenMode ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-violet-700">
                  🕵️ 숨은 기여 추천 — 친구를 고르고, 무엇을 했는지 적어주세요
                </span>
              </div>
            ) : null}
            {postKind === "hidden" ? (
              /* 🕵️ 숨은 기여 추천 — 대상 선택(자기 제외) + 이유(10자↑). 👍👎로 학급이 결정 */
              <>
                <div className="flex flex-wrap gap-1.5">
                  {students
                    .filter((s) => !s.inactive && s.id !== studentId)
                    .map((s) => (
                      <button
                        key={s.id}
                        onClick={() => setHiddenTarget(hiddenTarget === s.id ? null : s.id)}
                        className={`press rounded-full border px-3 py-1.5 text-xs font-bold ${
                          hiddenTarget === s.id
                            ? "border-violet-400 bg-violet-500 text-white"
                            : "border-ink-200 bg-white text-ink-600 hover:border-violet-300"
                        }`}
                      >
                        {s.name}
                      </button>
                    ))}
                </div>
                <AutoTextarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder={
                    hiddenTarget != null
                      ? `${studentById.get(hiddenTarget)?.name}이(가) 학급을 위해 드러나지 않게 무엇을 했나요? (예: 아무도 안 볼 때 우유갑을 정리했어요)`
                      : "먼저 위에서 추천할 친구를 골라주세요 (자기 자신은 추천할 수 없어요)"
                  }
                  minRows={5}
                  className="w-full rounded-btn border border-ink-300 px-3 py-2.5 text-[15px] focus:border-brand focus:outline-none"
                />
                {hiddenTarget != null && (
                  <p className={`text-[12px] ${content.trim().length >= 10 ? "text-emerald-600" : "text-ink-400"}`}>
                    {content.trim().length >= 10
                      ? `✓ 좋아요! (${content.trim().length}글자)`
                      : `10글자 이상 — ${10 - content.trim().length}글자 더 써주세요`}
                  </p>
                )}
              </>
            ) : postKind === "law" ? (
              /* 법률 제안 — 부서 + 조 제목 + 항별 내용 (헌법 탭과 같은 구조) */
              <>
                <div className="flex flex-wrap gap-1.5">
                  {ROLE_INFO.map((r) => (
                    <button
                      key={r.dept}
                      onClick={() => setPostDept(postDept === r.dept ? null : r.dept)}
                      className={`press rounded-full px-3 py-1.5 text-xs font-bold ${
                        postDept === r.dept
                          ? "bg-brand text-white"
                          : "border border-ink-200 bg-white text-ink-600 hover:border-brand"
                      }`}
                    >
                      {r.emoji} {r.dept}
                    </button>
                  ))}
                </div>
                <div className="rounded-card border border-violet-200 bg-violet-50/40 p-3">
                  <div className="flex items-center gap-2">
                    <span className="shrink-0 rounded bg-violet-200 px-2 py-1 text-xs font-bold text-violet-800">
                      제○조
                    </span>
                    <input
                      value={lawTitle}
                      onChange={(e) => setLawTitle(e.target.value)}
                      placeholder="조 제목 (예: 복도 통행)"
                      className="min-w-0 flex-1 rounded-btn border border-ink-300 px-3 py-2 text-sm font-medium focus:border-brand focus:outline-none"
                    />
                  </div>
                  <p className="mt-1 pl-1 text-[12px] text-ink-400">
                    조 번호는 채택될 때 자동으로 매겨져요.
                  </p>
                  <div className="mt-2 space-y-1.5">
                    {lawClauses.map((cl, hi) => (
                      <div key={hi} className="flex items-start gap-2">
                        <span className="mt-2 shrink-0 text-base font-bold text-brand">
                          {CIRCLED_NUMS[hi] ?? "·"}
                        </span>
                        <AutoTextarea
                          value={cl}
                          onChange={(e) =>
                            setLawClauses(lawClauses.map((x, j) => (j === hi ? e.target.value : x)))
                          }
                          placeholder="항 내용을 적어주세요"
                          minRows={3}
                          className="w-full rounded-btn border border-ink-300 px-3 py-2 text-sm focus:border-brand focus:outline-none"
                        />
                        {lawClauses.length > 1 && (
                          <button
                            onClick={() => setLawClauses(lawClauses.filter((_, j) => j !== hi))}
                            className="press mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-400 hover:bg-danger-weak hover:text-danger"
                            aria-label="항 삭제"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      onClick={() => setLawClauses([...lawClauses, ""])}
                      className="press ml-6 text-xs font-bold text-brand hover:text-brand-strong"
                    >
                      + 항 추가 ({CIRCLED_NUMS[lawClauses.length] ?? ""})
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="안건 제목 (예: 사물함 정리 규칙을 정하자)"
                  className="w-full rounded-btn border border-ink-300 px-3 py-2.5 text-[15px] font-medium focus:border-brand focus:outline-none"
                />
                <AutoTextarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="어떤 점을 바꾸면 좋을지, 왜 그런지 적어주세요. 친구들이 댓글로 토론하고 👍👎로 의견을 모아요."
                  minRows={7}
                  className="w-full rounded-btn border border-ink-300 px-3 py-2.5 text-[15px] focus:border-brand focus:outline-none"
                />
                {/* 들여쓰기는 쓴 그대로 저장된다(자동 들여쓰기 아님 — 했는지 안 했는지가
                    화면으로 확인돼야 수업 피드백이 산다). 다만 한 칸은 4px라 티가 안 나서
                    '두 칸'으로 안내한다. */}
                <p className="text-[12px] text-ink-400">
                  💡 문단을 나눌 땐 <b>줄을 바꾸고 두 칸 띄어쓰기</b>로 시작해요 — 쓴 그대로 보여요.
                </p>
              </>
            )}
            <div className="flex items-center gap-3">
              {/* 숨은 기여는 공개 추천이라 선생님만 보기·공지 옵션 없음 */}
              {!hiddenMode &&
                (role === "student" ? (
                  <label className="flex items-center gap-1.5 text-sm text-ink-500">
                    <input
                      type="checkbox"
                      checked={teacherOnly}
                      onChange={(e) => setTeacherOnly(e.target.checked)}
                    />
                    🔒 선생님만 보기 (몰래 전할 말)
                  </label>
                ) : (
                  <label className="flex items-center gap-1.5 text-sm text-ink-500">
                    <input
                      type="checkbox"
                      checked={announce}
                      onChange={(e) => setAnnounce(e.target.checked)}
                    />
                    📌 공지로 고정
                  </label>
                ))}
              {/* 자동 저장 표시 — 버튼을 누르라고 하지 않고, 저장되고 있다는 안심만 준다 */}
              {savedAt != null && (
                <span className="text-[12px] font-bold text-emerald-600">
                  ✓ {draftTimeLabel(savedAt)} 자동 저장됨
                </span>
              )}
              <button
                onClick={() => void submit()}
                disabled={busy}
                className="press rounded-btn bg-brand px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                등록
              </button>
            </div>
            <p className="mt-1 text-[12px] text-ink-400">
              ✏️ 쓰는 동안 이 기기에 자동으로 저장돼요 — 실수로 창을 닫아도 다시 열면 이어서 쓸 수
              있어요.
            </p>
          </div>
        )}

        {/* 목록 */}
        {(lawMode ? !lawPosts : hiddenMode ? !hiddenNoms : !posts && !announcements) ? (
          <SkeletonList rows={5} />
        ) : !pinned.length && !normal.length ? (
          search ? (
            <EmptyState emoji="🔍" title="검색 결과가 없어요" />
          ) : lawMode ? (
            <EmptyState
              emoji="📜"
              title={lawDeptFilter ? `${lawDeptFilter} 법률 제안이 아직 없어요` : "법률 제안이 아직 없어요"}
              desc="위의 ✍️ 법률 제안 버튼으로 우리 부서 법을 올려보세요!"
            />
          ) : hiddenMode ? (
            <EmptyState
              emoji="🕵️"
              title="아직 추천이 없어요"
              desc="드러나지 않게 학급을 도운 친구를 🕵️ 추천하기로 알려주세요!"
            />
          ) : (
            <EmptyState emoji="📭" title="아직 안건이 없어요" desc="첫 안건을 올려보세요!" />
          )
        ) : (
          <ul className="divide-y divide-ink-100">
            {pinned.map((p) => (
              <li key={p.id}>
                <Row p={p} pin />
              </li>
            ))}
            {pageItems.map((p) => (
              <li key={p.id}>
                <Row p={p} />
              </li>
            ))}
          </ul>
        )}

        {/* 게시판식 하단: n개씩 보기 + 페이지 번호 (검색·법률·숨은기여 모아보기 중엔 숨김) */}
        {!kw && !lawMode && !hiddenMode && (posts?.length ?? 0) > 0 && (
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

      {/* 상세 — 1학기 게시판처럼 목록 위 모달로 (목록 스크롤·페이지 상태 유지) */}
      {selected &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center overscroll-contain bg-black/40 p-2 sm:p-6"
            onClick={() => setSelectedId(null)}
          >
            {/* 큰 팝업 — 화면의 대부분을 쓰고, 내용이 길면 패널 안에서만 스크롤 */}
            <div
              className="rise flex max-h-[94vh] w-full max-w-4xl flex-col sm:max-h-[92vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <PostDetail sug={selected} onBack={() => setSelectedId(null)} />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
