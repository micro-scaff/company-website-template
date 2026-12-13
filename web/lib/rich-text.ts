/**
 * 解析官网正文采用的受限文本标记，返回可安全渲染的结构。
 */
export type TextBlock = { kind: "paragraph" | "heading2" | "heading3"; text: string } | { kind: "list"; items: string[] };
export type InlineText = { kind: "text" | "strong"; text: string } | { kind: "link"; text: string; href: string; raw: string };

/**
 * 从正文提取标题、无序列表和原有的普通段落。
 * @param text 编辑器保留的正文字符串。
 * @returns 按书写顺序排列的可显示内容块。
 */
export function textBlocks(text: string): TextBlock[] {
  const blocks: TextBlock[] = [];
  let paragraph: string[] = [];

  /**
   * 把已累积的普通文本写入内容块。
   * @returns {void} 无返回值。
   */
  function finishParagraph() {
    if (!paragraph.length) return;
    blocks.push({ kind: "paragraph", text: paragraph.join("\n") });
    paragraph = [];
  }

  for (const line of text.trim().split(/\r?\n/)) {
    const heading = /^(#{2,3}) +(.+)$/.exec(line);
    const bullet = /^- +(.+)$/.exec(line);
    if (!line.trim()) {
      finishParagraph();
    } else if (heading) {
      finishParagraph();
      blocks.push({ kind: heading[1].length === 2 ? "heading2" : "heading3", text: heading[2] });
    } else if (bullet) {
      const continuesList = !paragraph.length && blocks.at(-1)?.kind === "list";
      finishParagraph();
      const last = blocks.at(-1);
      if (continuesList && last?.kind === "list") last.items.push(bullet[1]);
      else blocks.push({ kind: "list", items: [bullet[1]] });
    } else {
      paragraph.push(line);
    }
  }
  finishParagraph();
  return blocks;
}

/**
 * 拆分行内加粗和链接，保留没有解析的字符为文本。
 * @param value 段落、标题或列表中的原始字符串。
 * @returns 不含执行逻辑的文本节点数据。
 */
export function inlineText(value: string): InlineText[] {
  const nodes: InlineText[] = [];
  let position = 0;
  for (const match of value.matchAll(/\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\(([^)\s]+)\)/g)) {
    if (match.index > position) nodes.push({ kind: "text", text: value.slice(position, match.index) });
    if (match[1] !== undefined) nodes.push({ kind: "strong", text: match[1] });
    else nodes.push({ kind: "link", text: match[2], href: match[3], raw: match[0] });
    position = match.index + match[0].length;
  }
  if (position < value.length) nodes.push({ kind: "text", text: value.slice(position) });
  return nodes;
}
