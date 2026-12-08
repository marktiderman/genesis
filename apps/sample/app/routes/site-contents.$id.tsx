// One list's page in Site contents (genesis-ui SiteListPage): the full ListSettings where the sample
// has the list's view in hand, and the "Show in Site contents" switch.
import { useNavigate, useParams } from "react-router";
import { SiteListPage } from "@marktiderman/genesis-ui/data";
import { listPath, useSite, viewsById } from "../lib/site-contents";

export default function ListSettingsPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { manifest, site, save, error } = useSite();
  return (
    <SiteListPage
      id={id}
      manifest={manifest}
      site={site}
      onHiddenChange={save}
      error={error}
      view={viewsById[id]}
      openPath={listPath}
      onOpenContents={() => navigate("/site-contents")}
      onOpenList={(to) => navigate(to)}
    />
  );
}
