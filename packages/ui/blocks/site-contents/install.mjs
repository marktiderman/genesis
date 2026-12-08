// The site-contents block's installer, run by `genesis add site-contents` (genesis-cli's install
// API, @marktiderman/genesis-cli/installer). It adds the registry's Vite plugin and the modules'
// types, one shared hook, the admin-only server route the live app loads the site from, the Site
// contents, list and Site settings screens behind the app's admin guard, and their menu entries:
// the same screens as the Genesis sample's (apps/sample/app/routes/site-*.tsx).

/** Each router's way to read a screen's parameter and search, and to go to a path. */
const ROUTERS = {
  "react-router": {
    imports: (needs) => [{ from: "react-router", names: [...(needs.go ? ["useNavigate"] : []), ...(needs.param ? ["useParams"] : []), ...(needs.search ? ["useSearchParams"] : [])] }],
    go: "const navigate = useNavigate();\nconst go = (to: string) => navigate(to);",
    param: (name) => `const { ${name} = "" } = useParams();`,
    search: "const [search] = useSearchParams();",
  },
  "tanstack-router": {
    // The menu's paths come from the manifest, not the route tree: pushed as they are.
    imports: (needs) => [{ from: "@tanstack/react-router", names: [...(needs.go ? ["useRouter"] : []), ...(needs.search ? ["useLocation"] : [])] }],
    go: "const router = useRouter();\nconst go = (to: string) => router.history.push(to);",
    param: (name) => `const { ${name} } = Route.useParams();`,
    search: "const search = new URLSearchParams(useLocation().searchStr);",
  },
};

/** A `~/` module as `lib/genesis-site.ts` imports it. */
const fromLib = (from) => (from.startsWith("~/lib/") ? `./${from.slice(6)}` : from.startsWith("~/") ? `../${from.slice(2)}` : from);

function hook(fetch) {
  const lines = fetch ? fetch.imports.map((i) => `import { ${(i.names ?? []).join(", ")} } from ${JSON.stringify(fromLib(i.from))};`) : [];
  return `// Site contents' two layers, loaded through genesisRegistry() (vite.config): the lists the
// registry found and the crafted layer (genesis.config.json's \`site\`). In \`vite dev\` from the dev
// server, with a save that writes genesis.config.json; in the live app from the admin-only
// /api/genesis/site route, read-only. Written by \`genesis add site-contents\`; it's the app's.
import { loadSite, setListsHidden } from "virtual:genesis/site";
import { createSiteStore } from "@marktiderman/genesis-ui/data";
${lines.join("\n")}${lines.length ? "\n" : ""}
export const useSite = createSiteStore(loadSite, setListsHidden${fetch ? `, { fetch: ${fetch.call} }` : ""});
`;
}

/** @type {import("@marktiderman/genesis-cli/installer").BlockInstaller} */
export default {
  supports: { routers: ["react-router", "tanstack-router"], bundlers: ["vite"] },
  install(app) {
    const r = ROUTERS[app.setup.router];
    const site = { from: "~/lib/genesis-site", names: ["useSite"] };
    app.addVitePlugin({ from: "@marktiderman/genesis-cli/vite", name: "genesisRegistry" });
    app.addTypes("@marktiderman/genesis-cli/site");
    app.addFile(app.source("lib/genesis-site.ts"), hook(app.fetch));
    // The live app's copy of the site, for its admins only (createSiteHandler: no source paths, nothing outside public).
    app.addServerRoute({
      path: "/api/genesis/site",
      title: "Site contents' lists, for the app's admins",
      admin: true,
      imports: [
        { from: "@marktiderman/genesis-core/resource-view", names: ["createSiteHandler"] },
        { from: "virtual:genesis/site/server", names: ["serverSite"] },
      ],
      handler: "createSiteHandler({ site: serverSite, authorize: {authorize} })",
    });
    app.addRoute({
      path: "/site-contents",
      title: "Site contents",
      admin: true,
      imports: [...r.imports({ go: true, search: true }), { from: "@marktiderman/genesis-ui", names: ["Button"] }, { from: "@marktiderman/genesis-ui/data", names: ["SiteContents"] }, site],
      body: `${r.go}
${r.search}
const edit = search.get("edit");
const { manifest, site, save, error } = useSite();
return (
  <SiteContents
    key={edit ?? "view"}
    manifest={manifest}
    error={error}
    site={site}
    onHiddenChange={save}
    defaultEditing={edit === "hidden" ? ("hidden" as const) : edit !== null}
    onOpen={(list) => go(\`/site-contents/\${encodeURIComponent(list.id)}\`)}
    toolbar={
      <Button variant="outline" size="sm" onClick={() => go("/site-settings")}>
        Site settings
      </Button>
    }
  />
);`,
    });
    app.addRoute({
      path: "/site-contents/:id",
      title: "List settings",
      admin: true,
      imports: [...r.imports({ go: true, param: true }), { from: "@marktiderman/genesis-ui/data", names: ["SiteListPage"] }, site],
      body: `${r.go}
${r.param("id")}
const { manifest, site, save, error } = useSite();
return <SiteListPage id={id} manifest={manifest} site={site} onHiddenChange={save} error={error} onOpenContents={() => go("/site-contents")} onOpenList={(to) => go(to)} />;`,
    });
    app.addRoute({
      path: "/site-settings",
      title: "Site settings",
      admin: true,
      imports: [...r.imports({ go: true }), { from: "@marktiderman/genesis-ui/data", names: ["SiteSettings"] }, site],
      body: `${r.go}
const { manifest, site } = useSite();
return <SiteSettings manifest={manifest} site={site} onOpenContents={(tab) => go(tab === "hidden" ? "/site-contents?edit=hidden" : "/site-contents")} />;`,
    });
    app.addMenuItem({ id: "site-contents", title: "Site contents", path: "/site-contents", admin: true });
    app.addMenuItem({ id: "site-settings", title: "Site settings", path: "/site-settings", admin: true });
    app.step("Run the dev server once (or genesis registry build) to generate the lists. Edit visibility saves to genesis.config.json's site block in vite dev; the live app shows it read-only, to its admins.");
  },
};
