// Site settings: the whole app's settings on one page (genesis-ui SiteSettings), with Site contents'
// numbers from the generated manifest and the crafted layer in genesis.config.json.
import manifest from "virtual:genesis/site";
import { useNavigate } from "react-router";
import { Settings } from "lucide-react";
import { SiteSettings } from "@marktiderman/genesis-ui/data";
import { PageHeader } from "@marktiderman/genesis-ui/layout";
import { SettingsRow } from "@marktiderman/genesis-ui/settings-row";
import { useSite } from "../lib/site-contents";

export default function SiteSettingsPage() {
  const navigate = useNavigate();
  const { site } = useSite();
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 md:px-8">
      <PageHeader title="Site settings" subtitle="This app's lists, features, people and look, in one place." icon={Settings} />
      <SiteSettings
        manifest={manifest}
        site={site}
        onOpenContents={(tab) => navigate(tab === "hidden" ? "/site-contents?edit=hidden" : "/site-contents")}
        features={<SettingsRow label="Features">The sample's features page lists every one: /features</SettingsRow>}
        look={<SettingsRow label="Theme">Light, dark or the system's, from the header.</SettingsRow>}
      />
    </div>
  );
}
