import { useLayoutEffect } from "react";

/**
 * Keeps --visible-top and --visible-height on <html> equal to the part of the screen the user sees.
 * On the iPhone the keyboard lies over the page and changes neither dvh nor position: fixed.
 */
export function useVisibleArea() {
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      if (viewport.scale > 1.01) return; // Zoomed in with two fingers: the window must not follow.
      const { style } = document.documentElement;
      style.setProperty("--visible-top", `${viewport.offsetTop}px`);
      style.setProperty("--visible-height", `${viewport.height}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
}
