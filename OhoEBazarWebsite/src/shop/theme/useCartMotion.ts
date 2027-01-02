import { useEffect, useRef } from "react";

/** Reference flight, played only after the cart write succeeds. WAAPI owns each transform. */
export function useCartMotion() {
  const live = useRef(new Map<Animation, HTMLElement | null>());
  useEffect(() => {
    const animations = live.current;
    return () => { for (const [animation, node] of animations) { animation.cancel(); node?.remove(); } animations.clear(); };
  }, []);
  return () => {
    const source = document.activeElement?.closest("[data-p]")?.querySelector<HTMLImageElement>("img");
    const start = source?.getBoundingClientRect();
    return () => {
      const target = document.querySelector<HTMLElement>(".oho .bagButton");
      if (!source?.isConnected || !target || !start?.width || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const end = target.getBoundingClientRect(), size = Math.min(start.width, 220);
      const x = start.x + (start.width - size) / 2, y = start.y + (start.height - size) / 2;
      const dx = end.x + end.width / 2 - x - size / 2, dy = end.y + end.height / 2 - y - size / 2;
      const clone = source.cloneNode() as HTMLImageElement;
      clone.dataset.cartFlight = "";
      clone.removeAttribute("class"); clone.removeAttribute("id"); clone.alt = ""; clone.setAttribute("aria-hidden", "true");
      clone.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:${size}px;height:${size}px;object-fit:contain;border-radius:24px;z-index:99;pointer-events:none`;
      // A modal's top layer must also contain its decorative flight.
      (source.closest("dialog[open]") || document.querySelector(".oho"))?.append(clone);
      const flight = clone.animate([
        { transform: "none", opacity: 1 },
        { transform: `translate(${dx * .4}px,${dy * .45 - 60}px) scale(.6)`, borderRadius: "50%", offset: .4 },
        { transform: `translate(${dx}px,${dy}px) scale(.08)`, borderRadius: "50%", opacity: .7 },
      ], { duration: 700, easing: "cubic-bezier(.45,0,.4,1)" });
      live.current.set(flight, clone);
      void flight.finished.then(() => {
        clone.remove(); live.current.delete(flight);
        if (!target.isConnected) return;
        const bounce = target.animate([{ transform: "scale(1)" }, { transform: "scale(1.18)" }, { transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
        live.current.set(bounce, null);
        void bounce.finished.finally(() => live.current.delete(bounce)).catch(() => {});
      }).catch(() => { clone.remove(); live.current.delete(flight); });
    };
  };
}
