export default function NotFound() {
  return (
    <main
      style={{
        minHeight: "100svh",
        display: "grid",
        placeContent: "center",
        padding: "2rem",
        background: "var(--bg)",
        color: "var(--text)",
        fontFamily: "var(--font-display)",
      }}
    >
      <img src="/oho-logo.png" width="100" alt="OHO E-Bazar" />
      <p>404</p>
      <h1>This page could not be found.</h1>
      <a href="/" style={{ color: "#ffab55" }}>
        Return to the shop →
      </a>
    </main>
  );
}
