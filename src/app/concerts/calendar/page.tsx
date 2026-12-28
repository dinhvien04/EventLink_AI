import type { Metadata } from "next";
import { ConcertHub } from "@/components/concert-hub";
export const metadata: Metadata = { title: "Concert Calendar" };
export default function Page() {
  return <ConcertHub mode="calendar" />;
}
