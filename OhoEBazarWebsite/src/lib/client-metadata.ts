import { isPrivatePage, pageMeta, type SeoProduct } from "./metadata";
export function applyMetadata(p?: SeoProduct | null) {
  const meta = pageMeta(location.origin, location.pathname, p);
  document.title = meta.title;
  const set = (attr: "name" | "property", key: string, value: string) => {
    let tag = document.querySelector<HTMLMetaElement>(
      "meta[" + attr + '="' + key + '"]',
    );
    if (!tag) {
      tag = document.createElement("meta");
      tag.setAttribute(attr, key);
      document.head.append(tag);
    }
    tag.content = value;
  };
  set("name", "description", meta.description);
  if (
    import.meta.env.DEV ||
    location.hostname !== "ohoebazar.com" ||
    location.search ||
    isPrivatePage(location.pathname) ||
    meta.title.startsWith("Page unavailable")
  )
    set("name", "robots", "noindex, follow");
  else document.querySelector('meta[name="robots"]')?.remove();
  for (const [key, value] of Object.entries({
    title: meta.title,
    description: meta.description,
    url: meta.url,
    image: meta.image,
    type: meta.type,
  }))
    set("property", "og:" + key, value);
  set("name", "twitter:card", "summary_large_image");
  let link = document.querySelector<HTMLLinkElement>("link[rel=canonical]");
  if (!link) {
    link = document.createElement("link");
    link.rel = "canonical";
    document.head.append(link);
  }
  link.href = meta.url;
  let script = document.querySelector<HTMLScriptElement>("#store-schema");
  if (!script) {
    script = document.createElement("script");
    script.type = "application/ld+json";
    script.id = "store-schema";
    document.head.append(script);
  }
  script.textContent = JSON.stringify(meta.structured);
}
