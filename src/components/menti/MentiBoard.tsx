"use client";
// 💬 실시간 질문 결과 그리기 — 워드클라우드·막대를 canvas 하나에 (화면과 PNG 저장이 같은 그림).
// 라이브러리 없이: 낱말을 많이 나온 순서로 가운데부터 타원 나선을 따라 겹치지 않는 자리에 놓는다.
// 같은 답이면 늘 같은 배치(결정적) — 3초마다 다시 읽어도 구름이 춤추지 않는다. 큰 낱말이 안 들어가면 전체를 줄여 다시.
import { useCallback, useEffect, useRef } from "react";
import { choiceStats, rankStats, wordStats, type MentiAnswers, type MentiQ, type WordStat } from "@/lib/query/menti";

// canvas엔 CSS 클래스를 못 쓰므로 색을 값으로 — 테마(웜 미니멀)에 맞춘 차분한 색 (globals.css 팔레트에서 고름)
const CLOUD_COLORS = ["#26211b", "#3f7a4f", "#a8560f", "#2f6f86", "#b8432f", "#6b5aa6", "#7d6a2e", "#9a4f73"];
const cssVar = (name: string, fb: string) => {
  if (typeof document === "undefined") return fb;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fb;
};
const fontFamily = () =>
  (typeof document !== "undefined" && getComputedStyle(document.body).fontFamily) || "sans-serif";
const hash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
};

export interface WordHit {
  stat: WordStat;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface DrawOpts {
  q: MentiQ;
  answers: MentiAnswers;
  hidden: string[];
  hideResults?: boolean;
  emptyHint?: string;
}

/** (0,0)-(W,H) 안에 결과를 그린다. 워드클라우드면 낱말 자리(누르기 판정용)를 돌려준다 */
export function drawResults(ctx: CanvasRenderingContext2D, W: number, H: number, o: DrawOpts): WordHit[] {
  const ink = cssVar("--color-ink-900", "#26211b");
  const sub = cssVar("--color-ink-500", "#7d7366");
  const line = cssVar("--color-ink-200", "#e7e0d4");
  const font = fontFamily();
  const people = Object.keys(o.answers).length;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";

  const center = (big: string, small?: string) => {
    ctx.fillStyle = sub;
    ctx.font = `700 ${Math.round(Math.min(W, H) * 0.07)}px ${font}`;
    ctx.fillText(big, W / 2, H / 2 - (small ? H * 0.04 : 0));
    if (small) {
      ctx.font = `500 ${Math.round(Math.min(W, H) * 0.038)}px ${font}`;
      ctx.fillText(small, W / 2, H / 2 + H * 0.06);
    }
  };
  if (o.hideResults) {
    center("결과는 잠시 뒤에 공개해요", `지금까지 ${people}명이 답했어요`);
    return [];
  }
  if (!people) {
    center("아직 답이 없어요", o.emptyHint);
    return [];
  }

  if (o.q.type === "words") {
    const words = wordStats(o.answers, o.hidden).slice(0, 90);
    if (!words.length) {
      center("보이는 낱말이 없어요", "가린 낱말만 있어요");
      return [];
    }
    return layoutCloud(ctx, words, W, H, font, ink);
  }

  // 막대 (객관식·순위)
  const bars = o.q.type === "choice" ? choiceStats(o.q, o.answers) : rankStats(o.q, o.answers);
  const n = Math.max(1, bars.length);
  const padX = W * 0.04;
  const rowH = Math.min(H * 0.16, (H - H * 0.06) / n);
  const top = (H - rowH * n) / 2;
  const labelW = W * 0.3;
  const valueW = W * 0.16;
  const barX = padX + labelW + W * 0.015;
  const barMax = W - barX - valueW - padX;
  const fs = Math.max(13, Math.min(rowH * 0.38, W * 0.03));
  const best = Math.max(...bars.map((b) => b.value));
  bars.forEach((b, i) => {
    const cy = top + rowH * i + rowH / 2;
    ctx.textAlign = "right";
    ctx.fillStyle = ink;
    ctx.font = `700 ${fs}px ${font}`;
    const label = (o.q.type === "rank" ? `${i + 1}. ` : "") + b.label;
    ctx.fillText(fit(ctx, label, labelW), padX + labelW, cy);
    // 트랙 + 막대
    const bh = rowH * 0.56;
    ctx.fillStyle = line;
    roundRect(ctx, barX, cy - bh / 2, barMax, bh, bh * 0.25);
    ctx.fill();
    if (b.share > 0) {
      ctx.fillStyle = b.value === best ? ink : CLOUD_COLORS[(i % (CLOUD_COLORS.length - 1)) + 1];
      roundRect(ctx, barX, cy - bh / 2, Math.max(bh * 0.5, barMax * b.share), bh, bh * 0.25);
      ctx.fill();
    }
    ctx.textAlign = "left";
    ctx.fillStyle = ink;
    ctx.font = `800 ${fs}px ${font}`;
    const vx = barX + barMax + W * 0.012;
    ctx.fillText(o.q.type === "rank" ? `${b.value}점` : `${b.value}`, vx, cy - (b.sub ? fs * 0.45 : 0));
    if (b.sub) {
      ctx.fillStyle = sub;
      ctx.font = `600 ${fs * 0.62}px ${font}`;
      ctx.fillText(o.q.type === "rank" ? b.sub : b.sub.split(" · ")[1] ?? "", vx, cy + fs * 0.55);
    }
  });
  return [];
}

function fit(ctx: CanvasRenderingContext2D, s: string, w: number) {
  if (ctx.measureText(s).width <= w) return s;
  let t = s;
  while (t.length > 1 && ctx.measureText(t + "…").width > w) t = t.slice(0, -1);
  return t + "…";
}
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function layoutCloud(
  ctx: CanvasRenderingContext2D,
  words: WordStat[],
  W: number,
  H: number,
  font: string,
  ink: string
): WordHit[] {
  const maxN = words[0].n;
  const minN = words[words.length - 1].n;
  const base = Math.min(W, H);
  const ex = W >= H ? W / H : 1; // 타원 나선 — 넓은 화면이면 옆으로 퍼진다
  const ey = H > W ? H / W : 1;
  const pad = Math.max(3, base * 0.008);
  let scale = 1;
  for (let attempt = 0; attempt < 9; attempt++, scale *= 0.85) {
    const placed: WordHit[] = [];
    let failed = false;
    for (let wi = 0; wi < words.length; wi++) {
      const w = words[wi];
      const t = maxN === minN ? (words.length === 1 ? 1 : 0.5) : (w.n - minN) / (maxN - minN);
      const size = Math.max(13, (base * 0.055 + base * 0.15 * Math.sqrt(t)) * scale);
      ctx.font = `800 ${size}px ${font}`;
      const tw = ctx.measureText(w.text).width;
      const th = size * 1.1;
      let spot: WordHit | null = null;
      const step = Math.max(1.5, base * 0.0035);
      for (let i = 0; i < 4000; i++) {
        const a = i * 0.32;
        const r = step * a;
        const cx = W / 2 + r * Math.cos(a) * ex;
        const cy = H / 2 + r * Math.sin(a) * ey;
        if (Math.abs(cx - W / 2) > W / 2 && Math.abs(cy - H / 2) > H / 2) break; // 화면을 벗어남
        const x = cx - tw / 2;
        const y = cy - th / 2;
        if (x < pad || y < pad || x + tw > W - pad || y + th > H - pad) continue;
        if (placed.some((p) => x < p.x + p.w + pad && x + tw + pad > p.x && y < p.y + p.h + pad && y + th + pad > p.y))
          continue;
        spot = { stat: w, x, y, w: tw, h: th };
        break;
      }
      if (!spot) {
        if (wi < 12) {
          failed = true; // 큰 낱말이 안 들어감 → 전체를 줄여 다시
          break;
        }
        continue; // 작은 낱말 하나쯤은 빠져도
      }
      placed.push(spot);
    }
    if (failed && attempt < 8) continue;
    placed.forEach((p, i) => {
      const size = p.h / 1.1;
      ctx.font = `800 ${size}px ${font}`;
      ctx.fillStyle = i === 0 ? ink : CLOUD_COLORS[hash(p.stat.key) % CLOUD_COLORS.length];
      ctx.textAlign = "center";
      ctx.fillText(p.stat.text, p.x + p.w / 2, p.y + p.h / 2);
    });
    return placed;
  }
  return [];
}

/** 화면용 — 상자 크기에 맞춰 그리고, 낱말을 누르면 알려 준다 */
export default function MentiBoard({
  q,
  answers,
  hidden,
  hideResults,
  emptyHint,
  onWordClick,
  className = "",
}: DrawOpts & { onWordClick?: (s: WordStat, at: { x: number; y: number }) => void; className?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const hits = useRef<WordHit[]>([]);
  const draw = useCallback(() => {
    const el = wrap.current;
    const c = cv.current;
    if (!el || !c) return;
    const W = el.clientWidth;
    const H = el.clientHeight;
    if (!W || !H) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    c.style.width = `${W}px`;
    c.style.height = `${H}px`;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    hits.current = drawResults(ctx, W, H, { q, answers, hidden, hideResults, emptyHint });
  }, [q, answers, hidden, hideResults, emptyHint]);
  useEffect(() => {
    draw();
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(el);
    return () => ro.disconnect();
  }, [draw]);
  return (
    <div ref={wrap} className={className || "relative h-full w-full"}>
      <canvas
        ref={cv}
        className={`absolute inset-0 ${onWordClick && q.type === "words" ? "cursor-pointer" : ""}`}
        onClick={(e) => {
          if (!onWordClick) return;
          const r = e.currentTarget.getBoundingClientRect();
          const x = e.clientX - r.left;
          const y = e.clientY - r.top;
          const h = hits.current.find((p) => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h);
          if (h) onWordClick(h.stat, { x, y });
        }}
        role="img"
        aria-label="실시간 질문 결과"
      />
    </div>
  );
}

/** 결과를 PNG로 저장 — 질문 글 + 결과 (1600×900) */
export function downloadResultPng(o: DrawOpts, fileName: string) {
  const W = 1600;
  const H = 900;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = cssVar("--color-white", "#fffdf9");
  ctx.fillRect(0, 0, W, H);
  const font = fontFamily();
  ctx.fillStyle = cssVar("--color-ink-900", "#26211b");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 46px ${font}`;
  ctx.fillText(fit(ctx, o.q.text, W - 120), W / 2, 70);
  ctx.fillStyle = cssVar("--color-ink-500", "#7d7366");
  ctx.font = `600 22px ${font}`;
  ctx.fillText(`${Object.keys(o.answers).length}명 응답`, W / 2, 118);
  ctx.save();
  ctx.translate(40, 150);
  drawResults(ctx, W - 80, H - 180, { ...o, hideResults: false });
  ctx.restore();
  const a = document.createElement("a");
  a.href = c.toDataURL("image/png");
  a.download = fileName;
  a.click();
}
