// "Where did I come from": the page a link was clicked on, remembered per target path for this tab.
export type Crumb = { href: string; label: string };

const PREFIX = "elevo-from:";

// What a clicked link does to the target's crumb: the menu starts afresh, going back leaves it
// alone, anything else comes from the current page.
export function trailChange(click: { from: string; to: string; crumb: string | null; inMenu: boolean }): "set" | "clear" | "keep" {
  // Dashboard is the root. Admin has its own tabs, all under one title.
  if (click.to === click.from || click.to === "/dashboard" || click.from.startsWith("/admin")) return "keep";
  if (click.inMenu) return "clear";
  return click.to === click.crumb ? "keep" : "set";
}

export function parseCrumb(raw: string | null): Crumb | null {
  try {
    const { href, label } = JSON.parse(raw ?? "null") ?? {};
    return typeof href === "string" && /^\/(?![/\\])/.test(href) && typeof label === "string" && label ? { href, label } : null;
  } catch {
    return null;
  }
}

// Blocked storage only costs the crumb.
export function readTrail(path: string): string | null {
  try {
    return sessionStorage.getItem(PREFIX + path);
  } catch {
    return null;
  }
}

// shortcut: the label keeps the language it was read in until the next visit; store a key if that matters.
export function writeTrail(path: string, crumb: Crumb | null) {
  try {
    if (crumb) sessionStorage.setItem(PREFIX + path, JSON.stringify(crumb));
    else sessionStorage.removeItem(PREFIX + path);
  } catch {}
}
