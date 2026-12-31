const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

test("service PDF uses booking metadata and preserves the order PDF headings", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "oho-invoice-fixture-"));
  const uploadsModule = require.resolve("../utils/uploadsRoot");
  const previous = require.cache[uploadsModule];
  require.cache[uploadsModule] = { id: uploadsModule, filename: uploadsModule, loaded: true, exports: root };
  const PDFDocument = require("pdfkit");
  const originalText = PDFDocument.prototype.text;
  const text = [];
  PDFDocument.prototype.text = function (value, ...args) { text.push(String(value)); return originalText.call(this, value, ...args); };
  t.after(() => {
    PDFDocument.prototype.text = originalText;
    if (previous) require.cache[uploadsModule] = previous; else delete require.cache[uploadsModule];
    fs.rmSync(root, { recursive: true, force: true });
  });
  const { generateInvoicePdfFile } = require("../utils/ecomInvoicePdf");
  const { buildVenueInvoicePayload } = require("../utils/venueBookingInvoice");
  const invoice = buildVenueInvoicePayload({
    _id: "fixture-booking", orderNumber: "BOOK-FIXTURE", orderStatus: "delivered", paymentStatus: "paid", paymentMethod: "online",
    createdAt: new Date("2026-12-30T10:00:00Z"),
    items: Array.from({ length: 12 }, () => ({ name: "Long fixture service name that wraps across multiple lines in the invoice", bookingDate: "2026-12-30", bookingType: "full_day", quantity: 1, unitPrice: 100, totalPrice: 100 })),
    subTotal: 1200, grandTotal: 1200, tokenAmount: 500, tokenAmountPercentage: 0, amountPaid: 1200, remainingAmount: 0,
  }, { name: "Fixture Customer" }, { name: "Fixture Venue", city: "Fixture City" }, "");
  const file = await generateInvoicePdfFile(invoice, "fixture-service");
  assert.equal(fs.readFileSync(path.join(root, file.replace(/^\/uploads\//, ""))).subarray(0, 5).toString(), "%PDF-");
  const rendered = text.join("\n");
  assert.match(rendered, /Booking Invoice/);
  assert.match(rendered, /Booking status: Completed/);
  assert.match(rendered, /Venue: Fixture Venue/);
  assert.match(rendered, /Booking dates:/);
  assert.match(rendered, /Booking deposit: Rs\. 500/);
  assert.match(rendered, /Amount paid: Rs\. 1,200/);
  assert.doesNotMatch(rendered, /Order details|Order:|SKU|\(0%\)/);
  text.length = 0;
  await generateInvoicePdfFile({ invoiceNumber: "ECOM-FIXTURE", orderNumber: "ECOM-FIXTURE", items: [], summary: {} }, "fixture-order");
  assert.ok(text.includes("Order details"));
  assert.ok(text.includes("SKU"));
  assert.ok(!text.includes("Booking Invoice"));
});
