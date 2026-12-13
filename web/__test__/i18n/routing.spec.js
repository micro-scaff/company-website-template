/**
 * 核对语言配置、词典和站点导航使用的界面文案。
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { navigation } from "../../config/navigation.ts";
import { localeNames, routing } from "../../i18n/routing.ts";

/**
 * 加载仓库为指定语言配置的界面词典。
 * @param {string} locale 已配置的语言代码。
 * @returns {object} 按命名空间组织的界面文案。
 */
function loadMessages(locale) {
  return JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));
}

test("启用语言有原生名称，首选语言使用固定前缀", () => {
  assert.ok(routing.locales.includes(routing.defaultLocale));
  assert.deepEqual(Object.keys(localeNames).sort(), [...routing.locales].sort());
  assert.equal(routing.localePrefix, "always");
  assert.equal(routing.localeDetection, false);
});

test("各语言词典有完整键值并涵盖所有导航项", () => {
  const defaultMessages = loadMessages(routing.defaultLocale);
  assert.equal(new Set(navigation.map(({ href }) => href)).size, navigation.length);

  for (const locale of routing.locales) {
    const messages = loadMessages(locale);
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(defaultMessages).sort(), locale);

    for (const [namespace, entries] of Object.entries(messages)) {
      assert.deepEqual(Object.keys(entries).sort(), Object.keys(defaultMessages[namespace]).sort(), `${locale}/${namespace}`);

      for (const [key, value] of Object.entries(entries)) {
        assert.equal(typeof value, "string", `${locale}/${namespace}/${key}`);
        assert.ok(value.trim(), `${locale}/${namespace}/${key}`);
      }
    }

    for (const { label } of navigation) {
      assert.ok(messages.Pages[label], `${locale}/Pages/${label}`);
    }
  }
});
