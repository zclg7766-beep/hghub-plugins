# HGhub 插件集

自维护资源仓库，按类归档如下。根目录配置文件保留原路径（映匣/电视/维护清单已填这些地址，不要移动）。

## 目录归类

| 类别 | 位置 | 说明 |
| --- | --- | --- |
| 映匣 / TVBox | [`yingxia/README.md`](yingxia/README.md) | 归类索引：映匣订阅、电视直播、TVBox/影视仓主配置与站点规则 |
| HGhub 插件 | `manifest.json` + `plugins/` | 黄果短剧、看剧AI（含广告过滤）、AVBebe |
| 漫画源 | `comic/` | Venera 漫画源 60 个，导入地址见 `comic/README.md` |
| 工具 | `tools/` | 万能换图标工具 `ipa_icon.py` |
| 节点维护 | `subscription-checklist.md` | 订阅检查清单（不含链接/token） |
| 运行库 | `lib/` | drpy2 等 TVBox 运行库 |
| 模板 | `js/模板.js` | drpy 源模板 |

## 常用地址

```
https://raw.githubusercontent.com/zclg7766-beep/hghub-plugins/main/manifest.json
https://raw.githubusercontent.com/zclg7766-beep/hghub-plugins/main/kanju-yingxia.json
https://raw.githubusercontent.com/zclg7766-beep/hghub-plugins/main/yingxia-tv.m3u
https://raw.githubusercontent.com/zclg7766-beep/hghub-plugins/main/tvbox-box.json
https://cdn.jsdelivr.net/gh/zclg7766-beep/hghub-plugins@main/comic/index.json
```

GitHub Raw 打不开时把域名换成 jsDelivr：`https://cdn.jsdelivr.net/gh/zclg7766-beep/hghub-plugins@main/<路径>`。

本仓库只包含解析代码和配置，不提供、不存储任何音视频/漫画内容。
