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
  title: "Privacy Policy",
  description:
    "Privacy Policy and Subprocessor disclosures for Chat2Sell's AI sales training and simulation platform.",
  path: "/privacy",
});

interface SubprocessorEntry {
  name: string;
  role: string;
  dataProcessed: string;
  location: string;
}

const SUBPROCESSORS: SubprocessorEntry[] = [
  {
    name: "Supabase Inc.",
    role: "Primary Cloud Database & User Authentication",
    dataProcessed:
      "User profile credentials, organization memberships, simulation transcripts, and evaluation records.",
    location: "United States (AWS)",
  },
  {
    name: "Groq Inc.",
    role: "Ultra-Low Latency AI Inference Engine",
    dataProcessed:
      "Simulation prompt messages, prospect scenario guidelines, and coaching analysis generation.",
    location: "United States",
  },
  {
    name: "Upstash Inc.",
    role: "Serverless Redis Caching & Rate Limiting",
    dataProcessed:
      "Distributed rate limit counters, tenant concurrency locks, and ephemeral API caches.",
    location: "United States",
  },
  {
    name: "Dodo Payments Inc.",
    role: "Merchant of Record, Subscription Billing & Global Tax Compliance",
    dataProcessed:
      "Billing contact details, payment transaction status, and tax invoice records.",
    location: "United States",
  },
];

const SUBPROCESSOR_COLUMNS: EditorialTableColumn<SubprocessorEntry>[] = [
  {
    key: "name",
    header: "Subprocessor",
    widthClass: "w-[20%]",
    cellClassName: "font-semibold text-[var(--ink-primary)]",
    render: (row) => row.name,
  },
  {
    key: "role",
    header: "Purpose / role",
    widthClass: "w-[26%]",
    render: (row) => row.role,
  },
  {
    key: "dataProcessed",
    header: "Data processed",
    widthClass: "w-[36%]",
    render: (row) => row.dataProcessed,
  },
  {
    key: "location",
    header: "Location",
    widthClass: "w-[18%]",
    cellClassName: "text-[var(--ink-muted)]",
    render: (row) => row.location,
  },
];

const PRIVACY_SECTIONS: DocSectionAnchor[] = [
  { id: "collected", label: "1. Information we collect" },
  { id: "subprocessors", label: "2. Subprocessors" },
  { id: "retention", label: "3. Retention & deletion" },
  { id: "isolation", label: "4. Security & isolation" },
  { id: "rights", label: "5. Data subject rights" },
  { id: "cookies", label: "6. Essential cookies" },
  { id: "contact", label: "7. Contact" },
];

export default function PrivacyPage() {
  return (
    <StickyDocShell
      title="Privacy Policy"
      subtitle="How Chat2Sell protects, processes, and respects your simulation data and account privacy."
      lastUpdated="October 2026"
      sections={PRIVACY_SECTIONS}
      navGroup="legal"
      currentPath="/privacy"
    >
      <EditorialCallout title="Our Core Commitment: We Do Not Train Public Models on Your Conversations">
        Your sales chat transcripts, customer objection handling drills, and internal sales playbooks remain your confidential workspace property. Chat2Sell does not use customer simulation content to train public AI foundation models without explicit organizational authorization.
      </EditorialCallout>

      {/* 1. Information Collected */}
      <section id="collected" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-4">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          1. Information We Collect
        </h2>
        <p>To deliver high-fidelity sales simulation and team analytics, we collect:</p>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Account &amp; Workspace Information:</strong>{" "}
            Email address, hashed authentication credentials, organization membership roles, and workspace settings.
          </li>
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Simulation Transcripts &amp; Content:</strong>{" "}
            Practice messages, sales pitches, and objections submitted during chat simulations.
          </li>
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Evaluation &amp; Performance Metrics:</strong>{" "}
            AI-generated win/loss outcomes, 1 to 5 scoring rubrics, coaching breakdowns, and token utilization records.
          </li>
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Technical &amp; Diagnostics Data:</strong>{" "}
            Request IP addresses (for rate-limiting and abuse prevention), user agent headers, and error logs.
          </li>
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Billing &amp; Transaction Records:</strong>{" "}
            When you purchase a paid subscription, payment processing and invoicing are handled securely by our Merchant of Record, Dodo Payments. Chat2Sell does not collect or store full credit card numbers; we process only subscription identifiers, transaction status, billing contact details, and tax invoice metadata.
          </li>
        </ul>
      </section>

      {/* 2. Subprocessor Disclosure */}
      <section id="subprocessors" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-5">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          2. Third-Party Subprocessor Disclosure
        </h2>
        <p>
          Chat2Sell partners with verified infrastructure and artificial intelligence service providers to deliver the platform. Each subprocessor is vetted for strict data protection compliance:
        </p>

        <EditorialTable
          columns={SUBPROCESSOR_COLUMNS}
          rows={SUBPROCESSORS}
          rowKey={(row) => row.name}
        />

        <p className="text-[14px] text-[var(--ink-muted)]">
          For our complete registry of infrastructure partners, transfer safeguards, and 30-day change notification policies, visit our dedicated{" "}
          <Link
            href="/subprocessors"
            className="text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
          >
            Subprocessors Directory
          </Link>
          .
        </p>
      </section>

      {/* 3. Retention & Deletion */}
      <section id="retention" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-4">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          3. Data Retention &amp; Deletion Policy
        </h2>
        <p>
          We retain your simulation data only as long as your workspace remains active:
        </p>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Simulation Deletion:</strong>{" "}
            When a user or team admin deletes a simulation chat, the chat record, message history, and evaluation summaries are immediately removed from the active database, and corresponding Redis cache entries are evicted.
          </li>
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Organization &amp; Account Deletion:</strong>{" "}
            Deleting an organization cascades deletion across all associated memberships, invitations, simulations, and usage ledgers.
          </li>
        </ul>
      </section>

      {/* 4. Security & Tenant Isolation */}
      <section id="isolation" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-3">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          4. Security &amp; Multi-Tenant Isolation
        </h2>
        <p>
          Chat2Sell enforces strict defense-in-depth isolation using PostgreSQL Row Level Security (RLS) policies and private tenant helper functions. Customer simulation records are strictly segregated by organization boundary, preventing cross-tenant data access.
        </p>
      </section>

      {/* 5. User Rights */}
      <section id="rights" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-3">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          5. Data Subject Rights (GDPR &amp; CCPA)
        </h2>
        <p>
          Depending on your jurisdiction, you have the right to access, export, correct, or request deletion of your personal data. You may export transcripts directly from the platform interface or submit privacy inquiries to our team.
        </p>
      </section>

      {/* 6. Cookies & Tracking Technologies */}
      <section id="cookies" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-3">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          6. Cookies &amp; Essential Session Storage
        </h2>
        <p>
          Chat2Sell uses only strictly necessary cookies for user authentication, security, and workspace multi-tenancy. We do not use third-party advertising cookies, marketing pixels, or cross-site tracking technologies. For full details on our cookie inventory and storage practices, please visit our dedicated{" "}
          <Link
            href="/cookies"
            className="text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
          >
            Cookie Policy
          </Link>
          .
        </p>
      </section>

      {/* 7. Contact */}
      <section id="contact" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-3">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          7. Privacy Inquiries &amp; Contact
        </h2>
        <p>
          If you have questions regarding this Privacy Policy or data processing practices, please email{" "}
          <a
            href="mailto:privacy@chat2sell.in"
            className="text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
          >
            privacy@chat2sell.in
          </a>
          .
        </p>
      </section>
    </StickyDocShell>
  );
}
