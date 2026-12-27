# 映匣 / TVBox 资源归类

本目录是归类索引。配置文件本身保留在仓库根目录原路径，**不要移动**——映匣订阅、电视影视仓、维护清单里填的都是根目录地址，移动会让现有订阅失效。

## 映匣（苹果）订阅

| 资源 | 地址 | 说明 |
| --- | --- | --- |
| 看剧AI单站 | `https://raw.githubusercontent.com/zclg7766-beep/hghub-plugins/main/kanju-yingxia.json` | 1 源，含 ads/rules 广告过滤，站点脚本 `plugins/kanju-tvbox.js` |
| 电视直播 | `https://raw.githubusercontent.com/zclg7766-beep/hghub-plugins/main/yingxia-tv.m3u` | 56 频道直播列表（原 Cloudflare 已删，此为唯一维护版） |
| qist 大全（外部） | `https://raw.githubusercontent.com/qist/tvbox/master/jsm.json` | 别人仓库，153 来源 5 直播，自带广告过滤，只维护检查不改 |

## TVBox / 影视仓（安卓电视，Android 4）

| 资源 | 地址 | 说明 |
| --- | --- | --- |
| 主配置 | `https://raw.githubusercontent.com/zclg7766-beep/hghub-plugins/main/tvbox-box.json` | 如意/量子/魔都/如意备用 + 电视直播，少儿-led 分类，ads 域名黑名单 + rules 广告段过滤（含 360 线路） |
| 站点规则 | 根目录 `tvbox-ruyi3.js`、`tvbox-lzi.js`、`tvbox-modou.js` | drpy JS 源，http API、海报 https→http，适配 Android 4 |
| 旧规则 | 根目录 `tvbox-ruyi.js`、`tvbox-ruyi2.js`、`tvbox-zy360*.js` | 历史版本，主配置已不引用，保留备查 |
| 运行库 | `lib/drpy2.min.js`、`lib/gbk.js`、`lib/jsencrypt.js` | 主配置经 http 加速代理引用 |

## 维护

- 每周四维护：看剧AI单站、TVBox主配置、qist 配置、直播源、HGhub 源（见维护清单）。
- 广告过滤：安卓主配置 rules 6 条、映匣看剧AI rules 13 条；新漏网线路先查播放域名再加规则。
- Android 4 约束：只用 http API/海报，不加 360 站（海报无法 http），不加 http 海报中转（会丢数据）。
