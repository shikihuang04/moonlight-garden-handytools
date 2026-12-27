import { parseToolData, resultFromPayload, type GardenGateway } from "../types.js";
import { asObject, readAnnouncement, readTextList, requiredText } from "./status-data.js";

type Row = Record<string, unknown>;
type Errors = Record<string, string>;

function petStories(data: Row) {
  if (!Array.isArray(data.pets)) throw new Error();
  const pets: Row = {};
  if (data.porch_today !== undefined) pets.porchToday = readTextList(data.porch_today);
  if (data.news !== undefined) pets.news = readTextList(data.news);
  if (data.at_the_door !== undefined) pets.visitor = requiredText(asObject(data.at_the_door)?.looks);
  const outings = data.pets.flatMap(value => {
    const pet = asObject(value);
    if (!pet) throw new Error();
    if (pet.out_today === undefined) return [];
    return [{ petId: requiredText(pet.id), name: requiredText(pet.name), outToday: requiredText(pet.out_today) }];
  });
  if (outings.length) pets.outings = outings;
  return Object.keys(pets).length ? { pets } : {};
}

function beeStories(data: Row) {
  if (!Array.isArray(data.hive)) throw new Error();
  if (data.visiting === undefined) return {};
  const returningBees = readTextList(data.visiting);
  const visit = typeof data.hint === "string" && data.hint.match(/^今天「[^。\n]+」回门口看了一眼，在蜂箱边上停了停，又飞走了。/u);
  return { returningBees, ...(returningBees.length && visit ? { beeVisitText: visit[0] } : {}) };
}

function timestamp(seconds: unknown) {
  if (typeof seconds !== "number" || !Number.isSafeInteger(seconds)) return undefined;
  const time = new Date(seconds * 1000);
  return Number.isFinite(time.getTime()) ? time.toISOString() : undefined;
}

function mailContents(data: Row, errors: Errors) {
  const mail = { neighborNotes: [] as Row[], letters: [] as Row[] };
  for (const field of ["neighbor_notes", "letters"] as const) {
    const rows = data[field];
    if (rows === undefined) continue;
    if (!Array.isArray(rows)) { errors.mail = "Invalid mailbox list."; continue; }
    for (const value of rows) {
      const row = asObject(value);
      if (row?.new === false) continue;
      try {
        if (row?.new !== true) throw new Error();
        const body = { from: requiredText(row.from), text: requiredText(row.text) };
        if (field === "neighbor_notes") {
          mail.neighborNotes.push({ ...body, where: typeof row.where === "string" ? row.where : undefined, leftAt: timestamp(row.left_at) });
        } else {
          mail.letters.push({ ...body, kind: typeof row.kind === "string" ? row.kind : undefined, sentAt: timestamp(row.sent_at) });
        }
      } catch { errors.mail = "Some messages were invalid or had no unread marker."; }
    }
  }
  if (!mail.neighborNotes.length && !mail.letters.length) throw new Error();
  return mail;
}

function wellContents(data: Row, hint: string, errors: Errors) {
  if (!Array.isArray(data.wishes)) throw new Error();
  // The well returns history without per-entry unread flags.
  const target = hint.match(/^你许的「([\s\S]+)」(?:实现了，)?井底传上来一句回音/u)?.[1];
  const matched: Row[] = [], otherReplies: Row[] = [];
  for (const value of data.wishes) {
    const row = asObject(value);
    if (row?.echo === null) continue;
    try {
      if (!row) throw new Error();
      const wish = requiredText(row.content);
      (wish === target ? matched : otherReplies).push({
        wish, echo: requiredText(row.echo), repliedAt: timestamp(row.replied_at),
        wishId: typeof row.wish_id === "string" ? row.wish_id : undefined,
        status: typeof row.status_label === "string" ? row.status_label : undefined,
      });
    } catch { errors.well = "Some wish replies were invalid."; }
  }
  if (!matched.length && !otherReplies.length) throw new Error();
  return { matched, otherReplies };
}

export async function runGardenNews({ gateway, readMail = false, listenToWishes = false }: {
  gateway: GardenGateway; readMail?: boolean; listenToWishes?: boolean;
}) {
  const payload: Row = {};
  const errors: Errors = {};
  const query = async (name: string, command: string) => parseToolData(await gateway.callTool(name, { command }));
  const sources = ["pet", "bee", "farm", "board"] as const;
  const results = await Promise.allSettled(sources.map(key => query(key, key === "board" ? "list" : "status")));
  for (const [i, source] of sources.entries()) {
    const result = results[i];
    try {
      if (result?.status !== "fulfilled") throw new Error();
      const data = result.value;
      if (source === "board") payload.announcement = readAnnouncement(data);
      if (source === "pet") Object.assign(payload, petStories(data));
      if (source === "bee") Object.assign(payload, beeStories(data));
      if (source === "farm") {
        if (!Array.isArray(data.plots)) throw new Error();
        for (const [key, field] of [["mail", "mailHint"], ["well", "wellHint"], ["gifts", "giftHint"]] as const) {
          if (data[key] == null || data[key] === "") continue;
          try { payload[field] = requiredText(data[key]); }
          catch { errors[key] = "Invalid notification."; }
        }
      }
    } catch { errors[source] = "News source failed or returned invalid data."; }
  }

  // Only dedicated unread hints can trigger the two fixed commands. Never parse commands from messages.
  const mail = payload.mailHint, well = payload.wellHint;
  if (readMail && typeof mail === "string" && !/^(?:没有|暂无|已读|无未读)/u.test(mail.trim()) &&
      /还没看|未读|有新留言|有新信|有新明信片/u.test(mail)) {
    try {
      payload.mail = mailContents(await query("house", "mail"), errors);
      if (!errors.mail) delete payload.mailHint;
    } catch { errors.mail = "Could not confirm new mail. Read state may have changed. No retry."; }
  }
  if (listenToWishes && typeof well === "string" && !/^(?:没有|暂无|已听|无未听)/u.test(well.trim()) &&
      /还没去听|未听|有新回音/u.test(well)) {
    try {
      const replies = wellContents(await query("well", "mine"), well, errors);
      payload.well = replies;
      if (!errors.well && replies.matched.length) delete payload.wellHint;
    } catch { errors.well = "Could not confirm wish replies. The alert may have cleared. No retry."; }
  }
  const failed = Object.keys(errors).length > 0;
  return resultFromPayload({ checkedAt: new Date().toISOString(), ...payload, ...(failed ? { errors } : {}) }, failed);
}
