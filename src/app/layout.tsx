import React from "react";
import type { Metadata } from "next";

const appUrl =
  process.env.NEXT_PUBLIC_APP_URL ||
  "https://thehithub-snooker-management.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: "THE HIT HUB | Snooker Club Management",
    template: "%s | THE HIT HUB",
  },
  description:
    "THE HIT HUB snooker club management — manage tables, sessions, customers, payments and club operations.",
  applicationName: "THE HIT HUB",
  icons: {
    icon: "/favicon.png",
    shortcut: "/favicon.png",
    apple: "/favicon.png",
  },
  other: {
    sitemaps: "/sitemap.xml",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
