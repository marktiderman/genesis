/**
 * What the editor's panels do to a site, as plain functions over a
 * `SiteStore`: check and publish, add, move, delete and reorder pages, and
 * the page templates. No React, so each is tested against the memory store.
 */
import { NOT_FOUND_PATH } from "../core/not-found";
import { PublishBlockedError, SiteConflictError, isConflict, prepareRelease, type PublishOptions, type SiteStore } from "../core/store";
import { applyCheckLevels, type SiteCheckLevels, type SiteIssue } from "../core/a11y";
import type { FormsResolver } from "../core/forms";
import type { FormOption } from "./services";
import type { SectionNode } from "../core/schemas";
import type { PageDoc, PageKind, PageMeta, Release } from "../core/schemas";
import { exampleBrands } from "../core/examples";
import { landingDirectory, landingDirectoryProblems, landingMoves, landingPath, landingSlugProblems } from "../core/landing";
import { notFoundPageDoc } from "../core/not-found";
import { landingPage, starterSite } from "../core/templates";
import type { BrandInput } from "../core/theme";
import { DEFAULT_RESERVED_PATHS, pagePathProblems, type ReservedPaths } from "../core/urls";

/** A store the editor can drive. `reorderPages` is optional: without it, page order is the store's. */
export type EditorSiteStore = SiteStore & {
  reorderPages?(siteId: string, pageIds: string[]): Promise<void>;
};

export interface SiteCheck {
  issues: SiteIssue[];
  /** No errors: the site can be published. */
  publishable: boolean;
}

/**
 * Run the publish checks on the drafts as they are now (accessibility,
 * contrast, placeholders, paths), without publishing: what the Publish
 * panel lists, errors first.
 *
 * @stability Beta
 */
/** The forms a site can show: the resolver that renders them, and the list the editor's picker offers. */
export type SiteFormsOptions = {
  forms?: FormsResolver;
  /**
   * The host's forms. When given, a form section's slug must be one of them: a resolver may embed
   * any well-formed slug, and the list is what the editor offers, so the check agrees with it.
   */
  listForms?: () => Promise<readonly FormOption[]>;
  /** The checks the app chooses (sample pictures, missing forms): each blocks, warns (the default) or is off. */
  checks?: SiteCheckLevels;
};

export async function checkSite(store: SiteStore, siteId: string, options: Pick<PublishOptions, "brand" | "reserved"> & SiteFormsOptions = {}): Promise<SiteCheck> {
  const draft = await store.getDraft(siteId);
  if (!draft) return { publishable: false, issues: [{ severity: "error", code: "no-site", message: `There's no site ${siteId}, or you can't edit it.` }] };
  const metas = await store.listPages(siteId);
  // In parallel: on a remote store each read is a round trip.
  const drafts = await Promise.all(metas.map((meta) => store.getPageDraft(meta.id)));
  const pages: { id: string; path: string; kind: PageKind; doc: PageDoc }[] = [];
  drafts.forEach((p, i) => {
    if (p) pages.push({ id: metas[i]!.id, path: p.path, kind: p.kind, doc: p.doc });
  });
  let issues: SiteIssue[];
  try {
    issues = prepareRelease(draft.site, pages, {
      reserved: options.reserved ?? DEFAULT_RESERVED_PATHS,
      ...(options.brand ? { brand: options.brand } : {}),
      ...(store.assetOrigin ? { assetOrigins: [store.assetOrigin] } : {}),
      ...(options.checks ? { checks: options.checks } : {}),
    }).issues;
  } catch (err) {
    if (!(err instanceof PublishBlockedError)) {
      // A draft that doesn't even form a snapshot (a schema the store let through): report it, don't throw.
      issues = [{ severity: "error", code: "invalid-draft", message: `The drafts can't be checked: ${(err as Error).message}` }];
    } else issues = err.issues;
  }
  if ((options.forms || options.listForms) && options.checks?.missingForms !== "off") {
    issues = [...issues, ...applyCheckLevels(await formIssues(options, siteId, draft.site, pages), options.checks)];
  }
  const sorted = [...issues].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1));
  return { issues: sorted, publishable: !sorted.some((i) => i.severity === "error") };
}

/** Form sections naming a form the host doesn't have: they'd publish as nothing (or as the host's "no such form"). */
async function formIssues({ forms, listForms }: SiteFormsOptions, siteId: string, site: { header: SectionNode[]; footer: SectionNode[] }, pages: { id: string; path: string; doc: PageDoc }[]): Promise<SiteIssue[]> {
  const found: { node: SectionNode; at: string; page?: { id: string; path: string } }[] = [];
  const collect = (nodes: readonly SectionNode[], at: string, page?: { id: string; path: string }) => {
    for (const node of nodes) if (!node.hidden && node.type === "form-embed") found.push({ node, at, ...(page ? { page } : {}) });
  };
  collect(site.header, "the site header");
  collect(site.footer, "the site footer");
  for (const p of pages) collect(p.doc.content, p.path, p);
  if (!found.length) return [];
  // The list, when the host gives one; a list that can't load leaves the resolver to decide.
  const listed = listForms ? await listForms().then((l) => new Set(l.map((f) => f.slug)), () => null) : null;
  const results = await Promise.all(
    found.map(async ({ node, at, page }) => {
      const slug = typeof node.props.form === "string" ? node.props.form : "";
      const known = !slug
        ? false
        : listed
          ? listed.has(slug)
          : forms
            ? Boolean(await Promise.resolve(forms(slug, { siteId, pagePath: page?.path ?? "/", mode: "live" })).catch(() => null))
            : true;
      if (known) return null;
      const issue: SiteIssue = {
        severity: "error",
        code: "form-missing",
        sectionId: node.id,
        ...(page ? { pageId: page.id, path: page.path } : {}),
        message: slug ? `${at}: the form section shows “${slug}”, and there's no form by that name. Pick one of your forms in it.` : `${at}: the form section has no form. Pick one of your forms in it.`,
      };
      return issue;
    }),
  );
  return results.filter((i): i is SiteIssue => i !== null);
}

/** Publish after checking: a site with errors is refused before the store is asked. */
export async function publishSite(store: SiteStore, siteId: string, options: { brand: BrandInput; note?: string; reserved?: ReservedPaths } & SiteFormsOptions): Promise<{ release: Release } | { blocked: SiteIssue[] }> {
  const check = await checkSite(store, siteId, options);
  if (!check.publishable) return { blocked: check.issues };
  try {
    const release = await store.publish(siteId, {
      brand: options.brand,
      ...(options.note?.trim() ? { note: options.note.trim() } : {}),
      ...(options.reserved ? { reserved: options.reserved } : {}),
      ...(options.checks ? { checks: options.checks } : {}),
    });
    return { release };
  } catch (err) {
    if (err instanceof PublishBlockedError) return { blocked: err.issues };
    throw err;
  }
}

/** Why a path can't be a page's here (empty when it can): the pattern, reserved paths, and pages already there. */
export function pathProblems(path: string, pages: readonly Pick<PageMeta, "id" | "path">[], options: { reserved?: ReservedPaths; except?: string; notFoundPage?: boolean } = {}): string[] {
  const problems = pagePathProblems(path, options.reserved ?? DEFAULT_RESERVED_PATHS);
  // The page at /404 is the site's 404 page: it is made as one (Page not found), never by giving a page that address.
  if (path === NOT_FOUND_PATH && !options.notFoundPage) problems.push(`${NOT_FOUND_PATH} is the site's 404 page: make it under Page not found.`);
  if (pages.some((p) => p.path === path && p.id !== options.except)) problems.push(`A page is already at ${path}.`);
  return problems;
}

/** A page's title as a path segment: "Our services" → "/our-services". */
export function slugify(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return `/${slug || "page"}`;
}

/**
 * Move a page to a new address. The store writes a 301 from the old path
 * (and rewrites older redirects, so there are no chains). Refuses the home
 * page, reserved paths and a path another page has, before asking the store.
 */
export async function renamePage(store: SiteStore, pageId: string, path: string, options: { reserved?: ReservedPaths } = {}): Promise<PageMeta> {
  const current = await store.getPageDraft(pageId);
  if (!current) throw new Error("That page no longer exists.");
  if (current.path === "/") throw new Error("The home page stays at /.");
  const pages = await store.listPages(current.siteId);
  const problems = pathProblems(path, pages, { ...options, except: pageId });
  if (problems.length) throw new Error(problems.join(" "));
  return store.movePage(pageId, path);
}

/** A page a person can start from. */
export interface PageTemplate {
  id: string;
  label: string;
  description: string;
  kind: PageKind;
  doc(input: { title: string; brand: BrandInput }): PageDoc;
}

const blank = (title: string): PageDoc => ({ schemaVersion: 1, root: { props: { title } }, content: [] });

/**
 * The page templates: a blank page, the one-click landing page from the
 * brand, the 404 page, the blog (the post page), and each page of the
 * starter site (about, contact) after its home page. The Add page dialog
 * offers all but the landing page (made under Landing pages) and the 404
 * page (made under Page not found).
 *
 * @stability Beta
 */
export function pageTemplates(): PageTemplate[] {
  const templates: PageTemplate[] = [
    { id: "blank", label: "Blank page", description: "Start empty and add sections.", kind: "page", doc: ({ title }) => blank(title) },
    {
      id: "landing",
      label: "Landing page from your brand",
      description: "A hero, what you offer, quotes and a call to action, in one click.",
      kind: "landing",
      doc: ({ title, brand }) => {
        const doc = landingPage({ brand, message: { headline: title } }).pages[0]!.doc;
        return { ...doc, root: { props: { ...doc.root.props, title } } };
      },
    },
    {
      id: "not-found",
      label: "404 page",
      description: "What a visitor sees at an address the site doesn't have.",
      kind: "page",
      doc: ({ title }) => notFoundPageDoc({ title }),
    },
  ];
  templates.push({
    id: "blog",
    label: "Blog",
    description: "The page your posts live on: their list here, and each post at its own address below it. A site has one.",
    kind: "post",
    doc: ({ title }) => ({
      schemaVersion: 1,
      root: { props: { title } },
      content: [
        { id: "post", type: "post-body", v: 1, variant: "article", props: {} },
        { id: "posts", type: "blog-list", v: 1, variant: "grid", props: { heading: "Latest posts", perPage: 9 } },
      ],
    }),
  });
  const starter = starterSite({ brand: exampleBrands.riverside, message: { headline: "Your headline" } });
  for (const page of starter.pages.slice(1)) {
    const name = page.doc.root.props.title;
    templates.push({
      id: `starter${page.path.replace(/\//g, "-")}`,
      label: `${name} page`,
      description: `The starter site's ${name.toLowerCase()} page.`,
      kind: page.kind,
      doc: ({ title, brand }) => {
        const fresh = starterSite({ brand, message: { headline: title } }).pages.find((p) => p.path === page.path)!.doc;
        return { ...fresh, root: { props: { ...fresh.root.props, title } } };
      },
    });
  }
  return templates;
}

/**
 * Move one page up or down the list (through `reorderPages`, when the store has it). `within`
 * limits the list being reordered (the Pages panel's own pages, not the landing pages): the page
 * swaps with the next one that passes it.
 */
export async function movePageInList(store: EditorSiteStore, siteId: string, pageId: string, by: -1 | 1, options: { within?: (page: PageMeta) => boolean } = {}): Promise<PageMeta[]> {
  if (!store.reorderPages) throw new Error("This store keeps pages in its own order.");
  const pages = await store.listPages(siteId);
  const i = pages.findIndex((p) => p.id === pageId);
  let j = i + by;
  if (options.within) while (j >= 0 && j < pages.length && !options.within(pages[j]!)) j += by;
  if (i < 0 || j < 0 || j >= pages.length) return pages;
  const ids = pages.map((p) => p.id);
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  await store.reorderPages(siteId, ids);
  return store.listPages(siteId);
}

// ── Landing pages ─────────────────────────────────────────────────────────────

/**
 * Make a landing page: the brand's landing page template (kind `landing`) at
 * `<directory>/<slug>`, under the site's landing directory. It isn't added to
 * the menu. Refuses a slug, reserved path or taken address before asking the
 * store.
 *
 * @stability Beta
 */
export async function createLandingPage(store: SiteStore, siteId: string, input: { title: string; slug: string; brand: BrandInput; reserved?: ReservedPaths; defaultDirectory?: string }): Promise<PageMeta> {
  const title = input.title.trim();
  if (!title) throw new Error("Give the landing page a title.");
  const draft = await store.getDraft(siteId);
  if (!draft) throw new Error(`There's no site ${siteId}, or you can't edit it.`);
  const directory = landingDirectory(draft.site, input.defaultDirectory);
  const path = landingPath(directory, input.slug);
  const problems = landingSlugProblems(directory, input.slug, input.reserved ?? DEFAULT_RESERVED_PATHS);
  if ((await store.listPages(siteId)).some((p) => p.path === path)) problems.push(`A page is already at ${path}.`);
  if (problems.length) throw new Error(problems.join(" "));
  const template = pageTemplates().find((t) => t.id === "landing")!;
  return store.createPage(siteId, { path, kind: "landing", doc: template.doc({ title, brand: input.brand }) });
}

/**
 * Give a landing page a new slug under the site's landing directory (a page
 * outside the directory moves into it). The old address redirects (301), as
 * for any page move.
 *
 * @stability Beta
 */
export async function moveLandingPage(store: SiteStore, pageId: string, slug: string, options: { reserved?: ReservedPaths; defaultDirectory?: string } = {}): Promise<PageMeta> {
  const current = await store.getPageDraft(pageId);
  if (!current) throw new Error("That page no longer exists.");
  const draft = await store.getDraft(current.siteId);
  if (!draft) throw new Error("You can't edit this site.");
  const directory = landingDirectory(draft.site, options.defaultDirectory);
  const problems = landingSlugProblems(directory, slug, options.reserved ?? DEFAULT_RESERVED_PATHS);
  if (problems.length) throw new Error(problems.join(" "));
  return renamePage(store, pageId, landingPath(directory, slug), options.reserved ? { reserved: options.reserved } : {});
}

/**
 * Change where new landing pages go (`site.landing.directory`). With
 * `movePages`, every landing page under the old directory moves to the same
 * slug under the new one, and its old address redirects (301); every new
 * address is checked before anything moves. Without it, existing pages keep
 * their addresses and only new landing pages use the new directory.
 *
 * The moves and the save are separate store calls, not one transaction. If
 * one fails partway, it throws a `LandingDirectoryError` whose `moved` lists
 * the pages that already moved (its message names them); running the same
 * change again finishes it (the pages still under the old directory move,
 * and the directory is saved). The final save re-reads the site and tries
 * once more when someone saved it meanwhile, then throws
 * `SiteConflictError` (as the `cause` of a `LandingDirectoryError` when
 * pages had already moved).
 *
 * A move onto the old address of another landing page that is also moving
 * is refused before anything moves: that address must keep redirecting to
 * the page that had it.
 *
 * @stability Beta
 */
export async function setLandingDirectory(store: SiteStore, siteId: string, directory: string, options: { movePages?: boolean; reserved?: ReservedPaths; defaultDirectory?: string } = {}): Promise<{ directory: string; moved: PageMeta[] }> {
  const reserved = options.reserved ?? DEFAULT_RESERVED_PATHS;
  const problems = landingDirectoryProblems(directory, reserved);
  if (problems.length) throw new Error(problems.join(" "));
  const before = await store.getDraft(siteId);
  if (!before) throw new Error(`There's no site ${siteId}, or you can't edit it.`);
  const moved: PageMeta[] = [];
  const partly = (err: unknown) => (moved.length ? new LandingDirectoryError(moved, err) : err);
  if (options.movePages) {
    const pages = await store.listPages(siteId);
    const moves = landingMoves(pages, landingDirectory(before.site, options.defaultDirectory), directory);
    const moving = new Set(moves.map((m) => m.page.id));
    const staying = pages.filter((p) => !moving.has(p.id));
    const errors = moves.flatMap((m) => pathProblems(m.path, staying, { reserved }));
    // An old address of a moving page must keep redirecting to it: another page can't take it over.
    const leaving = new Set(moves.map((m) => m.page.path));
    for (const m of moves) if (leaving.has(m.path)) errors.push(`${m.path} is the old address of another landing page, and must keep redirecting to it.`);
    if (errors.length) throw new Error(`The landing pages can't move to ${directory}: ${[...new Set(errors)].join(" ")}`);
    for (const m of moves) {
      try {
        moved.push(await store.movePage(m.page.id, m.path));
      } catch (err) {
        throw partly(err);
      }
    }
  }
  // Moves write redirects into the site document: save on top of what they left, and once more if someone saved meanwhile.
  for (let attempt = 0; ; attempt++) {
    const draft = attempt === 0 && !moved.length ? before : await store.getDraft(siteId);
    if (!draft) throw partly(new Error(`There's no site ${siteId}, or you can't edit it.`));
    let saved;
    try {
      saved = await store.saveSiteDraft(siteId, draft.rev, { ...draft.site, landing: { ...draft.site.landing, directory } });
    } catch (err) {
      throw partly(err);
    }
    if (!isConflict(saved)) break;
    if (attempt >= 1) throw moved.length ? partly(new SiteConflictError()) : new SiteConflictError();
  }
  return { directory, moved };
}

/**
 * `setLandingDirectory` stopped after moving some landing pages: `moved`
 * lists them (their old addresses already redirect), and `cause` is what
 * stopped it. Running the same change again finishes it.
 *
 * @stability Beta
 */
export class LandingDirectoryError extends Error {
  constructor(
    readonly moved: PageMeta[],
    cause: unknown,
  ) {
    super(`Moved ${moved.map((m) => m.path).join(", ")}, then stopped: ${(cause as Error)?.message ?? String(cause)} Change the directory to the same place again to finish.`, { cause });
    this.name = "LandingDirectoryError";
  }
}
