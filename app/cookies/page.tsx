import type { Metadata } from "next";
import Link from "next/link";
import { StickyDocShell } from "@/components/public/StickyDocShell";
import { EditorialCallout } from "@/components/public/EditorialCallout";
import {
  EditorialTable,
  type EditorialTableColumn,
} from "@/components/public/EditorialTable";
import type { DocSectionAnchor } from "@/components/public/DocTocNav";
import { constructPublicMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-static";
export const revalidate = false;

export const metadata: Metadata = constructPublicMetadata({
  title: "Cookie Policy",
  description:
    "Cookie Policy for Chat2Sell detailing essential cookies, authentication session storage, and our zero-tracking commitment.",
  path: "/cookies",
});

interface CookieItem {
  name: string;
  provider: string;
  purpose: string;
  type: string;
  duration: string;
}

const ESSENTIAL_COOKIES: CookieItem[] = [
  {
    name: "sb-*-auth-token",
    provider: "Supabase Auth (@supabase/ssr)",
    purpose:
      "Maintains secure user authentication sessions, JWT tokens, and token refresh across page navigations.",
    type: "Strictly Necessary / Essential",
    duration: "Session / Refresh Token Lifetime",
  },
  {
    name: "sc_active_org_id",
    provider: "Chat2Sell (First-Party)",
    purpose:
      "Stores the identifier of the active organization workspace so you remain in your chosen team context.",
    type: "Strictly Necessary / Functional",
    duration: "30 Days (HttpOnly, SameSite=Lax, Secure)",
  },
];

const COOKIE_COLUMNS: EditorialTableColumn<CookieItem>[] = [
  {
    key: "name",
    header: "Cookie name",
    widthClass: "w-[21%]",
    cellClassName: "font-mono text-[13px] font-medium text-[var(--ink-primary)]",
    render: (row) => row.name,
  },
  {
    key: "provider",
    header: "Provider",
    widthClass: "w-[18%]",
    render: (row) => row.provider,
  },
  {
    key: "purpose",
    header: "Purpose",
    widthClass: "w-[27%]",
    render: (row) => row.purpose,
  },
  {
    key: "type",
    header: "Category",
    widthClass: "w-[16%]",
    render: (row) => row.type,
  },
  {
    key: "duration",
    header: "Duration & flags",
    widthClass: "w-[18%]",
    cellClassName: "text-[var(--ink-muted)]",
    render: (row) => row.duration,
  },
];

const COOKIE_SECTIONS: DocSectionAnchor[] = [
  { id: "what-are-cookies", label: "1. What are cookies" },
  { id: "essential-cookies", label: "2. Essential cookies" },
  { id: "no-advertising", label: "3. Analytics & advertising" },
  { id: "local-storage", label: "4. Local storage" },
  { id: "control", label: "5. Managing cookies" },
  { id: "contact", label: "6. Contact" },
];

export default function CookiePage() {
  return (
    <StickyDocShell
      title="Cookie Policy"
      subtitle="How Chat2Sell utilizes essential cookies for authentication and workspace security."
      lastUpdated="October 2026"
      sections={COOKIE_SECTIONS}
      navGroup="legal"
      currentPath="/cookies"
    >
      <EditorialCallout title="Our Zero-Tracking Commitment">
        Chat2Sell does not use advertising cookies, marketing pixels, social media widgets, or cross-site behavioral trackers. We deploy only strictly necessary cookies required to authenticate your account and ensure secure workspace operation.
      </EditorialCallout>

      {/* 1. What Are Cookies */}
      <section id="what-are-cookies" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-3">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          1. What Are Cookies?
        </h2>
        <p>
          Cookies are small text files placed on your device when you visit a website. They allow web applications to identify your browser session, remember your login state, and maintain secure access to your account and workspace data as you navigate between pages.
        </p>
      </section>

      {/* 2. Essential Cookies Used */}
      <section id="essential-cookies" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-5">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          2. Essential Cookies We Use
        </h2>
        <p>
          Because our cookies are strictly necessary to deliver the simulation platform, they do not require prior consent under Article 5(3) of the EU ePrivacy Directive and GDPR. The table below lists all cookies deployed on Chat2Sell:
        </p>

        <EditorialTable
          columns={COOKIE_COLUMNS}
          rows={ESSENTIAL_COOKIES}
          rowKey={(row) => row.name}
        />
      </section>

      {/* 3. Third-Party Tracking & Advertising */}
      <section id="no-advertising" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-3">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          3. Third-Party Analytics &amp; Advertising Cookies
        </h2>
        <p>
          Chat2Sell does <strong className="font-semibold text-[var(--ink-primary)]">not</strong> install or permit third-party advertising cookies, ad exchanges, or behavioral profiling trackers on our platform. We do not monetize your data, sell personal information, or share browsing patterns with data brokers.
        </p>
        <p>
          Simulation performance metrics, win/loss stats, and feedback scores displayed in your team dashboard are computed directly from your workspace records via database queries; they do not involve browser-level tracking beacons.
        </p>
      </section>

      {/* 4. Local Storage & Preferences */}
      <section id="local-storage" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-3">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          4. Local Storage &amp; Client-Side Preferences
        </h2>
        <p>
          In addition to HTTP cookies, the platform may use browser local storage (
          <code className="font-mono text-[13px] bg-[var(--surface-muted)] px-1.5 py-0.5 rounded text-[var(--ink-primary)]">
            localStorage
          </code>
          ) to persist client-side UI states—such as collapsed navigation bars, notification dismissals, or toast alerts—for responsive user experience. No personal identifying information or credentials are stored unencrypted in client local storage.
        </p>
      </section>

      {/* 5. Managing & Disabling Cookies */}
      <section id="control" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-4">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          5. How to Control or Disable Cookies
        </h2>
        <p>
          Most web browsers allow you to modify cookie preferences through browser settings. You can choose to block or delete cookies in your browser settings (Chrome, Safari, Firefox, Edge, etc.).
        </p>
        <p className="border-l-2 border-[var(--border-default)] pl-4 text-[14px] text-[var(--ink-muted)]">
          <strong className="font-semibold text-[var(--ink-primary)]">Important:</strong>{" "}
          Because all cookies deployed by Chat2Sell are strictly necessary for authentication and session management, blocking or disabling them will prevent you from signing in and using the simulation application.
        </p>
      </section>

      {/* 6. Contact */}
      <section id="contact" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-3">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          6. Contact &amp; Inquiries
        </h2>
        <p>
          If you have any questions regarding our use of cookies or privacy practices, please contact us at{" "}
          <a
            href="mailto:privacy@chat2sell.in"
            className="text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
          >
            privacy@chat2sell.in
          </a>{" "}
          or review our{" "}
          <Link
            href="/privacy"
            className="text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
          >
            Privacy Policy
          </Link>
          .
        </p>
      </section>
    </StickyDocShell>
  );
}
