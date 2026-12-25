import "server-only";
import { cookies } from "next/headers";
import type { Session } from "./auth";
import { pool, withTenant } from "./db";
import { isLang, tx } from "./i18n";
import { clearLangCache } from "./i18n-server";
import { defaultLang } from "./mode";
import type { Kind } from "./org/types";

/**
 * 프로젝트 = 테넌트 1개. 한 사람이 여러 개를 만들고 오가며 쓴다.
 * 프로젝트끼리는 지금처럼 RLS로 나뉘어 있어서, 팀·대화·파일·기억이 서로 섞이지 않는다. 연결한 AI만 함께 쓴다.
 */
export type ProjectRow = {
  id: string; name: string; kind: Kind; goal: string; created_at: string; last_opened_at: string; current: boolean;
  /** 팀까지 만들었는지 (false면 만드는 중) */
  ready: boolean; lead: string | null; lead_avatar: number | null; members: number; open_tasks: number; done_tasks: number; approvals: number; last_activity: string;
};

/** 화면에서 고른 언어 (쿠키). 없으면 기본 언어 */
export async function pickedLang() {
  const c = (await cookies()).get("orch_lang")?.value;
  return c && isLang(c) ? c : defaultLang();
}
async function setLanguage(tenantId: string) {
  const lang = await pickedLang();
  await withTenant(tenantId, (db) => db.query(`UPDATE tenants SET language = $1`, [lang]));
  clearLangCache(tenantId);
}

/** 프로젝트가 하나도 없을 때 첫 프로젝트 (AI 팀도 화면에서 고른 언어로 일한다) */
export async function firstWorkspace(s: Session, name = "", kind: Kind = "company") {
  const id = (await pool.query<{ id: string }>("SELECT create_workspace($1,$2,$3) AS id", [s.tokenHash, name || tx("새 프로젝트"), kind])).rows[0].id;
  await setLanguage(id);
  return id;
}

export const listProjects = async (s: Session) => (await pool.query<ProjectRow>("SELECT * FROM project_list($1)", [s.tokenHash])).rows;

/** 새 프로젝트: AI 연결과 내 정보는 이어받고, 나머지는 빈 상태. 이 프로젝트가 바로 열린다 */
export async function createProject(s: Session) {
  const id = (await pool.query<{ id: string }>("SELECT project_create($1,$2) AS id", [s.tokenHash, tx("새 프로젝트")])).rows[0].id;
  await setLanguage(id);
  return id;
}
export const openProject = async (s: Session, id: string) => (await pool.query<{ ok: boolean }>("SELECT project_open($1,$2) AS ok", [s.tokenHash, id])).rows[0].ok;
export const deleteProject = async (s: Session, id: string) => (await pool.query<{ ok: boolean }>("SELECT project_delete($1,$2) AS ok", [s.tokenHash, id])).rows[0].ok;
export const resetProject = async (s: Session, id: string) => (await pool.query<{ ok: boolean }>("SELECT project_reset($1,$2) AS ok", [s.tokenHash, id])).rows[0].ok;
/** AI 연결을 바꾼 뒤: 내 다른 프로젝트에도 똑같이 맞춘다 */
export const shareAI = (s: Session) => pool.query("SELECT project_share_ai($1)", [s.tokenHash]);
