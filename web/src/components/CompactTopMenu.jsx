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
  const toolOpenerRef = useRef(null);
  const toolDialogRef = useRef(null);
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
        // The compact Menu's pointer-down can blur its destination before its
        // own media change event arrives; that is no longer a desktop transition.
        if (document.activeElement === menu()) return;
        const outgoing = document.activeElement;
        frame = requestAnimationFrame(() => {
          // A later destination selection can occur between this media event
          // and its frame; only restore Menu if that selection did not happen.
          if (!media.matches && (document.activeElement === document.body || document.activeElement === outgoing)) menu()?.focus({ preventScroll: true });
        });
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
    const restoreAfterTool = (event) => {
      const opener = event.target.closest?.(".sheet__tools button");
      if (!opener || !sheet()?.contains(opener)) return;
      if (opener.textContent !== "Talk track") {
        // Immediate actions close their opener without opening a floating panel.
        setTimeout(() => menu()?.focus({ preventScroll: true }), 0);
        return;
      }
      // Only this action's Talk track may restore focus when it closes. The
      // panel takes focus in an effect after this click's DOM mutations.
      toolOpenerRef.current = opener;
      toolDialogRef.current = null;
      setTimeout(() => {
        if (!toolOpenerRef.current || toolDialogRef.current) return;
        toolDialogRef.current = document.querySelector('[role="dialog"][aria-label="Talk track"]');
        if (!toolDialogRef.current?.contains(document.activeElement)) {
          toolDialogRef.current = null;
          toolOpenerRef.current = null;
          menu()?.focus({ preventScroll: true });
        }
      });
    };
    const dialogObserver = new MutationObserver(() => {
      if (!toolOpenerRef.current || !toolDialogRef.current) return;
      if (!toolDialogRef.current.isConnected || !toolDialogRef.current.contains(document.activeElement)) {
        toolDialogRef.current = null;
        toolOpenerRef.current = null;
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
    focusedDestination.current = event.target.matches('.top-menu__row > .shell-bar__nav [role="tab"]');
  }} onBlurCapture={(event) => {
    if (!event.target.matches('.top-menu__row > .shell-bar__nav [role="tab"]')) return;
    // An incoming focus target is an ordinary transfer, never CSS hiding.
    const hidden = !event.relatedTarget && !event.target.getClientRects().length;
    // Native hiding may blur before matchMedia reports compact. Retain that
    // focus decision until the media event has chosen the compact placement,
    // rather than misclassifying an ordinary desktop click as a resize.
    if (!hidden) {
      focusedDestination.current = false;
      if (!desktopNavigation() && !event.relatedTarget) menu()?.focus({ preventScroll: true });
    }
  }} onClick={(event) => {
    if (!menu() && event.target.closest('.sheet [role="tab"]')) dismiss(false);
    else if (sheet() && event.target.closest('.sheet [role="tab"], .sheet a')) dismiss();
  }}><TopMenu shelfUrl={shelfUrl} {...props}>{children}</TopMenu></span></SheetDismissContext.Provider></CompactNavigationContext.Provider>;
}
