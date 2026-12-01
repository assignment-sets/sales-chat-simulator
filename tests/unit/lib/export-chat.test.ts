import { describe, it, expect, vi, afterEach } from "vitest";
import { formatChatAsMarkdown, exportChatAsMarkdown } from "@/lib/exportChat";

describe("lib/exportChat", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("escapes < and > in product_name, product_description, and message content", () => {
    const markdown = formatChatAsMarkdown({
      product_name: '<script>alert("xss")</script> CRM',
      product_description: 'Pitch <img src=x onerror="alert(1)"> & pricing > $100',
      created_at: "2026-01-15T10:30:00.000Z",
      messages: [
        {
          role: "user",
          content: "Hello <iframe src='https://evil.test'></iframe> prospect",
          created_at: "2026-01-15T10:31:00.000Z",
        },
        {
          role: "assistant",
          content: "Price < 50k and ROI > 2x <!-- hidden -->",
          created_at: "2026-01-15T10:32:00.000Z",
        },
      ],
    });

    expect(markdown).toContain(
      '- **Product / Service**: &lt;script&gt;alert("xss")&lt;/script&gt; CRM'
    );
    expect(markdown).toContain(
      'Pitch &lt;img src=x onerror="alert(1)"&gt; & pricing &gt; $100'
    );
    expect(markdown).toContain(
      "Hello &lt;iframe src='https://evil.test'&gt;&lt;/iframe&gt; prospect"
    );
    expect(markdown).toContain("Price &lt; 50k and ROI &gt; 2x &lt;!-- hidden --&gt;");

    expect(markdown).not.toContain("<script>");
    expect(markdown).not.toContain("<img");
    expect(markdown).not.toContain("<iframe");
    expect(markdown).not.toContain("<!--");
  });

  it("renders empty conversation placeholder when there are no messages", () => {
    const markdown = formatChatAsMarkdown({
      product_name: "Acme Pitch",
      product_description: "Simple SaaS pitch",
      messages: [],
    });

    expect(markdown).toContain("- **Total Messages**: 0");
    expect(markdown).toContain("*(No messages recorded in this simulation session)*");
  });

  it("triggers a markdown blob download with escaped content in exportChatAsMarkdown", () => {
    const anchor = {
      href: "",
      download: "",
      click: vi.fn(),
    };
    const createElement = vi.fn(() => anchor);
    const appendChild = vi.fn();
    const removeChild = vi.fn();
    const createObjectURL = vi.fn(() => "blob:mock-url");
    const revokeObjectURL = vi.fn();

    vi.stubGlobal("document", {
      createElement,
      body: { appendChild, removeChild },
    });
    vi.stubGlobal("URL", {
      createObjectURL,
      revokeObjectURL,
    });

    const blobParts: string[] = [];
    const OriginalBlob = globalThis.Blob;
    class MockBlob extends OriginalBlob {
      constructor(parts?: BlobPart[], options?: BlobPropertyBag) {
        super(parts, options);
        if (parts) {
          blobParts.push(...parts.map((part) => String(part)));
        }
      }
    }
    vi.stubGlobal("Blob", MockBlob);

    exportChatAsMarkdown({
      product_name: "<b>Acme</b> Suite",
      product_description: "Desc <svg onload=alert(1)>",
      messages: [{ role: "user", content: "Hi <script>x</script>" }],
    });

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(anchor.href).toBe("blob:mock-url");
    expect(anchor.download).toMatch(/^chat2sell-b-acme-b-suite-\d{4}-\d{2}-\d{2}\.md$/);
    expect(appendChild).toHaveBeenCalledWith(anchor);
    expect(anchor.click).toHaveBeenCalledTimes(1);
    expect(removeChild).toHaveBeenCalledWith(anchor);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");

    const exportedText = blobParts.join("");
    expect(exportedText).toContain("&lt;b&gt;Acme&lt;/b&gt; Suite");
    expect(exportedText).toContain("Desc &lt;svg onload=alert(1)&gt;");
    expect(exportedText).toContain("Hi &lt;script&gt;x&lt;/script&gt;");
    expect(exportedText).not.toContain("<script>");
  });
});
