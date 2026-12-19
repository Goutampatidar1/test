import assert from "node:assert/strict";
import test from "node:test";
import { dictionary, formatIndex, localeOf } from "../../src/i18n/dictionary.ts";

// Exercise the shipped labels, including the numerals a shopper will see.
const { hi, en } = dictionary;

test("one category uses the Hindi singular", () => {
  assert.equal(hi.categories.count(1), "१ श्रेणी");
});

test("one promotion uses the Hindi singular", () => {
  assert.equal(hi.promo.deals(1), "१ लाइव हॉट डील");
});

test("zero and multiple categories and deals retain their Hindi plurals", () => {
  for (const [count, digits] of [[0, "०"], [2, "२"], [12, "१२"]]) {
    assert.equal(hi.categories.count(count), digits + " श्रेणियाँ");
    assert.equal(hi.promo.deals(count), digits + " लाइव हॉट डील्स");
  }
});

test("English switches between singular and plural around one", () => {
  for (const [count, category, deal] of [
    [0, "0 categories", "0 live hot deals"],
    [1, "1 category", "1 live hot deal"],
    [2, "2 categories", "2 live hot deals"],
  ]) {
    assert.equal(en.categories.count(count), category);
    assert.equal(en.promo.deals(count), deal);
  }
});

test("Hindi counts use Indian grouping and Devanagari numerals", () => {
  assert.equal(hi.categories.count(123456), "१,२३,४५६ श्रेणियाँ");
  assert.equal(hi.promo.deals(123456), "१,२३,४५६ लाइव हॉट डील्स");
});

test("section numbers stay padded in the active language", () => {
  for (const [n, hindi, english] of [[0, "००", "00"], [7, "०७", "07"], [105, "१०५", "105"]]) {
    assert.equal(formatIndex(n, "hi"), hindi);
    assert.equal(formatIndex(n, "en"), english);
  }
});

test("each language selects its Indian locale", () => {
  assert.equal(localeOf("hi"), "hi-IN");
  assert.equal(localeOf("en"), "en-IN");
});

test("accessible navigation labels remain present and localized", () => {
  for (const key of ["skip", "openMenu", "closeMenu", "language"]) {
    assert.match(hi.a11y[key], /\p{Script=Devanagari}/u, "hi.a11y." + key);
    assert.match(en.a11y[key], /[A-Za-z]/, "en.a11y." + key);
  }
  for (const t of [hi, en]) {
    assert.notEqual(t.a11y.openMenu, t.a11y.closeMenu);
  }
});
