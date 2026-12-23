import "./globals.css";

export const metadata = {
  title: "PujaConnect",
  description: "Saraswati Puja committee management system"
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
