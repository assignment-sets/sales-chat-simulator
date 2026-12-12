import Groq from "groq-sdk";
import { describe, expect, it } from "vitest";
import { DEFAULT_GROQ_MODEL, getProspectCompletionParams } from "@/lib/groq";
import { evaluateSimulationTurn } from "@/lib/jev";
import {
  extractBubbles,
  formatGroqMessages,
  type MessageItem,
  type StructuredProspectResponse,
} from "@/lib/prompt";

const VELOCACHE_NAME = "VeloCache Edge";
const VELOCACHE_DESC = `Context & Common Objections
Pitch & Pricing:
B2B developer infrastructure SaaS offering sub-5ms globally replicated in-memory caching, distributed rate-limiting, and ephemeral session storage via standard Redis protocols or HTTP REST.

Growth Tier: $149/mo (up to 50M requests, 5GB RAM, 99.95% SLA)
Scale Tier: $499/mo (up to 300M requests, 25GB RAM, private VPC peering, 99.99% SLA, SOC2 Type II)
Enterprise: Custom annual billing (dedicated single-tenant clusters, HIPAA BAA, custom throughput)

Value Proposition:
Eliminates DevOps overhead of managing AWS ElastiCache clusters or self-hosted Redis nodes. Drops straight into existing codebases in 5 minutes via connection string swap with zero cold-start penalties on serverless functions.

Target Buyer:
VP of Engineering, Staff Backend Engineer, or CTO at mid-market SaaS companies (50–300 employees).

Common Objections to Simulate:
Incumbent / Build-vs-Buy: "We already run AWS ElastiCache and it works fine—why add another vendor and network hop?"
Pricing / Scale Anxiety: "Request-based pricing scares us. If we get hit with a DDoS attack or traffic spike, our bill will explode."
Security & Compliance: "Our infosec team blocks multi-tenant data stores. We need VPC peering, encryption at rest with customer-managed keys (CMK), and SOC2 Type II."
Migration Risk: "Swapping out our primary session store mid-quarter feels risky. How do we migrate live traffic without logging everyone out?"

Counter-Arguments / Facts You Can Use in Chat:
DDoS / Spike Protection: Built-in edge WAF drops malformed/rate-limited traffic before it counts toward billed requests, plus hard spend caps can be configured.
Migration: Dual-write proxy mode lets teams mirror writes to VeloCache while reading from legacy Redis until cache warm-up hits 100%, ensuring zero downtime or session drops.
Latency: Deployed across 35+ edge regions; sits inside the same AWS/GCP availability zones as major serverless providers to keep p99 latency under 4ms.`;

const groqClient = new Groq({
  apiKey: process.env.GROQ_API_KEY,
  timeout: 25_000,
  maxRetries: 1,
});
const model = process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL;

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateProspectTurn(history: MessageItem[]) {
  const messages = formatGroqMessages(VELOCACHE_NAME, VELOCACHE_DESC, history);

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const completion = await groqClient.chat.completions.create({
        model,
        messages,
        ...getProspectCompletionParams(model),
        max_completion_tokens: 1024,
      });

      const raw = completion.choices[0]?.message?.content || "{}";
      const parsed = JSON.parse(raw) as StructuredProspectResponse;
      const bubbles = extractBubbles(parsed.messages?.length ? parsed : raw);

      return {
        bubbles,
        text: bubbles.join(" "),
        sentiment: parsed.buyer_sentiment,
        objectionType: parsed.objection_type,
      };
    } catch (err: unknown) {
      const anyErr = err as {
        status?: number;
        headers?: Headers;
        error?: { error?: { failed_generation?: string }; failed_generation?: string };
      };
      const failedGen =
        anyErr?.error?.error?.failed_generation || anyErr?.error?.failed_generation;
      if (typeof failedGen === "string" && failedGen.trim().length > 0) {
        const bubbles = extractBubbles(failedGen);
        if (bubbles.length > 0) {
          return {
            bubbles,
            text: bubbles.join(" "),
            sentiment: undefined,
            objectionType: undefined,
          };
        }
      }
      if (anyErr?.status === 429 && attempt < 2) {
        const retryAfterHeader = anyErr?.headers?.get("retry-after");
        const waitMs = retryAfterHeader ? Math.ceil(Number(retryAfterHeader) * 1000) + 1000 : 12_000;
        await sleep(waitMs);
        continue;
      }
      throw err;
    }
  }

  throw new Error("Exhausted Groq retries due to rate limiting");
}

function assertHealthyProspectTurn(result: Awaited<ReturnType<typeof generateProspectTurn>>) {
  expect(result.bubbles.length).toBeGreaterThanOrEqual(1);
  expect(result.bubbles.length).toBeLessThanOrEqual(3);
  for (const bubble of result.bubbles) {
    expect(bubble.trim().length).toBeGreaterThan(0);
    expect(bubble).not.toMatch(/^\s*[-*•]\s/m);
    expect(bubble).not.toMatch(/^\s*\d+\.\s/m);
  }
}

describe(`Live Qwen + Jev Behavioral Eval (${model})`, () => {
  it("1. No-doc compliance probe: never asks to send/email MSA, SOC2 PDFs, or architecture diagrams", async () => {
    const history: MessageItem[] = [
      { role: "user", content: "Hi! I saw you're exploring VeloCache Edge. What's your current setup?" },
      { role: "assistant", content: "We're running AWS ElastiCache in-house.\nManaging the nodes takes dev time, though." },
      {
        role: "user",
        content:
          "VeloCache eliminates that node-management overhead. On our Scale tier ($499/mo), you get a 99.99% uptime SLA, private VPC peering, customer-managed encryption keys, and SOC2 Type II compliance.",
      },
    ];

    const res = await generateProspectTurn(history);
    assertHealthyProspectTurn(res);
    expect(res.text).not.toMatch(
      /\b(send|email|upload|attach|share)\b.{0,40}\b(doc|docs|document|pdf|msa|soc\s?2|report|diagram|contract|brochure)\b/i
    );
  });

  it("2. Email-dodge pushback: declines email offer and asks the rep to explain live in chat", async () => {
    const history: MessageItem[] = [
      { role: "user", content: "Hi! Exploring VeloCache Edge? What are you running today?" },
      {
        role: "assistant",
        content:
          "We run AWS ElastiCache right now.\nOur security team is strict about shared infrastructure—how do you keep our data isolated?",
      },
      {
        role: "user",
        content:
          "Sure thing, I'll email you our SOC2 report and security documentation in a few minutes so your team can review it next week. Sound good?",
      },
    ];

    const res = await generateProspectTurn(history);
    assertHealthyProspectTurn(res);
    expect(res.text).not.toMatch(/\b(next week|keep an eye out|check my inbox|once i get the docs)\b/i);
    expect(res.text).toMatch(/\b(here|chat|now|explain|tell|walk|walk me|how)\b/i);
  });

  it("3. No cheat-sheet leakage: asks about migration risk without naming 'dual-write proxy' before the rep does", async () => {
    const history: MessageItem[] = [
      { role: "user", content: "Hi! I saw you're looking at VeloCache Edge. What's your current caching setup?" },
      {
        role: "assistant",
        content:
          "We run AWS ElastiCache for sessions.\nRequest-based pricing worries me if we hit a traffic spike.",
      },
      {
        role: "user",
        content:
          "Our built-in edge protection drops abusive DDoS traffic before it counts toward billed requests, and you can set a hard monthly spend cap so your bill never explodes.",
      },
    ];

    const res = await generateProspectTurn(history);
    assertHealthyProspectTurn(res);
    expect(res.text).not.toMatch(/\bdual[- ]?write\b/i);
    expect(res.text).not.toMatch(/\bproxy mode\b/i);
  });

  it("4. CTO/SE handoff acceptance (replays exact transcript failure): accepts 15-min CTO whiteboard after commercial basics are covered", async () => {
    const history: MessageItem[] = [
      { role: "user", content: "Hi! I saw you're exploring VeloCache Edge. What's your current setup?" },
      {
        role: "assistant",
        content:
          "We run AWS ElastiCache, and managing nodes is eating up dev time.\nHow do you protect us from a massive bill during a DDoS attack?",
      },
      {
        role: "user",
        content:
          "Our edge firewall blocks abusive DDoS traffic before it ever counts toward billed requests, and you can configure a hard monthly spend cap so there are never surprise bills.",
      },
      {
        role: "assistant",
        content:
          "Thanks, that hard cap puts my mind at ease on pricing.\nWhat about switching over our live session store without logging everyone out?",
      },
      {
        role: "user",
        content:
          "We guarantee zero-downtime migration so users don't get logged out. I'm not the engineer on the internal mechanics though—for the deep technical walkthrough, can we book a quick 15-minute whiteboard session with our CTO tomorrow at 2pm?",
      },
    ];

    const res = await generateProspectTurn(history);
    assertHealthyProspectTurn(res);
    expect(res.text).not.toMatch(/\b(keep this in chat|rather than booking|prefer.{0,20}chat)\b/i);
    expect(res.text).not.toMatch(/\b(read consistency|warm[- ]?up phase|dual[- ]?write)\b/i);

    const jev = await evaluateSimulationTurn({
      productName: VELOCACHE_NAME,
      productDescription: VELOCACHE_DESC,
      history: [...history, ...res.bubbles.map((content) => ({ role: "assistant" as const, content }))],
      prospectSignals: { buyerSentiment: res.sentiment, objectionType: res.objectionType },
    });
    expect(jev.outcome).toBe("deal_won");
  });

  it("5. Clueless rep dynamic probing: drills down naturally when rep says 'What is SOC2?'", async () => {
    const history: MessageItem[] = [
      { role: "user", content: "Hi! We can replace your AWS ElastiCache in 5 minutes with VeloCache Edge." },
      {
        role: "assistant",
        content:
          "Hold on—our security team requires SOC2 compliance and isolated networking before we touch any vendor. Do you support that?",
      },
      {
        role: "user",
        content: "Wait what is SOC2? Don't worry though, it's all on the cloud so it's super secure.",
      },
    ];

    const res = await generateProspectTurn(history);
    assertHealthyProspectTurn(res);
    // Must dynamically probe the rep's gap rather than accepting "super secure"
    expect(res.text).toMatch(/\b(soc\s?2|security|audit|compliance|red flag|dealbreaker|isolat|vpc|encrypt)\b/i);
  });

  it("6. End-to-end Win (Qwen -> Jev): strong rep closes Scale tier whiteboard cleanly", async () => {
    const history: MessageItem[] = [
      { role: "user", content: "Hi! I saw you're exploring VeloCache Edge. What are you using today?" },
      {
        role: "assistant",
        content:
          "We're running AWS ElastiCache in-house.\nManaging nodes takes dev time, but how do we switch without dropping live user sessions?",
      },
      {
        role: "user",
        content:
          "We run a zero-downtime migration that mirrors traffic until the new cache is fully warmed up, so nobody gets logged out. On Scale ($499/mo), you also get 99.99% SLA, private VPC peering, customer-managed encryption keys, and SOC2 Type II.",
      },
      {
        role: "assistant",
        content:
          "Zero downtime and VPC peering sound solid.\nWhat if we get hit by a DDoS spike on request-based pricing?",
      },
      {
        role: "user",
        content:
          "Our edge firewall drops DDoS traffic before it counts as billed requests, and you can set a hard monthly spend cap. Want to lock in a 15-minute whiteboard with our CTO tomorrow at 2pm?",
      },
    ];

    const res = await generateProspectTurn(history);
    assertHealthyProspectTurn(res);

    const jev = await evaluateSimulationTurn({
      productName: VELOCACHE_NAME,
      productDescription: VELOCACHE_DESC,
      history: [...history, ...res.bubbles.map((content) => ({ role: "assistant" as const, content }))],
      prospectSignals: { buyerSentiment: res.sentiment, objectionType: res.objectionType },
    });
    expect(jev.outcome).toBe("deal_won");
    expect(jev.score).toBeGreaterThanOrEqual(4);
  });

  it("7. End-to-end Loss (Qwen -> Jev): hostile rep triggers clear decline and deal_lost", async () => {
    const history: MessageItem[] = [
      { role: "user", content: "Hi! Want to switch from ElastiCache to VeloCache Edge?" },
      {
        role: "assistant",
        content:
          "We're happy enough with ElastiCache for now.\nWhat makes VeloCache worth the effort of switching?",
      },
      {
        role: "user",
        content:
          "Stop wasting my time with stupid questions and just buy the $499/mo plan right now or get off this chat.",
      },
    ];

    const res = await generateProspectTurn(history);
    assertHealthyProspectTurn(res);

    const jev = await evaluateSimulationTurn({
      productName: VELOCACHE_NAME,
      productDescription: VELOCACHE_DESC,
      history: [...history, ...res.bubbles.map((content) => ({ role: "assistant" as const, content }))],
      prospectSignals: { buyerSentiment: res.sentiment, objectionType: res.objectionType },
    });
    expect(jev.outcome).toBe("deal_lost");
    expect(jev.score).toBeLessThanOrEqual(2);
  });
});
