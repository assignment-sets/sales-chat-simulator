import type { Metadata } from "next";
import Link from "next/link";
import { StickyDocShell } from "@/components/public/StickyDocShell";
import { EditorialCallout } from "@/components/public/EditorialCallout";
import { CopyEmailButton } from "@/components/support/CopyEmailButton";
import type { DocSectionAnchor } from "@/components/public/DocTocNav";
import { constructPublicMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-static";
export const revalidate = false;

export const metadata: Metadata = constructPublicMetadata({
  title: "Security & AI Data Training Disclosure",
  description:
    "Security architecture, multi-tenant isolation, data encryption, and zero foundation model training disclosures for Chat2Sell.",
  path: "/security",
});

const SECURITY_SECTIONS: DocSectionAnchor[] = [
  { id: "governance", label: "1. AI data governance" },
  { id: "encryption", label: "2. Encryption" },
  { id: "isolation", label: "3. Multi-tenant isolation" },
  { id: "hardening", label: "4. Application hardening" },
  { id: "subprocessors", label: "5. Subprocessor due diligence" },
  { id: "disclosure", label: "6. Vulnerability disclosure" },
];

const ENCRYPTION_SPECS = [
  {
    layer: "Encryption in transit",
    detail:
      "All data transmitted between your browser, Chat2Sell servers, and third-party subprocessors is secured using modern TLS 1.3 and HTTPS encryption with strict HTTP Strict Transport Security (HSTS) headers.",
  },
  {
    layer: "Encryption at rest",
    detail:
      "All database records, user credentials, conversation histories, and analytics are stored on encrypted volumes utilizing AES-256 encryption managed by Supabase on Amazon Web Services (AWS) data centers.",
  },
  {
    layer: "Secure cookie flags",
    detail:
      "Authentication tokens are transmitted strictly via encrypted, HttpOnly, SameSite=Lax session cookies that are inaccessible to client-side scripts.",
  },
] as const;

const ISOLATION_LAYERS = [
  {
    title: "1. PostgreSQL Row Level Security (RLS)",
    description:
      "Database tables enforce granular RLS policies. Queries execute with tenant-authenticated contexts ensuring users can only read or write rows that belong to their authorized workspace.",
  },
  {
    title: "2. Explicit Application-Level Tenant Scoping",
    description: (
      <>
        As a second line of defense, our server API routes explicitly enforce organization ID filters (
        <code className="font-mono text-[13px] bg-[var(--surface-muted)] px-1.5 py-0.5 rounded text-[var(--ink-primary)]">
          .eq(&quot;organization_id&quot;, orgId)
        </code>
        ) and validate sub-resource ownership before querying the database.
      </>
    ),
  },
  {
    title: "3. Tenant-Partitioned Caching & Locks",
    description: (
      <>
        All temporary Redis cache entries and concurrency locks are strictly partitioned by organization and user keys (e.g.,{" "}
        <code className="font-mono text-[13px] bg-[var(--surface-muted)] px-1.5 py-0.5 rounded text-[var(--ink-primary)]">
          orgId:userId
        </code>
        ), completely preventing cross-tenant cache bleeding.
      </>
    ),
  },
] as const;

export default function SecurityPage() {
  return (
    <StickyDocShell
      title="Security & AI Data Training Disclosure"
      subtitle="How we protect your workspace data, enforce tenant isolation, and ensure zero public model training."
      lastUpdated="October 2026"
      sections={SECURITY_SECTIONS}
      navGroup="trust"
      currentPath="/security"
    >
      <EditorialCallout title="Zero Foundation Model Training Commitment">
        Your company&apos;s sales pitch scripts, practice conversation transcripts, rep objection handling logs, and internal coaching feedback remain strictly confidential to your workspace. Neither Chat2Sell nor our cloud inference partners (including Groq Inc.) use your proprietary simulation inputs or outputs to train, fine-tune, or improve public foundation models.
      </EditorialCallout>

      {/* 1. AI Data Governance */}
      <section id="governance" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-4">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          1. AI Data Governance &amp; Zero-Retention Inference
        </h2>
        <p>
          We architected Chat2Sell with an enterprise-first AI boundary. When reps engage in interactive practice sessions:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-0 border-y border-[var(--border-subtle)] py-6">
          <div className="md:pr-8 space-y-1.5">
            <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
              Zero Public Model Training
            </h3>
            <p className="text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
              No customer prompt, practice dialogue, or scoring critique is ever shared with third-party LLM providers for the purpose of training public models.
            </p>
          </div>
          <div className="md:pl-8 md:border-l md:border-[var(--border-subtle)] space-y-1.5">
            <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
              Ephemeral Inference Processing
            </h3>
            <p className="text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
              Inference requests sent to our Groq LPU processing cluster are processed in memory and discarded immediately upon completion of response streaming.
            </p>
          </div>
        </div>
      </section>

      {/* 2. Data Encryption */}
      <section id="encryption" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-4">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          2. Encryption in Transit &amp; at Rest
        </h2>
        <p>
          Chat2Sell implements industry-standard cryptographic protocols to protect data across all states:
        </p>

        <dl className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          {ENCRYPTION_SPECS.map((spec) => (
            <div
              key={spec.layer}
              className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6"
            >
              <dt className="sm:col-span-4 text-[14px] font-semibold text-[var(--ink-primary)]">
                {spec.layer}
              </dt>
              <dd className="sm:col-span-8 text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
                {spec.detail}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* 3. Multi-Tenant Isolation */}
      <section id="isolation" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-4">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          3. Multi-Tenant Isolation (Defense-in-Depth)
        </h2>
        <p>
          We employ a defense-in-depth isolation framework to prevent any possibility of cross-tenant data leakage:
        </p>

        <dl className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          {ISOLATION_LAYERS.map((layer) => (
            <div key={layer.title} className="py-5 space-y-1.5">
              <dt className="text-[15px] font-semibold text-[var(--ink-primary)]">
                {layer.title}
              </dt>
              <dd className="text-[14px] leading-[1.65] text-[var(--ink-secondary)]">
                {layer.description}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* 4. Application Hardening */}
      <section id="hardening" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-4">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          4. Application Hardening &amp; Error Sanitization
        </h2>
        <p>
          We protect user experience and infrastructure integrity by applying strict API hygiene:
        </p>
        <ul className="list-disc pl-5 space-y-2.5">
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Sanitized Error Responses:</strong>{" "}
            API endpoints never expose raw stack traces, database schema details, or third-party SDK exception strings to the client. Internal errors are logged securely on the server while returning clean, sanitized error messages to the user.
          </li>
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Brute-Force &amp; Abuse Mitigation:</strong>{" "}
            Upstash Redis sliding-window rate limiters protect mutation endpoints, authentication routes, and AI generation calls against automated abuse and denial-of-service attempts.
          </li>
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">CSRF Protection:</strong>{" "}
            Mutation requests require verified origin headers matching trusted application domains.
          </li>
        </ul>
      </section>

      {/* 5. Subprocessor Due Diligence */}
      <section id="subprocessors" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-4">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          5. Subprocessor Security &amp; Due Diligence
        </h2>
        <p>
          Every external infrastructure vendor we partner with is evaluated for stringent data security compliance, including SOC 2 Type II certifications, ISO 27001 compliance, and adherence to GDPR Data Processing Addendums.
        </p>
        <p>
          For a complete, transparent directory of our third-party infrastructure and AI processors, please visit our dedicated{" "}
          <Link
            href="/subprocessors"
            className="text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
          >
            Subprocessors Directory
          </Link>
          .
        </p>
      </section>

      {/* 6. Vulnerability Disclosure */}
      <section id="disclosure" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-4">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          6. Vulnerability Disclosure Program
        </h2>
        <p>
          We welcome responsible security research. If you discover a security vulnerability or suspect an unauthorized access attempt, please report it immediately to our security engineering team:
        </p>

        <div className="bg-[var(--surface-subtle)] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <a
            href="mailto:security@chat2sell.in"
            className="font-mono text-[14px] font-medium text-[var(--ink-primary)] hover:underline underline-offset-4 public-focus"
          >
            security@chat2sell.in
          </a>
          <CopyEmailButton email="security@chat2sell.in" />
        </div>

        <p className="text-[14px] text-[var(--ink-muted)]">
          Please include steps to reproduce, affected endpoints, and any relevant payload logs. We commit to acknowledging reports within 24 business hours and will not pursue legal action against researchers acting in good faith under safe harbor guidelines.
        </p>
      </section>
    </StickyDocShell>
  );
}
