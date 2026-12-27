import { nonnegativeInteger } from "./fish-state.js";

export function requiredText(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error();
  return value;
}

export function readTextList(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error();
  return value.map(requiredText);
}

export function asObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function readAnnouncement(data: Record<string, unknown>) {
  if (!Array.isArray(data.notices)) throw new Error();
  let latest: Record<string, unknown> | null = null;
  let mostDaysLeft = 0;
  for (const value of data.notices) {
    const notice = asObject(value);
    const daysLeft = nonnegativeInteger(notice?.days_left);
    if (daysLeft > mostDaysLeft) {
      latest = notice;
      mostDaysLeft = daysLeft;
    }
  }
  if (!latest) return null;
  return {
    label: "最新公告", noticeId: requiredText(latest.notice_id), text: requiredText(latest.text), daysLeft: mostDaysLeft,
  };
}
