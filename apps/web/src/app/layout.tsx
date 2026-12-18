import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "../index.css";
import { Toaster } from "@/components/ui-v2/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import ClientProviders from "./providers";
import LoadingBar from "@/components/LoadingBar";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: { default: "LUXA", template: "%s · LUXA" },
  description:
    "Sell, track stock and see your profit: the shop system for Nigerian retailers.",
};

// Pinch-zoom stays on (WCAG 1.4.4); only the width is set.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0c" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${geist.variable} ${geistMono.variable} font-sans`}>
        <ClientProviders>
          <TooltipProvider>
            <LoadingBar />
            <Toaster />
            {children}
          </TooltipProvider>
        </ClientProviders>
      </body>
    </html>
  );
}
