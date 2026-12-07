import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RiskLens | AI Risk Intelligence & GRC",
  description:
    "Enterprise AI-powered Governance, Risk, and Compliance platform.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 font-sans text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
