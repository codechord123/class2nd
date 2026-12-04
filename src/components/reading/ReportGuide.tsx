"use client";
// 📖 감상문 쓰기 전 예시 튜토리얼 (사용자 2026-12: "거북이 독서 쓰기 전에 예시문 보여주는 튜토리얼이 있으면").
// 진짜 문제: 아이들이 '잘 쓴 감상문'을 본 적이 없어 칸마다 한두 줄로 끝내거나 700자를 못 채운다.
// → 모두가 아는 옛이야기 「흥부와 놀부」로 칸마다 '무엇을 쓰는지 + 예시'를 한 장씩 넘겨 본다.
//   · 처음 감상문을 쓰는 날 자동으로 한 번 (이 기기·학생별 기억), 언제든 '📖 예시 보기'로 다시
//   · 쓰는 중에도 칸 이름 옆 '예시'를 누르면 그 칸의 예시만 펼쳐 본다
//   · 예시는 복사할 수 없게(글자 선택 막음) — 따라 쓰기가 아니라 '이런 느낌'만 보게
import { useState } from "react";
import type { BodyKey } from "@/lib/query/reading";

export const GUIDE_BOOK = "흥부와 놀부 (옛이야기)";

/** 칸마다 '무엇을 쓰는지' 한 줄 */
export const GUIDE_TIPS: Record<BodyKey, string> = {
  reason: "책을 고른 까닭을 써요 — 표지, 제목, 친구 추천, 전에 들어 본 이야기…",
  bookIntro: "책을 처음 보는 친구에게 소개하듯: 어떤 갈래의 책이고 어떤 이야기인지",
  summary: "처음 → 중간 → 끝 순서로, 누가 무엇을 했는지 내 말로 정리해요",
  characters: "누가 나오는지, 어떤 성격인지, 내가 마음에 드는 인물과 그 까닭",
  scene: "가장 기억에 남는 장면 하나를 골라, 그때 내 마음이 어땠는지까지",
  impressive: "인상적인 부분을 쓰고 '왜' 인상적이었는지 까닭을 꼭 붙여요",
  quote: "책 속 문장을 그대로 옮겨 적고, 누가 언제 한 말인지 덧붙여요",
  thoughts: "읽고 나서 든 생각과 느낌 — 배운 점, 나라면 어떻게 했을지",
  critique: "좋았던 점과 아쉬운 점, 별점을 준다면 몇 개이고 왜 그런지",
  authorIntent: "작가(이야기를 전한 사람)가 하고 싶었던 말이 무엇일지 내 생각을",
  connect: "내 경험·우리 반·가족 이야기와 이어 보기 — '나도 이런 적이 있다'",
  recommend: "누구에게 권하고 싶은지, 그 사람에게 왜 어울리는지",
  freeText: "틀 없이 마음대로 — 주인공에게 편지, 일기, 뒷이야기 상상도 좋아요",
};

/** 칸마다 예시 (5학년 눈높이, 흥부와 놀부) */
export const GUIDE_EXAMPLES: Record<BodyKey, string> = {
  reason:
    "도서관에서 옛이야기 책을 고르다가 어릴 때 할머니께 들었던 흥부와 놀부가 눈에 띄었다. 다섯 살 때 들은 이야기를 5학년이 되어 다시 읽으면 어떤 느낌일지 궁금해서 골랐다. 제비가 박씨를 물고 날아가는 표지 그림도 마음에 들었다. 어릴 때는 박에서 보물이 쏟아지는 장면만 재미있었는데, 지금 읽으면 다른 장면이 눈에 들어올지 알고 싶었다.",
  bookIntro:
    "「흥부와 놀부」는 오래전부터 입에서 입으로 전해 내려온 우리 옛이야기다. 마음씨 착한 동생 흥부와 욕심 많은 형 놀부가 다친 제비 한 마리 때문에 정반대의 결과를 맞는 이야기로, 그림이 많고 짧아서 한 번에 읽을 수 있다.",
  summary:
    "부모님이 돌아가시자 형 놀부는 재산을 모두 차지하고 동생 흥부네 가족을 집에서 내쫓았다. 가난하게 살던 흥부는 어느 날 다리가 부러진 제비를 발견하고 정성껏 고쳐 주었다. 이듬해 봄, 그 제비가 박씨 하나를 물어다 주었고 흥부가 그 박을 타자 쌀과 보물이 쏟아져 나와 부자가 되었다. 이 소식을 들은 놀부는 일부러 제비 다리를 부러뜨렸다가 고쳐 주었고, 놀부의 박에서는 도깨비와 똥물이 나와 집안이 망하고 말았다. 결국 갈 곳이 없어진 놀부를 흥부가 따뜻하게 맞아 주었고, 두 형제는 다시 함께 살게 되었다.",
  characters:
    "흥부는 가난해도 남을 먼저 생각하는 착한 사람이고, 놀부는 욕심이 많아서 동생이 굶어도 모른 척하는 사람이다. 나는 끝까지 형을 미워하지 않은 흥부가 가장 마음에 든다. 나라면 형을 용서하기가 정말 어려웠을 것 같기 때문이다.",
  scene:
    "흥부가 부러진 제비 다리를 헝겊으로 감아 주는 장면이 가장 기억에 남는다. 자기 아이들도 배가 고파 울고 있는데, 작은 제비까지 돌보는 모습을 보고 마음이 따뜻해졌다. 나는 바쁠 때 길에 있는 작은 동물을 그냥 지나친 적이 많아서 조금 부끄러웠다. 떨고 있는 제비에게 흥부가 조심조심 손을 내미는 모습이 눈앞에 그려지는 것 같았다.",
  impressive:
    "놀부가 박을 하나씩 탈 때마다 나쁜 것이 나오는 부분이 인상적이었다. 처음에는 웃겼지만, 욕심을 부린 대가가 한 번에 끝나지 않고 계속 이어진다는 점이 조금 무섭게 느껴졌다. 나쁜 행동은 결국 자기에게 돌아온다는 것을 보여 주는 것 같았다.",
  quote:
    "“제비야, 아프지 말고 어서 나아라.” — 흥부가 제비 다리를 감아 주며 한 말이다. 짧은 말이지만 흥부의 착한 마음이 가장 잘 드러난 문장이라서 옮겨 적었다. 나도 다친 친구에게 이렇게 다정하게 말을 건넨 적이 있는지 떠올려 보게 되었다.",
  thoughts:
    "착한 일을 하면 언젠가 돌아온다는 말이 떠올랐다. 그런데 흥부는 보물을 바라고 제비를 도운 것이 아니라서 더 멋있었다. 놀부처럼 상을 바라고 착한 척을 하면 오히려 벌을 받는다는 것도 알게 되었다. 나도 누가 보지 않아도 친구를 돕는 사람이 되고 싶다. 작은 친절이라도 진심으로 하는 것이 가장 중요하다고 느꼈다.",
  critique:
    "별점은 다섯 개 중 네 개다. 이야기가 쉽고 재미있어서 동생과 같이 읽기 좋지만, 놀부가 벌을 받는 장면이 너무 심해서 하나를 뺐다. 놀부가 스스로 잘못을 깨닫고 뉘우치는 장면이 조금 더 있었으면 좋겠다.",
  authorIntent:
    "옛날 사람들은 욕심을 부리면 벌을 받고, 착하게 살면 복을 받는다는 것을 아이들에게 알려 주고 싶어서 이 이야기를 전한 것 같다. 또 형제끼리 서로 돕고 사이좋게 지내야 한다는 말도 하고 싶었던 것 같다. 가족이 어려울 때 등을 돌리지 않는 마음이 진짜 부자라는 뜻도 담겨 있는 것 같다.",
  connect:
    "지난주 모둠 활동에서 혼자 정리하느라 고생하던 친구를 보고도 못 본 척한 적이 있다. 흥부라면 먼저 다가가 도와줬을 것 같아서 그날 일이 다시 생각났다. 다음에는 내가 먼저 손을 내밀어야겠다. 집에서도 동생이 숙제를 어려워할 때 귀찮아하지 말고 차근차근 도와줘야겠다.",
  recommend:
    "동생이나 친구와 자주 다투는 사람에게 추천하고 싶다. 흥부가 형을 대하는 모습을 보면 서로 양보하고 사이좋게 지내는 것이 왜 중요한지 생각해 볼 수 있기 때문이다.",
  freeText:
    "흥부 아저씨께. 아저씨, 아이들이 배고프다고 우는데도 다친 제비를 고쳐 준 마음이 정말 멋져요. 형에게 쫓겨났을 때 속상하지 않으셨나요? 저라면 엄청 화가 났을 텐데, 나중에 형을 용서하고 함께 사는 모습을 보고 많이 배웠어요. 저도 친구에게 너그러운 사람이 될게요. 그리고 제비에게도 고맙다고 전해 주세요!",
};

/** 첫 화면 튜토리얼 — 지금 켜 둔 칸 순서대로 한 장씩 넘겨 본다 */
export default function ReportGuide({
  keys,
  labelOf,
  minChars,
  onClose,
}: {
  keys: BodyKey[];
  labelOf: (k: BodyKey) => string;
  minChars: number;
  onClose: () => void;
}) {
  const [i, setI] = useState(0);
  const total = keys.reduce((a, k) => a + GUIDE_EXAMPLES[k].length, 0);
  const last = i >= keys.length; // 마지막 장 = 전체 예시
  const k = keys[i];
  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/40 p-4" role="dialog" aria-label="감상문 예시">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-card border border-ink-200 bg-white shadow-pop">
        <header className="flex items-center justify-between border-b border-ink-100 px-5 py-3">
          <p className="text-[13px] font-bold text-ink-500">
            📖 이렇게 써 봐요 · 예시 책 「{GUIDE_BOOK}」
          </p>
          <button onClick={onClose} className="press rounded-full px-2 py-1 text-[13px] font-bold text-ink-500 hover:bg-ink-100">
            건너뛰기
          </button>
        </header>
        <div className="flex gap-1 px-5 pt-3" aria-hidden>
          {[...keys, "all"].map((_, j) => (
            <span key={j} className={`h-1.5 flex-1 rounded-full ${j <= i ? "bg-ink-900" : "bg-ink-100"}`} />
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {!last ? (
            <>
              <p className="text-[12px] font-bold text-ink-400">
                {i + 1} / {keys.length}
              </p>
              <h3 className="mt-1 text-xl font-extrabold text-ink-900">{labelOf(k)}</h3>
              <p className="mt-2 rounded-btn bg-brand-weak px-3 py-2 text-[14px] font-bold text-brand-strong">✏️ {GUIDE_TIPS[k]}</p>
              <p className="mt-3 text-[12px] font-bold text-ink-400">예시 ({GUIDE_EXAMPLES[k].length}자)</p>
              <p className="mt-1 select-none rounded-btn border border-ink-200 bg-ink-50 px-4 py-3 text-[15px] leading-7 text-ink-800">
                {GUIDE_EXAMPLES[k]}
              </p>
            </>
          ) : (
            <>
              <h3 className="text-xl font-extrabold text-ink-900">예시를 모두 합치면 {total}자예요</h3>
              <p className="mt-1 text-[14px] text-ink-600">
                감상문은 <b>{minChars}자</b> 이상이면 등록돼요.{" "}
                {total >= minChars
                  ? "칸마다 예시만큼 쓰면 자연스럽게 넘어요"
                  : `예시보다 ${minChars - total}자쯤 더 자세히 써야 해요 — 까닭과 내 경험을 덧붙여 보세요`}{" "}
                — 내 책, 내 생각으로 써 주세요!
              </p>
              <div className="mt-3 select-none space-y-3 rounded-btn border border-ink-200 bg-ink-50 px-4 py-3 text-[14px] leading-7 text-ink-800">
                {keys.map((kk) => (
                  <div key={kk}>
                    <p className="text-[12px] font-bold text-ink-500">{labelOf(kk)}</p>
                    <p>{GUIDE_EXAMPLES[kk]}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
        <footer className="flex items-center justify-between gap-2 border-t border-ink-100 px-5 py-3">
          <button
            onClick={() => setI((x) => Math.max(0, x - 1))}
            disabled={i === 0}
            className="press h-10 rounded-full px-4 text-[14px] font-bold text-ink-600 hover:bg-ink-100 disabled:opacity-30"
          >
            ← 이전
          </button>
          {last ? (
            <button onClick={onClose} className="press h-11 rounded-full bg-ink-900 px-6 text-[15px] font-bold text-white">
              이제 써 볼게요 ✍️
            </button>
          ) : (
            <button onClick={() => setI((x) => x + 1)} className="press h-11 rounded-full bg-ink-900 px-6 text-[15px] font-bold text-white">
              다음 →
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
