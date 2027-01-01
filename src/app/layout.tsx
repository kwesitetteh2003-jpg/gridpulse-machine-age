import type { Metadata } from "next";
import { Fraunces, IBM_Plex_Mono, Outfit } from "next/font/google";
import { AppNav } from "@/components/AppNav";
import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
});

const plex = IBM_Plex_Mono({
  variable: "--font-plex",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "GridPulse — vaccine cold rooms through the next blackout",
  description:
    "GridPulse plans clinic battery, solar, and diesel dispatch from live weather, then mathematically checks that vaccine cold rooms stay between 2°C and 8°C.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${outfit.variable} ${fraunces.variable} ${plex.variable} antialiased`}>
        <AppNav />
        {children}
        <footer className="shell" style={{ padding: "28px 0 48px", color: "var(--muted)", fontSize: 14, lineHeight: 1.6 }}>
          <p>
            <strong style={{ color: "var(--paper)" }}>Rufus Worlanyo</strong> is a software developer. He designed and
            built GridPulse solo, from product design and interface to backend, API integration and deployment.
          </p>
          <p>Live weather comes from Open-Meteo. Clinic electrical and thermal conditions are a physics simulation.</p>
        </footer>
      </body>
    </html>
  );
}
