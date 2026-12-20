"use client";
import { tx } from "@/lib/i18n";
import { decodeLook, encodeLook, EXTRAS, HAIR, isPhoto, SHIRTS, SKIN, STYLES, type Look } from "@/lib/avatar-look";
import { useRef, useState } from "react";
import { Avatar } from "../Avatar";
import { Icon } from "../Icon";
import { api } from "../ui";

/** 사진을 가운데 기준 정사각형 256px JPG로 줄인다 (서버에는 30KB 안팎만 간다) */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height);
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  c.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("canvas"))), "image/jpeg", 0.85));
}

function Swatches({ label, colors, value, onPick }: { label: string; colors: string[]; value: number; onPick: (i: number) => void }) {
  return (
    <div className="field">{label}
      <div className="swatches" role="radiogroup" aria-label={label}>
        {colors.map((c, i) => (
          <button type="button" key={c + i} role="radio" aria-checked={value === i} aria-label={`${label} ${i + 1}`}
            className={`swatch ${value === i ? "on" : ""}`} style={{ background: c }} onClick={() => onPick(i)} />
        ))}
      </div>
    </div>
  );
}

/** 팀원 모습 바꾸기: 옷·머리색·피부·머리 모양·소품을 고르거나 사진을 올린다 */
export function LookEditor({ botId, avatar, toast, onSaved }: { botId: string; avatar: number; toast: (m: string) => void; onSaved: (n: number) => void }) {
  const [look, setLook] = useState<Look>(decodeLook(isPhoto(avatar) ? 0 : avatar));
  const [photo, setPhoto] = useState(isPhoto(avatar) ? avatar : 0);
  const [busy, setBusy] = useState(false);
  const inp = useRef<HTMLInputElement>(null);
  const n = encodeLook(look);
  const set = (p: Partial<Look>) => { setLook({ ...look, ...p }); setPhoto(0); };
  const changed = photo ? false : n !== avatar;
  async function save() {
    setBusy(true);
    try { await api(`/api/bots/${botId}`, "PATCH", { avatar: n }); onSaved(n); toast(tx("새 모습으로 바꿨어요.")); }
    catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  }
  async function upload(f: File) {
    setBusy(true);
    try {
      const blob = await shrink(f);
      const r = await fetch(`/api/bots/${botId}/photo`, { method: "POST", headers: { "content-type": "image/jpeg" }, body: blob });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ? tx(j.error) : tx("사진을 올리지 못했어요."));
      setPhoto(j.avatar); onSaved(j.avatar); toast(tx("사진으로 바꿨어요."));
    } catch (e) { toast((e as Error).message || tx("사진을 올리지 못했어요.")); }
    finally { setBusy(false); if (inp.current) inp.current.value = ""; }
  }
  const rand = () => set({ shirt: rnd(SHIRTS.length), hair: rnd(HAIR.length), skin: rnd(SKIN.length), style: rnd(STYLES.length), extra: rnd(EXTRAS.length) });
  return (
    <div className="card stack looked">
      <div className="row" style={{ gap: 14, alignItems: "center" }}>
        <span className="lookprev"><Avatar n={photo || n} /></span>
        <div className="stack" style={{ gap: 6 }}>
          <b>{tx("모습 바꾸기")}</b>
          <small className="muted">{photo ? tx("사진을 쓰는 중이에요. 아래에서 고르면 그림 모습으로 바뀌어요.") : tx("고른 모습은 사무실 3D 화면에도 똑같이 보여요.")}</small>
          <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn ghost small" onClick={rand} disabled={busy}><Icon name="spark" size={16} />{tx("아무렇게나")}</button>
            <button type="button" className="btn ghost small" onClick={() => inp.current?.click()} disabled={busy}><Icon name="user" size={16} />{tx("사진 올리기")}</button>
            <input ref={inp} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          </span>
        </div>
      </div>
      <Swatches label={tx("옷 색")} colors={SHIRTS} value={look.shirt} onPick={(i) => set({ shirt: i })} />
      <Swatches label={tx("머리색")} colors={HAIR} value={look.hair} onPick={(i) => set({ hair: i })} />
      <Swatches label={tx("피부색")} colors={SKIN} value={look.skin} onPick={(i) => set({ skin: i })} />
      <div className="field">{tx("머리 모양")}
        <div className="chips">{STYLES.map((s, i) => <button type="button" key={s} className={`chip small ${look.style === i ? "on" : ""}`} onClick={() => set({ style: i })}>{tx(s)}</button>)}</div>
      </div>
      <div className="field">{tx("소품")}
        <div className="chips">{EXTRAS.map((s, i) => <button type="button" key={s} className={`chip small ${look.extra === i ? "on" : ""}`} onClick={() => set({ extra: i })}>{tx(s)}</button>)}</div>
      </div>
      <button type="button" className="btn" disabled={busy || !changed} onClick={save}>{tx("이 모습으로 저장")}</button>
    </div>
  );
}
const rnd = (k: number) => Math.floor(Math.random() * k);
