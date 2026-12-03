import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";

import { THEME_META } from "@/lib/theme";
import { getTheme } from "@/server/theme";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Party Planner",
    template: "%s · Party Planner",
  },
  description:
    "Plan a party together: invite your group, vote on a date and place, confirm the details, and run the gift draw.",
};

/**
 * The browser chrome follows the chosen theme, so it is generated rather than
 * static. Reads the same `getTheme()` result as the layout (one cookie read).
 */
export async function generateViewport(): Promise<Viewport> {
  const theme = await getTheme();

  return {
    width: "device-width",
    initialScale: 1,
    themeColor: THEME_META[theme].themeColor,
  };
}

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const theme = await getTheme();

  return (
    <html lang="en" data-theme={theme}>
      <body className={`${geistSans.variable} font-sans antialiased`}>{children}</body>
    </html>
  );
}
