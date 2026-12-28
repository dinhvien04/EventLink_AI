import type { Metadata } from "next";
import { ConcertHub } from "@/components/concert-hub";
export const metadata: Metadata = { title: "Concert Hub" };
export default function Page() {
  return <ConcertHub mode="hub" />;
}
