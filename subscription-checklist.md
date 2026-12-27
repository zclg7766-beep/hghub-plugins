# 订阅检查清单

> 只列订阅名称和项目，不含订阅链接和 token。完整订阅地址存「链接收藏」空间，需要时再检查，不定期自动检查。

## 自建订阅（链接收藏里共 4 条）

- [ ] CF日本优选（新）
- [ ] CF日本优选订阅（重部署）
- [ ] 美国 CF官方优选 — Cloudflare 项目 `edge-home-k7m2x9`（edgetunnel，美国加州家宽出口）
- [ ] 香港 CF — Cloudflare 项目 `edge-hk-a3f9x7`（edgetunnel，内置自动 PROXYIP，新加坡落地）

## 相关项目

- 电信优选生成器：Cloudflare 项目 `preferred-sub-generator-48w`，源码仓库 `zclg7766-beep/preferred-sub-generator`（GitHub Actions：Deploy / Update Preferred Subscription / China Probe）
- 美国、香港两个 edgetunnel 面板均为自定义订阅模式，入口走上面的优选生成器，各 30 个节点、443 端口

## 其他

- [ ] 机场订阅（专线，日常主力；地址不在本仓库）

## 检查方法

1. 从「链接收藏」空间取对应订阅地址，直接拉取（不要走代理），确认能返回节点列表。
2. 节点数和端口是否正常（自建美/港各 30 个、443）。
3. Shadowrocket 里测延迟，确认出口地区没变（美国应为加州家宽）。
4. 优选生成器看 GitHub Actions 最近一次运行是否成功。
5. 失效时先查 Cloudflare 项目和生成器，再考虑重置 token（重置后旧地址作废，新地址更新回链接收藏）。
