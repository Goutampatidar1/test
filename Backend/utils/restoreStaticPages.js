const Page = require("../models/bussiness/page");
const { PAGES } = require("../scripts/seedStaticPageContent");
const { normalizeStaticPageApp } = require("./staticPage");
const AppError = require("./AppError");

async function restoreMissingStaticPages(app) {
  const allowed = ["vendor", "venue_vendor", "delivery"];
  const selected = app ? normalizeStaticPageApp(app) : null;
  if (app && !allowed.includes(selected)) throw new AppError("Choose vendor, venue_vendor or delivery", 400);
  let created = 0;
  const defaults = PAGES.filter(page => selected ? page.app === selected : allowed.includes(page.app));
  for (const page of defaults) {
    const now = new Date();
    try {
      const result = await Page.updateOne({ app: page.app, slug: page.slug }, {
        $setOnInsert: { ...page, status: "active", createdAt: now, updatedAt: now },
      }, { upsert: true, runValidators: true, timestamps: false });
      created += result.upsertedCount || 0;
    } catch (error) {
      // A simultaneous restore may already have inserted the same app/slug.
      if (error.code !== 11000) throw error;
    }
  }
  return { created, existing: defaults.length - created };
}
module.exports = { restoreMissingStaticPages };
