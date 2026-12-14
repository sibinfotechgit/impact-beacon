import "./globals.css";

export const metadata = {
  title: "Impact Beacon Catalyst Portal",
  description: "A basic prototype for managing catalyst profiles and RFP responses."
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
