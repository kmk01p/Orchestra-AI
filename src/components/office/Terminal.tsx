"use client";
import { tx } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Icon } from "../Icon";
import { api } from "../ui";
import { timeAgo } from "./types";

type TRun = { id: string; command: string; exit_code: number | null; timed_out: boolean; duration_ms: number; stdout: string; stderr: string; cut: boolean;
  files: { path: string; size?: number }[] | null; error: string | null; created_at: string; task_title: string; version: number | null };
type TData = { runs: TRun[]; live: { label: string; last: string | null } | null };

/** 개발 팀원의 터미널 기록: 샌드박스(1회용 컨테이너)에서 돌린 명령과 출력 */
export function Terminal({ botId }: { botId: string }) {
  const [d, setD] = useState<TData | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    const load = () => api<TData>(`/api/bots/${botId}/terminal`).then((x) => { if (!on) return; setD(x); setOpen((o) => o ?? x.runs[0]?.id ?? null); }).catch(() => {});
    load(); const t = setInterval(load, 3000);
    return () => { on = false; clearInterval(t); };
  }, [botId]);
  if (!d) return <p className="muted">{tx("불러오는 중…")}</p>;
  const status = (r: TRun) => r.error ? { t: tx("실행 못 함"), c: "warn" } : r.timed_out ? { t: tx("시간 초과"), c: "bad" } : r.exit_code === 0 ? { t: tx("통과"), c: "ok" } : { t: tx("실패({0})", [r.exit_code ?? "?"]), c: "bad" };
  return (
    <div className="stack">
      <div className="notice">{tx("개발 팀원이 만든 코드는 인터넷이 막힌 1회용 컨테이너에서 실제로 돌려 봐요. 여기서 어떤 명령을 돌렸고 무엇이 나왔는지 볼 수 있어요.")}</div>
      {d.live && (
        <div className="term">
          <div className="termbar"><span className="dot" /><span className="dot" /><span className="dot" /><b>{d.live.label}</b></div>
          <pre><span className="tp">$</span> {d.live.last ?? tx("작업 중…")}<span className="cursor" /></pre>
        </div>
      )}
      {d.runs.length === 0 && !d.live && <div className="card muted">{tx("아직 돌려 본 코드가 없어요. 개발 일을 맡기면 여기에 기록이 쌓여요.")}</div>}
      {d.runs.map((r) => {
        const s = status(r);
        const isOpen = open === r.id;
        const all = `$ ${r.command}\n${r.stdout}${r.stderr ? `\n${r.stderr}` : ""}${r.error ? `\n${r.error}` : ""}`;
        return (
          <div key={r.id} className="term">
            <button className="termbar" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.id)}>
              <span className="dot" /><span className="dot" /><span className="dot" />
              <b>{r.task_title}{r.version ? ` v${r.version}` : ""}</b>
              <span className={`pill ${s.c}`}>{s.t}</span>
              <small>{(r.duration_ms / 1000).toFixed(1)}{tx("초")} · {timeAgo(r.created_at)}</small>
              <Icon name="chevron" size={14} />
            </button>
            {isOpen && (
              <>
                <pre>
                  <span className="tp">$</span> {r.command}{"\n"}
                  {r.stdout && <span>{r.stdout}{r.stdout.endsWith("\n") ? "" : "\n"}</span>}
                  {r.stderr && <span className="te">{r.stderr}{r.stderr.endsWith("\n") ? "" : "\n"}</span>}
                  {r.error && <span className="te">{r.error}{"\n"}</span>}
                  <span className="tm">{r.timed_out ? tx("[시간 초과로 멈춤]") : tx("[끝남 · 종료 코드 {0}]", [r.exit_code ?? "?"])}</span>
                  {r.cut && <span className="tm">{"\n"}{tx("[출력이 길어서 앞부분만 보여요]")}</span>}
                </pre>
                <div className="termfoot">
                  {(r.files ?? []).length > 0 && <small>{tx("만든 파일: {0}", [(r.files ?? []).map((f) => f.path).join(", ")])}</small>}
                  <span className="spacer" />
                  <button className="btn ghost small" onClick={async () => { try { await navigator.clipboard.writeText(all); setCopied(r.id); setTimeout(() => setCopied(null), 1500); } catch { /* 막힘 */ } }}>
                    <Icon name={copied === r.id ? "check" : "copy"} size={14} />{copied === r.id ? tx("복사됨") : tx("복사")}
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
