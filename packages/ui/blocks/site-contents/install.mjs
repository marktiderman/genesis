// The site-contents block's installer, run by `genesis add site-contents` (genesis-cli's install
// API, @marktiderman/genesis-cli/installer). It adds the registry's Vite plugin and the module's
// types, one shared hook, and the Site contents and Site settings screens, in the app's own router.

/** How a screen navigates, in each router Genesis installs into. */
const NAVIGATE = {
  "react-router": { from: "react-router", go: (to) => `navigate(${to})` },
  "tanstack-router": { from: "@tanstack/react-router", go: (to) => `navigate({ to: ${to} })` },
};

const HOOK = `// Site contents' two layers, served by genesisRegistry() (vite.config): the lists the registry
// found (the default export) and the crafted layer (genesis.config.json's \`site\`), with a save
// in \`vite dev\` (null in a build). Written by \`genesis add site-contents\`.
import site, { siteDefinition, setListsHidden } from "virtual:genesis/site";
import { createSiteStore } from "@marktiderman/genesis-ui/data";

export const siteManifest = site;
export const useSite = createSiteStore(siteDefinition, setListsHidden);
`;

/** @type {import("@marktiderman/genesis-cli/installer").BlockInstaller} */
export default {
  supports: { routers: ["react-router", "tanstack-router"], bundlers: ["vite"] },
  install(app) {
    const nav = NAVIGATE[app.setup.router];
    app.addVitePlugin({ from: "@marktiderman/genesis-cli/vite", name: "genesisRegistry" });
    app.addTypes("@marktiderman/genesis-cli/site");
    app.addFile(app.source("lib/genesis-site.ts"), HOOK);
    app.addRoute({
      path: "/site-contents",
      title: "Site contents",
      signedIn: true,
      imports: [
        { from: nav.from, names: ["useNavigate"] },
        { from: "@marktiderman/genesis-ui", names: ["Button"] },
        { from: "@marktiderman/genesis-ui/data", names: ["SiteContents"] },
        { from: "~/lib/genesis-site", names: ["siteManifest", "useSite"] },
      ],
      body: `const navigate = useNavigate();
const { site, save } = useSite();
return (
  <SiteContents
    manifest={siteManifest}
    site={site}
    onHiddenChange={save ?? undefined}
    toolbar={
      <Button variant="outline" size="sm" onClick={() => ${nav.go('"/site-settings"')}}>
        Site settings
      </Button>
    }
  />
);`,
    });
    app.addRoute({
      path: "/site-settings",
      title: "Site settings",
      signedIn: true,
      imports: [
        { from: nav.from, names: ["useNavigate"] },
        { from: "@marktiderman/genesis-ui/data", names: ["SiteSettings"] },
        { from: "~/lib/genesis-site", names: ["siteManifest", "useSite"] },
      ],
      body: `const navigate = useNavigate();
const { site } = useSite();
return <SiteSettings manifest={siteManifest} site={site} onOpenContents={() => ${nav.go('"/site-contents"')}} />;`,
    });
    app.step("Put /site-contents and /site-settings behind your admin access rule, and add them to your settings menu: they show every list the app has.");
    app.step("Run the dev server once (or genesis registry build) to generate the lists; Edit visibility saves to genesis.config.json's site block in vite dev, and a build shows it read-only.");
  },
};
