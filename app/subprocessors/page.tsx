import type { Metadata } from "next";
import Link from "next/link";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicMotionProvider } from "@/components/public/PublicMotionProvider";
import { EditorialCallout } from "@/components/public/EditorialCallout";
import {
  EditorialTable,
  type EditorialTableColumn,
} from "@/components/public/EditorialTable";
import { constructPublicMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-static";
export const revalidate = false;

export const metadata: Metadata = constructPublicMetadata({
  title: "Subprocessors Directory",
  description:
    "Listing of third-party subprocessors and infrastructure partners authorized to process data on behalf of Chat2Sell.",
  path: "/subprocessors",
});

interface SubprocessorEntry {
  name: string;
  role: string;
  dataProcessed: string;
  location: string;
  safeguard: string;
}

const SUBPROCESSORS: SubprocessorEntry[] = [
  {
    name: "Supabase Inc.",
    role: "Primary Cloud Database, User Authentication & Session Management",
    dataProcessed:
      "User profile credentials, organization memberships, simulation conversation transcripts, rep evaluation scores, and audit logs.",
    location: "United States (AWS)",
    safeguard: "Data Processing Addendum (DPA) with Standard Contractual Clauses (SCCs)",
  },
  {
    name: "Groq Inc.",
    role: "Ultra-Low Latency AI Inference Engine (LPU)",
    dataProcessed:
      "Simulation roleplay messages, buyer persona guidelines, objection scenario parameters, and generated prospect replies.",
    location: "United States",
    safeguard: "Enterprise DPA with Zero-Training & Ephemeral Retention Commitments",
  },
  {
    name: "TypeSafe AI Inc.",
    role: "Automated Evaluation & Scoring Decision Engine (Jev)",
    dataProcessed:
      "Simulation dialogue turns, objection handling performance metrics, and automated coaching recommendations.",
    location: "United States",
    safeguard: "DPA with Standard Contractual Clauses (SCCs)",
  },
  {
    name: "Upstash Inc.",
    role: "Serverless Redis Caching & Distributed Rate Limiting",
    dataProcessed:
      "Distributed rate limit counters, tenant concurrency locks, and ephemeral API cache entries.",
    location: "United States",
    safeguard: "DPA with Standard Contractual Clauses (SCCs)",
  },
  {
    name: "Vercel Inc.",
    role: "Cloud Web Hosting, Edge CDN & Serverless Compute Runtime",
    dataProcessed:
      "HTTP request routing metadata, IP addresses (for security verification and DDoS mitigation), edge execution logs, and static asset distribution.",
    location: "United States / Global Edge",
    safeguard: "DPA with Standard Contractual Clauses (SCCs)",
  },
  {
    name: "Dodo Payments Inc.",
    role: "Merchant of Record (MoR), Subscription Billing & Global Sales Tax Compliance",
    dataProcessed:
      "Customer contact details, billing address, payment transaction metadata, and tax invoice records.",
    location: "United States",
    safeguard:
      "Data Processing Addendum (DPA) with Standard Contractual Clauses (SCCs), PCI-DSS Level 1 Compliant",
  },
];

const SUBPROCESSOR_COLUMNS: EditorialTableColumn<SubprocessorEntry>[] = [
  {
    key: "name",
    header: "Subprocessor",
    widthClass: "w-[15%]",
    cellClassName: "font-semibold text-[var(--ink-primary)]",
    render: (row) => row.name,
  },
  {
    key: "role",
    header: "Role & purpose",
    widthClass: "w-[22%]",
    render: (row) => row.role,
  },
  {
    key: "dataProcessed",
    header: "Data processed",
    widthClass: "w-[29%]",
    render: (row) => row.dataProcessed,
  },
  {
    key: "location",
    header: "Location",
    widthClass: "w-[14%]",
    cellClassName: "text-[var(--ink-muted)]",
    render: (row) => row.location,
  },
  {
    key: "safeguard",
    header: "Transfer safeguards",
    widthClass: "w-[20%]",
    cellClassName: "text-[var(--ink-muted)]",
    render: (row) => row.safeguard,
  },
];

const TRUST_NAV_LINKS = [
  { href: "/security", label: "Security overview" },
  { href: "/subprocessors", label: "Subprocessors", active: true },
  { href: "/acceptable-use", label: "Acceptable use policy" },
  { href: "/privacy", label: "Privacy policy" },
] as const;

export default function SubprocessorsPage() {
  return (
    <PublicMotionProvider>
      <div className="public-surface min-h-screen flex flex-col">
        <PublicHeader activePath="/subprocessors" />

        <main className="flex-1 w-full max-w-[1160px] mx-auto px-5 sm:px-8 pt-12 sm:pt-16 pb-24 space-y-12">
          {/* Masthead + Sibling Trust Center Navigation */}
          <header className="pb-10 border-b border-[var(--border-subtle)] space-y-6">
            <nav aria-label="Trust center navigation" className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px]">
              {TRUST_NAV_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={
                    "active" in link && link.active
                      ? "font-semibold text-[var(--ink-primary)] public-focus"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors duration-150 public-focus"
                  }
                >
                  {link.label}
                </Link>
              ))}
            </nav>

            <div className="max-w-[68ch]">
              <h1 className="public-heading text-[32px] sm:text-[44px] font-semibold tracking-[-0.025em] leading-[1.08] text-[var(--ink-primary)]">
                Third-Party Subprocessors Directory
              </h1>
              <p className="public-prose mt-3.5 text-[17px] sm:text-[18px] leading-[1.55] text-[var(--ink-secondary)]">
                Authorized infrastructure partners and service providers that process customer data on behalf of Chat2Sell.
              </p>
              <p className="mt-4 text-[13px] text-[var(--ink-muted)]">
                Last updated October 2026
              </p>
            </div>
          </header>

          {/* Opening Commitment */}
          <div className="max-w-[78ch]">
            <EditorialCallout title="Vetted for Enterprise Privacy & Zero Public Model Training">
              In accordance with Article 28 of the General Data Protection Regulation (GDPR) and global data privacy standards, all third-party subprocessors engaged by Chat2Sell are contractually bound by rigorous Data Processing Addendums (DPAs). We mandate that AI inference vendors adhere to strict zero-training and transient processing agreements.
            </EditorialCallout>
          </div>

          {/* 1. Subprocessor Registry (Full 1160px Width — Zero Clipping) */}
          <section className="space-y-5">
            <div className="max-w-[68ch] space-y-2">
              <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
                1. Authorized Infrastructure &amp; AI Subprocessors
              </h2>
              <p className="public-prose text-[16px] leading-[1.65] text-[var(--ink-secondary)]">
                The following entities provide hosting, computing, database persistence, and AI inference services necessary to deliver the Chat2Sell platform:
              </p>
            </div>

            <EditorialTable
              columns={SUBPROCESSOR_COLUMNS}
              rows={SUBPROCESSORS}
              rowKey={(row) => row.name}
            />
          </section>

          {/* 2. Vendor Due Diligence */}
          <section className="pt-8 border-t border-[var(--border-subtle)] max-w-[68ch] space-y-4 text-[16px] leading-[1.68] text-[var(--ink-secondary)] public-prose">
            <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
              2. Vendor Due Diligence &amp; Security Standards
            </h2>
            <p>
              Before onboarding any third-party subprocessor, Chat2Sell conducts rigorous technical and legal evaluations, verifying:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong className="font-semibold text-[var(--ink-primary)]">Security Certifications:</strong>{" "}
                Verification of independent SOC 2 Type II audits, ISO/IEC 27001 certifications, or equivalent enterprise security attestations.
              </li>
              <li>
                <strong className="font-semibold text-[var(--ink-primary)]">Data Segregation &amp; Encryption:</strong>{" "}
                Enforced encryption of data both in transit (TLS 1.3) and at rest (AES-256).
              </li>
              <li>
                <strong className="font-semibold text-[var(--ink-primary)]">AI Training Restrictions:</strong>{" "}
                Explicit legal commitments ensuring prompt data and model completions are not retained or utilized to train external public foundation models.
              </li>
            </ul>
          </section>

          {/* 3. Notification of Changes */}
          <section className="pt-8 border-t border-[var(--border-subtle)] max-w-[78ch] space-y-5">
            <div className="max-w-[68ch] space-y-2 text-[16px] leading-[1.68] text-[var(--ink-secondary)] public-prose">
              <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
                3. Subprocessor Updates &amp; Notification Procedures
              </h2>
              <p>
                As Chat2Sell develops new capabilities, we may engage additional subprocessors or migrate existing services. We maintain a transparent change management process:
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-0 border-y border-[var(--border-subtle)] py-6">
              <div className="md:pr-8 space-y-1.5">
                <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
                  Advance notification (30 days)
                </h3>
                <p className="text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
                  Workspace owners and team administrators receive written notice via email or platform notification at least 30 days prior to authorizing a new subprocessor.
                </p>
              </div>
              <div className="md:pl-8 md:border-l md:border-[var(--border-subtle)] space-y-1.5">
                <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
                  Right to object
                </h3>
                <p className="text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
                  Enterprise customers with active Data Processing Addendums have the right to object in writing to the appointment of a new subprocessor on reasonable data protection grounds before the effective date.
                </p>
              </div>
            </div>
          </section>

          {/* 4. Privacy & DPA Inquiries */}
          <section className="pt-8 border-t border-[var(--border-subtle)] max-w-[68ch] space-y-3 text-[16px] leading-[1.68] text-[var(--ink-secondary)] public-prose">
            <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
              4. Privacy &amp; Subprocessor Inquiries
            </h2>
            <p>
              To request an enterprise Data Processing Addendum (DPA) or submit questions regarding our subprocessor compliance policies, please contact our privacy compliance team at{" "}
              <a
                href="mailto:privacy@chat2sell.in"
                className="text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
              >
                privacy@chat2sell.in
              </a>{" "}
              or review our full{" "}
              <Link
                href="/privacy"
                className="text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
              >
                Privacy Policy
              </Link>
              .
            </p>
          </section>
        </main>

        <PublicFooter />
      </div>
    </PublicMotionProvider>
  );
}
