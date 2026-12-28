import type { NextConfig } from "next";

const headers = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "same-origin" },
  {
    key: "Content-Security-Policy",
    value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
  },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];
export default {
  // Another folder lets the tests build and run while a site is running from .next.
  distDir: process.env.SITE_BUILD_DIR || ".next",
  poweredByHeader: false,
  serverExternalPackages: [
    "better-sqlite3",
    "@prisma/adapter-better-sqlite3",
    "@prisma/client",
    "onnxruntime-node",
    "puppeteer",
    "hyperframes",
    "@hyperframes/producer",
  ],
  // Uploads, renders and models are data, not part of the site.
  outputFileTracingExcludes: { "*": ["./data/**", "./reels-edit/**", "./.tmp/**"] },
  headers: async () => [{ source: "/(.*)", headers }],
} satisfies NextConfig;
