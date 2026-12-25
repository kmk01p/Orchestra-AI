import { Icon } from "@/components/Icon";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Landing as Home } from "@/components/landing/Landing";
import { Projects } from "@/components/projects/Projects";
import { demoSignedIn } from "./sim";
import { TopNav } from "@/components/TopNav";
import { LangRoot } from "@/components/Lang";
import { tx } from "@/lib/i18n";
import { AuthForm } from "@/components/auth/AuthForm";
import { OfficeApp } from "@/components/office/OfficeApp";
import { Wizard } from "@/components/wizard/Wizard";
import { installSim, seedTeam } from "./sim";

// 미리보기 창에서 저장소가 막혀 있으면 메모리로 대신한다
for (const k of ["localStorage", "sessionStorage"] as const) {
  try { window[k].getItem("x"); } catch {
    const m = new Map<string, string>();
    Object.defineProperty(window, k, { value: { getItem: (x: string) => m.get(x) ?? null, setItem: (x: string, v: string) => void m.set(x, String(v)), removeItem: (x: string) => void m.delete(x), clear: () => m.clear() } });
  }
}

type Page = "/" | "/signup" | "/login" | "/start" | "/office";
const PAGES: Page[] = ["/", "/signup", "/login", "/start", "/office"];
let setPath: (p: { page: Page; n: number }) => void = () => {};
let seq = 0;
function navigate(url: string) {
  const q = url.indexOf("?"), h = url.indexOf("#");
  const cut = Math.min(...[q, h, url.length].filter((i) => i >= 0));
  const path = url.slice(0, cut) || "/";
  (globalThis as { __orchQuery?: string }).__orchQuery = q >= 0 ? url.slice(q, h > q ? h : undefined) : "";
  const hash = h >= 0 ? url.slice(h) : "";
  try { history.replaceState(null, "", location.pathname + location.search + hash); } catch { /* 미리보기 창에서는 막힐 수 있음 */ }
  const page = (PAGES as string[]).includes(path) ? (path as Page) : "/";
  setPath({ page, n: ++seq });
  scrollTo(0, 0);
}
installSim(navigate);

// 아티팩트 화면에서는 일반 다운로드 링크가 막혀 있어서, 허용된 저장 기능으로 내려받는다
(globalThis as { __orchSave?: (f: string, d: string | Blob) => Promise<void> }).__orchSave = async (filename, data) => {
  // 아티팩트 저장 기능은 .hwpx를 받지 않는다 → 안내만 한다
  if (/\.hwpx$/i.test(filename)) throw new Error(tx("체험판에서는 한글 파일을 받을 수 없어요. 진짜 앱에서 해 보세요. (워드 파일은 한글에서도 열려요)"));
  let code = "";
  try {
    const c = (window as unknown as { claude?: { use: (n: string) => Promise<{ save: (x: { filename: string; data: string | Blob }) => Promise<unknown> } | null> } }).claude;
    const dl = c ? await c.use("downloads") : null;
    if (dl) { await dl.save({ filename, data }); return; }
  } catch (e) { code = String((e as { code?: string })?.code ?? ""); }
  if (code === "declined") return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(typeof data === "string" ? new Blob([data], { type: "text/markdown" }) : data); a.download = filename; a.click();
};
// 로고·버튼 같은 내부 링크는 진짜 이동 대신 화면만 바꾼다
document.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest?.("a[href^='/']");
  if (a) { e.preventDefault(); navigate(a.getAttribute("href")!); }
}, true);

type B = { id: string; name: string; role: string; activity: string; is_system: boolean };
const post = async (url: string, body: object) => {
  const r = await fetch(url, { method: "POST", body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
};

/** 체험판 전용: 버튼 하나로 대표 기능을 자동 시연 (모두 팀장을 통해서) */
function AutoDemo() {
  const [msg, setMsg] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  async function run(kind: "task" | "relay" | "meeting" | "hr") {
    try {
      const st = await (await fetch("/api/office/state")).json();
      const bots: B[] = st.bots;
      const lead = bots.find((b) => b.role === "lead");
      if (!lead) throw new Error(tx("팀장이 없어요."));
      const uni = st.tenant?.kind === "university";
      if (kind === "task" || kind === "relay") {
        const text = kind === "task"
          ? (uni ? tx("파이썬 1주차 강의안 만들고 수료증 발급해줘") : tx("회의실 중복 예약 버그 고치고 배포해줘"))
          : (uni ? tx("학생 설문 정리하고 다음 주 공지문 써줘") : tx("경쟁사 조사하고 홍보 문구 써줘"));
        await post(`/api/bots/${lead.id}/messages`, { text });
        location.hash = "";
        setMsg(kind === "task"
          ? tx("{0} 팀장에게 맡겼어요. 팀원이 만들고 → 다른 팀원이 검수하고 → 결재 요청이 채팅에 떠요.", [lead.name])
          : tx("{0} 팀장이 일을 두 단계로 나눠요. 앞 팀원이 끝내면 다음 팀원이 이어받아요.", [lead.name]));
      } else if (kind === "meeting") {
        const ok = bots.filter((b) => b.role === "member" && ["idle", "offline", "arriving"].includes(b.activity)).slice(0, 3);
        if (ok.length < 2) throw new Error(tx("쉬고 있는 팀원이 2명 이상 있어야 해요. 잠시 뒤 다시 눌러 주세요."));
        await post("/api/office/meeting", { botIds: ok.map((b) => b.id), topic: tx("다음 달 신제품 출시"), goal: tx("누가 무엇을 할지 정하기"), rounds: 1, criticId: ok[ok.length - 1].id });
        setMsg(tx("팀원 회의가 시작됐어요. 끝나면 팀장이 채팅으로 정리해서 알려 줘요."));
      } else {
        await post("/api/office/shift", { action: "end" });
        setMsg(tx("인사팀이 쉬는 팀원을 퇴근시켰어요. 오른쪽 위 팀 아이콘에서 오늘 사용량을 볼 수 있어요."));
      }
      setTimeout(() => setHidden(true), 14000);
    } catch (e) { setMsg((e as Error).message); }
  }
  return (
    <div className="autodemo">
      {msg ? <span>{msg}</span> : <>
        <div style={{ marginBottom: 6, fontWeight: 600 }}>{tx("자동으로 보기")}</div>
        <div className="row" style={{ gap: 6, justifyContent: "center", flexWrap: "wrap" }}>
          <button className="btn yellow small" onClick={() => run("task")}>{tx("일 맡기기")}</button>
          <button className="btn small" onClick={() => run("relay")}>{tx("이어서 하기")}</button>
          <button className="btn small" onClick={() => run("meeting")}>{tx("회의")}</button>
          <button className="btn small" onClick={() => run("hr")}>{tx("퇴근시키기")}</button>
          <button className="btn plain small" aria-label={tx("닫기")} onClick={() => setHidden(true)}><Icon name="close" size={16} /></button>
        </div>
      </>}
    </div>
  );
}

/** 랜딩·가입 화면에서: 가입 과정 없이 완성된 팀 바로 보기 */
function Shortcut() {
  return (
    <div className="demojump">
      <span>{tx("체험판이에요. 아무 이메일로 가입해도 돼요.")}</span>
      <button className="btn small" onClick={() => { seedTeam("company"); navigate("/office"); }}>{tx("완성된 팀 바로 보기")}</button>
    </div>
  );
}

function App() {
  const [p, set] = useState<{ page: Page; n: number }>({ page: "/", n: 0 });
  useEffect(() => { setPath = set; }, []);
  const k = `${p.page}-${p.n}`;
  if (p.page === "/office") return <><OfficeApp key={k} /><AutoDemo key={"a" + k} /></>;
  if (p.page === "/start") return <Wizard key={k} />;
  if (p.page === "/signup" || p.page === "/login") {
    return <div key={k}><TopNav /><main className="wrap"><AuthForm mode={p.page === "/signup" ? "signup" : "login"} /></main><Shortcut /></div>;
  }
  if (demoSignedIn()) return <Projects key={k} />;
  return <div key={k}><Home /><Shortcut /></div>;
}
createRoot(document.getElementById("root")!).render(<LangRoot><App /></LangRoot>);
