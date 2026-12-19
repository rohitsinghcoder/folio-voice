"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ClerkProvider } from "@clerk/nextjs";

/**
 * Keeps every Clerk surface (UserButton popover, Manage Account modal, Sign-In modal)
 * synced in real time with Folio Voice's warm paper Light Mode and Anthropic Claude
 * warm matte charcoal Dark Mode.
 */
export function ThemedClerkProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const syncFromDom = () => {
      const domDark = document.documentElement.classList.contains("dark");
      setIsDark(domDark);
    };

    // Hydrate from saved preference on initial mount if class hasn't settled yet
    try {
      if (window.localStorage.getItem("folio-theme") === "dark") {
        document.documentElement.classList.add("dark");
      }
    } catch {
      // ignore storage errors
    }
    syncFromDom();

    const observer = new MutationObserver(syncFromDom);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  const appearance = useMemo(() => {
    if (isDark) {
      return {
        variables: {
          colorPrimary: "#d4785a",
          colorPrimaryForeground: "#faf9f5",
          colorBackground: "#30302e",
          colorForeground: "#dcdad0",
          colorMuted: "#262624",
          colorMutedForeground: "#a6a49a",
          colorNeutral: "#dcdad0",
          colorInput: "#262624",
          colorInputForeground: "#dcdad0",
          colorBorder: "rgba(222, 220, 209, 0.14)",
          colorRing: "rgba(212, 120, 90, 0.30)",
          colorModalBackdrop: "rgba(18, 18, 16, 0.65)",
          borderRadius: "0.85rem",
          fontFamily:
            "var(--font-sans), ui-sans-serif, system-ui, sans-serif",
        },
        elements: {
          card: "border border-[rgba(222,220,209,0.14)] shadow-2xl",
          userButtonPopoverCard:
            "border border-[rgba(222,220,209,0.14)] shadow-2xl bg-[#30302e]",
          userButtonPopoverMain: "bg-[#30302e]",
          userButtonPopoverFooter:
            "bg-[#262624] border-t border-[rgba(222,220,209,0.12)]",
          userButtonPopoverActionButton:
            "hover:bg-[#393937] text-[#dcdad0]",
          userButtonPopoverActionButtonIcon: "text-[#a6a49a]",
          userPreviewMainIdentifier: "text-[#dcdad0]",
          userPreviewSecondaryIdentifier: "text-[#a6a49a]",
        },
      };
    }

    return {
      variables: {
        colorPrimary: "#c85a17",
        colorPrimaryForeground: "#ffffff",
        colorBackground: "#ffffff",
        colorForeground: "#1a1816",
        colorMuted: "#f3efe8",
        colorMutedForeground: "#5f584e",
        colorNeutral: "#1a1816",
        colorInput: "#faf8f4",
        colorInputForeground: "#1a1816",
        colorBorder: "#e6dfd3",
        colorRing: "rgba(200, 90, 23, 0.25)",
        colorModalBackdrop: "rgba(26, 24, 22, 0.45)",
        borderRadius: "0.85rem",
        fontFamily:
          "var(--font-sans), ui-sans-serif, system-ui, sans-serif",
      },
      elements: {
        card: "border border-[#e6dfd3] shadow-xl",
        userButtonPopoverCard:
          "border border-[#e6dfd3] shadow-xl bg-[#ffffff]",
        userButtonPopoverMain: "bg-[#ffffff]",
        userButtonPopoverFooter:
          "bg-[#faf8f4] border-t border-[#e6dfd3]",
        userButtonPopoverActionButton:
          "hover:bg-[#f3efe8] text-[#1a1816]",
        userButtonPopoverActionButtonIcon: "text-[#5f584e]",
        userPreviewMainIdentifier: "text-[#1a1816]",
        userPreviewSecondaryIdentifier: "text-[#5f584e]",
      },
    };
  }, [isDark]);

  if (process.env.NODE_ENV === "development" && !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) return <>{children}</>;
  return <ClerkProvider appearance={appearance}>{children}</ClerkProvider>;
}
