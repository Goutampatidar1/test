import { useEffect, useRef } from "react";

/** Optional, one-shot visual reveals. Content is visible and clickable without this hook. */
export function useBazaarMotion() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = root.current;
    if (!element || !("IntersectionObserver" in window)) return;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    let observer: IntersectionObserver | undefined;
    let mutation: MutationObserver | undefined;
    let frame = 0;
    const stop = () => {
      observer?.disconnect();
      mutation?.disconnect();
      cancelAnimationFrame(frame);
      frame = 0;
    };
    const start = () => {
      stop();
      if (preference.matches) return;
      const observed = new WeakSet<Element>();
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("bazaarReveal");
          observer?.unobserve(entry.target);
        }
      }, { threshold: 0.08 });
      const scan = () => {
        frame = 0;
        element.querySelectorAll("#shopping-main > .homeCollection, .homeProductCard, .catalog .card").forEach(node => {
          if (observed.has(node) || node.classList.contains("bazaarReveal")) return;
          observed.add(node);
          observer?.observe(node);
        });
      };
      scan();
      mutation = new MutationObserver(() => {
        if (!frame) frame = requestAnimationFrame(scan);
      });
      mutation.observe(element, { childList: true, subtree: true });
    };
    start();
    preference.addEventListener("change", start);
    return () => { stop(); preference.removeEventListener("change", start); };
  }, []);
  return root;
}
