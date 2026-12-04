/**
 * The site's 404 page: the page at `/404`, made and edited like any other
 * page, with the site's sections. A visitor to an address the site doesn't
 * have sees it (with `unknownPath: "not-found"`), with status 404 and
 * `noindex`; a site without one shows the built-in "Page not found" text.
 * It stays out of the sitemap and the menu's suggestions.
 */
import type { PageDoc, PageMeta } from "./schemas";

/** Where a site's 404 page lives. */
export const NOT_FOUND_PATH = "/404";

/** Is this the site's 404 page (the page at `/404`)? */
export function isNotFoundPage(page: Pick<PageMeta, "path">): boolean {
  return page.path === NOT_FOUND_PATH;
}

/** A starting 404 page: a heading, a line of copy and a button home. */
export function notFoundPageDoc(input: { title?: string } = {}): PageDoc {
  const title = input.title?.trim() || "Page not found";
  return {
    schemaVersion: 1,
    root: { props: { title: title.slice(0, 120) } },
    content: [
      {
        id: "not-found",
        type: "hero",
        v: 1,
        variant: "centered",
        props: {
          heading: title.slice(0, 90),
          body: "There's no page at this address. It may have moved.",
          primaryCta: { label: "Go to the home page", href: "/" },
        },
      },
    ],
    seo: { noindex: true },
  };
}
