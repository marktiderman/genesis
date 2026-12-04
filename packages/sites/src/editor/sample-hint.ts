/**
 * Sample text as a hint. While the selected section is sample content nobody
 * has edited (a `sample` preset just added, or a template's placeholder), its
 * text fields show their values greyed, as an empty field's hint: a click
 * starts empty, and the first keystroke replaces the sample instead of
 * landing in the middle of it. The section still holds the sample (the canvas
 * shows it, and the publish check holds it) until something is typed; after
 * the first edit every field shows its real value.
 */
import * as React from "react";
import { createUsePuck } from "@puckeditor/core";
import { isUneditedSample } from "./data";

const usePuck = createUsePuck();

/** The text to show as a field's hint instead of its value, or undefined when the value is real. */
export function sampleHint(value: unknown, sample: boolean): string | undefined {
  return sample && typeof value === "string" && value !== "" ? value : undefined;
}

/** `sampleHint` for a field of the section selected in the editor. */
export function useSampleHint(value: unknown): string | undefined {
  const selected = usePuck((s) => s.selectedItem);
  const sample = React.useMemo(() => isUneditedSample(selected as never), [selected]);
  return sampleHint(value, sample);
}
