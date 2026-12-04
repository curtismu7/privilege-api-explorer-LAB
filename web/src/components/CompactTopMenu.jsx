import React, { createContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import TopMenu from "../top-menu/TopMenu.jsx";

export const CompactNavigationContext = createContext(true);
export const SheetDismissContext = createContext(null);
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
  const focusedDestination = useRef(false);
  const dismissRef = useRef(null);
  const dialogFocusRef = useRef(false);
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
      cancelAnimationFrame(frame);
      const focusedMenu = menu() === document.activeElement;
      const nav = root.current?.querySelector('.top-menu__row > .shell-bar__nav');
      const navWasVisible = nav && getComputedStyle(nav).display !== 'none';
      const leavingDestination = focusedDestination.current || document.activeElement === document.body && navWasVisible;
      const open = Boolean(sheet());
      setDesktop(media.matches);
      // Restore only an outgoing placement; a queued sheet dismissal must not steal a newly focused destination.
      if (media.matches && open) frame = requestAnimationFrame(() => dismissRef.current?.(false));
      else if (media.matches && focusedMenu) frame = requestAnimationFrame(() => root.current?.querySelector('.top-menu__row > .shell-bar__nav [aria-current="page"]')?.focus({ preventScroll: true }));
      else if (!media.matches && (leavingDestination || open)) {
        focusedDestination.current = false;
        frame = requestAnimationFrame(() => menu()?.focus({ preventScroll: true }));
      }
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
      // The Menu button owns its own toggle; synthesizing a click on it from here would be re-entrant.
      if (openSheet && !openSheet.contains(event.target) && !menu()?.contains(event.target)) dismiss();
    };
    const restoreAfterTool = () => {
      if (sheet()?.contains(document.activeElement) && document.activeElement?.matches(".sheet__tools button")) {
        // The opener is unmounted before the dialog closes, so FloatingDialog cannot restore it.
        dialogFocusRef.current = true;
      }
    };
    const dialogObserver = new MutationObserver((changes) => {
      if (!dialogFocusRef.current || !changes.some((change) => [...change.addedNodes, ...change.removedNodes].some((node) => node.nodeType === 1 && (node.matches?.('[role="dialog"]') || node.querySelector?.('[role="dialog"]'))))) return;
      if (!document.querySelector('[role="dialog"]')) {
        dialogFocusRef.current = false;
        menu()?.focus({ preventScroll: true });
      }
    });
    dialogObserver.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("keydown", key, true);
    document.addEventListener("click", outside, true);
    document.addEventListener("click", restoreAfterTool, true);
    return () => {
      dialogObserver.disconnect();
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("click", outside, true);
      document.removeEventListener("click", restoreAfterTool, true);
    };
  }, []);
  return <CompactNavigationContext.Provider value={desktop}><SheetDismissContext.Provider value={dismiss}><span ref={root} className="compact-top-menu" onFocus={(event) => {
    if (event.target.matches('.top-menu__row > .shell-bar__nav [role="tab"]')) focusedDestination.current = true;
  }} onBlur={(event) => {
    if (event.target.matches('.top-menu__row > .shell-bar__nav [role="tab"]')) focusedDestination.current = false;
  }} onClick={(event) => {
    if (!menu() && event.target.closest('.sheet [role="tab"]')) dismiss(false);
    else if (sheet() && event.target.closest('.sheet [role="tab"], .sheet a')) dismiss();
  }}><TopMenu shelfUrl={shelfUrl} {...props}>{children}</TopMenu></span></SheetDismissContext.Provider></CompactNavigationContext.Provider>;
}
