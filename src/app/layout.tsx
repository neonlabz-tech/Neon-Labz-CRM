import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";
import { SpeedInsights } from "@vercel/speed-insights/next"

const font = localFont({ src: "./fonts/jakarta.woff2", variable: "--font-jakarta", display: "swap", weight: "200 800" });

export const metadata: Metadata = {
  title: { default: "NeonLabz CRM", template: "%s | NeonLabz CRM" },
  description: "NeonLabz customer, project and finance workspace.",
};

export const viewport: Viewport = { themeColor: "#7a2bf0" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={font.variable}>
      {/* Some browser extensions add attributes to <body> before React loads; that is not an error in this app. */}
      <body className="font-sans" suppressHydrationWarning>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
