// One list's settings (SharePoint's list settings): genesis-ui ListSettings over the list's view,
// with its "Show in Site contents" switch.
import manifest from "virtual:genesis/site";
import { useMemo } from "react";
import { useNavigate, useParams } from "react-router";
import { Settings2 } from "lucide-react";
import { resolveSiteLists } from "@marktiderman/genesis-core/resource-view";
import { Button } from "@marktiderman/genesis-ui";
import { ListSettings, toggleSiteVisibility, useStoredSiteVisibility } from "@marktiderman/genesis-ui/data";
import { EmptyState } from "@marktiderman/genesis-ui/empty-state";
import { PageHeader } from "@marktiderman/genesis-ui/layout";
import { listPath, site, viewsById } from "../lib/site-contents";

export default function ListSettingsPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [visibility, setVisibility] = useStoredSiteVisibility();
  const list = useMemo(() => resolveSiteLists(manifest, site, visibility).find((l) => l.id === id), [id, visibility]);
  const codeHidden = useMemo(() => resolveSiteLists(manifest, site).find((l) => l.id === id)?.hidden ?? false, [id]);
  const view = viewsById[id];
  const opens = list ? listPath(list) : null;
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 md:px-8">
      <PageHeader
        title={list ? `${list.title} settings` : "List not found"}
        subtitle={list?.description}
        icon={Settings2}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate("/site-contents")}>
              Site contents
            </Button>
            {opens ? (
              <Button size="sm" onClick={() => navigate(opens)}>
                Open list
              </Button>
            ) : null}
          </div>
        }
      />
      {list && view ? (
        <ListSettings
          view={view}
          description={list.description}
          feature={list.feature?.title}
          siteVisibility={{ hidden: list.hidden, by: list.visibilityBy, onChange: (hidden) => setVisibility(toggleSiteVisibility(visibility, list, hidden, codeHidden)) }}
        />
      ) : (
        <EmptyState title={list ? "No view to describe" : "No such list"} description="Site contents lists every list this app has." />
      )}
    </div>
  );
}
