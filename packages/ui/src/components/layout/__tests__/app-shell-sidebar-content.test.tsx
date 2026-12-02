/**
 * AppShell's sidebar takes the app's classes and style, and the content column's padding can be
 * turned off for a page that runs edge to edge.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Home } from "lucide-react";

import { AppShell, type NavItem } from "../AppShell";

const chrome = { showThemeToggle: false, showCollapse: false, configurable: false };
const nav: NavItem[] = [{ to: "/", icon: Home, label: "Home", end: true }];

describe("AppShell sidebar and content column", () => {
  it("adds sidebarClassName and sidebarStyle to the desktop sidebar", () => {
    render(
      <AppShell appName="Acme" navItems={nav} options={chrome} sidebarClassName="bg-[image:var(--brand-gradient-primary)]" sidebarStyle={{ backgroundSize: "cover" }}>
        <p>Page</p>
      </AppShell>,
    );
    const aside = screen.getByTestId("app-shell-sidebar");
    expect(aside.className).toContain("bg-[image:var(--brand-gradient-primary)]");
    expect(aside.className).toContain("border-r");
    expect(aside.style.backgroundSize).toBe("cover");
  });

  it("pads the content column by default, and not with contentPadding={false}", () => {
    const { rerender } = render(
      <AppShell appName="Acme" navItems={nav} options={chrome}>
        <p data-testid="page">Page</p>
      </AppShell>,
    );
    // The page sits in a `contents` wrapper (kept so a list level never remounts it), inside the column.
    const column = () => screen.getByTestId("page").parentElement!.parentElement!;
    expect(column().className).toContain("p-4");
    rerender(
      <AppShell appName="Acme" navItems={nav} options={chrome} contentPadding={false}>
        <p data-testid="page">Page</p>
      </AppShell>,
    );
    expect(column().className).not.toMatch(/(^|\s)(p|pt)-\d/);
    expect(column().className).toContain("min-w-0");
  });
});
