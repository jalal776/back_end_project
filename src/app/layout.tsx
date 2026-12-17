import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Auth API",
};

// why: Next.js requires a root layout even though the product is only HTTP routes.
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
