import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "EventLink AI",
  description: "Find opportunities. Verify access. Make every trip count.",
};

export default function RootLayout({children}: {children: ReactNode}) {
  return <html lang="vi"><body>{children}</body></html>;
}
