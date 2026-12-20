"use client";
import { tx } from "@/lib/i18n";
import { DOC_TEMPLATES, TEMPLATE_MAX } from "@/lib/doc-templates";
import { ACCEPT } from "@/lib/file-limits";
import { useRef, useState } from "react";
import { Icon } from "../Icon";
import { api, Markdown } from "../ui";
import { uploadFile, useFiles } from "../Files";

type Bot = { id: string; name: string; doc_template?: string | null; template_file_id?: string | null; template_file_name?: string | null };

/** 문서 양식: 이 팀원이 결과물을 쓸 때 따를 틀. 기본 양식 고르기 · 직접 쓰기 · 올린 파일 고르기 */
export function TemplateTab({ bot, toast, onSaved }: { bot: Bot; toast: (m: string) => void; onSaved: () => void }) {
  const [mode, setMode] = useState<"text" | "file">(bot.template_file_id ? "file" : "text");
  const [text, setText] = useState(bot.doc_template ?? "");
  const [fileId, setFileId] = useState<string | null>(bot.template_file_id ?? null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const { files, load } = useFiles();
  const input = useRef<HTMLInputElement>(null);
  const readable = (files ?? []).filter((f) => f.chars > 0);
  const has = !!(bot.doc_template || bot.template_file_id);
  const save = async (body: { doc_template: string | null; template_file_id: string | null }, msg: string) => {
    setBusy(true);
    try { await api(`/api/bots/${bot.id}`, "PATCH", body); toast(msg); onSaved(); }
    catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="stack">
      <div className="notice">{tx("양식을 정해 두면 {0}이(가) 보고서·회의록 같은 결과물을 이 틀의 순서·항목·표 모양대로 써요. 받은 결과물은 워드·한글·PPT·엑셀 파일로 내려받을 수 있어요.", [bot.name])}</div>
      {has && (
        <div className="card row">
          <Icon name="check" size={16} />
          <span style={{ flex: 1 }}>{bot.template_file_id ? tx("지금 양식: 파일 {0}", [bot.template_file_name ?? ""]) : tx("지금 양식: 직접 쓴 양식")}</span>
          <button className="btn ghost small" disabled={busy} onClick={() => { setText(""); setFileId(null); save({ doc_template: null, template_file_id: null }, tx("양식을 없앴어요. 이제 자유롭게 써요.")); }}>{tx("양식 없애기")}</button>
        </div>
      )}
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={mode === "text"} className={mode === "text" ? "on" : ""} onClick={() => setMode("text")}>{tx("글로 정하기")}</button>
        <button role="tab" aria-selected={mode === "file"} className={mode === "file" ? "on" : ""} onClick={() => setMode("file")}>{tx("파일로 정하기")}</button>
      </div>
      {mode === "text" ? (
        <div className="card stack">
          <b>{tx("기본 양식에서 시작하기")}</b>
          <div className="chips">
            {DOC_TEMPLATES.map((t) => (
              <button key={t.id} className={`chip ${text === t.body ? "on" : ""}`} title={t.desc} onClick={() => setText(t.body)}>{t.name}</button>
            ))}
          </div>
          <small className="muted">{tx("고른 뒤 마음대로 고쳐도 돼요. 괄호 안 글은 팀원이 이번 일 내용으로 채워요. # 은 큰 제목, | 로 표를 만들어요.")}</small>
          <textarea className="input" rows={12} maxLength={TEMPLATE_MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder={tx("예: # 제목\n## 1. 요약\n## 2. 내용\n## 3. 다음 할 일")} style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 14 }} />
          <div className="row">
            <small className="muted">{text.length.toLocaleString()} / {TEMPLATE_MAX.toLocaleString()}</small>
            <span className="spacer" />
            <button className="btn ghost small" disabled={!text.trim()} onClick={() => setPreview(!preview)}>{preview ? tx("미리보기 닫기") : tx("미리보기")}</button>
            <button className="btn yellow small" disabled={busy || !text.trim() || (text.trim() === (bot.doc_template ?? "").trim() && !bot.template_file_id)}
              onClick={() => save({ doc_template: text, template_file_id: null }, tx("양식을 저장했어요. 다음 결과물부터 이 양식대로 써요."))}>{tx("이 양식으로 저장")}</button>
          </div>
          {preview && text.trim() && <div className="card" style={{ background: "var(--soft)", border: 0 }}><Markdown text={text} /></div>}
        </div>
      ) : (
        <div className="card stack">
          <b>{tx("회사에서 쓰던 양식 파일 고르기")}</b>
          <small className="muted">{tx("워드·한글·PDF 양식을 올리면 글자와 순서를 읽어서 따라 써요. (글꼴·색 같은 꾸밈은 따라 하지 않아요)")}</small>
          {files === null ? <p className="muted">{tx("불러오는 중…")}</p> : readable.length === 0 ? <p className="muted" style={{ margin: 0 }}>{tx("아직 읽을 수 있는 파일이 없어요. 아래에서 올려 주세요.")}</p> : (
            <div className="stack" style={{ gap: 6 }}>
              {readable.map((f) => (
                <label key={f.id} className={`fline fpick ${fileId === f.id ? "on" : ""}`}>
                  <input type="radio" name="tplfile" checked={fileId === f.id} onChange={() => setFileId(f.id)} />
                  <Icon name="file" size={16} /><span style={{ flex: 1 }}>{f.name}</span><small className="muted">{tx("글자 {0}자", [f.chars.toLocaleString()])}</small>
                </label>
              ))}
            </div>
          )}
          <div className="row">
            <input ref={input} type="file" accept={ACCEPT} hidden onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = "";
              if (!f) return;
              setBusy(true);
              try { const r = await uploadFile(f); await load(); if (r.chars > 0) setFileId(r.id); else toast(r.note ? tx(r.note) : tx("글자를 읽지 못했어요")); }
              catch (err) { toast((err as Error).message); } finally { setBusy(false); }
            }} />
            <button className="btn ghost small" disabled={busy} onClick={() => input.current?.click()}><Icon name="clip" size={15} />{tx("양식 파일 올리기")}</button>
            <span className="spacer" />
            <button className="btn yellow small" disabled={busy || !fileId || fileId === bot.template_file_id}
              onClick={() => save({ doc_template: null, template_file_id: fileId }, tx("양식을 저장했어요. 다음 결과물부터 이 양식대로 써요."))}>{tx("이 파일을 양식으로")}</button>
          </div>
          <small className="muted">{tx("올린 파일은 참고 파일 목록에도 들어가요.")}</small>
        </div>
      )}
    </div>
  );
}
