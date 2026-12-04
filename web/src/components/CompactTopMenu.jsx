import React, { createContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import TopMenu from "../top-menu/TopMenu.jsx";

export const CompactNavigationContext = createContext(true);
// The full-bleed border box minus its 40px padding: the 900px shell-content query starts at 940px.
// Only accessibility state depends on this query; CSS controls actual presentation.
export const desktopNavigation = () => window.matchMedia("(min-width: 940px)").matches;

// Keyboard and selection behavior around the pinned TopMenu. Navigation supplies its own placement-scoped IDs.
export function useSheetPlacement() {
  const root = useRef(null);
  const [sheet, setSheet] = useState(false);
  useLayoutEffect(() => { setSheet(!root.current?.closest(".top-menu__row")); }, []);
  return { root, sheet };
}

export default function CompactTopMenu({ children, shelfUrl, ...props }) {
  const root = useRef(null);
  const [desktop, setDesktop] = useState(desktopNavigation);
  const menu = () => root.current?.querySelector('[data-testid="menu-button"]');
  const sheet = () => root.current?.querySelector('[data-testid="menu-sheet"]');
  const dismissRef = useRef(null);
  const dismiss = (focusMenu = true) => {
    if (!sheet()) return false;
    const destination = focusMenu || !desktopNavigation()
      ? menu()
      : root.current?.querySelector('.top-menu__row > .shell-bar__nav [aria-current="page"]');
    menu()?.click();
    (destination || menu())?.focus({ preventScroll: true });
    return true;
  };
  dismissRef.current = dismiss;
  useEffect(() => {
    const media = window.matchMedia("(min-width: 940px)");

    let frame;
    const breakpoint = () => {
      const focusedDestination = root.current?.querySelector('.top-menu__row > .shell-bar__nav [role="tab"]:focus');
      setDesktop(media.matches);
      // Let React remove the outgoing placement before restoring its keyboard position.
      if (media.matches) frame = requestAnimationFrame(() => dismissRef.current?.(false));
      else if (focusedDestination) frame = requestAnimationFrame(() => menu()?.focus({ preventScroll: true }));
    };
    breakpoint();
    media.addEventListener("change", breakpoint);
    return () => { media.removeEventListener("change", breakpoint); cancelAnimationFrame(frame); };
  }, []);
  useEffect(() => {
    const key = (event) => {
      if (event.key !== "Escape" || !sheet()) return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    };
    const outside = (event) => {
      const openSheet = sheet();
      // TopMenu toggles sheetOpen in its bubble handler after this capture listener.
      if (openSheet && !openSheet.contains(event.target)) dismiss();
    };
    const restoreAfterTool = () => {
      if (sheet()?.contains(document.activeElement) && document.activeElement?.matches(".sheet__tools button")) {
        requestAnimationFrame(() => { if (!document.querySelector('[role="dialog"]')) menu()?.focus(); });
      }
    };
    document.addEventListener("keydown", key, true);
    document.addEventListener("click", outside, true);
    document.addEventListener("click", restoreAfterTool, true);
    return () => {
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("click", outside, true);
      document.removeEventListener("click", restoreAfterTool, true);
    };
  }, []);
  return <CompactNavigationContext.Provider value={desktop}><span ref={root} className="compact-top-menu" onClick={(event) => {
    if (!menu() && event.target.closest('.sheet [role="tab"]')) dismiss(false);
    else if (sheet() && event.target.closest('.sheet [role="tab"], .sheet a')) dismiss();
  }}><TopMenu shelfUrl={shelfUrl} {...props}>{children}</TopMenu></span></CompactNavigationContext.Provider>;
}
