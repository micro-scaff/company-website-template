/**
 * 为内置中文词典与各语言公开词典提供统一的类型结构。
 */
import type messages from "../messages/zh-CN.json";

// 字典结构参与类型检查，新增语言由 Go 的公开语言配置决定。
declare module "next-intl" {
  interface AppConfig {
    Messages: typeof messages;
  }
}
