// 🧭 주소(?쿼리·#칸 포함)로 이동 — 찾기 칸·'지금 확인할 것' 칩처럼 코드에서 화면을 옮길 때 쓴다.
//   같은 화면 안(경로가 같음): history.pushState — 서버에 다녀오지 않고 즉시, useSearchParams가 따라온다.
//   다른 화면: router.push 뒤, 도착한 주소의 쿼리·#칸 이 바란 것과 다르면 고쳐 쓴다.
// 왜 확인하나 (2026-12 에뮬레이터에서 재현, Next 16.2): 쿼리가 붙은 주소를 '새로고침'으로 연 뒤 같은 경로의
//   다른 쿼리로 router.push 하면, 처음 연 주소의 쿼리로 되돌아가거나 아예 움직이지 않았다
//   (/teacher?t=settings&s=seats 에서 → /teacher?t=students&v=award 가 안 됨). <Link>는 미리 받아 둬서 괜찮다.
import { revealPanel } from "@/lib/revealPanel";

export function goHref(router: { push: (href: string) => void }, href: string): void {
  const u = new URL(href, window.location.origin);
  const want = u.pathname + u.search + u.hash;
  if (u.pathname === window.location.pathname) {
    window.history.pushState(null, "", want);
  } else {
    router.push(want);
    let n = 0;
    const fix = () => {
      if (window.location.pathname === u.pathname) {
        if (window.location.search !== u.search || window.location.hash !== u.hash)
          window.history.replaceState(null, "", want);
        return;
      }
      if (n++ < 300) requestAnimationFrame(fix); // 화면 코드를 받아 오는 동안 (길어도 5초쯤)
    };
    requestAnimationFrame(fix);
  }
  if (u.hash) revealPanel(u.hash.slice(1)); // 그 칸이 그려질 때까지 기다렸다가 스크롤·강조
}
