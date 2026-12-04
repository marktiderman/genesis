/**
 * Sample images for section presets (a photo grid, a logo row), drawn inline
 * so a new section shows a picture, never a broken image, before its owner
 * uploads their own. A sample lives at a reserved site path; the renderer
 * swaps in the inline SVG, and the `sample-image` check flags one (blocking,
 * warning or off, as the app chooses).
 */

/** Where samples live: no upload is ever stored here. */
export const SAMPLE_IMAGE_PREFIX = "/_gs/sample/";

/** Before samples had their own paths, the presets pointed at files no site had. */
const LEGACY_SAMPLES: Readonly<Record<string, string>> = {
  "/photo-1.jpg": "photo",
  "/photo-2.jpg": "photo",
  "/photo-3.jpg": "photo",
  "/logo-partner.svg": "logo",
};

const svg = (body: string, w: number, h: number) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`)}`;

const SAMPLES: Readonly<Record<string, { src: string; width: number; height: number }>> = {
  // A grey frame with a sun and hills: a photo goes here.
  photo: {
    src: svg(
      `<rect width="800" height="800" fill="gainsboro"/><circle cx="560" cy="270" r="70" fill="silver"/><path d="M0 620 L250 360 L430 540 L560 420 L800 640 L800 800 L0 800 Z" fill="silver"/>`,
      800,
      800,
    ),
    width: 800,
    height: 800,
  },
  // A rounded grey mark: a logo goes here.
  logo: {
    src: svg(`<rect x="4" y="4" width="232" height="72" rx="14" fill="none" stroke="darkgray" stroke-width="4" stroke-dasharray="10 8"/><text x="120" y="50" font-family="system-ui, sans-serif" font-size="24" fill="gray" text-anchor="middle">Logo</text>`, 240, 80),
    width: 240,
    height: 80,
  },
};

const sampleName = (src: unknown): string | null => {
  if (typeof src !== "string") return null;
  if (src.startsWith(SAMPLE_IMAGE_PREFIX)) {
    const name = src.slice(SAMPLE_IMAGE_PREFIX.length).replace(/\.svg$/, "");
    return name in SAMPLES ? name : null;
  }
  return LEGACY_SAMPLES[src] ?? null;
};

/** Is this image a preset's sample, still waiting to be replaced? */
export function isSampleImage(src: unknown): boolean {
  return sampleName(src) !== null;
}

/** The inline picture to draw for a sample image, or null when the image is a real one. */
export function sampleImage(src: unknown): { src: string; width: number; height: number } | null {
  const name = sampleName(src);
  return name ? SAMPLES[name]! : null;
}

/** A preset's sample image path: `samplePath("photo")` → "/_gs/sample/photo.svg". */
export const samplePath = (name: "photo" | "logo") => `${SAMPLE_IMAGE_PREFIX}${name}.svg`;
