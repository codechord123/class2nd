// 🔎 찾기 목록 — 선생님 '찾기' 칸(shell/QuickFind)이 뒤지는 화면·칸 이름표.
// 2026-12 사용자: "경로를 찾아가는 경우가 많아, 직관적으로 연결이 안 되어 있어서".
//   실사례: "거북이 독서 글자수 조절 어디서 했지?", "모둠 점수 주던 칸이 없어졌는데", "꿈끼 못 찾겠네".
// 이 파일에 적힌 이름만 찾는다 — Firebase 읽기 0건. 새 패널을 만들면 여기에 한 줄 더한다.
//   nav  : 메뉴(TabNav NAV)의 어느 줄에 속하는지 — 경로 표시('선생님 › 설정')는 교사가 바꾼 메뉴 이름을 따른다
//   sub  : 그 화면 안의 세그먼트·분류 이름
//   href : 가는 곳. #칸 이 붙으면 그 칸까지 스크롤하고 잠깐 테두리를 빛낸다 (revealPanel)
//   keys : 다른 이름·떠올릴 만한 낱말 (띄어쓰기로 구분)

export type TTab = "today" | "students" | "log" | "settings";

/** 선생님 화면 주소 — 탭(t) · 세그먼트(v) · 분류(s) */
export function teacherUrl(t: TTab, v?: string, s?: string): string {
  const q = new URLSearchParams();
  if (t !== "today") q.set("t", t);
  if (v) q.set("v", v);
  if (s) q.set("s", s);
  const qs = q.toString();
  return qs ? `/teacher?${qs}` : "/teacher";
}

export interface FindEntry {
  label: string;
  nav: string;
  sub?: string[];
  href: string;
  keys?: string;
}

const T = "/teacher";
const ST = "/teacher?t=students";
const LOG = "/teacher?t=log";
const SET = "/teacher?t=settings";
const adj = (s: string, hash = "") => `${teacherUrl("students", "adjust", s)}${hash}`;
const set = (s: string, hash = "") => `${teacherUrl("settings", undefined, s)}${hash}`;

export const FIND_ENTRIES: FindEntry[] = [
  // ── 선생님 › 할 일 ──
  { label: "처리할 일", nav: "/inbox", href: "/inbox", keys: "알림 알림함 신청 대기 승인 건의 상점 종" },
  { label: "편지함", nav: "/inbox", sub: ["편지함"], href: "/inbox?v=letters", keys: "편지 쓰기 보내기 받은 편지 태그 우체통 읽음" },
  { label: "학기말 마무리", nav: "/inbox", sub: ["학기말"], href: "/inbox?v=wrapup", keys: "방학식 학기말 체크리스트 마무리 종업식 마지막 정산 내년 준비 할 일 목록" },

  // ── 선생님 › 오늘 운영 ──
  { label: "출결", nav: T, href: `${T}#today-attend`, keys: "결석 출석 조퇴 안 온 학생" },
  { label: "오늘의 모둠 순위 · 모둠 점수 주기", nav: T, href: `${T}#today-rank`, keys: "순위 저장 1위 오늘의 모둠 잘한 모둠" },
  { label: "일일 평가 집계", nav: T, href: `${T}#today-aggregate`, keys: "집계 실행 점수 계산 재집계 다시 집계 날짜" },
  { label: "오늘 제출 현황", nav: T, href: `${T}#today-submit`, keys: "제출 평가 누가 안 냈나 투표 칭찬 확인" },
  { label: "칭찬 점검", nav: T, href: `${T}#today-compliment`, keys: "칭찬 지우기 복붙 무관한 칭찬 삭제" },

  // ── 선생님 › 학생·점수 ──
  { label: "현황판", nav: ST, sub: ["현황판"], href: ST, keys: "학생 표 한눈에 누적 점수 실버 잔액 상세" },
  { label: "리포트", nav: ST, sub: ["리포트"], href: teacherUrl("students", "report"), keys: "데일리 일일 점수 날짜별 기간 항목 표" },
  { label: "이의제기", nav: ST, sub: ["점수 보정"], href: adj("appeal", "#panel-appeal"), keys: "점수 이의 조정 반려 틀렸어요" },
  { label: "숨은 기여", nav: ST, sub: ["점수 보정"], href: adj("appeal", "#panel-hidden"), keys: "숨은 기여 추천 몰래 도운 친구" },
  { label: "교사 보너스 점수", nav: ST, sub: ["점수 보정", "보너스 점수"], href: adj("bonus"), keys: "보너스 점수 주기 더하기 가산 개인 점수" },
  { label: "이벤트 점수 배수", nav: ST, sub: ["점수 보정", "이벤트 점수"], href: adj("event"), keys: "이벤트 점수 수정 고치기 배수 두 배 2배 기간 독서 이벤트 거북이 독서 점수 칭찬 미션 MVP 페어플레이" },
  { label: "실버 지급·차감", nav: ST, sub: ["점수 보정", "실버·골드"], href: adj("money"), keys: "실버 토큰 주기 빼기 전원 지급 여러 명 차감 보정" },
  { label: "학급 골드", nav: ST, sub: ["점수 보정", "실버·골드"], href: adj("money", "#adj-gold"), keys: "골드 토큰 보정 보너스 학급 공용" },
  { label: "세션(2주) 보상 정산", nav: ST, sub: ["점수 보정", "정산·이관"], href: adj("settle"), keys: "정산 2주 기 보상 저축 이자 모둠 대항" },
  { label: "1학기 실버 합치기", nav: ST, sub: ["점수 보정", "정산·이관"], href: adj("settle", "#adj-s1"), keys: "이월 실버 이관 1학기 지갑" },
  { label: "점수 진단", nav: ST, sub: ["점검·재계산"], href: teacherUrl("students", "check"), keys: "점수 안 맞아요 누적 합계 정합 점검" },
  { label: "기간 일괄 재집계", nav: ST, sub: ["점검·재계산"], href: `${teacherUrl("students", "check")}#check-bulk`, keys: "재계산 전체 다시 계산 여러 날" },
  { label: "모범어린이", nav: ST, sub: ["모범어린이"], href: teacherUrl("students", "award"), keys: "모범 어린이 선정 추천 득표 정성 평가 덕목 성적 순위표" },

  // ── 선생님 › 일지·감정 ──
  { label: "담임 일지", nav: LOG, sub: ["일지"], href: LOG, keys: "일지 쓰기 상담 기록 관찰 모아보기 태그 학생별" },
  { label: "선생님 메모장", nav: LOG, sub: ["일지"], href: `${LOG}#log-memo`, keys: "메모 적어 두기" },
  { label: "감정", nav: LOG, sub: ["감정"], href: teacherUrl("log", "mood"), keys: "감정 체크 기분 추이 통계 관찰 지도" },
  { label: "학생별 돌아보기 · 편지 보내기", nav: LOG, sub: ["감정"], href: `${teacherUrl("log", "mood")}#mood-student`, keys: "학생 감정 흐름 관찰 기록 편지 쓰기 보내기 상담 인쇄" },

  // ── 선생님 › 교실 도구 ──
  { label: "칠판", nav: "/tools", href: "/tools/board", keys: "전자칠판 판서 글씨 펜 자주 쓰는 칠판" },
  { label: "타이머", nav: "/tools", href: "/tools/timer", keys: "시간 재기 스톱워치 초시계 틱톡" },
  { label: "뽑기", nav: "/tools", href: "/tools/pick", keys: "발표 순서 랜덤 추첨 여러 명" },
  { label: "체크리스트", nav: "/tools", href: "/tools/check", keys: "숙제 제출 확인 낸 사람" },
  { label: "소음", nav: "/tools", href: "/tools/noise", keys: "소음 측정 시끄러워요 경고음 조용한 시간" },
  { label: "실시간 질문 만들기", nav: "/tools", href: "/tools/menti", keys: "워드클라우드 객관식 순위형 발표 질문 묶음 멘티미터" },

  // ── 선생님 › 설정 ──
  { label: "순위별 점수 (1위 몇 점)", nav: SET, sub: ["운영 규칙"], href: set("rules", "#set-rank"), keys: "모둠 순위 점수 설정 5 4 3 2 1" },
  { label: "학급 회장", nav: SET, sub: ["운영 규칙"], href: set("rules", "#set-president"), keys: "회장 지정 골드 신청 권한" },
  { label: "학생 사용 잠금", nav: SET, sub: ["운영 규칙"], href: set("rules", "#set-lock"), keys: "상점 잠금 자리 신청 막기 방학 닫기 열기" },
  { label: "기록관 (보관 모드)", nav: SET, sub: ["운영 규칙"], href: set("rules", "#set-archive"), keys: "기록관 보관 모드 학기 끝 방학 쓰기 닫기 보기만 졸업" },
  { label: "비밀 우체통 열기·닫기", nav: SET, sub: ["운영 규칙"], href: set("rules", "#set-letters"), keys: "우체통 편지 막기 학생끼리" },
  { label: "화면 테마", nav: SET, sub: ["운영 규칙"], href: set("rules", "#set-theme"), keys: "테마 색 바닷마을 분위기" },
  { label: "상점 신청 가능 시간", nav: SET, sub: ["운영 규칙"], href: set("rules", "#set-window"), keys: "토큰 신청 시간 시작 마감 몇 시" },
  { label: "공휴일·재량휴업일", nav: SET, sub: ["운영 규칙"], href: set("rules", "#set-holidays"), keys: "공휴일 휴업일 쉬는 날 평가 잠금" },
  { label: "부서장 평가 미션", nav: SET, sub: ["평가 기준"], href: set("eval"), keys: "평가 기준 O X 미션 부서장" },
  { label: "학급 목표 배너", nav: SET, sub: ["배너·문구·메뉴"], href: set("notice"), keys: "배너 목표 공지 맨 위 문장" },
  { label: "바로가기 링크", nav: SET, sub: ["배너·문구·메뉴"], href: set("notice", "#set-links"), keys: "링크 주소 사이트 바로가기" },
  { label: "문구 편집", nav: SET, sub: ["배너·문구·메뉴"], href: set("notice", "#set-uitext"), keys: "화면 글자 바꾸기 안내 문구" },
  { label: "메뉴 이름·순서", nav: SET, sub: ["배너·문구·메뉴"], href: set("notice", "#set-tabs"), keys: "메뉴 탭 이름 바꾸기 순서" },
  { label: "비밀번호 초기화", nav: SET, sub: ["학생 계정"], href: set("accounts", "#panel-password"), keys: "비번 암호 로그인 안 돼요 잊어버렸어요" },
  { label: "전학생·전출 관리", nav: SET, sub: ["학생 계정"], href: set("accounts", "#set-transfer"), keys: "전입 전출 전학 명단" },
  { label: "학급 현황 CSV 내보내기", nav: SET, sub: ["인쇄·내보내기"], href: set("export", "#set-csv"), keys: "엑셀 점수 내려받기 표 파일" },
  { label: "헌법·법률 인쇄", nav: SET, sub: ["인쇄·내보내기"], href: set("export", "#set-print"), keys: "법전 인쇄 학습지" },
  { label: "전체 백업", nav: SET, sub: ["백업·점검"], href: set("backup"), keys: "백업 내려받기 복원 자동 백업 JSON" },
  { label: "코인 대사", nav: SET, sub: ["백업·점검"], href: set("backup", "#set-audit"), keys: "실버 장부 원장 검증 점검" },
  { label: "샘플 데이터", nav: SET, sub: ["샘플 데이터"], href: set("etc"), keys: "연습용 데이터 테스트" },

  // ── 독서 ──
  { label: "감상문 목록", nav: "/reading", sub: ["감상문"], href: "/reading", keys: "감상문 읽기 댓글 친구들 글 게시판" },
  { label: "학급문고", nav: "/reading", sub: ["학급문고"], href: "/reading?v=library", keys: "대출 반납 연체 사서 예약 책 목록 빌린 책 연체 감점" },
  { label: "감상문 최소 글자 수", nav: "/reading", sub: ["관리", "독서 규칙"], href: "/reading?v=manage&s=rules#read-charlimit", keys: "글자수 조절 700자 몇 자 임시저장 거북이 독서" },
  { label: "주간 의무 권수", nav: "/reading", sub: ["관리", "독서 규칙"], href: "/reading?v=manage&s=rules#read-quota", keys: "의무 권수 한 주 몇 권" },
  { label: "독서 권수 보정", nav: "/reading", sub: ["관리", "권수 보정·중복"], href: "/reading?v=manage&s=adjust", keys: "권수 고치기 1학기 보정 독서 점수" },
  { label: "중복 감상문 점검", nav: "/reading", sub: ["관리", "권수 보정·중복"], href: "/reading?v=manage&s=adjust#read-dup", keys: "같은 책 두 번 중복 베낀 글" },
  { label: "감상문 모음집", nav: "/reading", sub: ["관리", "감상문집"], href: "/reading?v=manage&s=print", keys: "감상문집 출판 문집 책 만들기 인쇄" },
  { label: "거북이 응원 이벤트", nav: "/reading", sub: ["관리", "거북이 응원 이벤트"], href: "/reading?v=manage&s=event", keys: "거북이 클릭 응원 깜짝 이벤트 목표 횟수" },

  // ── 생활 › 자리 ──
  { label: "자리표", nav: "/seats", href: "/seats", keys: "자리 배치 모둠 일정 기" },
  { label: "자리 변경 승인", nav: "/seats", sub: ["관리"], href: "/seats#seat-approve", keys: "자리 신청 승인 반려 대기" },
  { label: "자리 직접 바꾸기", nav: "/seats", sub: ["관리"], href: "/seats#seat-swap", keys: "자리 교환 맞바꾸기 떼어놓기 하루만 이번 기 다음 기 되돌리기" },
  { label: "자리 신청 비용", nav: "/seats", sub: ["관리"], href: "/seats#seat-cost", keys: "자리 실버 비용 하루 자리 2주" },

  // ── 그 밖의 화면 ──
  { label: "상점 신청 승인", nav: "/shop", href: "/shop", keys: "상점 관리 신청 승인 반려 메뉴 편집 가격" },
  { label: "모둠", nav: "/team", href: "/team", keys: "모둠 점수 기록 순위 받은 칭찬" },
  { label: "헌법·법률", nav: "/rules", href: "/rules", keys: "법전 규칙 조항" },
  { label: "투표·건의", nav: "/vote", href: "/vote", keys: "투표 건의 게시판 법률 제안 숨은 기여 추천" },
  { label: "마음 나누기", nav: "/us", href: "/us", keys: "감정 날씨 담벼락 공감 나와 우리" },
  { label: "우체통 — 학생에게 편지", nav: "/us", href: "/us#us-letters", keys: "우체통 편지 쓰기 보내기 답장 주고받은 편지" },
  { label: "학생별 오늘 감정", nav: "/us", href: "/us#us-mood", keys: "감정 기분 오늘 이름 살펴볼 친구" },
  { label: "실시간 질문 (학생 화면)", nav: "/live", href: "/live", keys: "학생 답하기 질문 받기" },
  { label: "안내", nav: "/guide", href: "/guide", keys: "사용법 점수 규칙 설명" },
];

// ── 찾기 ──
const norm = (s: string) => s.toLowerCase().replace(/[\s·›\-_/()'"~,.:]/g, "");
const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
/** 한글 음절 → 첫소리 ('글자 수' → 'ㄱㅈㅅ') — 'ㄱㅈㅅ'만 쳐도 찾게 */
const cho = (s: string) =>
  [...s]
    .map((ch) => {
      const c = ch.charCodeAt(0) - 0xac00;
      return c >= 0 && c <= 11171 ? CHO[Math.floor(c / 588)] : ch;
    })
    .join("");

function tokenScore(tok: string, e: FindEntry, pathText: string): number {
  const label = norm(e.label);
  if (label.startsWith(tok)) return 100;
  if (label.includes(tok)) return 80;
  const keys = (e.keys ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  if (keys.some((k) => k.startsWith(tok))) return 60;
  if (norm(e.keys ?? "").includes(tok)) return 50;
  if (/^[ㄱ-ㅎ]+$/.test(tok) && cho(label).includes(tok)) return 45;
  if (norm(pathText).includes(tok)) return 30;
  return 0;
}

/** 낱말을 여러 개 치면 모두 걸리는 것만 — 점수 높은 순 (같으면 목록 순서) */
export function findEntries<E extends FindEntry>(query: string, entries: E[], pathOf: (e: E) => string): E[] {
  const toks = query.trim().split(/\s+/).map(norm).filter(Boolean);
  if (!toks.length) return [];
  const whole = norm(query);
  const scored: { e: E; score: number; i: number }[] = [];
  entries.forEach((e, i) => {
    const path = pathOf(e);
    let total = 0;
    for (const t of toks) {
      const sc = tokenScore(t, e, path);
      if (!sc) return;
      total += sc;
    }
    // '글자 수'처럼 띄어 쳐도 이름에 통째로 들어 있으면 위로
    const bonus = toks.length > 1 && norm(e.label).includes(whole) ? 50 : 0;
    scored.push({ e, score: total / toks.length + bonus, i });
  });
  return scored.sort((a, b) => b.score - a.score || a.i - b.i).map((x) => x.e);
}
