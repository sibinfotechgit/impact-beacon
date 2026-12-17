import "./globals.css";
import "./brand.css";
import "./workspace.css";

export const metadata = {
  title: "Impact Beacon Catalyst Portal",
  description: "Impact Beacon’s private workspace for Catalysts and staff."
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
