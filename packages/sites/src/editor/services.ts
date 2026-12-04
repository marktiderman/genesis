/**
 * What the editor's fields reach for that isn't in Puck's props: the store
 * and site (for uploads), the asset library, and the image picker. Provided
 * by `SiteEditor`; a field rendered outside it says so.
 */
import { createContext, useContext } from "react";
import type { Asset, AssetMeta, SiteStore } from "../core/store";

/** The host's asset library, beside the store's `putAsset` uploads. */
export interface EditorAssets {
  /** The images and files a site already has (shown in the picker's Library). */
  list?: (siteId: string) => Promise<Asset[]>;
  /** Upload, instead of the store's `putAsset` (for a host that stores files elsewhere). */
  upload?: (siteId: string, file: File, meta: AssetMeta) => Promise<Asset>;
  /** The largest upload, in bytes. Default 10 MB. */
  maxBytes?: number;
}

export interface PickedImage {
  src: string;
  alt: string;
  decorative?: boolean;
  width?: number;
  height?: number;
}

/** One form a form section can show: its slug (what the section stores) and its name. */
export interface FormOption {
  slug: string;
  title: string;
}

export interface EditorServices {
  siteId: string;
  /** The host's forms, for the form section's picker (without it, the slug is typed). */
  listForms?: () => Promise<readonly FormOption[]>;
  store: Pick<SiteStore, "putAsset">;
  assets?: EditorAssets;
  /**
   * Open the image picker; resolves with the choice, or null when cancelled. `altElsewhere`: the
   * field only takes the address and its alt text is a field of its own (a gallery photo), so the
   * picker doesn't ask for it.
   */
  pickImage(options?: { current?: PickedImage; altElsewhere?: boolean }): Promise<PickedImage | null>;
}

export const EditorServicesContext = createContext<EditorServices | null>(null);

export function useEditorServices(): EditorServices {
  const services = useContext(EditorServicesContext);
  if (!services) throw new Error("genesis-sites/editor: a field was rendered outside <SiteEditor>.");
  return services;
}
