import { describe, it, expect } from "vitest";
import React from "react";
import { renderToString } from "react-dom/server";
import { MatrixLoader } from "@/components/public/transitions";
import { Loader } from "@/components/ui/Loader";
import { Button } from "@/components/ui/Button";
import RootLoading from "@/app/loading";
import PricingLoading from "@/app/pricing/loading";

function countMatches(html: string, pattern: RegExp): number {
  return (html.match(pattern) ?? []).length;
}

describe("MatrixLoader", () => {
  it("renders 16 dot cells with default sm size and accent tone", () => {
    const html = renderToString(React.createElement(MatrixLoader));

    expect(html).toContain("t-matrix");
    expect(html).toContain("t-matrix--sm");
    expect(html).toContain("t-matrix--accent");
    expect(html).toContain('data-variant="scan"');
    expect(html).toContain('aria-hidden="true"');
    expect(countMatches(html, /<i\b/g)).toBe(16);
    expect(countMatches(html, /class="is-gap"/g)).toBe(0);
    expect(countMatches(html, /data-static-active="true"/g)).toBe(4);
  });

  it("drops 4 corner cells with is-gap when rounded is true and applies size/tone classes", () => {
    const html = renderToString(
      React.createElement(MatrixLoader, {
        variant: "orbit",
        rounded: true,
        size: "lg",
        tone: "on-ink",
      })
    );

    expect(html).toContain("t-matrix--lg");
    expect(html).toContain("t-matrix--on-ink");
    expect(html).toContain('data-variant="orbit"');
    expect(html).toContain('data-rounded="true"');
    expect(countMatches(html, /<i\b/g)).toBe(16);
    expect(countMatches(html, /class="is-gap"/g)).toBe(4);
    expect(countMatches(html, /data-static-active="true"/g)).toBe(4);
  });
});

describe("Loader", () => {
  it("defaults to rounded orbit variant, md size, accent tone, and status role", () => {
    const html = renderToString(React.createElement(Loader));

    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("t-matrix--md");
    expect(html).toContain("t-matrix--accent");
    expect(html).toContain('data-variant="orbit"');
    expect(html).toContain('data-rounded="true"');
    expect(html).toContain('<span class="sr-only">Loading</span>');
  });

  it("supports decorative mode without status role or sr-only fallback", () => {
    const html = renderToString(
      React.createElement(Loader, {
        size: "sm",
        tone: "current",
        decorative: true,
      })
    );

    expect(html).not.toContain('role="status"');
    expect(html).not.toContain("sr-only");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("t-matrix--sm");
    expect(html).toContain("t-matrix--current");
  });

  it("renders a shimmering label by default and allows opting out", () => {
    const shimmerHtml = renderToString(
      React.createElement(Loader, { label: "Loading team analytics…" })
    );
    expect(shimmerHtml).toContain("t-shimmer");
    expect(shimmerHtml).toContain('data-text="Loading team analytics…"');
    expect(shimmerHtml).not.toContain("sr-only");

    const staticHtml = renderToString(
      React.createElement(Loader, {
        label: "Loading team analytics…",
        shimmer: false,
      })
    );
    expect(staticHtml).not.toContain("t-shimmer");
    expect(staticHtml).not.toContain("data-text=");
    expect(staticHtml).toContain("Loading team analytics…");
  });

  it("renders overlay backdrop when overlay is true", () => {
    const html = renderToString(
      React.createElement(Loader, { overlay: true, size: "md" })
    );

    expect(html).toContain("t-loader-overlay");
    expect(html).toContain("fixed inset-0");
  });
});

describe("Button loading state", () => {
  it("sets aria-busy and renders decorative current-tone sm matrix loader without mr-2", () => {
    const html = renderToString(
      React.createElement(Button, { isLoading: true }, "Save Changes")
    );

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("disabled");
    expect(html).toContain("t-matrix--sm");
    expect(html).toContain("t-matrix--current");
    expect(html).not.toContain("mr-2");
    expect(html).toContain("Save Changes");
  });
});

describe("Route loading screens vertical centering", () => {
  it("centers root app/loading.tsx in the dynamic viewport", () => {
    const html = renderToString(React.createElement(RootLoading));

    expect(html).toContain("min-h-dvh");
    expect(html).toContain("items-center");
    expect(html).toContain("justify-center");
  });

  it("centers app/pricing/loading.tsx with a dynamic viewport minimum height", () => {
    const html = renderToString(React.createElement(PricingLoading));

    expect(html).toContain("min-h-[60dvh]");
    expect(html).toContain("items-center");
    expect(html).toContain("justify-center");
  });
});
