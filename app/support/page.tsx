import type { Metadata } from "next";
import { SupportView } from "@/components/support/SupportView";
import { constructPublicMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = constructPublicMetadata({
  title: "Support & Contact",
  description:
    "Get in touch with the Chat2Sell team for help with simulations, team workspaces, or billing inquiries.",
  path: "/support",
});

export default function SupportPage() {
  return <SupportView title="Help & Support" />;
}
