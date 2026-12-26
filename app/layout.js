import "./globals.css";

export const metadata = {
  title: "PRDForge AI — AI PRD Generator",
  description:
    "Think like an AI Product Manager, not just someone prompting a model. Discover, Design, Develop, Deploy.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
