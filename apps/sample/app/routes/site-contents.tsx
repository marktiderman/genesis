// Site contents: every list this app has, generated from its code (genesis-ui SiteContents over the
// `virtual:genesis/site` manifest), with an admin's hide and show kept in this browser.
import manifest from "virtual:genesis/site";
import { useNavigate } from "react-router";
import { Settings } from "lucide-react";
import { Button } from "@marktiderman/genesis-ui";
import { SiteContents } from "@marktiderman/genesis-ui/data";
import { site } from "../lib/site-contents";

export default function SiteContentsPage() {
  const navigate = useNavigate();
  return (
    <SiteContents
      manifest={manifest}
      site={site}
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


