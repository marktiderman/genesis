import * as React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList } from "../breadcrumb";

/** A router's link: an anchor of its own, as React Router's and TanStack's are. */
const RouterLink = React.forwardRef<HTMLAnchorElement, React.ComponentPropsWithoutRef<"a"> & { to: string }>(({ to, ...props }, ref) => <a ref={ref} href={to} data-router-link="" {...props} />);
RouterLink.displayName = "RouterLink";

describe("BreadcrumbLink", () => {
  it("is an anchor by itself", () => {
    const { container } = render(<BreadcrumbLink href="/home">Home</BreadcrumbLink>);
    expect(container.querySelectorAll("a")).toHaveLength(1);
    expect(container.querySelector("a")!.getAttribute("href")).toBe("/home");
  });

  it("with asChild, makes its child the link: one anchor, never one inside another", () => {
    const { container } = render(
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild className="extra">
              <RouterLink to="/clients">Clients</RouterLink>
            </BreadcrumbLink>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>,
    );
    const anchors = container.querySelectorAll("a");
    expect(anchors).toHaveLength(1);
    expect(anchors[0]!.hasAttribute("data-router-link")).toBe(true);
    expect(anchors[0]!.getAttribute("href")).toBe("/clients");
    expect(anchors[0]!.className).toContain("extra");
    expect(anchors[0]!.className).toContain("hover:text-foreground");
  });
});
