import type { Metadata, Viewport } from "next";
import React from "react";
import "@fontsource-variable/newsreader/index.css";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource-variable/figtree/index.css";
import "@fontsource-variable/jetbrains-mono/index.css";
import "./globals.css";
import "./decision.css";
import "./playground.css";
import "./preview.css";
import "./glass.css";

export const metadata: Metadata = {
  title: "Sunborn: semantic caching for LLM APIs",
  description:
    "Sunborn is a Rust gateway that answers repeated and reworded LLM prompts from cache, and refuses reuse when a small change in wording changes the meaning. Try it in the playground.",
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
};

// Marks the document as scripted before first paint, so scroll reveals never
// hide content for visitors without JavaScript.
const JS_FLAG = "document.documentElement.classList.add('js')";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: JS_FLAG }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
