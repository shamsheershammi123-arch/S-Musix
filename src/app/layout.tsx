import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Providers } from "@/components/Providers";
import "./globals.css";

const plusJakarta = localFont({
  src: "./fonts/PlusJakartaSans-Latin.woff2",
  weight: "400 800",
  style: "normal",
  variable: "--font-plus-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: "S-Musix — Stream Free Music, Live Radio & Cloud Audio",
  description:
    "Full-stack music streaming PWA uniting Audius indie tracks, Radio Browser live stations, YouTube Music charts, synced LRCLIB lyrics, and private cloud uploads.",
  applicationName: "S-Musix",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "S-Musix",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/icon-192.png",
  },
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('smusix-theme');var isDark=t!=='light';var r=document.documentElement;if(isDark){r.classList.add('dark');r.style.colorScheme='dark';}else{r.classList.remove('dark');r.style.colorScheme='light';}}catch(e){document.documentElement.classList.add('dark');}})();`;

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
  colorScheme: "dark light",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${plusJakarta.variable} dark`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased bg-slate-50 text-slate-900 dark:bg-[#09090b] dark:text-zinc-100 selection:bg-emerald-500/30 selection:text-emerald-900 dark:selection:text-emerald-100 transition-colors duration-200">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
