import React from "react";
import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { Providers } from "./providers";
import LocaleWrapper from "@/components/LocaleWrapper";
import "./css/globals.css";
import { ThemeModeScript } from "flowbite-react";
import { Manrope } from "next/font/google";

const manrope = Manrope({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Snooker Club Management",
  description:
    "Manage THE HIT HUB tables, sessions, customers, payments and daily club operations.",
  // Use an absolute URL so localized routes (/en/*) never resolve the favicon
  // relative to the locale path (for example, /en/favicon.png).
  icons: {
    icon: "https://thehithub-snooker-management.vercel.app/favicon.png",
    shortcut: "https://thehithub-snooker-management.vercel.app/favicon.png",
    apple: "https://thehithub-snooker-management.vercel.app/favicon.png",
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const messages = await getMessages();

  return (
    <html lang="en">
      <head>
        <ThemeModeScript />
      </head>
      <body className={manrope.className}>
        <LocaleWrapper>
          <NextIntlClientProvider messages={messages}>
            <Providers>{children}</Providers>
          </NextIntlClientProvider>
        </LocaleWrapper>
      </body>
    </html>
  );
}
