/**
 * 验收已启动官网的多语言页面、默认语言跳转和未知地址响应。
 */
import assert from "node:assert/strict";
import { test } from "node:test";

const baseUrl = process.env.TEST_BASE_URL ?? "http://localhost:3000";
const locales = ["zh-CN", "en", "es"];
const routes = [
  "", "/about", "/services", "/services/detail", "/products", "/products/detail",
  "/news", "/news/detail", "/contact", "/partners", "/careers", "/careers/detail",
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
  test(`${locale} 的页面可访问，文档与导航保留语言`, async () => {
    for (const route of routes) {
      const pathname = `/${locale}${route}`;
      const response = await requestPage(pathname);
      assert.equal(response.status, 200, pathname);
      const html = await response.text();
      assert.ok(html.includes(`lang="${locale}"`), pathname);
      assert.ok(html.includes(`href="/${locale}/products"`), pathname);
    }
  });

  test(`${locale} 语言前缀下的未知地址返回 HTTP 404`, async () => {
    const response = await requestPage(`/${locale}/unknown-route-for-test`);
    assert.equal(response.status, 404);
    await response.body?.cancel();
  });
}
