import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LocaleProvider } from "@/i18n/locale";
import { Shell } from "@/components/shell";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "EventLink AI", template: "%s · EventLink AI" },
  description: "Khám phá concert, lễ hội và sự kiện trên khắp Việt Nam. Theo dõi lịch diễn, kiểm tra nguồn vé và lập kế hoạch cùng EventLink AI.",
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body>
        <LocaleProvider>
          <Shell>{children}</Shell>
        </LocaleProvider>
      </body>
    </html>
  );
}
