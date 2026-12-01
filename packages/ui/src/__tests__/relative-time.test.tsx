/**
 * Relative times: one wording (`relativeTime`, in utils), opted into everywhere it shows.
 * - `relativeTime` itself: minutes in Genesis's words, hours and days from Intl, a date past a week;
 * - `formatRelativeTime` and `DateCell` keep date-fns' wording unless `style`/`relative` is "short";
 * - `relativeDatetimeRenderer` is the `datetime` renderer only under a DisplayRenderersProvider.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DateCell } from "../components/data/cell-formatters";
import { RelativeTime, relativeDatetimeRenderer, relativeTime, webDisplayRenderers } from "../components/data/resource-view";
import { uiMessages, UiMessagesProvider } from "../messages";
import { formatRelativeTime } from "../utils";

const NOW = new Date("2026-06-15T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const UTC = { timeZone: "UTC" };

describe("relativeTime", () => {
  it("says seconds as just now, and minutes in Genesis's words, both ways", () => {
    expect(relativeTime(ago(20_000), NOW, UTC)).toBe("just now");
    expect(relativeTime(ago(3 * MIN), NOW, UTC)).toBe("3 min ago");
    expect(relativeTime(ago(-5 * MIN), NOW, UTC)).toBe("in 5 min");
  });

  it("counts the last minute in seconds when asked, for a stamp that is polled", () => {
    expect(relativeTime(ago(12_000), NOW, { ...UTC, seconds: true })).toBe("12 sec ago");
    expect(relativeTime(ago(-12_000), NOW, { ...UTC, seconds: true })).toBe("in 12 sec");
    expect(relativeTime(ago(400), NOW, { ...UTC, seconds: true })).toBe("just now");
    expect(relativeTime(ago(12_000), NOW, { ...UTC, seconds: true, style: "compact" })).toBe("12s");
    expect(relativeTime(ago(400), NOW, { ...UTC, seconds: true, style: "compact" })).toBe("now");
    expect(relativeTime(ago(3 * MIN), NOW, { ...UTC, seconds: true })).toBe("3 min ago");
  });

  it("says a time ahead compactly in its own words, and five minutes ago still as 5m", () => {
    expect(relativeTime(ago(5 * MIN), NOW, { ...UTC, style: "compact" })).toBe("5m");
    expect(relativeTime(ago(-5 * MIN), NOW, { ...UTC, style: "compact" })).toBe("in 5m");
    expect(relativeTime(ago(-12_000), NOW, { ...UTC, style: "compact", seconds: true })).toBe("in 12s");
    expect(relativeTime(ago(-20_000), NOW, { ...UTC, style: "compact" })).toBe("now");
    // Later today, ahead: the clock time, not "now".
    expect(relativeTime(ago(-3 * HOUR), NOW, { ...UTC, style: "compact" })).not.toBe("now");
  });

  it("says hours on the same day, and days on the viewer's calendar", () => {
    expect(relativeTime(ago(2 * HOUR), NOW, UTC)).toMatch(/2 hours ago/);
    expect(relativeTime(ago(DAY), NOW, UTC)).toBe("yesterday");
    expect(relativeTime(ago(-DAY), NOW, UTC)).toBe("tomorrow");
    expect(relativeTime(ago(4 * DAY), NOW, UTC)).toBe("4 days ago");
    // 11pm UTC yesterday is still today in Tokyo.
    expect(relativeTime(new Date("2026-06-14T23:00:00Z"), NOW, { timeZone: "Asia/Tokyo" })).toMatch(/hours ago/);
  });

  it("says the date past a week, with the year when it isn't this one", () => {
    expect(relativeTime(new Date("2026-05-01T12:00:00Z"), NOW, UTC)).toBe("May 1");
    expect(relativeTime(new Date("2025-05-01T12:00:00Z"), NOW, UTC)).toBe("May 1, 2025");
  });

  it("takes translated words, reads an unknown zone on the device's clock, and passes a non-date through", () => {
    expect(relativeTime(ago(3 * MIN), NOW, { words: { ...uiMessages.time, minutesAgo: "vor {n} Min." } })).toBe("vor 3 Min.");
    expect(relativeTime(ago(3 * MIN), NOW, { timeZone: "Not/AZone" })).toBe("3 min ago");
    expect(relativeTime("not a date", NOW)).toBe("not a date");
  });

  it("formats hours, days and dates in the messages' locale", () => {
    const de = { ...uiMessages.time, locale: "de" };
    expect(relativeTime(ago(DAY), NOW, { ...UTC, words: de })).toBe("gestern");
    expect(relativeTime(new Date("2026-05-01T12:00:00Z"), NOW, { ...UTC, words: de })).toBe("1. Mai");
  });

  it("says it compactly for an inbox", () => {
    const compact = { ...UTC, style: "compact" as const, locale: "en-GB" };
    expect(relativeTime(ago(20_000), NOW, compact)).toBe("now");
    expect(relativeTime(ago(5 * MIN), NOW, compact)).toBe("5m");
    expect(relativeTime(ago(2 * HOUR), NOW, compact)).toBe("10:00");
    expect(relativeTime(ago(DAY), NOW, compact)).toBe("Yesterday");
    expect(relativeTime(ago(3 * DAY), NOW, compact)).toBe("Fri");
    expect(relativeTime(new Date("2026-03-12T12:00:00Z"), NOW, compact)).toBe("12 Mar");
  });
});

describe("formatRelativeTime and DateCell", () => {
  it("keep date-fns' wording by default", () => {
    const twoHours = new Date(Date.now() - 2 * HOUR);
    expect(formatRelativeTime(twoHours)).toBe("about 2 hours ago");
    expect(DateCell()(null, twoHours.toISOString())).toBe("about 2 hours ago");
  });

  it('use relativeTime\'s wording when asked for "short"', () => {
    const threeMin = new Date(Date.now() - 3 * MIN);
    expect(formatRelativeTime(threeMin, { style: "short" })).toBe("3 min ago");
    expect(DateCell({ relative: "short" })(null, threeMin.toISOString())).toBe("3 min ago");
  });

  it('take the screen\'s words for "short", so a translation applies', () => {
    const words = { ...uiMessages.time, minutesAgo: "vor {n} Min." };
    const threeMin = new Date(Date.now() - 3 * MIN);
    expect(formatRelativeTime(threeMin, { style: "short", words })).toBe("vor 3 Min.");
    expect(DateCell({ relative: "short", words })(null, threeMin.toISOString())).toBe("vor 3 Min.");
  });
});

describe("relativeDatetimeRenderer", () => {
  it("is opt-in: the default datetime renderer is unchanged", () => {
    expect(webDisplayRenderers.datetime).not.toBe(relativeDatetimeRenderer);
  });

  it("draws a <time> with the relative words and the exact time on hover", () => {
    const at = new Date(Date.now() - 3 * MIN);
    render(<RelativeTime value={at.toISOString()} timeZone="UTC" />);
    const el = screen.getByText("3 min ago");
    expect(el.tagName).toBe("TIME");
    expect(el.getAttribute("dateTime")).toBe(at.toISOString());
    expect(el.getAttribute("title")).toBeTruthy();
  });

  it("shares one clock between every RelativeTime on the page", () => {
    const setInterval = vi.spyOn(globalThis, "setInterval");
    const at = new Date(Date.now() - 3 * MIN).toISOString();
    const { unmount } = render(
      <>
        <RelativeTime value={at} />
        <RelativeTime value={at} />
        <RelativeTime value={at} />
      </>,
    );
    expect(setInterval.mock.calls.filter(([, ms]) => ms === 60_000)).toHaveLength(1);
    unmount();
    setInterval.mockRestore();
  });

  it("shows the fallback, not the raw value, for no time yet", () => {
    render(
      <>
        <RelativeTime value={null} testID="none" />
        <RelativeTime value={undefined} fallback="Never" testID="never" />
        <RelativeTime value="not a date" testID="bad" />
      </>,
    );
    expect(screen.getByTestId("none").textContent).toBe(uiMessages.common.empty);
    expect(screen.getByTestId("never").textContent).toBe("Never");
    expect(screen.getByTestId("bad").textContent).toBe(uiMessages.common.empty);
    expect(screen.getByTestId("none").tagName).toBe("SPAN");
  });

  it("takes the compact style, and seconds on a clock of its own", () => {
    const setInterval = vi.spyOn(globalThis, "setInterval");
    render(
      <>
        <RelativeTime value={new Date(Date.now() - 5 * MIN)} style="compact" testID="compact" />
        <RelativeTime value={new Date(Date.now() - 12_000)} seconds testID="seconds" />
      </>,
    );
    expect(screen.getByTestId("compact").textContent).toBe("5m");
    expect(screen.getByTestId("seconds").textContent).toMatch(/^1[23] sec ago$/);
    expect(setInterval.mock.calls.filter(([, ms]) => ms === 1_000)).toHaveLength(1);
    setInterval.mockRestore();
  });

  it("reads the messages in effect", () => {
    render(
      <UiMessagesProvider messages={{ time: { minutesAgo: "vor {n} Min." } }}>
        <RelativeTime value={new Date(Date.now() - 3 * MIN).toISOString()} />
      </UiMessagesProvider>,
    );
    expect(screen.getByText("vor 3 Min.")).toBeTruthy();
  });
});
