import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { GET as getFullGuide } from "@/app/llms-full.txt/route";
import { GET as getGuideIndex } from "@/app/llms.txt/route";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import SupportPage, { metadata as supportMetadata } from "@/app/support/page";

describe("public site discovery", () => {
  it("lists the rendered support page in the sitemap and keeps workspace pages out", () => {
    const entries = sitemap().map(({ url }) => new URL(url).pathname);
    const supportPath = supportMetadata.alternates?.canonical;
    const markup = renderToStaticMarkup(createElement(SupportPage));

    expect(supportPath).toBe("/support");
    expect(entries).toContain(supportPath);
    expect(markup).toContain("Help &amp; Support");
    expect(markup).toContain('href="mailto:support@chat2sell.in"');
    expect(entries).not.toContain("/chats");
    expect(entries).not.toContain("/dashboard");
    expect(robots().rules).toContainEqual(
      expect.objectContaining({
        userAgent: "*",
        allow: expect.arrayContaining([supportPath]),
        disallow: expect.arrayContaining(["/chats/", "/dashboard/"]),
      }),
    );
  });

  it("serves the public guide index and its linked full guide on the configured site URL", async () => {
    const origin = "https://docs.saleschat.test";
    vi.stubEnv("NEXT_PUBLIC_APP_URL", origin);
    try {
      const index = await getGuideIndex();
      const fullGuide = await getFullGuide();

      expect(index.status).toBe(200);
      expect(fullGuide.status).toBe(200);
      expect(index.headers.get("content-type")).toMatch(/^text\/markdown/);
      expect(fullGuide.headers.get("content-type")).toMatch(/^text\/markdown/);
      expect(await index.text()).toContain(`(${origin}/llms-full.txt)`);
      const guide = await fullGuide.text();
      expect(guide).toContain(`${origin}/privacy`);
      expect(guide).not.toContain("https://chat2sell.in");
      expect(robots().sitemap).toBe(`${origin}/sitemap.xml`);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
