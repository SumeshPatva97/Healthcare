"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Inside the admin panel, loads the page again whenever its editor says that something was typed. The place on the page stays. */
export function LivePreview({ adminOrigin }: { adminOrigin: string }) {
  const router = useRouter();
  useEffect(() => {
    if (window.parent === window || !adminOrigin) return;
    // The message carries nothing. What to show always comes from the API.
    const onMessage = ({ origin, data }: MessageEvent) => {
      if (origin === adminOrigin && data === "healtheasy:refresh") router.refresh();
    };
    // Other pages refuse to open in a frame, so a click would only show an error.
    const stay = (event: Event) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (event.type === "submit" || (link && !link.hash)) event.preventDefault();
      if (event.type === "submit") event.stopPropagation();
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("click", stay, true);
    window.addEventListener("submit", stay, true);
    window.parent.postMessage("healtheasy:ready", adminOrigin);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("click", stay, true);
      window.removeEventListener("submit", stay, true);
    };
  }, [adminOrigin, router]);
  return null;
}
