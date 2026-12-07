"use client";

import type { ReactNode } from "react";
import { resolveSiteLists, siteCounts, type SiteDefinition, type SiteManifest, type SiteVisibility } from "@marktiderman/genesis-core/resource-view";
import { Compass, FolderTree, Info, Palette, ShieldCheck, Trash2 } from "lucide-react";
import { fillMessage, useUiMessages } from "../../../messages";
import { SettingsRow } from "../../patterns/settings-row";
import { ResourceSettingsPage, type ResourceSettingsSection } from "../../resource/ResourceSettingsPage";
import { Button } from "../../ui/button";

export interface SiteSettingsProps {
  manifest: SiteManifest;
  site?: SiteDefinition | undefined;
  /** An admin's Site contents choices (SiteContents' `visibility`). */
  visibility?: SiteVisibility | undefined;
  /** Clears an admin's choices: "Show them all". Hidden without it. */
  onResetVisibility?: (() => void) | undefined;
  /** Opens Site contents. */
  onOpenContents?: (() => void) | undefined;
  /** The app's own rows for each standard section; a section given nothing is left out. */
  features?: ReactNode;
  people?: ReactNode;
  look?: ReactNode;
  recycleBin?: ReactNode;
  /** More sections, after the standard ones. */
  sections?: readonly ResourceSettingsSection[] | undefined;
  className?: string | undefined;
}

/**
 * Site settings: one page for the whole app, the way a SharePoint site has its settings. General
 * and Site contents come from the code; Features and navigation, People and access, Look and the
 * Recycle bin are the app's own (it has the screens), each a section here when it gives one.
 * Like `ListSettings`, it goes inside the app's page layout (`SettingsPage`, `DashboardPage`).
 *
 * @stability Beta
 */
export function SiteSettings({ manifest, site, visibility = {}, onResetVisibility, onOpenContents, features, people, look, recycleBin, sections: extra = [], className }: SiteSettingsProps) {
  const m = useUiMessages().site;
  const counts = siteCounts(resolveSiteLists(manifest, site, visibility));
  const adminHidden = Object.values(visibility).filter(Boolean).length;
  const sections: ResourceSettingsSection[] = [
    {
      id: "general",
      title: m.general,
      icon: <Info />,
      description: m.generalAbout,
      content: (
        <>
          <SettingsRow label={m.siteName}>{site?.title ?? manifest.app ?? "—"}</SettingsRow>
          {manifest.app ? (
            <SettingsRow label={m.app}>
              <code className="text-sm">{manifest.app}</code>
            </SettingsRow>
          ) : null}
        </>
      ),
    },
    {
      id: "contents",
      title: m.contentsSection,
      icon: <FolderTree />,
      description: m.contentsSectionAbout,
      content: (
        <>
          <SettingsRow label={m.lists}>{counts.lists.toLocaleString()}</SettingsRow>
          <SettingsRow label={m.defaults}>{counts.defaults.toLocaleString()}</SettingsRow>
          <SettingsRow label={m.system}>{counts.system.toLocaleString()}</SettingsRow>
          <SettingsRow label={m.hidden}>
            <span className="flex items-center gap-3">
              {fillMessage(m.hiddenCount, { count: counts.hidden })}
              {onResetVisibility && adminHidden > 0 ? (
                <Button variant="outline" size="sm" onClick={onResetVisibility} testID="site-settings-show-all">
                  {m.showAll}
                </Button>
              ) : null}
            </span>
          </SettingsRow>
          <SettingsRow label={m.generated} description={m.generatedAbout}>
            {onOpenContents ? (
              <Button variant="outline" size="sm" onClick={onOpenContents} testID="site-settings-open-contents">
                {m.openContents}
              </Button>
            ) : null}
          </SettingsRow>
        </>
      ),
    },
    ...(features ? [{ id: "features", title: m.features, icon: <Compass />, description: m.featuresAbout, content: features }] : []),
    ...(people ? [{ id: "people", title: m.people, icon: <ShieldCheck />, description: m.peopleAbout, content: people }] : []),
    ...(look ? [{ id: "look", title: m.look, icon: <Palette />, description: m.lookAbout, content: look }] : []),
    ...(recycleBin ? [{ id: "recycle-bin", title: m.recycleBin, icon: <Trash2 />, description: m.recycleBinAbout, content: recycleBin }] : []),
    ...extra,
  ];
  return (
    <div className={className} data-slot="site-settings">
      <ResourceSettingsPage sections={sections} />
    </div>
  );
}
