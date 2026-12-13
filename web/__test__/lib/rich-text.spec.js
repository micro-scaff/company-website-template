/**
 * 覆盖正文旧段落兼容、受限标记结构和原始 HTML 保留为文本。
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineText, textBlocks } from "../../lib/rich-text.ts";

test("正文区分标题、列表和段落，并保留旧正文的换行", () => {
  assert.deepEqual(textBlocks("前言第一行\n前言第二行\n\n## 重点\n- 甲\n- 乙\n### 详情\n尾声"), [
    { kind: "paragraph", text: "前言第一行\n前言第二行" },
    { kind: "heading2", text: "重点" },
    { kind: "list", items: ["甲", "乙"] },
    { kind: "heading3", text: "详情" },
    { kind: "paragraph", text: "尾声" },
  ]);
});

test("行内格式保留原始样式字符串和文本，交给渲染层检查链接", () => {
  assert.deepEqual(inlineText("<b>原文</b> **重点** [链接](https://example.invalid)"), [
    { kind: "text", text: "<b>原文</b> " },
    { kind: "strong", text: "重点" },
    { kind: "text", text: " " },
    { kind: "link", text: "链接", href: "https://example.invalid", raw: "[链接](https://example.invalid)" },
  ]);
});

test("正文只接受整行的站内已上传图片格式", () => {
  const assetId = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const marker = `![办公图片](/media/${assetId})`;
  const external = "![外链](https://example.invalid/image.png)";
  assert.deepEqual(textBlocks(`开头\r\n${marker}\r\n${external}`, true), [
    { kind: "paragraph", text: "开头" },
    { kind: "image", alt: "办公图片", assetId },
    { kind: "paragraph", text: external },
  ]);
  assert.deepEqual(textBlocks(marker), [{ kind: "paragraph", text: marker }]);
  assert.deepEqual(inlineText(external), [{ kind: "text", text: external }]);
});
