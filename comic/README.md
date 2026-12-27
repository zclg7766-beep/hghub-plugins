# Venera 漫画源（自维护镜像）

64 个漫画源，镜像自 handahao666-boop/venera_comic_source（2026-12-27），在此仓库维护。

## 导入地址（Venera 漫画源仓库）

```
https://cdn.jsdelivr.net/gh/zclg7766-beep/hghub-plugins@main/comic/index.json
```

备用：

```
https://raw.githubusercontent.com/zclg7766-beep/hghub-plugins/main/comic/index.json
```

## 状态（2026-12-27 实测）

- 59 个站点可达（部分 403 为防爬，App 内带正常请求头一般可用）。
- 《崩坏3》IP站：复测已恢复（comic.bh3.com 返回 200，结构正常）。
- 暂不可用 4 个，已在 index 名称/描述和源文件头标注，保留待修：
  - 古风漫画（gfmh.app 连接被断）
  - 51漫画（51manga.com 超时）
  - 漫网（manwang.net 超时）
  - 六漫画（liumanhua.com 连接失败；备用域名 6mh66.com/sixmanhua.com 为 SPA 空壳，与现有解析不兼容，未硬换）

维护：每周四检查源站连通性，不通的换域名或标注；上游更新时同步后保留本地标注。
