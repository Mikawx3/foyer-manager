import { useEffect, useRef, type RefObject } from "react";
import { useNavigate } from "react-router-dom";

const START_PX = 10;
const CHANGE_PX = 60;
/** The browser owns swipes that start at the very edge (back and forward). */
const EDGE_PX = 24;
const CLICK_GUARD_MS = 300;

const IGNORED =
  'input, textarea, select, [role="dialog"], [data-no-swipe], .recharts-wrapper';

function startsInsideSideScroller(target: Element, limit: Element): boolean {
  for (let node: Element | null = target; node && node !== limit; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 1) {
      const overflow = getComputedStyle(node).overflowX;
      if (overflow === "auto" || overflow === "scroll") {
        return true;
      }
    }
  }
  return false;
}

/** Which tab a horizontal move leads to, or null when it stays on the same one. */
export function swipeTarget(dx: number, index: number, count: number): number | null {
  if (index < 0 || Math.abs(dx) < CHANGE_PX) {
    return null;
  }
  const next = dx < 0 ? index + 1 : index - 1;
  return next >= 0 && next < count ? next : null;
}

/** Slide a finger sideways to go from one tab to the next. `index` is -1 outside the tabs. */
export function useSwipeTabs(
  ref: RefObject<HTMLElement | null>,
  { paths, index, enabled }: { paths: string[]; index: number; enabled: boolean },
): void {
  const navigate = useNavigate();
  const latest = useRef({ paths, index, navigate });
  latest.current = { paths, index, navigate };
  const enterFrom = useRef(0);

  // The new tab comes in from the side the finger pulled it from.
  useEffect(() => {
    const direction = enterFrom.current;
    enterFrom.current = 0;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (direction !== 0 && !still) {
      ref.current?.animate(
        [
          { transform: `translateX(${direction * 48}px)`, opacity: 0.3 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
    }
  }, [index, ref]);

  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled) {
      return;
    }
    let start: { x: number; y: number } | null = null;
    let dx = 0;
    let sliding = false;
    let lastSlide = 0;

    const settle = () => {
      if (sliding) {
        lastSlide = Date.now();
        element.style.transition = "transform 180ms ease-out";
        element.style.transform = "";
      }
      start = null;
      sliding = false;
      dx = 0;
    };

    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      const target = event.target;
      if (
        event.touches.length !== 1 ||
        !touch ||
        !(target instanceof Element) ||
        latest.current.index < 0 ||
        touch.clientX < EDGE_PX ||
        touch.clientX > window.innerWidth - EDGE_PX ||
        target.closest(IGNORED) ||
        startsInsideSideScroller(target, element)
      ) {
        start = null;
        return;
      }
      start = { x: touch.clientX, y: touch.clientY };
      dx = 0;
    };

    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!start || !touch) {
        return;
      }
      if (event.touches.length > 1) {
        settle();
        return;
      }
      const moveX = touch.clientX - start.x;
      const moveY = touch.clientY - start.y;
      if (!sliding) {
        if (Math.abs(moveY) > START_PX && Math.abs(moveY) >= Math.abs(moveX)) {
          start = null;
          return;
        }
        if (Math.abs(moveX) < START_PX) {
          return;
        }
        sliding = true;
        element.style.transition = "none";
      }
      if (event.cancelable) {
        event.preventDefault();
      }
      dx = moveX;
      const { paths: tabs, index: at } = latest.current;
      const blocked = (dx > 0 && at === 0) || (dx < 0 && at === tabs.length - 1);
      element.style.transform = `translateX(${dx * (blocked ? 0.12 : 0.4)}px)`;
    };

    const onEnd = () => {
      const { paths: tabs, index: at, navigate: go } = latest.current;
      const next = sliding ? swipeTarget(dx, at, tabs.length) : null;
      settle();
      const path = next === null ? undefined : tabs[next];
      if (next !== null && path) {
        enterFrom.current = next > at ? 1 : -1;
        go(path);
      }
    };

    // Lifting the finger at the end of a slide must not open the row under it.
    const onClick = (event: MouseEvent) => {
      if (Date.now() - lastSlide < CLICK_GUARD_MS) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    element.addEventListener("touchstart", onStart, { passive: true });
    element.addEventListener("touchmove", onMove, { passive: false });
    element.addEventListener("touchend", onEnd);
    element.addEventListener("touchcancel", settle);
    element.addEventListener("click", onClick, true);
    return () => {
      element.removeEventListener("touchstart", onStart);
      element.removeEventListener("touchmove", onMove);
      element.removeEventListener("touchend", onEnd);
      element.removeEventListener("touchcancel", settle);
      element.removeEventListener("click", onClick, true);
      element.style.transform = "";
      element.style.transition = "";
    };
  }, [enabled, ref]);
}
