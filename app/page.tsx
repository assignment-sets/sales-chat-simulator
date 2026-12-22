import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { LandingHero } from "@/components/landing/LandingHero";
import { constructPublicMetadata, DEFAULT_OG_IMAGE } from "@/lib/seo/metadata";

const home = constructPublicMetadata({
  title: "AI Sales Practice Simulator",
  description:
    "Practice handling sales objections in chat with AI buyers. Get instant feedback on what worked and what to say next.",
  path: "/",
});

const preview = {
  title: "Chat2Sell | AI Sales Practice Simulator",
  images: [DEFAULT_OG_IMAGE],
};

export const metadata: Metadata = {
  ...home,
  openGraph: { ...home.openGraph, ...preview },
  twitter: { ...home.twitter, ...preview },
};

export default async function HomePage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/chats");
  }

  return <LandingHero />;
}
