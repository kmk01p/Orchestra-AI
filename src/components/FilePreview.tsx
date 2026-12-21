"use client";
import { useEffect, useState } from "react";
import { tx } from "@/lib/i18n";
import { Icon } from "./Icon";
import { api, CopyButton, Markdown, Modal } from "./ui";
import { downloadFile, fileSize, type RefFile } from "./Files";

type Full = RefFile & { text: string };
const IMG: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp" };
const extOf = (n: string) => (n.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();

function csvRow(l: string) {
  const out: string[] = []; let cur = "", q = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (q) { if (c === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c;
  }
  return [...out, cur];
}
/** 글을 '표'와 '글'로 나눠 보여 주기 (엑셀·CSV·워드 표는 탭으로 나뉘어 있다) */
function Body({ name, text }: { name: string; text: string }) {
  if (/^(md|markdown)$/.test(extOf(name))) return <Markdown text={text} />;
  const csv = extOf(name) === "csv";
  const sheet = /^\[시트: /m.test(text);
  const blocks: ({ t: "p"; v: string } | { t: "h"; v: string } | { t: "t"; rows: string[][] })[] = [];
  for (const l of text.split("\n")) {
    const last = blocks[blocks.length - 1];
    if (/^\[(시트|슬라이드|파일)[^\]]*\]$|^\[\d+쪽\]$/.test(l)) blocks.push({ t: "h", v: l.slice(1, -1) });
    else if (l.trim() && (csv || l.includes("\t") || (sheet && (last?.t === "t" || last?.t === "h")))) {
      const row = csv ? csvRow(l) : l.split("\t");
      if (last?.t === "t") last.rows.push(row); else blocks.push({ t: "t", rows: [row] });
    } else if (last?.t === "p") last.v += `\n${l}`; else if (l.trim()) blocks.push({ t: "p", v: l });
  }
  return <>{blocks.map((b, i) => b.t === "h" ? <h3 key={i}>{b.v}</h3> : b.t === "p" ? <p key={i} className="pvtext">{b.v}</p> : (
    <div key={i} className="pvtable"><table><tbody>{b.rows.slice(0, 200).map((r, k) => <tr key={k}>{r.slice(0, 40).map((c, j) => k ? <td key={j}>{c}</td> : <th key={j}>{c}</th>)}</tr>)}</tbody></table>
      {b.rows.length > 200 && <small className="muted">{tx("표가 길어서 200줄까지만 보여요 (모두 {0}줄)", [b.rows.length.toLocaleString()])}</small>}</div>
  ))}</>;
}

/** 파일 미리보기 + 요약하기 */
export function FilePreview({ id, onClose, toast }: { id: string; onClose: () => void; toast: (m: string) => void }) {
  const [f, setF] = useState<Full | null>(null);
  const [img, setImg] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);
  const load = () => api<{ file: Full }>(`/api/files/${id}/preview`).then((r) => { setF(r.file); return r.file; });
  useEffect(() => {
    let url = "", live = true;
    load().then(async (x) => {
      const type = IMG[extOf(x.name)];
      if (!type) return;
      const b = await (await fetch(`/api/files/${id}`)).blob();
      if (live) { url = URL.createObjectURL(new Blob([b], { type })); setImg(url); }
    }).catch((e) => { toast((e as Error).message); onClose(); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const running = f?.summary_state === "running";
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => load().catch(() => {}), 1500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, id]);
  const failed = f?.summary_state?.startsWith("failed:") ? f.summary_state.slice(7).split("\n")[0] : "";
  async function summarize() {
    setAsked(true);
    try { await api(`/api/files/${id}/summary`, "POST"); await load(); } catch (e) { toast((e as Error).message); }
    finally { setAsked(false); }
  }
  return (
    <Modal wide onClose={onClose}>
      {!f ? <p className="muted">{tx("불러오는 중…")}</p> : (
        <>
          <div className="row">
            <span className="ficon"><Icon name="file" size={18} /></span>
            <b style={{ overflowWrap: "anywhere", flex: "1 1 180px" }}>{f.name}<br /><small className="muted">{fileSize(f.size)}{f.chars ? ` · ${tx("글자 {0}자", [f.chars.toLocaleString()])}` : ""}</small></b>
            <button type="button" className="btn ghost small" onClick={() => downloadFile(f, toast)}><Icon name="download" size={15} />{tx("원본 받기")}</button>
            <button type="button" className="btn ghost small" onClick={onClose}>{tx("닫기")}</button>
          </div>
          {f.chars > 0 && (
            <div className="sumbox">
              <div className="row"><b><Icon name="spark" size={16} /> {tx("AI 요약")}</b><span className="spacer" />
                {f.summary && <CopyButton text={f.summary} md />}
                <button type="button" className={`btn small ${f.summary ? "ghost" : "yellow"}`} disabled={running || asked} onClick={summarize}>{running ? tx("요약하는 중…") : f.summary ? tx("다시 요약") : tx("요약하기")}</button>
              </div>
              {running ? <small className="muted">{tx("큰 파일은 여러 조각으로 나눠 읽어서 몇 분 걸릴 수 있어요. 창을 닫아도 계속돼요.")}</small>
                : failed ? <p className="error" style={{ margin: 0 }}>{tx("요약하지 못했어요: {0}", [failed])}</p> : null}
              {f.summary && <Markdown text={f.summary} />}
            </div>
          )}
          {f.note && <div className="notice">{tx(f.note)}</div>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {img && <img src={img} alt={f.name} className="pvimg" />}
          {f.text && <div className="pvbody"><Body name={f.name} text={f.text} />{f.chars > f.text.length && <p className="muted">{tx("여기까지는 앞부분이에요. 전체는 [원본 받기]로 볼 수 있어요.")}</p>}</div>}
          {!f.text && !img && !f.note && <p className="muted">{tx("보여 줄 내용이 없어요.")}</p>}
        </>
      )}
    </Modal>
  );
}
