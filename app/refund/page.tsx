import type { Metadata } from "next";
import Link from "next/link";
import { StickyDocShell } from "@/components/public/StickyDocShell";
import { EditorialCallout } from "@/components/public/EditorialCallout";
import type { DocSectionAnchor } from "@/components/public/DocTocNav";
import { constructPublicMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-static";
export const revalidate = false;

export const metadata: Metadata = constructPublicMetadata({
  title: "Refund & Cancellation Policy",
  description:
    "Review Chat2Sell's cancellation terms, 14-day refund eligibility criteria, and Dodo Payments Merchant of Record (MoR) disclosures.",
  path: "/refund",
});

const SUPPORT_EMAIL = "support@chat2sell.in";

const REFUND_SECTIONS: DocSectionAnchor[] = [
  { id: "cancellation", label: "1. Subscription cancellation" },
  { id: "eligibility", label: "2. Refund eligibility" },
  { id: "submit", label: "3. Submitting a request" },
  { id: "settlement", label: "4. Refund settlement" },
  { id: "disputes", label: "5. Chargebacks & disputes" },
];

const CANCELLATION_TERMS = [
  {
    title: "Service continues until period end",
    description:
      "When you cancel a subscription, your paid benefits (including simulation quotas, team seat allocations, and advanced scoring) remain fully active throughout the remainder of your paid billing cycle.",
  },
  {
    title: "No mid-cycle prorating",
    description:
      "Because full cloud and AI inference resources are allocated upfront for each billing interval, we do not provide prorated refunds or credits for partial months or unused simulation turns upon voluntary cancellation.",
  },
  {
    title: "Plan upgrades and downgrades",
    description:
      "When upgrading plans, your simulation quota expands immediately and Dodo Payments applies a prorated credit toward the new tier. When downgrading, the change is scheduled for the end of your prepaid billing period (Next Billing Date) — you retain your existing higher-tier limits until renewal, and no mid-cycle cash refunds are issued for early downgrades.",
  },
  {
    title: "Automatic transition to Free tier",
    description:
      "Upon conclusion of your paid period, your account will smoothly revert to our Free plan. All historical chat simulations, transcripts, and evaluation scores remain safe, viewable, and exportable.",
  },
] as const;

export default function RefundPage() {
  return (
    <StickyDocShell
      title="Refund & Cancellation Policy"
      subtitle="Transparent terms on subscription cancellations, refund review criteria, and payment processing."
      lastUpdated="November 2026"
      sections={REFUND_SECTIONS}
      navGroup="legal"
      currentPath="/refund"
    >
      <EditorialCallout title="Merchant of Record Notice (Dodo Payments)">
        Chat2Sell partners with <strong className="font-semibold text-[var(--ink-primary)]">Dodo Payments</strong> as our Merchant of Record (MoR) for digital product sales, subscription billing, and tax compliance. Dodo Payments is the legal entity that processes your transactions, calculates applicable global sales tax (VAT/GST), and issues official invoices. On your credit card or bank account statements, charges will typically be identified as{" "}
        <strong className="font-semibold text-[var(--ink-primary)]">DODO* CHAT2SELL</strong> or{" "}
        <strong className="font-semibold text-[var(--ink-primary)]">DODOPAYMENTS</strong>.
      </EditorialCallout>

      {/* 1. Subscription Cancellation */}
      <section id="cancellation" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-5">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          1. Subscription Cancellation Policy
        </h2>
        <p>
          You have full control over your subscription. You may cancel your paid recurring plan at any time through your organization settings dashboard or by emailing{" "}
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
          >
            {SUPPORT_EMAIL}
          </a>
          .
        </p>

        <dl className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          {CANCELLATION_TERMS.map((term) => (
            <div key={term.title} className="py-4 space-y-1">
              <dt className="text-[15px] font-semibold text-[var(--ink-primary)]">
                {term.title}
              </dt>
              <dd className="text-[14px] leading-[1.65] text-[var(--ink-secondary)]">
                {term.description}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* 2. Refund Eligibility */}
      <section id="eligibility" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-5">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          2. Refund Eligibility &amp; 14-Day Evaluation Window
        </h2>
        <p>
          We want you to be completely confident in Chat2Sell. If you experience technical defects, platform failures, or billing discrepancies, you may request a refund within{" "}
          <strong className="font-semibold text-[var(--ink-primary)]">14 calendar days</strong> of the transaction date.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-0 border-y border-[var(--border-subtle)] py-6">
          <div className="md:pr-8 space-y-2.5">
            <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
              Eligible for refund review
            </h3>
            <ul className="text-[14px] text-[var(--ink-secondary)] space-y-2 list-disc pl-4 leading-[1.6]">
              <li>Severe or persistent platform outages preventing simulation usage.</li>
              <li>Reproducible bugs where AI responses consistently fail to generate.</li>
              <li>Duplicate billing or inadvertent multiple transactions for the same plan.</li>
              <li>Unintended renewals if reported within 48 hours with zero simulation usage.</li>
            </ul>
          </div>

          <div className="md:pl-8 md:border-l md:border-[var(--border-subtle)] space-y-2.5">
            <h3 className="text-[15px] font-semibold text-[var(--ink-muted)]">
              Non-refundable scenarios
            </h3>
            <ul className="text-[14px] text-[var(--ink-secondary)] space-y-2 list-disc pl-4 leading-[1.6]">
              <li>Substantial or complete consumption of monthly simulation quotas.</li>
              <li>Requests submitted after the 14-day evaluation window has elapsed.</li>
              <li>Discontent with AI feedback scores when the system operated as designed.</li>
              <li>Accounts terminated due to violations of our Acceptable Use Policy.</li>
            </ul>
          </div>
        </div>
      </section>

      {/* 3. How to Submit */}
      <section id="submit" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-4">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          3. How to Submit a Refund Request
        </h2>
        <p>
          To ensure your request is reviewed quickly, please email{" "}
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
          >
            {SUPPORT_EMAIL}
          </a>{" "}
          with the following details:
        </p>
        <ol className="list-decimal pl-5 space-y-2 marker:text-[var(--ink-muted)]">
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Account Email &amp; Organization:</strong>{" "}
            The email associated with your Chat2Sell account.
          </li>
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Transaction Identifier:</strong>{" "}
            The invoice number or payment ID from your Dodo Payments receipt.
          </li>
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Description of Issue:</strong>{" "}
            A summary of the technical defect or reason for your request.
          </li>
        </ol>
        <p className="text-[14px] text-[var(--ink-muted)]">
          Our team reviews all inquiries within 24 to 48 business hours. If an issue is verified, a full or partial refund will be authorized.
        </p>
      </section>

      {/* 4. Processing & Settlement */}
      <section id="settlement" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-4">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          4. Refund Settlement &amp; Timelines
        </h2>
        <p>
          Once approved, refunds are processed via Dodo Payments directly to the original payment method used during checkout (credit card, debit card, or supported local method).
        </p>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Disbursement Timeframe:</strong>{" "}
            Funds typically appear on your statement within 3 to 5 business days, depending on your card issuer or banking institution.
          </li>
          <li>
            <strong className="font-semibold text-[var(--ink-primary)]">Currency &amp; Taxes:</strong>{" "}
            Dodo Payments automatically calculates and refunds applicable VAT/GST sales tax collected at checkout.
          </li>
        </ul>
      </section>

      {/* 5. Disputes & Chargebacks */}
      <section id="disputes" className="scroll-mt-24 pt-8 border-t border-[var(--border-subtle)] space-y-3">
        <h2 className="public-heading text-[22px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          5. Chargebacks &amp; Bank Inquiries
        </h2>
        <p>
          We are committed to resolving any legitimate billing concern directly and equitably. If you believe an error occurred, we ask that you contact our team at{" "}
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="text-[var(--ink-primary)] font-medium underline underline-offset-4 decoration-[var(--border-default)] hover:decoration-[var(--ink-primary)] public-focus"
          >
            {SUPPORT_EMAIL}
          </a>{" "}
          prior to filing a formal dispute or chargeback with your issuing bank. Uncoordinated chargebacks may result in administrative dispute fees and automatic suspension of your workspace while the inquiry is investigated.
        </p>
      </section>

      {/* Quiet Bottom Help Strip */}
      <section className="pt-8 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
            Have questions about your bill?
          </h3>
          <p className="text-[14px] text-[var(--ink-secondary)]">
            Our support desk assists with invoice lookups, subscription modifications, and receipt inquiries.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            href="/support"
            className="inline-flex items-center justify-center h-9 px-4 rounded-full border border-[var(--border-default)] bg-[var(--surface-canvas)] text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 public-focus"
          >
            Help center
          </Link>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="inline-flex items-center justify-center h-9 px-4 rounded-full bg-[var(--surface-ink)] text-[var(--surface-canvas)] text-[13px] font-medium hover:opacity-90 transition-opacity duration-150 public-focus"
          >
            Contact billing
          </a>
        </div>
      </section>
    </StickyDocShell>
  );
}
