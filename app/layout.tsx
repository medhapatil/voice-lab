import type { Metadata, Viewport } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Voice Lab", description: "Personalized assistive speech recognition prototype", applicationName: "Voice Lab", manifest: "/manifest.webmanifest" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#172b30" };
export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) {
  return <html lang="en"><body>{children}</body></html>;
}
