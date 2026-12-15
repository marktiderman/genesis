// @feat:ui-primitives
/**
 * useCommandPaletteHotkey — Cmd/Ctrl+K toggles the palette, and a keydown with no `key` does
 * not throw. Browser autofill (Chrome, Edge) dispatches `keydown` events with `key` undefined;
 * the window listener read `e.key.toLowerCase()` and threw on every one (Gamify dashboard,
 * Sentry GAMIFY-DASHBOARD-45, on a form input).
 */
import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useCommandPaletteHotkey } from "../command-palette";

describe("useCommandPaletteHotkey", () => {
  it("toggles on Ctrl+K", () => {
    const { result } = renderHook(() => useCommandPaletteHotkey());
    expect(result.current[0]).toBe(false);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }));
    });
    expect(result.current[0]).toBe(true);
  });

  it("ignores a keydown that carries no key", () => {
    const { result } = renderHook(() => useCommandPaletteHotkey());
    const keyless = new KeyboardEvent("keydown", { ctrlKey: true });
    Object.defineProperty(keyless, "key", { value: undefined });
    // A listener's throw is reported to the window as an `error` event, not to the dispatcher.
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => {
      errors.push(e.error);
      e.preventDefault();
    };
    window.addEventListener("error", onError);
    act(() => {
      window.dispatchEvent(keyless);
    });
    window.removeEventListener("error", onError);
    expect(errors).toEqual([]);
    expect(result.current[0]).toBe(false);
  });
});
