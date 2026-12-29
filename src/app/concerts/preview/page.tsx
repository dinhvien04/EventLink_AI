import type { Metadata } from "next";
import { CinematicConcertHero } from "@/components/cinematic-concert-hero";

export const metadata: Metadata = {
  title: "Cinematic Concert Preview",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <CinematicConcertHero />;
}
