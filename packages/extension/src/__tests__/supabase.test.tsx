// @feat:chrome-extensions
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { installChromeFake, type ChromeFake } from "../testing";
import {
  chromeSessionStorage,
  DEFAULT_SESSION_KEY,
  extensionAuthOptions,
  onExtensionSession,
  signInWithWebAuthFlow,
} from "../supabase";
import { useExtensionSession } from "../supabase/react";

// The real supabase-js, on the Chrome fake: each client stands for one
// context of the extension (the service worker, the side panel). Nothing
// links them but chrome.storage, as in Chrome (a service worker has no
// BroadcastChannel to the pages in supabase-js: it isn't a browser window).
let fake: ChromeFake;
let broadcast: unknown;
const clients: SupabaseClient[] = [];
beforeEach(() => {
  fake = installChromeFake();
  broadcast = (globalThis as { BroadcastChannel?: unknown }).BroadcastChannel;
  delete (globalThis as { BroadcastChannel?: unknown }).BroadcastChannel;
});
afterEach(() => {
  for (const c of clients.splice(0)) c.auth.stopAutoRefresh();
  (globalThis as { BroadcastChannel?: unknown }).BroadcastChannel = broadcast;
  fake.uninstall();
  vi.restoreAllMocks();
});

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
};
const URL_ = "https://project.supabase.test";

function sessionJson(n: number) {
  return {
    access_token: `a${n}`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: `r${n}`,
    user: {
      id: "u1",
      aud: "authenticated",
      app_metadata: {},
      user_metadata: {},
      created_at: "2026-01-01T00:00:00Z",
    },
  };
}

/** The Supabase Auth server, as far as these tests need it. */
const server = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
  const url = String(input);
  if (url.includes("/auth/v1/token?grant_type=pkce"))
    return new Response(JSON.stringify(sessionJson(1)), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  return new Response("{}", { status: 404 });
});

function client(): SupabaseClient {
  const c = createClient(URL_, "anon-key", {
    auth: { ...extensionAuthOptions(), autoRefreshToken: false },
    global: { fetch: server as unknown as typeof fetch },
  });
  clients.push(c);
  return c;
}

/** Another context saving the session, as its supabase-js does on sign-in or refresh. */
const saveElsewhere = (n: number | null) =>
  n === null
    ? fake.storage.local.remove(DEFAULT_SESSION_KEY)
    : fake.storage.local.set({
        [DEFAULT_SESSION_KEY]: JSON.stringify(sessionJson(n)),
      });

describe("chromeSessionStorage", () => {
  it("keeps supabase-js's strings in chrome.storage.local, or .session", async () => {
    const local = chromeSessionStorage();
    expect(await local.getItem("k")).toBeNull();
    await local.setItem("k", '{"a":1}');
    expect(await fake.storage.local.get("k")).toEqual({ k: '{"a":1}' });
    expect(await local.getItem("k")).toBe('{"a":1}');
    await local.removeItem("k");
    expect(await local.getItem("k")).toBeNull();

    await chromeSessionStorage({ area: "session" }).setItem("k", "v");
    expect(await fake.storage.session!.get("k")).toEqual({ k: "v" });
  });

  it("closes chrome.storage.local to content scripts before it holds the session, unless told not to", async () => {
    const level = () =>
      (fake.storage.local as unknown as { accessLevel: string }).accessLevel;
    expect(level()).toBe("TRUSTED_AND_UNTRUSTED_CONTEXTS");
    await chromeSessionStorage({ trustedOnly: false }).setItem("k", "v");
    expect(level()).toBe("TRUSTED_AND_UNTRUSTED_CONTEXTS");
    await chromeSessionStorage().getItem("k");
    expect(level()).toBe("TRUSTED_CONTEXTS");
  });

  it("refuses to read or write the session where it can't close the area, and tries again", async () => {
    const local = fake.storage.local as unknown as {
      setAccessLevel?: (o: unknown) => Promise<void>;
    };
    const real = local.setAccessLevel!;
    local.setAccessLevel = vi
      .fn()
      .mockRejectedValueOnce(new Error("not allowed"));
    const store = chromeSessionStorage();
    await expect(store.setItem("k", "v")).rejects.toThrow("not allowed");
    expect(await fake.storage.local.get("k")).toEqual({});
    local.setAccessLevel = real;
    await store.setItem("k", "v");
    expect(await store.getItem("k")).toBe("v");
    delete local.setAccessLevel;
    await expect(chromeSessionStorage().getItem("k")).rejects.toThrow(
      /trustedOnly: false/,
    );
    expect(
      await chromeSessionStorage({ trustedOnly: false }).getItem("k"),
    ).toBe("v");
    expect(
      await chromeSessionStorage({ area: "session" }).getItem("k"),
    ).toBeNull();
  });

  it("gives createClient PKCE options that never read the page's address", () => {
    expect(extensionAuthOptions()).toMatchObject({
      storageKey: DEFAULT_SESSION_KEY,
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    });
  });
});

describe("signInWithWebAuthFlow", () => {
  it("opens the provider through Supabase (PKCE) and turns the code into a saved session", async () => {
    const supabase = client();
    const opened: string[] = [];
    fake.webAuthFlow(({ url, interactive }) => {
      opened.push(url);
      expect(interactive).toBe(true);
      return "https://testextensionid.chromiumapp.org/?code=c1";
    });
    const session = await signInWithWebAuthFlow(supabase, {
      provider: "github",
      scopes: "repo",
    });
    expect(session.refresh_token).toBe("r1");
    const opened0 = new URL(opened[0]!);
    expect(opened0.pathname).toBe("/auth/v1/authorize");
    expect(opened0.searchParams.get("provider")).toBe("github");
    expect(opened0.searchParams.get("redirect_to")).toBe(
      "https://testextensionid.chromiumapp.org/",
    );
    expect(opened0.searchParams.get("code_challenge")).toBeTruthy();
    const exchange = server.mock.calls.find(([u]) =>
      String(u).includes("grant_type=pkce"),
    );
    expect(JSON.parse(String(exchange![1]!.body))).toMatchObject({
      auth_code: "c1",
    });
    const saved = (await fake.storage.local.get(DEFAULT_SESSION_KEY))[
      DEFAULT_SESSION_KEY
    ];
    expect(JSON.parse(String(saved)).refresh_token).toBe("r1");
  });

  it("refuses tokens in the fragment unless asked, and takes them when asked", async () => {
    const supabase = client();
    const setSession = vi.spyOn(supabase.auth, "setSession").mockResolvedValue({
      data: { session: sessionJson(9), user: sessionJson(9).user },
      error: null,
    } as never);
    fake.webAuthFlow(
      () =>
        "https://testextensionid.chromiumapp.org/#access_token=a9&refresh_token=r9",
    );
    await expect(
      signInWithWebAuthFlow(supabase, { provider: "github" }),
    ).rejects.toThrow(/instead of a code/);
    await expect(
      signInWithWebAuthFlow(supabase, {
        authorizeUrl: "https://auth.example.com/",
      }),
    ).rejects.toThrow(/instead of a code/);
    expect(setSession).not.toHaveBeenCalled();
    fake.webAuthFlow(({ url }) => {
      expect(url).toBe(
        "https://auth.example.com/?to=https://testextensionid.chromiumapp.org/",
      );
      return "https://testextensionid.chromiumapp.org/#access_token=a9&refresh_token=r9";
    });
    const s = await signInWithWebAuthFlow(supabase, {
      authorizeUrl: (to) => `https://auth.example.com/?to=${to}`,
      allowImplicitTokens: true,
    });
    expect(s.refresh_token).toBe("r9");
    expect(setSession).toHaveBeenCalledWith({
      access_token: "a9",
      refresh_token: "r9",
    });
  });

  it("throws when cancelled, refused or sent somewhere else", async () => {
    const supabase = client();
    const go = () =>
      signInWithWebAuthFlow(supabase, { authorizeUrl: "https://a.test/" });
    fake.webAuthFlow(() => undefined);
    await expect(go()).rejects.toThrow(/cancelled/);
    fake.webAuthFlow(
      () =>
        "https://testextensionid.chromiumapp.org/?error=access_denied&error_description=Nope",
    );
    await expect(go()).rejects.toThrow("Nope");
    fake.webAuthFlow(() => "https://evil.test/?code=c1");
    await expect(go()).rejects.toThrow(/somewhere else/);
    fake.webAuthFlow(
      () => "https://testextensionid.chromiumapp.org.evil.test/?code=c1",
    );
    await expect(go()).rejects.toThrow(/somewhere else/);
    fake.webAuthFlow(() => "https://testextensionid.chromiumapp.org/");
    await expect(go()).rejects.toThrow(/no code/);
  });
});

describe("onExtensionSession", () => {
  it("follows a sign-in, a refresh and a sign-out made in another context", async () => {
    const worker = client();
    const panel = client();
    const seen: (string | null)[] = [];
    const stop = onExtensionSession(panel, (s) =>
      seen.push(s?.refresh_token ?? null),
    );
    await settle();
    expect(seen).toEqual([null]);

    // The worker signs in (the real client: code exchange, saved through chrome.storage).
    fake.webAuthFlow(() => "https://testextensionid.chromiumapp.org/?code=c1");
    await signInWithWebAuthFlow(worker, { provider: "github" });
    await settle();
    expect(seen).toEqual([null, "r1"]);

    // The worker's client refreshes and saves; then signs out.
    await saveElsewhere(2);
    await settle();
    await worker.auth.signOut({ scope: "local" });
    await settle();
    expect(seen).toEqual([null, "r1", "r2", null]);
    expect((await panel.auth.getSession()).data.session).toBeNull();

    stop();
    await saveElsewhere(3);
    await settle();
    expect(seen).toHaveLength(4);
  });

  it("never writes a session back, so a spent refresh token can't overwrite a newer one", async () => {
    const panel = client();
    await settle();
    const seen: (string | null)[] = [];
    onExtensionSession(panel, (s) => seen.push(s?.refresh_token ?? null));
    const set = vi.spyOn(fake.storage.local, "set");
    // Two refreshes elsewhere land before the panel's first read finishes.
    await saveElsewhere(2);
    await saveElsewhere(3);
    await settle();
    expect(seen.at(-1)).toBe("r3");
    expect(set).toHaveBeenCalledTimes(2); // only the other context's two saves
    const saved = (await fake.storage.local.get(DEFAULT_SESSION_KEY))[
      DEFAULT_SESSION_KEY
    ];
    expect(JSON.parse(String(saved)).refresh_token).toBe("r3");
  });
});

describe("onExtensionSession, edge cases", () => {
  it("reports a user update that keeps both tokens", async () => {
    await saveElsewhere(1);
    const panel = client();
    const seen: string[] = [];
    let fire: (event: string, s: unknown) => void = () => undefined;
    const real = panel.auth.onAuthStateChange.bind(panel.auth);
    vi.spyOn(panel.auth, "onAuthStateChange").mockImplementation((cb) => {
      fire = cb as typeof fire;
      return real(cb);
    });
    onExtensionSession(panel, (s) =>
      seen.push(`${s?.refresh_token} ${s?.user.user_metadata.name ?? ""}`),
    );
    await settle();
    const updated = {
      ...sessionJson(1),
      user: { ...sessionJson(1).user, user_metadata: { name: "Ada" } },
    };
    fire("USER_UPDATED", updated);
    expect(seen.at(-1)).toBe("r1 Ada");
  });

  it("keeps the last session when a read fails, and reads again on the next change", async () => {
    await saveElsewhere(1);
    const panel = client();
    const seen: (string | null)[] = [];
    onExtensionSession(panel, (s) => seen.push(s?.refresh_token ?? null));
    await settle();
    expect(seen).toEqual(["r1"]);
    const getSession = vi.spyOn(panel.auth, "getSession");
    getSession.mockResolvedValueOnce({
      data: { session: null },
      error: new Error("offline"),
    } as never);
    await saveElsewhere(2);
    await settle();
    expect(seen).toEqual(["r1"]);
    getSession.mockRejectedValueOnce(new Error("boom"));
    await saveElsewhere(3);
    await settle();
    await saveElsewhere(4);
    await settle();
    expect(seen).toEqual(["r1", "r4"]);
  });
});

describe("useExtensionSession", () => {
  it("reads the saved session, then follows another context signing out", async () => {
    await saveElsewhere(1);
    const panel = client();
    function Page() {
      const { session, ready } = useExtensionSession(panel);
      return (
        <p>
          {!ready ? "loading" : session ? session.refresh_token : "signed out"}
        </p>
      );
    }
    render(<Page />);
    expect(await screen.findByText("r1")).toBeTruthy();
    await act(async () => {
      await saveElsewhere(null);
      await settle();
    });
    expect(screen.getByText("signed out")).toBeTruthy();
  });
});
