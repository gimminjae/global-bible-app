import type { Metadata } from "next";
import { appName, organization } from "@/domain/branding";
import "@fontsource-variable/noto-sans-kr";
import "./globals.css";
import "./mobile.css";
export const metadata: Metadata = {
  title: `성경읽기 | ${organization}`,
  applicationName: appName,
  description: `${organization} 성경읽기표와 개인별·부서별 읽기 현황`,
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
