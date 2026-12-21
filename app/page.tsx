import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { LandingHero } from "@/components/landing/LandingHero";
import { constructPublicMetadata } from "@/lib/seo/metadata";

const home = constructPublicMetadata({
  title: "AI Sales Practice Simulator",
  description:
    "Practice handling sales objections in chat with AI buyers. Get instant feedback on what worked and what to say next.",
  path: "/",
});

const preview = {
  title: "Chat2Sell | AI Sales Practice Simulator",
  images: [
    {
      url: "/brand/chat2sell-practice-v2.png",
      width: 1200,
      height: 630,
      type: "image/png",
      alt: "Chat2Sell — Know what to say when buyers push back. Live objection simulator showing a 5/5 Next step booked coaching score.",
    },
  ],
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
