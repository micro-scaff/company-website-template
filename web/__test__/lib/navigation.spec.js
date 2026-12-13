/**
 * 验证导航高亮、语言前缀归一化及切换语言时保留查询参数和锚点的行为。
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { getLocaleSwitchHref, getNavigationCurrent, stripSiteLocale } from "../../lib/navigation.ts";

test("当前页返回 page，栏目详情返回 location", () => {
  assert.equal(getNavigationCurrent("/", "/"), "page");
  assert.equal(getNavigationCurrent("/products", "/products"), "page");
  assert.equal(getNavigationCurrent("/products/detail", "/products"), "location");
});

test("首页和相似路径不会被标记为当前栏目", () => {
  assert.equal(getNavigationCurrent("/products/detail", "/"), undefined);
  assert.equal(getNavigationCurrent("/products-archive", "/products"), undefined);
  assert.equal(getNavigationCurrent("/news", "/products"), undefined);
});

test("切换语言时保留路径、重复查询参数、原始编码和锚点", () => {
  assert.equal(getLocaleSwitchHref("/", "", ""), "/");
  assert.equal(getLocaleSwitchHref("/products", "?page=2", ""), "/products?page=2");
  assert.equal(getLocaleSwitchHref("/news", "", "#top"), "/news#top");
  assert.equal(
    getLocaleSwitchHref("/products/detail", "?tag=a%20b&tag=c%2Fd", "#pricing"),
    "/products/detail?tag=a%20b&tag=c%2Fd#pricing",
  );
});

test("运营复制的带语言链接只去掉已知语言段", () => {
  const locales = ["zh-CN", "en", "es", "qaa-x-local"];
  assert.equal(stripSiteLocale("/en/contact?tag=a%20b&tag=c%2Fd#consultation", locales), "/contact?tag=a%20b&tag=c%2Fd#consultation");
  assert.equal(stripSiteLocale("/QAA-x-local#main", locales), "/#main");
  assert.equal(stripSiteLocale("/news/article", locales), "/news/article");
  assert.equal(stripSiteLocale("https://example.com/en/contact", locales), "https://example.com/en/contact");
});
