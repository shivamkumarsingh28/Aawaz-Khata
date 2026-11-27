import "./globals.css";
import type { Metadata, Viewport } from "next";
export const metadata: Metadata = { title: "Aawaz Khata — बोलकर उधार लिखें", description: "Voice-first udhaar ledger for kirana shops", manifest: "/manifest.json" };
export const viewport: Viewport = { themeColor: "#b45309" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="hi"><body>{children}<script dangerouslySetInnerHTML={{__html:`if('serviceWorker' in navigator){navigator.serviceWorker.register('/sw.js').catch(()=>{})}`}}/></body></html>);
}
