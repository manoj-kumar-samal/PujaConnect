import "./globals.css";
import { Inter, Noto_Sans_Oriya } from "next/font/google";
import { LanguageProvider } from "@/i18n/LanguageContext";
import { AuthProvider } from "@/context/AuthContext";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap"
});

const notoSansOriya = Noto_Sans_Oriya({
  subsets: ["oriya"],
  variable: "--font-noto-oriya",
  display: "swap"
});

export const metadata = {
  title: {
    default: "PujaConnect",
    template: "%s | PujaConnect"
  },
  description: "Public website for Bajaranga Puja Committee, Palapatana, Srirampur.",
  icons: {
    icon: "/icon.svg"
  }
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${notoSansOriya.variable}`}>
        <LanguageProvider>
          <AuthProvider>{children}</AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
