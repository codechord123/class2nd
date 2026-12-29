"use client";
// 💌 한 아이에게 바로 편지 — 학생을 고른 그 자리에서 쓰고 보낸다.
// 감정 › 학생별 돌아보기, 마음 나누기(선생님)의 우체통 칸이 같이 쓴다
// (사용자 2026-12: "여기에 편지 보내기도 있어야 하는데 학생 클릭하면", "우체통도 같이 넣어주면").
//
// 읽기: 학생을 고르면 우체통 표지 1건(마지막 편지·읽음 여부, 2분 캐시).
//       주고받은 편지는 '보기'를 눌렀을 때만 그 아이 것(최근 50통까지).
// 쓰기: 편지 1통 = 2건(편지 + 표지).
// 🔒 아이가 쓴 편지는 저절로 펼치지 않는다 — 큰 화면에 띄운 채 학생을 골라도 내용이 뜨지 않게.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { studentById } from "@/lib/roster";
import { isArchived } from "@/lib/archive";
import { useSettings } from "@/lib/query/settings";
import { useFeedback } from "@/components/ui/Feedback";
import { Textarea } from "@/components/ui/Field";
import {
  LETTER_MAX,
  LETTER_PAGE,
  useDeleteLetter,
  useLetters,
  useMailMeta,
  useMarkTeacherSeen,
  useTeacherSendLetter,
  waitingForTeacher,
  type Letter,
} from "@/lib/query/letters";

const md = (ts: number) => {
  const d = new Date(ts + 9 * 3600000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};

/** 학생마다 따로 쓰던 글 — 다른 아이를 고르면 그 아이 글로 바뀐다 (A에게 쓰던 글이 B에게 가지 않게) */
export function useLetterDrafts() {
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  return {
    textOf: (sid: number) => drafts[sid] ?? "",
    setText: (sid: number, t: string) => setDrafts((d) => ({ ...d, [sid]: t })),
    /** 첫 문장 채우기 — 이미 쓰던 글이 있으면 건드리지 않는다 */
    seed: (sid: number, t: string) => setDrafts((d) => (d[sid]?.trim() ? d : { ...d, [sid]: t })),
  };
}

/** 편지 칸으로 데려가 커서를 글 끝에 — 학생을 고른 직후(칸이 막 그려진 뒤)에 부른다 */
export function focusLetterBox(textId: string) {
  window.setTimeout(() => {
    const el = document.getElementById(textId) as HTMLTextAreaElement | null;
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, 80);
}

export default function StudentLetterBox({
  sid,
  text,
  onText,
  textId,
  className = "",
}: {
  sid: number;
  text: string;
  onText: (t: string) => void;
  /** 글 칸의 id — focusLetterBox가 찾는다 */
  textId?: string;
  className?: string;
}) {
  const { toast, confirm } = useFeedback();
  const name = studentById.get(sid)?.name ?? `${sid}번`;
  const { data: settings } = useSettings();
  const { data: meta } = useMailMeta(sid);
  const [open, setOpen] = useState(false);
  const { data: letters, error: threadError } = useLetters(sid, open);
  const send = useTeacherSendLetter();
  const markTeacherSeen = useMarkTeacherSeen();
  const del = useDeleteLetter();
  const [sending, setSending] = useState(false);

  // 아이 편지를 실제로 펼쳐 본 뒤에만 '읽음' — 편지함의 안 읽음 표시도 같이 내려간다
  const waiting = waitingForTeacher(meta);
  const needsMark = open && !!letters && waiting;
  useEffect(() => {
    if (needsMark) void markTeacherSeen(sid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsMark, sid]);

  const thread = useMemo(() => [...(letters ?? [])].sort((a, b) => b.createdAt - a.createdAt), [letters]);

  // 아이가 답장할 수 없는 때를 미리 알린다 (답장을 기다리다 엇갈리지 않게)
  const noReply = isArchived(settings)
    ? "기록관이라 아이는 읽을 수만 있고 답장은 쓸 수 없어요."
    : settings?.lettersOpen === false
      ? "우체통이 닫혀 있어 아이는 읽을 수만 있어요 (설정 › 운영 규칙에서 열 수 있어요)."
      : null;

  async function doSend() {
    if (sending || !text.trim()) return;
    setSending(true);
    try {
      await send([sid], text);
      toast(`💌 ${name}에게 편지를 보냈어요.`, "success");
      onText("");
    } catch (e) {
      toast(e instanceof Error ? e.message : "보내지 못했어요.", "error");
    } finally {
      setSending(false);
    }
  }

  async function doDelete(l: Letter) {
    const ok = await confirm({
      title: "이 편지를 지울까요?",
      body: `${name}의 우체통에서도 사라져요. 되돌릴 수 없어요.`,
      confirmLabel: "지우기",
      danger: true,
    });
    if (!ok) return;
    try {
      await del(sid, l.id);
      toast("편지를 지웠어요.");
    } catch (e) {
      toast(e instanceof Error ? e.message : "지우지 못했어요.", "error");
    }
  }

  return (
    <div className={className}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-[13px] font-bold text-ink-800">
          💌 {name}에게 편지 <span className="font-normal text-ink-500">— 아이가 우체통에서 읽어요</span>
        </p>
        {waiting ? (
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[12px] font-bold text-amber-700 ring-1 ring-amber-200">
            📬 이 아이가 보낸 편지를 아직 안 읽었어요
          </span>
        ) : meta && meta.lastAt > 0 ? (
          <span className="text-[12px] text-ink-500">
            마지막으로 보낸 편지 <b className="tnum">{md(meta.lastAt)}</b> ·{" "}
            {meta.seenAt >= meta.lastAt ? "아이가 읽었어요" : "아이가 아직 안 읽었어요"}
          </span>
        ) : null}
      </div>

      <div className="mt-2">
        <Textarea
          id={textId}
          value={text}
          onChange={(e) => onText(e.target.value.slice(0, LETTER_MAX))}
          rows={3}
          maxRows={10}
          placeholder={`${name}에게 하고 싶은 말을 적어 주세요. (예: 요즘 표정이 어두워 보여서 마음이 쓰여. 이야기하고 싶으면 언제든 말해 줘.)`}
        />
      </div>
      {noReply && <p className="mt-1.5 text-[12px] text-ink-500">📪 {noReply}</p>}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          onClick={() => void doSend()}
          disabled={sending || !text.trim()}
          className="press min-h-10 rounded-btn bg-brand px-4 text-sm font-bold text-white disabled:opacity-40"
        >
          {sending ? "보내는 중…" : `💌 ${name}에게 보내기`}
        </button>
        <button
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="press min-h-10 rounded-btn bg-white px-4 text-sm font-bold text-ink-600 ring-1 ring-ink-200"
        >
          {open ? "주고받은 편지 접기" : "주고받은 편지 보기"}
        </button>
        <span className="tnum ml-auto text-[12px] text-ink-500">
          {text.length}/{LETTER_MAX}
        </span>
      </div>

      {open && (
        <div className="mt-3 border-t border-ink-200 pt-3">
          {threadError ? (
            <p className="text-[13px] font-bold text-danger">편지를 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.</p>
          ) : !letters ? (
            <p className="text-[13px] text-ink-500">불러오는 중…</p>
          ) : thread.length === 0 ? (
            <p className="text-[13px] text-ink-500">아직 주고받은 편지가 없어요. 첫 편지를 보내 보세요.</p>
          ) : (
            <>
              <ul className="max-h-80 space-y-2 overflow-y-auto pr-1">
                {thread.map((l) => {
                  const fromTeacher = l.from === "teacher";
                  return (
                    <li key={l.id} className={`flex ${fromTeacher ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[88%] rounded-btn border px-3 py-2 ${
                          fromTeacher ? "border-ink-200 bg-ink-50" : "border-pink-200 bg-pink-50"
                        }`}
                      >
                        <p className="flex flex-wrap items-center gap-2 text-[12px] text-ink-500">
                          <b className="text-ink-700">{fromTeacher ? "선생님" : name}</b>
                          <span className="tnum">{md(l.createdAt)}</span>
                          {fromTeacher && (
                            <button
                              onClick={() => void doDelete(l)}
                              className="press -my-1 ml-auto min-h-8 rounded-btn px-2 font-bold text-danger"
                            >
                              지우기
                            </button>
                          )}
                        </p>
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-800">{l.text}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-[12px] text-ink-500">
                {letters.length >= LETTER_PAGE ? `최근 ${LETTER_PAGE}통만 보여요 · ` : ""}
                태그·읽음 표시는{" "}
                <Link href="/inbox?v=letters" className="font-bold text-ink-700 underline">
                  할 일 › 편지함
                </Link>
                에서 해요.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
