// @feat:chrome-extensions
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { installChromeFake, type ChromeFake } from "../testing";
import {
  chromeSessionStorage,
  DEFAULT_SESSION_KEY,
  extensionAuthOptions,
  keepSessionSaved,
  signInWithWebAuthFlow,
  type AuthClient,
} from "../supabase";
import { useExtensionSession } from "../supabase/react";

let fake: ChromeFake;
beforeEach(() => {
  fake = installChromeFake();
});
afterEach(() => fake.uninstall());

const settle = () => new Promise((r) => setTimeout(r, 0));
const session = (n: number) =>
  ({
    access_token: `a${n}`,
    refresh_token: `r${n}`,
    user: { id: "u" },
  }) as unknown as Session;

/** Just enough of supabase-js's auth for these tests. */
function fakeClient(initial: Session | null = null) {
  let current = initial;
  const listeners = new Set<(e: AuthChangeEvent, s: Session | null) => void>();
  const emit = (event: AuthChangeEvent, s: Session | null) => {
    current = s;
    for (const l of listeners) l(event, s);
  };
  const auth = {
    getSession: vi.fn(async () => ({
      data: { session: current },
      error: null,
    })),
    onAuthStateChange: vi.fn(
      (l: (e: AuthChangeEvent, s: Session | null) => void) => {
        listeners.add(l);
        return {
          data: { subscription: { unsubscribe: () => listeners.delete(l) } },
        };
      },
    ),
    signInWithOAuth: vi.fn(
      async ({ options }: { options: { redirectTo: string } }) => ({
        data: {
          url: `https://auth.example.com/authorize?redirect_to=${encodeURIComponent(options.redirectTo)}`,
        },
        error: null,
      }),
    ),
    exchangeCodeForSession: vi.fn(async (code: string) => {
      const s = session(code === "c1" ? 1 : 0);
      emit("SIGNED_IN", s);
      return { data: { session: s, user: s.user }, error: null };
    }),
    setSession: vi.fn(
      async (t: { access_token: string; refresh_token: string }) => {
        const s = { ...session(0), ...t } as Session;
        emit("SIGNED_IN", s);
        return { data: { session: s, user: s.user }, error: null };
      },
    ),
    signOut: vi.fn(async () => {
      emit("SIGNED_OUT", null);
      return { error: null };
    }),
  };
  return { client: { auth } as unknown as AuthClient, auth, emit };
}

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

  it("gives createClient PKCE options that never read the page's address", () => {
    const options = extensionAuthOptions();
    expect(options).toMatchObject({
      storageKey: DEFAULT_SESSION_KEY,
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    });
  });
});

describe("signInWithWebAuthFlow", () => {
  it("opens the provider through Supabase and turns the code into a session", async () => {
    const { client, auth } = fakeClient();
    const opened: string[] = [];
    fake.webAuthFlow(({ url, interactive }) => {
      opened.push(url);
      expect(interactive).toBe(true);
      return "https://testextensionid.chromiumapp.org/?code=c1";
    });
    const s = await signInWithWebAuthFlow(client, {
      provider: "github",
      scopes: "repo",
    });
    expect(s.refresh_token).toBe("r1");
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: "github",
      options: expect.objectContaining({
        redirectTo: "https://testextensionid.chromiumapp.org/",
        skipBrowserRedirect: true,
        scopes: "repo",
      }),
    });
    expect(opened[0]).toContain(
      encodeURIComponent("https://testextensionid.chromiumapp.org/"),
    );
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("c1");
  });

  it("takes an authorizeUrl (or a function of the redirect) and an implicit flow's tokens", async () => {
    const { client, auth } = fakeClient();
    fake.webAuthFlow(({ url }) => {
      expect(url).toBe(
        "https://auth.example.com/?to=https://testextensionid.chromiumapp.org/",
      );
      return "https://testextensionid.chromiumapp.org/#access_token=a9&refresh_token=r9";
    });
    const s = await signInWithWebAuthFlow(client, {
      authorizeUrl: (to) => `https://auth.example.com/?to=${to}`,
    });
    expect(s.refresh_token).toBe("r9");
    expect(auth.setSession).toHaveBeenCalledWith({
      access_token: "a9",
      refresh_token: "r9",
    });
  });

  it("throws when cancelled, refused or sent somewhere else", async () => {
    const { client } = fakeClient();
    fake.webAuthFlow(() => undefined);
    await expect(
      signInWithWebAuthFlow(client, { authorizeUrl: "https://a.test/" }),
    ).rejects.toThrow(/cancelled/);
    fake.webAuthFlow(
      () =>
        "https://testextensionid.chromiumapp.org/?error=access_denied&error_description=Nope",
    );
    await expect(
      signInWithWebAuthFlow(client, { authorizeUrl: "https://a.test/" }),
    ).rejects.toThrow("Nope");
    fake.webAuthFlow(() => "https://evil.test/?code=c1");
    await expect(
      signInWithWebAuthFlow(client, { authorizeUrl: "https://a.test/" }),
    ).rejects.toThrow(/somewhere else/);
    fake.webAuthFlow(() => "https://testextensionid.chromiumapp.org/");
    await expect(
      signInWithWebAuthFlow(client, { authorizeUrl: "https://a.test/" }),
    ).rejects.toThrow(/no code/);
  });
});

describe("keepSessionSaved", () => {
  it("saves the session again on refresh, removes it on sign-out, and stops", async () => {
    const { client, emit } = fakeClient();
    const stop = keepSessionSaved(client);
    const read = async () =>
      (await fake.storage.local.get(DEFAULT_SESSION_KEY))[DEFAULT_SESSION_KEY];
    emit("TOKEN_REFRESHED", session(2));
    await settle();
    expect(JSON.parse(String(await read())).refresh_token).toBe("r2");
    emit("SIGNED_OUT", null);
    await settle();
    expect(await read()).toBeUndefined();
    stop();
    emit("TOKEN_REFRESHED", session(3));
    await settle();
    expect(await read()).toBeUndefined();
  });

  it("takes a session another context saved, and not its own", async () => {
    const worker = fakeClient(session(1));
    const page = fakeClient(session(1));
    keepSessionSaved(worker.client);
    keepSessionSaved(page.client);
    // The worker refreshes: the page takes the new refresh token.
    worker.emit("TOKEN_REFRESHED", session(2));
    await settle();
    await settle();
    expect(page.auth.setSession).toHaveBeenCalledWith({
      access_token: "a2",
      refresh_token: "r2",
    });
    expect(worker.auth.setSession).not.toHaveBeenCalled();
    // The page signs out: so does the worker.
    page.emit("SIGNED_OUT", null);
    await settle();
    expect(worker.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
});

describe("useExtensionSession", () => {
  it("reads the saved session, then follows sign-in and sign-out", async () => {
    const { client, emit } = fakeClient(session(1));
    function Page() {
      const { session: s, ready } = useExtensionSession(client);
      return <p>{!ready ? "loading" : s ? s.refresh_token : "signed out"}</p>;
    }
    render(<Page />);
    expect(await screen.findByText("r1")).toBeTruthy();
    act(() => emit("SIGNED_OUT", null));
    expect(screen.getByText("signed out")).toBeTruthy();
  });
});
