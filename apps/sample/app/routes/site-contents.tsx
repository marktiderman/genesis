// Site contents: every list this app has, generated from its code (genesis-ui SiteContents over the
// site `useSite()` loads); Edit visibility saves to genesis.config.json in `vite dev`.
import { useNavigate, useSearchParams } from "react-router";
import { Settings } from "lucide-react";
import { Button } from "@marktiderman/genesis-ui";
import { SiteContents } from "@marktiderman/genesis-ui/data";
import { useSite } from "../lib/site-contents";

export default function SiteContentsPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { manifest, site, save, error } = useSite();
  return (
    <SiteContents
      key={params.get("edit") ?? "view"}
      manifest={manifest}
      error={error}
      site={site}
      onHiddenChange={save}
      defaultEditing={params.get("edit") === "hidden" ? ("hidden" as const) : params.has("edit")}
      onOpen={(list) => navigate(`/site-contents/${encodeURIComponent(list.id)}`)}
      toolbar={
        <Button variant="outline" size="sm" onClick={() => navigate("/site-settings")}>
          <Settings className="mr-2 h-4 w-4" />
          Site settings
        </Button>
      }
    />
  );
}
