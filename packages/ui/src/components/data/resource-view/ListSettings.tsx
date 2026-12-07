"use client";

import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { keyFields, useViewer, type ResourceContract } from "@marktiderman/genesis-core";
import type { AnyRecordView, ResourceView as ResourceViewDef } from "@marktiderman/genesis-core/resource-view";
import { Columns3, Compass, Database, History, Info, LayoutList, ShieldCheck, Tags, Trash2, Zap } from "lucide-react";
import { fillMessage, useUiMessages } from "../../../messages";
import { SettingsRow } from "../../patterns/settings-row";
import { ToggleRow } from "../../patterns/toggle-row";
import { Chip } from "../../resource/chip";
import { ResourceSettingsPage, type ResourceSettingsSection } from "../../resource/ResourceSettingsPage";
import { Button } from "../../ui/button";
import { useResourceViewDefaults } from "./defaults";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any contract and row, by design
type AnyView = ResourceViewDef<ResourceContract<any>, any>;

export interface ListSettingsProps {
  /** The list's view: the app's own, or `toDefaultView(contract)` from genesis-core. */
  view: AnyView;
  /** Its record page, listed under Views (`toDefaultRecordView`, or the app's own). */
  recordView?: AnyRecordView | undefined;
  /** What the list is for, under General. */
  description?: ReactNode | undefined;
  /** The feature that owns it, under General. */
  feature?: ReactNode | undefined;
  /** The Navigation section: the owning feature's on/off switch, and where the list shows. */
  navigation?: ReactNode | undefined;
  /**
   * The list's place in Site contents (SiteContents): a "Show in Site contents" switch under
   * Navigation, read-only without `onChange` (a build, where genesis.config.json isn't written).
   * `hiddenByDefault`: off with nothing said (a system table).
   */
  siteVisibility?: { hidden: boolean; hiddenByDefault?: boolean | undefined; onChange?: ((hidden: boolean) => void) | null | undefined } | undefined;
  /** The "Who can see and edit" section: the app says who, from its access rules and the database's. */
  describeAccess?: ((view: AnyView) => ReactNode) | undefined;
  /** The Recycle bin section: the bin, filtered to this list. */
  recycleBin?: ReactNode | undefined;
  /** The History section: the list's audit trail. */
  history?: ReactNode | undefined;
  /** Shows "Open in grid" under Data (genesis-data's grid, which this package can't import). */
  onOpenGrid?: (() => void) | undefined;
  /** More sections, after the standard ones (a package's or the app's own). */
  sections?: readonly ResourceSettingsSection[] | undefined;
  className?: string | undefined;
}

/**
 * The standard settings page every list gets, from its view alone (SharePoint's list settings):
 * General, Columns (each with its field type), Kinds, Views (with people's saved views), Actions,
 * then the sections the app fills: Navigation, Who can see and edit, Recycle bin, History and Data.
 * Read-only: a migration changes the columns, the app its views and actions. A section the app
 * gives nothing for is left out.
 *
 * ```tsx
 * <ListSettings view={toDefaultView(contracts["public.courses"])} onOpenGrid={() => openGrid("courses")} />
 * ```
 *
 * Built on `ResourceSettingsPage`. @stability Beta
 */
export function ListSettings({
  view,
  recordView,
  description,
  feature,
  navigation,
  siteVisibility,
  describeAccess,
  recycleBin,
  history,
  onOpenGrid,
  sections: extra,
  className,
}: ListSettingsProps) {
  const m = useUiMessages().resourceSettings;
  const viewer = useViewer();
  const base = useResourceViewDefaults().savedViews ?? undefined;
  const store = base?.forViewer ? base.forViewer(viewer.id) : base;
  // The same query the list's saved-view menu runs, so the two share one answer.
  const saved = useQuery({
    queryKey: ["__genesis_saved_views", view.resource, viewer.id],
    queryFn: async () => [...(await store!.list(view.resource))],
    enabled: !!store,
  });

  const contract = view.contract;
  const fields = contract.fields.filter((f) => f.permissions?.read !== false);
  const enums = fields.filter((f) => f.enumValues?.length);
  const actions = view.actions();
  const exportPlan = view.exportPlan();
  const access = describeAccess?.(view);

  const sections: ResourceSettingsSection[] = [
    {
      id: "general",
      title: m.general,
      icon: <Info />,
      description: m.generalAbout,
      content: (
        <>
          <SettingsRow label={m.name}>{view.title}</SettingsRow>
          <SettingsRow label={m.resource}>
            <code className="text-sm">{view.resource}</code>
          </SettingsRow>
          <SettingsRow label={m.rowCalled}>{fillMessage(m.rowNouns, { one: view.noun, many: view.nounPlural })}</SettingsRow>
          {(description ?? contract.description) ? <SettingsRow label={m.description}>{description ?? contract.description}</SettingsRow> : null}
          {feature ? <SettingsRow label={m.feature}>{feature}</SettingsRow> : null}
          <SettingsRow label={m.key}>{keyFields(contract).map((k) => view.label(k)).join(", ")}</SettingsRow>
          {view.labelField ? <SettingsRow label={m.labelField}>{view.label(view.labelField)}</SettingsRow> : null}
        </>
      ),
    },
    {
      id: "columns",
      title: m.columns,
      icon: <Columns3 />,
      description: m.columnsAbout,
      content: fields.map((f) => {
        const facts = f as typeof f & { readOnly?: boolean; sensitive?: boolean };
        const required = !f.optional && !f.nullable && !f.hasDefault && !f.generated;
        return (
          <SettingsRow
            key={f.name}
            label={view.label(f.name)}
            description={[f.name, f.dbType ?? f.type].join(" · ")}
            testID={`resource-settings-column-${f.name}`}
          >
            <div className="flex flex-wrap justify-end gap-1">
              <Chip tone="info">{m.fieldTypes[view.display(f.name)]}</Chip>
              {required ? <Chip tone="muted">{m.required}</Chip> : null}
              {f.generated || facts.readOnly ? <Chip tone="muted">{m.readOnly}</Chip> : null}
              {facts.sensitive ? <Chip tone="warning">{m.sensitive}</Chip> : null}
              {f.references ? <Chip tone="muted">{fillMessage(m.linksTo, { resource: f.references.resource })}</Chip> : null}
            </div>
          </SettingsRow>
        );
      }),
    },
    ...(enums.length
      ? [
          {
            id: "kinds",
            title: m.kinds,
            icon: <Tags />,
            description: m.kindsAbout,
            content: enums.map((f) => (
              <SettingsRow key={f.name} label={view.label(f.name)} testID={`resource-settings-kind-${f.name}`}>
                <div className="flex flex-wrap justify-end gap-1">
                  {f.enumValues!.map((v) => (
                    <Chip key={v} tone="muted">
                      {view.valueLabel(f.name, v)}
                    </Chip>
                  ))}
                </div>
              </SettingsRow>
            )),
          },
        ]
      : []),
    {
      id: "views",
      title: m.views,
      icon: <LayoutList />,
      description: m.viewsAbout,
      content: (
        <>
          <SettingsRow label={m.allItems} description={fillMessage(m.viewTypes, { types: view.types().join(", ") })}>
            {view.title}
          </SettingsRow>
          {recordView ? <SettingsRow label={m.recordPage} description={m.recordPageAbout}>{recordView.sections.map((s) => s.label).join(", ") || null}</SettingsRow> : null}
          <SettingsRow
            label={m.savedViews}
            // Off, loading, failed and empty are four states: "none yet" only after a read that found none.
            description={!store ? m.savedViewsOff : saved.isError ? m.savedViewsFailed : saved.isPending ? m.savedViewsLoading : saved.data?.length ? undefined : m.noSavedViews}
            testID="resource-settings-saved-views"
          >
            {saved.data?.length ? (
              <div className="flex flex-wrap justify-end gap-1">
                {saved.data.map((s) => (
                  <Chip key={s.id} tone={s.scope === "team" ? "info" : "muted"}>
                    {s.name}
                  </Chip>
                ))}
              </div>
            ) : null}
          </SettingsRow>
        </>
      ),
    },
    ...(actions.length
      ? [
          {
            id: "actions",
            title: m.actions,
            icon: <Zap />,
            description: m.actionsAbout,
            content: actions.map((a) => (
              <SettingsRow key={a.name} label={a.label} description={a.description}>
                <div className="flex flex-wrap justify-end gap-1">
                  {a.destructive ? <Chip tone="danger">{m.destructive}</Chip> : null}
                  {a.bulk ? <Chip tone="muted">{m.bulk}</Chip> : null}
                </div>
              </SettingsRow>
            )),
          },
        ]
      : []),
    ...(navigation !== undefined || siteVisibility
      ? [
          {
            id: "navigation",
            title: m.navigation,
            icon: <Compass />,
            description: m.navigationAbout,
            content: (
              <>
                {siteVisibility ? (
                  <ToggleRow
                    label={m.showInSite}
                    description={siteVisibility.hiddenByDefault && siteVisibility.hidden ? m.offByDefault : m.showInSiteAbout}
                    checked={!siteVisibility.hidden}
                    onCheckedChange={(on) => siteVisibility.onChange?.(!on)}
                    disabled={!siteVisibility.onChange}
                    testID="list-settings-show-in-site"
                  />
                ) : null}
                {navigation}
              </>
            ),
          },
        ]
      : []),
    ...(access !== undefined && access !== null ? [{ id: "access", title: m.access, icon: <ShieldCheck />, description: m.accessAbout, content: access }] : []),
    ...(recycleBin !== undefined ? [{ id: "recycle-bin", title: m.recycleBin, icon: <Trash2 />, description: m.recycleBinAbout, content: recycleBin }] : []),
    ...(history !== undefined ? [{ id: "history", title: m.history, icon: <History />, description: m.historyAbout, content: history }] : []),
    {
      id: "data",
      title: m.data,
      icon: <Database />,
      description: m.dataAbout,
      content: (
        <>
          <SettingsRow label={m.exportCsv}>{exportPlan ? m.on : m.off}</SettingsRow>
          {onOpenGrid ? (
            <SettingsRow label={m.openInGrid} description={m.openInGridAbout}>
              <Button variant="outline" onClick={onOpenGrid} data-testid="resource-settings-open-grid">
                {m.openInGrid}
              </Button>
            </SettingsRow>
          ) : null}
        </>
      ),
    },
    ...(extra ?? []),
  ];

  return <ResourceSettingsPage sections={sections} {...(className ? { className } : {})} />;
}
