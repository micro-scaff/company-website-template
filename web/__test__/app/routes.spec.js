/**
 * 验收已启动官网的多语言页面、SEO 元信息、爬虫规则和路由响应。
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const baseUrl = process.env.TEST_BASE_URL ?? "http://localhost:3000";
const siteOrigin = process.env.SITE_ORIGIN?.trim();
const locales = ["zh-CN", "en", "es"];
const descriptionKeys = {
  "": "home",
  "/about": "about",
  "/services": "services",
  "/products": "products",
  "/news": "news",
  "/contact": "contact",
  "/partners": "partners",
  "/careers": "careers",
};
const routes = [
  ...Object.keys(descriptionKeys),
  "/services/detail", "/products/detail", "/news/detail", "/careers/detail",
];

/**
 * 请求官网页面并保留服务返回的重定向响应。
 * @param {string} pathname 以斜杠开头的官网路径。
 * @returns {Promise<Response>} HTTP 响应。
 */
function requestPage(pathname) {
  return fetch(new URL(pathname, baseUrl), { redirect: "manual", signal: AbortSignal.timeout(20_000) });
}

test("根地址固定跳转到简体中文首页", async () => {
  const response = await requestPage("/");
  assert.equal(response.status, 307);
  const location = response.headers.get("location");
  assert.ok(location);
  assert.equal(new URL(location, baseUrl).pathname, "/zh-CN");
});

for (const locale of locales) {
  test(`${locale} 的页面和 SEO 标签保留当前语言`, async () => {
    const messages = JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));

    for (const route of routes) {
      const pathname = `/${locale}${route}`;
      const response = await requestPage(`${pathname}?source=route-test`);
      assert.equal(response.status, 200, pathname);
      assert.doesNotMatch(response.headers.get("link") ?? "", /\bhreflang=/i, pathname);
      const html = await response.text();
      assert.ok(html.includes(`lang="${locale}"`), pathname);
      assert.ok(html.includes(`href="/${locale}/products"`), pathname);

      const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      const alternates = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/gi)];
      const noindex = /<meta name="robots" content="[^"]*\bnoindex\b/.test(html);
      const descriptionKey = descriptionKeys[route];

      if (descriptionKey) {
        assert.equal(html.match(/<meta name="description" content="([^"]+)"/)?.[1], messages.Descriptions[descriptionKey], pathname);
        assert.equal(noindex, false, pathname);
      } else {
        assert.equal(noindex, true, pathname);
      }

      if (siteOrigin && descriptionKey) {
        const expectedAlternates = Object.fromEntries(locales.map((language) => [
          language,
          new URL(`/${language}${route}`, siteOrigin).href,
        ]));
        assert.equal(canonical, expectedAlternates[locale], pathname);
        assert.equal(alternates.length, locales.length, pathname);
        assert.deepEqual(Object.fromEntries(alternates.map(([, language, href]) => [language, href])), expectedAlternates, pathname);
      } else {
        assert.equal(canonical, undefined, pathname);
        assert.equal(alternates.length, 0, pathname);
      }
    }
  });

  test(`${locale} 语言前缀下的未知地址返回 HTTP 404`, async () => {
    const response = await requestPage(`/${locale}/unknown-route-for-test`);
    assert.equal(response.status, 404);
    assert.doesNotMatch(response.headers.get("link") ?? "", /\bhreflang=/i);
    await response.body?.cancel();
  });
}

test("爬虫规则限制后台、预览和 API 路径，当前无发布站点地图", async () => {
  const robots = await requestPage("/robots.txt");
  assert.equal(robots.status, 200);
  const rules = await robots.text();
  assert.match(rules, /^User-Agent: \*$/im);
  for (const path of ["/admin", "/preview", "/api"]) {
    assert.ok(rules.split(/\r?\n/).includes(`Disallow: ${path}`), path);
  }
  assert.doesNotMatch(rules, /^Sitemap:/im);

  const sitemap = await requestPage("/sitemap.xml");
  assert.equal(sitemap.status, 404);
  await sitemap.body?.cancel();
});
