"use client";

import { useMemo, type ReactNode } from "react";
import { listHiddenChange, resolveSiteLists, type ResourceView as AnyResourceView, type SiteDefinition, type SiteList, type SiteManifest } from "@marktiderman/genesis-core/resource-view";
import { FolderTree, Info, Settings2 } from "lucide-react";
import { fillMessage, useUiMessages } from "../../../messages";
import { EmptyState } from "../../patterns/empty-state";
import { PageHeader } from "../../layout/PageHeader";
import { SettingsRow } from "../../patterns/settings-row";
import { ToggleRow } from "../../patterns/toggle-row";
import { ResourceSettingsPage, type ResourceSettingsSection } from "../../resource/ResourceSettingsPage";
import { Button } from "../../ui/button";
import { ListSettings } from "../resource-view/ListSettings";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a view of any contract
type AnyView = AnyResourceView<any, any>;

export interface SiteListPageProps {
  /** The list's id: the route's param (`/site-contents/$id`). */
  id: string;
  /** From `useSite()`; `null` while it loads. */
  manifest: SiteManifest | null;
  site?: SiteDefinition | undefined;
  /** Saves the "Show in Site contents" switch (`useSite().save`); read-only without it. */
  onHiddenChange?: ((changes: Record<string, boolean | null>) => unknown) | null | undefined;
  /** Why the site didn't load (`useSite().error`). */
  error?: string | null | undefined;
  /**
   * The app's own view for this list, when it has one in hand: the page is then the full
   * `ListSettings` (columns, kinds, views, actions). Without it, what the manifest knows.
   */
  view?: AnyView | undefined;
  /** Back to Site contents. */
  onOpenContents?: (() => void) | undefined;
  /** Opens the list itself, at `openPath(list)`. */
  onOpenList?: ((path: string, list: SiteList) => void) | undefined;
  /** Where the list opens: default its menu entry, else the first route that renders it with no parameters. */
  openPath?: ((list: SiteList) => string | null) | undefined;
  /** More sections, after the standard ones. */
  sections?: readonly ResourceSettingsSection[] | undefined;
  className?: string | undefined;
}

/** A list's menu entry, else the first route rendering it that needs no parameter. */
export function siteListPath(list: SiteList): string | null {
  return list.menu?.[0]?.path ?? list.routes?.find((r) => !/[:$*]/.test(r)) ?? null;
}

const codes = (items: readonly string[] | undefined, none: string) =>
  items?.length ? (
    <span className="flex flex-wrap justify-end gap-1">
      {items.map((i) => (
        <code key={i} className="text-xs">
          {i}
        </code>
      ))}
    </span>
  ) : (
    <span className="text-muted-foreground">{none}</span>
  );

/**
 * One list's page in Site contents (SharePoint's list settings): its header, a way back and a way
 * in, and either the full `ListSettings` (when the app passes its `view`) or what the generated
 * manifest knows, with its "Show in Site contents" switch. What `/site-contents/$id` renders, in the
 * sample and in every app `genesis add site-contents` installs into.
 *
 * ```tsx
 * const { manifest, site, save, error } = useSite();
 * <SiteListPage id={id} manifest={manifest} site={site} onHiddenChange={save} error={error} onOpenContents={() => navigate("/site-contents")} onOpenList={(to) => navigate(to)} />
 * ```
 *
 * @stability Beta
 */
export function SiteListPage({ id, manifest, site, onHiddenChange, error, view, onOpenContents, onOpenList, openPath = siteListPath, sections: extra = [], className }: SiteListPageProps) {
  const m = useUiMessages().site;
  const list = useMemo(() => (manifest ? resolveSiteLists(manifest, site).find((l) => l.id === id) : undefined), [manifest, site, id]);
  const opens = list ? openPath(list) : null;
  const setHidden = onHiddenChange && list ? (hidden: boolean) => void onHiddenChange({ [list.id]: listHiddenChange(list, hidden) }) : null;
  const header = (
    <PageHeader
      title={list ? fillMessage(m.listSettings, { title: list.title }) : manifest ? m.listNotFound : m.contents}
      subtitle={list?.description}
      icon={Settings2}
      actions={
        <div className="flex gap-2">
          {onOpenContents ? (
            <Button variant="outline" size="sm" onClick={onOpenContents} testID="site-list-contents">
              <FolderTree className="mr-2 h-4 w-4" aria-hidden />
              {m.contents}
            </Button>
          ) : null}
          {list && opens && onOpenList ? (
            <Button size="sm" onClick={() => onOpenList(opens, list)} testID="site-list-open">
              {m.openList}
            </Button>
          ) : null}
        </div>
      }
    />
  );
  let body: ReactNode;
  if (!list) {
    body = <EmptyState title={error ?? (manifest ? m.listNotFound : m.loading)} description={manifest && !error ? m.listNotFoundAbout : undefined} />;
  } else if (view) {
    body = (
      <ListSettings
        view={view}
        description={list.description}
        feature={list.feature?.title}
        siteVisibility={{ hidden: list.hidden, hiddenByDefault: list.hiddenByDefault, onChange: setHidden }}
        sections={extra}
      />
    );
  } else {
    const general: ResourceSettingsSection = {
      id: "general",
      title: m.general,
      icon: <Info />,
      content: (
        <>
          <SettingsRow label={m.name}>{list.title}</SettingsRow>
          {list.description ? <SettingsRow label={m.about}>{list.description}</SettingsRow> : null}
          <SettingsRow label={m.kind}>{list.kind === "list" ? m.kindList : list.kind === "default" ? m.kindDefault : m.kindSystem}</SettingsRow>
          <SettingsRow label={m.feature}>{list.feature ? `${list.feature.title}${list.feature.confidence === "heuristic" ? "?" : ""}` : <span className="text-muted-foreground">{m.none}</span>}</SettingsRow>
          {list.table ? (
            <SettingsRow label={m.table}>
              <code className="text-sm">{list.table}</code>
            </SettingsRow>
          ) : null}
          {list.columns ? <SettingsRow label={m.columns}>{list.columns.toLocaleString()}</SettingsRow> : null}
          <SettingsRow label={m.menus}>{codes(list.menu?.map((e) => `${e.title} · ${e.path}`), m.none)}</SettingsRow>
          <SettingsRow label={m.routes}>{codes(list.routes, m.none)}</SettingsRow>
          {list.views?.length ? <SettingsRow label={m.otherViews}>{codes(list.views, m.none)}</SettingsRow> : null}
          {list.recordViews?.length ? <SettingsRow label={m.recordViews}>{codes(list.recordViews, m.none)}</SettingsRow> : null}
          {list.actions?.length ? <SettingsRow label={m.actions}>{codes(list.actions, m.none)}</SettingsRow> : null}
          <ToggleRow
            label={m.showInContents}
            description={m.showInContentsAbout}
            checked={!list.hidden}
            disabled={!setHidden}
            onCheckedChange={(on) => setHidden?.(!on)}
            testID="site-list-visibility"
          />
        </>
      ),
    };
    body = <ResourceSettingsPage sections={[general, ...extra]} />;
  }
  return (
    <div className={className ?? "mx-auto w-full max-w-5xl space-y-6 px-4 py-6 md:px-8"} data-slot="site-list-page">
      {header}
      {body}
    </div>
  );
}
