import { lang, tx } from "../i18n";
import type { Org } from "./types";

/** 표준 조직도(한국어 원문)를 지금 언어로. 이미 다른 언어로 쓴 글은 사전에 없으니 그대로 둔다. */
export const trOrg = (o: Org): Org => (lang() === "ko" ? o : {
  ...o, mission: tx(o.mission),
  lead: { ...o.lead, name: tx(o.lead.name), title: o.lead.title && tx(o.lead.title), mission: tx(o.lead.mission) },
  members: o.members.map((m) => ({ ...m, name: tx(m.name), field: tx(m.field), role: tx(m.role) })),
  self_approve: o.self_approve.map((x) => tx(x)), escalate_to_human: o.escalate_to_human.map((x) => tx(x)),
});
