import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const onest = localFont({ src: "./fonts/Onest.ttf", variable: "--font-onest", weight: "100 900", display: "swap" });
export const metadata: Metadata = {
  title: { default: "Edit a video", template: "%s" },
  description: "Upload a clip, answer a few questions, get a finished video.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f1f3f5" };

export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={onest.variable}>
      <body>{children}</body>
    </html>
  );
}
