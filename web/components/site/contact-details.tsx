/**
 * 复用页脚和联系栏目的公开电话、邮箱、地址展示。
 */

/**
 * 读取主联系方式及编号配置，验证电话和邮箱链接格式。
 * @param props 当前语言的已发布联系字段。
 * @returns 具备可辨识文本的联系方式列表，未配置时返回 null。
 */
export function ContactDetails({ fields }: { fields?: Record<string, string> }) {
  if (!fields) return null;
  const contacts = Object.entries(fields).filter(([key, value]) => /^(phone|email|address)(?:[2-9]|\d{2})?$/.test(key) && value);
  const extra = fields.contacts?.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) ?? [];
  if (fields.wechatId && !/^[A-Z2-7]{26}$/.test(fields.wechatId)) extra.push(fields.wechatId);
  if (!contacts.length && !extra.length) return null;
  return <address className="website-contacts">
    {contacts.map(([key, value]) => {
      const phone = value.replace(/[^+\d]/g, "");
      const link = key.startsWith("phone") && /^\+?\d{6,20}$/.test(phone) ? `tel:${phone}`
        : key.startsWith("email") && /^[^@\s?]+@[^@\s?]+\.[^@\s?]+$/.test(value) ? `mailto:${value}` : undefined;
      return <div key={key}>{link ? <a href={link}>{value}</a> : value}</div>;
    })}
    {extra.map((line, index) => <div key={index}>{line}</div>)}
  </address>;
}
