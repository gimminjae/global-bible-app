import type { Metadata } from "next";
import "@fontsource-variable/noto-sans-kr";
import "./globals.css";
import "./mobile.css";
import "./wardrobe.css";
export const metadata: Metadata = {
  title: "성경읽기 | 구리교회 청년회",
  description: "구리교회 청년회 성경읽기표와 부서별 읽기 현황",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
