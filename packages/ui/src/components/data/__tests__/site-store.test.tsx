import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SiteBundle } from "@marktiderman/genesis-core/resource-view";
import { createSiteStore } from "../site";

const MANIFEST = { schema: 1 as const, app: "acme", lists: [{ id: "a", title: "A", kind: "list" as const }] };
const loaded = (site: SiteBundle["site"] = { title: "T" }) => vi.fn(async () => ({ manifest: MANIFEST, site }));

describe("createSiteStore", () => {
  it("loads the site once, and shares it and a save's answer with every page that reads it", async () => {
    const loadSite = loaded();
    const setListsHidden = vi.fn(async (changes: Record<string, boolean | null>) => ({ lists: { a: { hidden: changes.a === true } } }));
    const useSite = createSiteStore(loadSite, setListsHidden);
    const one = renderHook(() => useSite());
    expect(one.result.current.manifest).toBeNull();
    const two = renderHook(() => useSite());
    await waitFor(() => expect(one.result.current.manifest).toEqual(MANIFEST));
    expect(loadSite).toHaveBeenCalledTimes(1);
    expect(one.result.current.site).toEqual({ title: "T" });
    await act(() => one.result.current.save!({ a: true }));
    expect(setListsHidden).toHaveBeenCalledWith({ a: true });
    expect(two.result.current.site).toEqual({ lists: { a: { hidden: true } } });
  });

  it("has no save in a build, and loads with the app's own fetch", async () => {
    const appFetch = vi.fn() as unknown as typeof fetch;
    const loadSite = loaded();
    const useSite = createSiteStore(loadSite, null, { fetch: appFetch });
    const { result } = renderHook(() => useSite());
    expect(result.current.save).toBeNull();
    await waitFor(() => expect(result.current.manifest).not.toBeNull());
    expect(loadSite).toHaveBeenCalledWith({ fetch: appFetch });
  });

  it("says why the site didn't load, and loads it again on reload", async () => {
    let refuse = true;
    const loadSite = vi.fn(async () => {
      if (refuse) throw new Error("Only the app's admins can see Site contents.");
      return { manifest: MANIFEST, site: {} };
    });
    const useSite = createSiteStore(loadSite, null);
    const { result } = renderHook(() => useSite());
    await waitFor(() => expect(result.current.error).toBe("Only the app's admins can see Site contents."));
    expect(result.current.manifest).toBeNull();
    refuse = false;
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.manifest).toEqual(MANIFEST));
    expect(result.current.error).toBeNull();
  });

  it("keeps what it had when a save fails", async () => {
    const useSite = createSiteStore(loaded(), async () => {
      throw new Error("no");
    });
    const { result } = renderHook(() => useSite());
    await waitFor(() => expect(result.current.manifest).not.toBeNull());
    await expect(result.current.save!({ a: true })).rejects.toThrow("no");
    expect(result.current.site).toEqual({ title: "T" });
  });
});
