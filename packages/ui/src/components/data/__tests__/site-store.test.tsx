import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createSiteStore } from "../site";

describe("createSiteStore", () => {
  it("shares a save's answer with every page that reads it", async () => {
    const setListsHidden = vi.fn(async (changes: Record<string, boolean | null>) => ({ lists: { a: { hidden: changes.a === true } } }));
    const useSite = createSiteStore({ title: "T" }, setListsHidden);
    const one = renderHook(() => useSite());
    const two = renderHook(() => useSite());
    expect(one.result.current.site).toEqual({ title: "T" });
    await act(() => one.result.current.save!({ a: true }));
    expect(setListsHidden).toHaveBeenCalledWith({ a: true });
    expect(two.result.current.site).toEqual({ lists: { a: { hidden: true } } });
  });

  it("has no save in a build", () => {
    const useSite = createSiteStore({}, null);
    expect(renderHook(() => useSite()).result.current.save).toBeNull();
  });

  it("keeps what it had when a save fails", async () => {
    const useSite = createSiteStore({ title: "T" }, async () => {
      throw new Error("no");
    });
    const { result } = renderHook(() => useSite());
    await expect(result.current.save!({ a: true })).rejects.toThrow("no");
    expect(result.current.site).toEqual({ title: "T" });
  });
});
