import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Politique de confidentialité | MESSAY",
  description: "Politique de confidentialité de MESSAY, application de transport interurbain et de tricycle.",
  robots: { index: false, follow: false }, // Retirer uniquement lorsque la version juridique est validée.
};
export const viewport: Viewport = { themeColor: "#e95320", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="fr"><body className="antialiased">{children}</body></html>;
}
