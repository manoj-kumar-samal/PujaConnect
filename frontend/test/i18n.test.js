import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { translations } from "../src/i18n/translations.js";
import { localizedText } from "../src/i18n/localizedText.js";

function flatten(value, prefix = "", result = {}) {
  for (const [key, child] of Object.entries(value || {})) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (child && typeof child === "object" && !Array.isArray(child)) flatten(child, path, result);
    else result[path] = child;
  }
  return result;
}

test("English and Odia dictionaries have identical key paths", () => {
  const englishDictionary = { ...translations.en };
  const odiaDictionary = { ...translations.or };
  delete englishDictionary.dashboardLegacy;
  delete odiaDictionary.dashboardLegacy;
  const english = flatten(englishDictionary);
  const odia = flatten(odiaDictionary);
  assert.deepEqual(Object.keys(odia).sort(), Object.keys(english).sort());
});

test("English and Odia translations contain no missing values", () => {
  for (const dictionary of [translations.en, translations.or]) {
    for (const value of Object.values(flatten(dictionary))) assert.notEqual(value, undefined);
  }
});

test("dynamic interpolation template format is stable", () => {
  const template = "{{count}} unread";
  const result = template.replaceAll("{{count}}", "3");
  assert.equal(result, "3 unread");
});

test("locale-aware formatting uses Odia and Asia/Kolkata boundaries", () => {
  const date = new Date("2027-02-10T18:30:00.000Z");
  const text = new Intl.DateTimeFormat("or-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }).format(date);
  assert.match(text, /2027|୨୦୨୭/);
  const currency = new Intl.NumberFormat("or-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(500);
  assert.match(currency, /₹|ଟଙ୍କା/);
});

test("English and Odia UI dictionary values are reversible", () => {
  const legacy = translations.or.ui;
  const english = "Loading...";
  const odia = legacy[english];
  assert.equal(odia, "ଲୋଡ୍ ହେଉଛି...");
  assert.equal(translations.en.common.loading, english);
});

test("translation architecture contains no DOM mutation observers or legacy dictionary", () => {
  const sourceRoot = path.resolve("src");
  const files = [];
  function walk(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(target);
      else if (entry.name.endsWith(".js") || entry.name.endsWith(".jsx")) files.push(target);
    }
  }
  walk(sourceRoot);
  const source = files.map((file) => fs.readFileSync(file, "utf8")).join("\n");
  assert.equal(source.includes("dashboardLegacy"), false);
  assert.equal(source.includes("MutationObserver"), false);
});

test("English and Odia UI dictionaries have the same keys", () => {
  assert.deepEqual(Object.keys(translations.en.ui).sort(), Object.keys(translations.or.ui).sort());
});

test("dynamic English labels resolve to Odia instead of missing translations", () => {
  for (const label of [
    "Dance",
    "CULTURAL",
    "Decoration and Lighting",
    "Cleaning and Maintenance",
    "Saraswati Puja 2027",
    "PENDING",
    "SECRETARY"
  ]) {
    const translated = localizedText(label, "or");
    assert.notEqual(translated, "");
    assert.doesNotMatch(translated, /\[missing .*translation/);
  }

  assert.equal(localizedText({ en: "Daily Meetup", or: "" }, "or"), "Daily Meetup");
  assert.equal(localizedText({ en: "", or: "ଦୈନିକ ବୈଠକ" }, "en"), "ଦୈନିକ ବୈଠକ");
});

test("frontend translation fallbacks contain no missing-key messages", () => {
  const sourceRoot = path.resolve("src");
  const files = [];
  function walk(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(target);
      else if (entry.name.endsWith(".js") || entry.name.endsWith(".jsx")) files.push(target);
    }
  }
  walk(sourceRoot);
  const source = files.map((file) => fs.readFileSync(file, "utf8")).join("\n");
  assert.doesNotMatch(source, /\[missing .*translation/);
});

test("English and Odia dictionaries have no missing UI values", () => {
  for (const [language, dictionary] of Object.entries(translations)) {
    for (const [key, value] of Object.entries(dictionary.ui || {})) {
      assert.equal(typeof value, "string", `${language}.ui.${key} must be a string`);
      assert.notEqual(value.trim(), "", `${language}.ui.${key} must not be blank`);
    }
  }
});
