import type { NavigateFunction } from "react-router-dom";

export function mobileRoute(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  const path = value.replace(/^(?:babblebattle|com\.babblebattle\.mobile):\/\/\/?/i, "/");
  if (/^\/(?:dashboard|new-game|profile(?:\/[\w-]+)?|game\/[\w-]+)$/.test(path)) return path;
  if (/^\/game\/[\w-]+\?chat=1$/.test(path)) return path;
  if (/^\/\?invite=[\w-]+$/.test(path)) return path;
}

export function notificationData(raw: Record<string, unknown> = {}) {
  // Support both nested and flat notification payloads.
  let body = raw.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = undefined; }
  }
  const data = body && typeof body === "object" ? { ...raw, ...body } : raw;
  const route = mobileRoute(data.url);
  const gameId = typeof data.game_id === "string" ? data.game_id : route?.match(/^\/game\/([\w-]+)(?:\?|$)/)?.[1];
  return { route: route ?? (gameId ? mobileRoute("/game/" + gameId) : undefined), gameId, clear: data.action === "clear" };
}

// Return true only when Android can safely put the task in the background.
export function handleBack(navigate: NavigateFunction): boolean {
  if (document.querySelector('[data-state="open"]:is([role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"])')) {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
    return false;
  }
  const close = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-mobile-close]")).pop();
  if (close) {
    close.click();
    return false;
  }
  const path = window.location.pathname.replace(/\/$/, "") || "/";
  if (["/", "/auth", "/dashboard"].includes(path)) return true;
  if (window.history.state?.idx > 0) navigate(-1);
  else navigate("/dashboard", { replace: true });
  return false;
}
