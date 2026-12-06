// Free by default: a working list and record page for any resource contract, with no view written.
// A new table is a list the day its contract exists (an all-items view, display and edit forms);
// an app's own view, when it writes one, takes its place. Both are ordinary defineView and
// defineRecordView results, so every renderer, saved view and setting works on them unchanged.

import type { DataRow, FieldSchema, ResourceContract } from "../schema/types";
import { keyFields } from "../schema/keys";
import { defineView, valueText } from "./define-view";
import { defineRecordView, type RecordView, type RecordViewDefinition } from "./record-view";
import type { FieldNameOf, ResourceView, RowOf, ViewDefinition, ViewFilter, ViewSegment } from "./types";

/** A field named like a lifecycle: the one whose values make the list's tabs, when it has one. */
const LIFECYCLE = ["status", "state", "stage"];
/** The most values a field may have to become tabs; more would crowd the bar (it stays a filter). */
const MAX_SEGMENTS = 8;
const SEGMENT_ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;

type Facts = FieldSchema & { readonly sensitive?: boolean };

/** Whether a field may be offered to narrow a list: readable, not sensitive, not the key or scope. */
/** Whether a person may see a field on a record page: not a key or scope field, not sensitive, readable. */
function displayable(field: Facts, hidden: ReadonlySet<string>): boolean {
  return !hidden.has(field.name) && !field.sensitive && field.permissions?.read !== false;
}

/** A field a list can narrow by (a tab, a filter): one it displays, holding one value, not a list. */
function narrowable(field: Facts, hidden: ReadonlySet<string>): boolean {
  return displayable(field, hidden) && !field.array;
}

/** The field whose values become tabs: a lifecycle-named enum first, else the first enum. */
function segmentField(fields: readonly Facts[], hidden: ReadonlySet<string>): Facts | undefined {
  const enums = fields.filter((f) => narrowable(f, hidden) && (f.enumValues?.length ?? 0) >= 2 && f.enumValues!.length <= MAX_SEGMENTS);
  return enums.find((f) => LIFECYCLE.includes(f.name)) ?? enums[0];
}

/** A tab per value, after "All"; none when a value can't be a tab's id (it would go missing). */
function segmentsFor(field: Facts | undefined, labels: Readonly<Record<string, string>> | undefined): ViewSegment[] {
  if (!field) return [];
  const segments: ViewSegment[] = [{ id: "all", label: "All" }];
  for (const value of field.enumValues!) {
    const id = value.toLowerCase();
    if (!SEGMENT_ID.test(id) || segments.some((s) => s.id === id)) return [];
    segments.push({ id, label: valueText(labels, value), where: { [field.name]: value } });
  }
  return segments;
}

/**
 * The view a resource gets with nothing written (G1: it is `defineView`'s own defaults, plus what a
 * contract alone says):
 *
 * - every column `defineView` derives (every field but the key, scope, sensitive values and links);
 * - tabs from its lifecycle enum (`status`, `state` or `stage`, else its first enum, with up to
 *   eight values), "All" first;
 * - a choice filter for each other enum and yes/no field;
 * - Export CSV;
 * - a create and edit form of every writable field (`defineView`'s default form).
 *
 * `definition` is merged over the derived one, key by key, so an app can name tones or labels
 * without writing the rest. An app's own view replaces this one outright: `ownView ?? toDefaultView(contract)`.
 *
 * ```ts
 * const view = toDefaultView(contracts["public.courses"]);
 * <ResourceView view={view} />
 * ```
 *
 * @stability Beta
 */
export function toDefaultView<C extends ResourceContract, Row extends DataRow = RowOf<C>>(
  contract: C,
  definition: ViewDefinition<C, Row> = {},
): ResourceView<C, Row> {
  const fields = contract.fields as readonly Facts[];
  const hidden = new Set<string>([...keyFields(contract), ...((definition.scope ?? []) as readonly string[])]);
  const tabs = definition.segments === undefined ? segmentField(fields, hidden) : undefined;
  const labelsOf = (name: string) => (definition.fields as Readonly<Record<string, { labels?: Readonly<Record<string, string>> }>> | undefined)?.[name]?.labels;
  const segments = segmentsFor(tabs, tabs ? labelsOf(tabs.name) : undefined);
  const filters: ViewFilter[] = fields
    .filter((f) => narrowable(f, hidden) && f.name !== (segments.length ? tabs?.name : undefined) && (f.enumValues?.length || f.type === "boolean"))
    .map((f) => ({ field: f.name, kind: "choice" }));
  const derived: ViewDefinition<C, Row> = {
    ...(filters.length ? { filters: filters as ViewFilter<FieldNameOf<C>>[] } : {}),
    ...(segments.length ? { segments: segments as ViewSegment<FieldNameOf<C>>[] } : {}),
    export: true,
  };
  return defineView<C, Row>(contract, { ...derived, ...definition });
}

/** Whether a value is a view (`defineView`'s result) rather than a contract. */
function isView(value: unknown): value is ResourceView<ResourceContract, DataRow> {
  return typeof value === "object" && value !== null && typeof (value as ResourceView).columns === "function" && typeof (value as ResourceView).form === "function";
}

/** Fields a settings section can edit in place (defineRecordView refuses the rest). */
function settable(field: Facts | undefined): boolean {
  return Boolean(field) && field!.type !== "json" && !field!.array && !field!.references && field!.type !== "relation" && !field!.sensitive;
}

/**
 * The record page a resource gets with nothing written: the `document` template with every
 * readable field as a property (the display form), and a "Details" settings section editing every
 * field the view writes on edit (the edit form). From a contract it uses {@link toDefaultView};
 * from a view (an app's own), that view.
 *
 * `definition` is merged over the derived one, key by key.
 *
 * ```ts
 * <RecordView view={toDefaultRecordView(contracts["public.courses"])} row={course} />
 * ```
 *
 * @stability Beta
 */
export function toDefaultRecordView<C extends ResourceContract, Row extends DataRow = RowOf<C>>(
  source: C | ResourceView<C, Row>,
  definition: Partial<RecordViewDefinition<C, Row>> = {},
): RecordView<C, Row> {
  const view: ResourceView<C, Row> = isView(source) ? (source as ResourceView<C, Row>) : toDefaultView<C, Row>(source as C);
  const hidden = new Set<string>([...keyFields(view.contract), ...((view.definition.scope ?? []) as readonly string[])]);
  const properties = (view.contract.fields as readonly Facts[])
    .filter((f) => displayable(f, hidden) && f.name !== view.labelField && view.column(f.name) !== undefined)
    .map((f) => f.name as FieldNameOf<C>);
  const editable = view.writable("edit").filter((name) => settable(view.field(name) as Facts | undefined)) as FieldNameOf<C>[];
  const template = definition.template ?? "document";
  const derived: RecordViewDefinition<C, Row> = {
    template,
    // The derived properties belong to the document template only: another template has none.
    ...(template === "document" ? { document: { properties } } : {}),
    sections: editable.length ? [{ id: "details", label: "Details", settings: editable }] : [],
  };
  return defineRecordView<C, Row>(view, { ...derived, ...definition });
}
