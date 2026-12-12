import type { Metadata } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: "EnigmaCast · Live bridge",
  description: "Send your phone screen to an Enigma2 receiver through your home bridge.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
