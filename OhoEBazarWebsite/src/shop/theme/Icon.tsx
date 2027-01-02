import type { SVGProps } from "react";

const paths = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5",
  heart: "M12 20S4 15 4 9a4 4 0 0 1 8-1.5A4 4 0 0 1 20 9c0 6-8 11-8 11z",
  cart: "M6 8h12l1 12H5zM9 8a3 3 0 0 1 6 0",
  x: "M6 6l12 12M18 6 6 18", home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  plus: "M12 5v14M5 12h14", minus: "M5 12h14",
  arrow: "M5 12h14M13 6l6 6-6 6", back: "M19 12H5M11 6l-6 6 6 6",
  check: "M5 13l4 4L19 7", user: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-5 4-7 8-7s8 2 8 7",
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  truck: "M2 6h12v11H2zM14 10h4l4 4v3h-8M7 17v.01M18 17v.01",
  box: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  pin: "M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  wallet: "M4 6h14v3M4 6v13h16V9H4M16 14h.01",
  cash: "M3 6h18v12H3zM3 10a4 4 0 0 0 4-4M17 6a4 4 0 0 0 4 4M3 14a4 4 0 0 1 4 4M17 18a4 4 0 0 1 4-4M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  card: "M3 5h18v14H3zM3 10h18M6 15h4M15 15h3",
  gift: "M4 9h16v4H4zM6 13v7h12v-7M12 9v11M12 9S7 9 7 6s5-1 5 3zM12 9s5 0 5-3-5-1-5 3z",
  play: "M7 5l12 7-12 7z", copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  out: "M10 4H4v16h6M9 12h11M16 8l4 4-4 4",
  shop: "M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-5h4v5",
  down: "M6 9l6 6 6-6", up: "M6 15l6-6 6 6", tag: "M3 12V4h8l10 10-8 8zM8 8.5v.01",
  shield: "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5",
  mail: "M3 6h18v13H3zM3 7l9 7 9-7",
  phone: "M6 3h4l2 5-3 2a12 12 0 0 0 5 5l2-3 5 2v4c0 2-2 3-3 3C10 20 4 13 3 6c0-1 1-3 3-3z",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  filter: "M4 7h16M7 12h10M10 17h4",
} as const;

export type IconName = keyof typeof paths;
export default function Icon({ n, ...props }: SVGProps<SVGSVGElement> & { n: IconName }) {
  return <svg className="ico" viewBox="0 0 24 24" aria-hidden="true" {...props}><path d={paths[n]} /></svg>;
}
