import { afterEach, describe, expect, it, vi } from "vitest";
import { handleBack, mobileRoute, notificationData } from "./navigation";

afterEach(() => {
  document.body.replaceChildren();
  history.replaceState(null, "", "/");
});

describe("notification routing", () => {
  it.each([{ url: "/game/abc-42" }, JSON.stringify({ url: "/game/abc-42" })])(
    "reads the nested Expo payload %j", body => {
      expect(notificationData({ body })).toMatchObject({ route: "/game/abc-42", gameId: "abc-42" });
    });
  it("accepts direct data and game-specific clears", () => {
    expect(notificationData({ body: "plain text", game_id: "xyz", action: "clear" }))
      .toEqual({ route: "/game/xyz", gameId: "xyz", clear: true });
  });
  it("only routes to local screens", () => {
    expect(mobileRoute("babblebattle://game/a")).toBe("/game/a");
    expect(mobileRoute("com.babblebattle.mobile:///profile")).toBe("/profile");
    expect(mobileRoute("babblebattle://?invite=abc")).toBe("/?invite=abc");
    for (const url of ["https://example.org", "//example.org", "javascript:void(0)", "/game/../auth"]) {
      expect(mobileRoute(url)).toBeUndefined();
    }
  });
});

describe("Android back", () => {
  it("closes chat before leaving a game", () => {
    history.replaceState({idx: 1}, "", "/game/id");
    const button = document.createElement("button");
    button.dataset.mobileClose = "";
    button.onclick = () => button.remove();
    document.body.append(button);
    const navigate = vi.fn();
    expect(handleBack(navigate)).toBe(false);
    expect(button.isConnected).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
    expect(handleBack(navigate)).toBe(false);
    expect(navigate).toHaveBeenCalledWith(-1);
  });
  it("dismisses a dialog on the dashboard before backgrounding", () => {
    history.replaceState(null, "", "/dashboard");
    document.body.innerHTML = '<div role="dialog" data-state="open"></div>';
    const escape = vi.fn();
    document.addEventListener("keydown", escape, { once: true });
    expect(handleBack(vi.fn())).toBe(false);
    expect(escape.mock.calls[0][0].key).toBe("Escape");
    document.body.replaceChildren();
    expect(handleBack(vi.fn())).toBe(true);
  });
  it("falls back to the dashboard after a cold launch", () => {
    history.replaceState(null, "", "/game/id");
    const navigate = vi.fn();
    expect(handleBack(navigate)).toBe(false);
    expect(navigate).toHaveBeenCalledWith("/dashboard", { replace: true });
  });
});

describe("Native chat notification navigation", () => {
  it("preserves the chat query parameter", async () => {
    const { notificationData } = await import("./navigation");
    expect(notificationData({
      url: "/game/game-123?chat=1",
      game_id: "game-123",
    })).toMatchObject({
      route: "/game/game-123?chat=1",
      gameId: "game-123",
    });
  });

  it("extracts game IDs without query parameters", async () => {
    const { notificationData } = await import("./navigation");
    expect(notificationData({
      url: "/game/game-123?chat=1",
    }).gameId).toBe("game-123");
  });

  it("rejects arbitrary external routes", async () => {
    const { mobileRoute } = await import("./navigation");
    expect(mobileRoute(
      "https://example.com/game/game-123?chat=1"
    )).toBeUndefined();
  });
});
