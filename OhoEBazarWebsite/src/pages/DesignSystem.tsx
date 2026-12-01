import { useEffect, useState } from "react";
import "./designSystem.css";

const colors = ["bg", "bg-elev-1", "bg-elev-2", "line", "text", "text-muted", "marigold", "saffron", "vermilion", "brass", "success", "danger"];
const type = [12, 14, 16, 18, 20, 24, 32, 40, 56, 72, 96];
const space = [4, 8, 12, 16, 24, 32, 48, 64, 96, 128];
const radii = ["6", "12", "20", "pill"];
const shadows = ["1", "2", "3", "lantern"];
const motion = [150, 250, 400, 700, 1200];

function hexOf(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue("--" + name).trim();
}
function luminance(hex: string) {
  const v = hex.replace("#", "").match(/../g)?.map((x) => parseInt(x, 16) / 255) ?? [0, 0, 0];
  const [r, g, b] = v.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** Dev-only living style guide: every token and component state (route /design-system). */
export default function DesignSystem() {
  const [hex, setHex] = useState<Record<string, string>>({});
  useEffect(() => setHex(Object.fromEntries(colors.map((c) => [c, hexOf(c)]))), []);
  return (
    <main className="ds">
      <h1>Digital Bazaar, after dark</h1>
      <p className="ds-muted">Oho e-Bazaar design tokens. Source: <code>src/styles/tokens.css</code>.</p>

      <h2>Colour</h2>
      <div className="ds-swatches">
        {colors.map((c) => (
          <figure key={c} className="ds-swatch">
            <span style={{ background: `var(--${c})` }} />
            <figcaption>
              <b>--{c}</b> {hex[c]}
              {hex[c] && hex.bg && <small>{contrast(hex[c], hex.bg).toFixed(1)}:1 on --bg</small>}
            </figcaption>
          </figure>
        ))}
      </div>

      <h2>Type</h2>
      <p className="ds-display">आपकी हर पसंद, एक ही बाज़ार में</p>
      <p className="ds-display-latin">Every choice, one bazaar.</p>
      {type.map((t) => (
        <p key={t} style={{ fontSize: `var(--text-${t})`, lineHeight: t >= 32 ? "var(--leading-heading)" : "var(--leading-body)", margin: 0 }}>
          {t}px — बाज़ार Bazaar
        </p>
      ))}
      <p className="ds-caps">Caps label · 0.08em</p>

      <h2>Spacing (8px grid)</h2>
      <div className="ds-space">
        {space.map((s) => (
          <div key={s}><span style={{ width: `var(--space-${s})` }} /> {s}</div>
        ))}
      </div>

      <h2>Radius and shadow</h2>
      <div className="ds-row">
        {radii.map((r) => <div key={r} className="ds-tile" style={{ borderRadius: `var(--radius-${r})` }}>radius {r}</div>)}
      </div>
      <div className="ds-row">
        {shadows.map((s) => <div key={s} className="ds-tile" style={{ boxShadow: `var(--shadow-${s})` }}>shadow {s}</div>)}
      </div>

      <h2>Motion</h2>
      <div className="ds-row">
        {motion.map((m) => <div key={m} className="ds-tile ds-motion" style={{ transitionDuration: `var(--dur-${m})` }}>{m}ms out-expo</div>)}
      </div>

      <h2>Buttons</h2>
      <div className="ds-row">
        <button className="ds-btn">Primary</button>
        <button className="ds-btn" data-state="hover">Hover</button>
        <button className="ds-btn" data-state="focus">Focus</button>
        <button className="ds-btn" disabled>Disabled</button>
        <button className="ds-btn ds-btn-ghost">Secondary</button>
        <a className="ds-link" href="#top">Marigold underline link</a>
      </div>

      <h2>Inputs</h2>
      <div className="ds-row">
        <input className="ds-input" placeholder="Search the bazaar" aria-label="Search the bazaar" />
        <input className="ds-input" data-state="focus" defaultValue="Focused" aria-label="Focused example" />
        <input className="ds-input" aria-invalid="true" defaultValue="Invalid PIN" aria-label="Invalid example" />
        <input className="ds-input" disabled defaultValue="Disabled" aria-label="Disabled example" />
      </div>

      <h2>Chips and card</h2>
      <div className="ds-row">
        <span className="ds-chip" aria-pressed="true">All products</span>
        <span className="ds-chip">Saree</span>
        <span className="ds-chip">Brass</span>
      </div>
      <article className="ds-card">
        <div className="ds-card-art" />
        <small className="ds-caps">Handloom</small>
        <h3>Chanderi silk saree</h3>
        <p><b>₹2,450</b> <del className="ds-muted">₹3,100</del> <span className="ds-badge">21% off</span></p>
      </article>
    </main>
  );
}
