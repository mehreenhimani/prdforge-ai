import "./globals.css";

export const metadata = {
  title: "PRDForge AI — B2B SaaS AI PRD Platform (Public Beta)",
  description:
    "0-to-1 B2B SaaS multi-agent platform for product managers: Discover, Design, Develop, Deploy — freemium public beta, Stripe test checkout, no paying users yet.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
