"use client";
import { Recovery } from "@/components/feedback";
export default function PageError({ reset }: { reset: () => void }) {
  return <Recovery retry={reset} />;
}
