import type { Settings } from "./settings";

export function isCalendarUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return (url.protocol === "https:" || url.protocol === "http:") && !!url.hostname;
  } catch { return false; }
}

/** Validate setup before making any network request or writing sync state. */
export function syncConfigurationIssue(settings: Settings): "notice.noProvider" | "notice.needCreds" | "notice.needCalendars" | "notice.needIcsUrl" | "notice.invalidSyncUrl" | null {
  if (settings.provider === "none") return "notice.noProvider";
  if (settings.provider === "ics") {
    if (!settings.icsUrl.trim()) return "notice.needIcsUrl";
    return isCalendarUrl(settings.icsUrl) ? null : "notice.invalidSyncUrl";
  }
  if (!settings.user.trim() || !settings.password.trim()) return "notice.needCreds";
  const enabled = settings.calendars.filter(calendar => calendar.enabled);
  if (!enabled.length) return "notice.needCalendars";
  return enabled.every(calendar => isCalendarUrl(calendar.url)) ? null : "notice.invalidSyncUrl";
}
