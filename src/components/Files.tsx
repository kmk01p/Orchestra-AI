"use client";
import { tx } from "@/lib/i18n";
import { ACCEPT, MAX_FILE_BYTES } from "@/lib/file-limits";
import { useEffect, useRef, useState } from "react";
import { FilePreview } from "./FilePreview";
import { Icon } from "./Icon";
import { api, Modal } from "./ui";

/**
 * 참고 파일 — 대표가 올린 자료(PDF·워드·엑셀·한글 hwpx·글 파일)
 * 올린 파일은 팀이 일할 때마다 모두 참고한다. 대화에서 고르면 그 일에서 특히 자세히 본다.
 */
export type RefFile = { id: string; name: string; mime: string; size: number; chars: number; note: string | null; created_at: string; summary?: string | null; summary_state?: string | null };

export const fileSize = (n: number) => n < 1024 ? `${n}B` : n < 1024 * 1024 ? `${Math.round(n / 1024)}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`;

export async function uploadFile(f: File): Promise<RefFile> {
  if (f.size > MAX_FILE_BYTES) throw new Error(tx("{0}: 파일이 너무 커요. 하나에 {1}MB까지 올릴 수 있어요.", [f.name, MAX_FILE_BYTES / 1024 / 1024]));
  const r = await fetch(`/api/files?name=${encodeURIComponent(f.name)}`, { method: "POST", headers: { "content-type": f.type || "application/octet-stream" }, body: f });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ? tx(j.error) : tx("올리지 못했어요. 다시 시도해 주세요."));
  return j.file as RefFile;
}

/** 원본 내려받기 (주소로 이동하지 않고 받아서 저장: 체험판에서도 같게) */
export async function downloadFile(f: RefFile, toast: (m: string) => void) {
  try {
    const r = await fetch(`/api/files/${f.id}`);
    if (!r.ok) throw new Error();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await r.blob()); a.download = f.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  } catch { toast(tx("내려받지 못했어요. 다시 시도해 주세요.")); }
}

export function useFiles() {
  const [files, setFiles] = useState<RefFile[] | null>(null);
  const load = () => api<{ files: RefFile[] }>("/api/files").then((r) => setFiles(r.files)).catch(() => setFiles([]));
  useEffect(() => { load(); }, []);
  return { files, setFiles, load };
}

const hasFiles = (e: { dataTransfer: DataTransfer | null }) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files");
/** 끌어다 놓기: 이 구역 어디에 놓아도 올라간다. 구역 밖에 놓아도 브라우저가 파일을 열어 화면이 사라지지 않게 막는다 */
export function useDrop(onFiles: (f: File[]) => void) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  useEffect(() => {
    const stop = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    addEventListener("dragover", stop); addEventListener("drop", stop);
    return () => { removeEventListener("dragover", stop); removeEventListener("drop", stop); };
  }, []);
  return { over, props: {
    onDragEnter: (e: React.DragEvent) => { if (hasFiles(e)) { depth.current++; setOver(true); } },
    onDragOver: (e: React.DragEvent) => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } },
    onDragLeave: (e: React.DragEvent) => { if (hasFiles(e) && --depth.current <= 0) { depth.current = 0; setOver(false); } },
    onDrop: (e: React.DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); depth.current = 0; setOver(false); if (e.dataTransfer.files.length) onFiles(Array.from(e.dataTransfer.files)); },
  } };
}
export const DropHint = ({ text }: { text?: string }) => <div className="drophint" aria-hidden="true"><Icon name="clip" size={26} /><b>{text ?? tx("여기에 놓으면 올라가요")}</b></div>;

/** 여러 파일을 하나씩 차례로 올리기 */
export function useUpload(onDone: (f: RefFile) => void, onError: (m: string) => void) {
  const [busy, setBusy] = useState<string | null>(null);
  async function go(list: FileList | File[]) {
    for (const f of Array.from(list)) {
      setBusy(f.name);
      try { onDone(await uploadFile(f)); } catch (e) { onError((e as Error).message); }
    }
    setBusy(null);
  }
  return { busy, go };
}

/** 파일 고르기 버튼 */
export function UploadButton({ onDone, onError, label, compact }: { onDone: (f: RefFile) => void; onError: (m: string) => void; label?: string; compact?: boolean }) {
  const inp = useRef<HTMLInputElement>(null);
  const { busy, go } = useUpload(onDone, onError);
  return (
    <>
      <input ref={inp} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { const l = Array.from(e.target.files ?? []); e.target.value = ""; if (l.length) go(l); }} />
      <button type="button" className={`btn ${compact ? "ghost small" : "ghost"}`} disabled={!!busy} onClick={() => inp.current?.click()}>
        <Icon name="clip" size={18} />{busy ? tx("올리는 중: {0}", [busy.length > 24 ? busy.slice(0, 22) + "…" : busy]) : label ?? tx("파일 올리기")}
      </button>
    </>
  );
}

function FileLine({ f, right, onOpen }: { f: RefFile; right?: React.ReactNode; onOpen?: () => void }) {
  return (
    <div className="fline">
      <span className="ficon"><Icon name="file" size={18} /></span>
      <span className="fmeta">
        {onOpen ? <button type="button" className="fopen" title={tx("{0} 미리보기", [f.name])} onClick={(e) => { e.preventDefault(); onOpen(); }}>{f.name}</button> : <b title={f.name}>{f.name}</b>}
        <small className={f.chars ? "muted" : "warn"}>{fileSize(f.size)} · {f.chars ? tx("글자 {0}자 읽음", [f.chars.toLocaleString()]) : tx(f.note ?? "글자를 읽지 못했어요")}</small>
      </span>
      {right}
    </div>
  );
}

/** 처음 만들 때·설정에서 쓰는 목록 (올리기 + 지우기) */
export function FileList({ toast, hint }: { toast: (m: string) => void; hint?: string }) {
  const { files, setFiles } = useFiles();
  const [sure, setSure] = useState<string | null>(null);
  const [view, setView] = useState<string | null>(null);
  const add = (f: RefFile) => setFiles((l) => [...(l ?? []), f]);
  const up = useUpload(add, toast);
  const drop = useDrop(up.go);
  async function del(id: string) {
    if (sure !== id) { setSure(id); setTimeout(() => setSure((x) => (x === id ? null : x)), 3000); return; }
    try { await api(`/api/files/${id}`, "DELETE"); setFiles((l) => (l ?? []).filter((x) => x.id !== id)); } catch (e) { toast((e as Error).message); }
    setSure(null);
  }
  return (
    <div className="flist dropzone" {...drop.props}>
      {drop.over && <DropHint />}
      {view && <FilePreview id={view} toast={toast} onClose={() => setView(null)} />}
      {hint && <p className="muted" style={{ margin: 0 }}>{hint}</p>}
      {(files ?? []).map((f) => (
        <FileLine key={f.id} f={f} onOpen={() => setView(f.id)} right={<>
          <button type="button" className="btn ghost tiny" onClick={() => setView(f.id)}>{f.chars ? tx("보기·요약") : tx("보기")}</button>
          <button type="button" className="iconbtn" onClick={() => downloadFile(f, toast)} aria-label={tx("{0} 내려받기", [f.name])}><Icon name="download" size={18} /></button>
          <button type="button" className={`iconbtn ${sure === f.id ? "danger" : ""}`} onClick={() => del(f.id)} aria-label={sure === f.id ? tx("한 번 더 누르면 지워요") : tx("{0} 지우기", [f.name])} title={sure === f.id ? tx("한 번 더 누르면 지워요") : undefined}><Icon name="trash" size={18} /></button>
        </>} />
      ))}
      <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
        <UploadButton onDone={add} onError={toast} label={up.busy ? tx("올리는 중: {0}", [up.busy.slice(0, 22)]) : undefined} />
        <small className="muted">{tx("파일을 마우스로 끌어다 놓아도 돼요. PDF · 워드 · 엑셀(xlsx·xlsm) · 파워포인트 · 한글 · 압축(zip) · 글 파일, 하나에 20MB까지")}</small>
      </div>
    </div>
  );
}

/** 팀장 대화에서: 올려 둔 파일 고르기 + 새로 올리기 */
export function FilePicker({ selected, onChange, onClose, toast }: { selected: string[]; onChange: (ids: string[], files: RefFile[]) => void; onClose: () => void; toast: (m: string) => void }) {
  const { files, setFiles } = useFiles();
  const [pick, setPick] = useState<string[]>(selected);
  const [view, setView] = useState<string | null>(null);
  const add = (f: RefFile) => { setFiles((l) => [...(l ?? []), f]); setPick((p) => [...p, f.id]); };
  const up = useUpload(add, toast);
  const drop = useDrop(up.go);
  const flip = (id: string) => setPick((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <Modal onClose={onClose}>
      <h2 style={{ margin: 0 }}>{tx("이번 일에 쓸 파일")}</h2>
      <p className="muted" style={{ margin: 0 }}>{tx("고른 파일은 이번 일에서 특히 자세히 봐요. 고르지 않은 파일도 팀이 일할 때 모두 참고해요.")}</p>
      {view && <FilePreview id={view} toast={toast} onClose={() => setView(null)} />}
      <div className="flist dropzone" {...drop.props}>
        {drop.over && <DropHint />}
        {files === null ? <span className="muted">{tx("불러오는 중…")}</span>
          : !files.length ? <span className="muted">{tx("아직 올린 파일이 없어요. 아래에서 올려 주세요.")}</span>
          : files.map((f) => (
            <label key={f.id} className={`fline fpick ${pick.includes(f.id) ? "on" : ""}`}>
              <input type="checkbox" checked={pick.includes(f.id)} onChange={() => flip(f.id)} />
              <FileLine f={f} onOpen={() => setView(f.id)} />
            </label>
          ))}
      </div>
      <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
        <UploadButton label={tx("새 파일 올리기")} onDone={add} onError={toast} />
        <span className="spacer" />
        <button type="button" className="btn yellow" onClick={() => { onChange(pick, (files ?? []).filter((f) => pick.includes(f.id))); onClose(); }}>
          {pick.length ? tx("{0}개 고르기", [pick.length]) : tx("고르지 않기")}
        </button>
      </div>
    </Modal>
  );
}
