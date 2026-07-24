import type { Metadata } from "next";
import { headers } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host =
    requestHeaders.get("x-forwarded-host") ??
    requestHeaders.get("host") ??
    "localhost:3000";
  const protocol =
    requestHeaders.get("x-forwarded-proto") ??
    (host.includes("localhost") ? "http" : "https");
  const origin = `${protocol}://${host}`;

  return {
    metadataBase: new URL(origin),
    title: "Museum of Unmade Choices",
    description:
      "An interactive artwork that turns hesitation, movement, and commitment into a living portrait of the paths you did not take.",
    openGraph: {
      title: "Museum of Unmade Choices",
      description: "Every decision leaves a ghost.",
      type: "website",
      images: [
        {
          url: `${origin}/og.png`,
          width: 1732,
          height: 918,
          alt: "Museum of Unmade Choices — every decision leaves a ghost.",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "Museum of Unmade Choices",
      description: "Every decision leaves a ghost.",
      images: [`${origin}/og.png`],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        {children}
      </body>
    </html>
  );
}
