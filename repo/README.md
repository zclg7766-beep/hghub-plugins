# 个人 Sileo 源（rootless）

Sileo 添加源地址（jsDelivr 加速）：

```
https://cdn.jsdelivr.net/gh/zclg7766-beep/hghub-plugins@main/repo/
```

备用地址（GitHub raw）：

```
https://raw.githubusercontent.com/zclg7766-beep/hghub-plugins/main/repo/
```

包含 9 个 iphoneos-arm64 包：AppSync Unified 116.0、Filza 5.0.1-8、
iCleaner Pro 7.10.0、Shadow 3.7.6 及依赖 AltList、libSandy、HookKit 2.5.1-1、
RootBridge、PreferenceLoader。

包由 `build-repo.py` 从各作者官方源/官方 GitHub Release 拉取并校验 SHA-256，
GitHub Actions 生成 `Packages` / `Release` 索引后提交。更新包时改脚本里的
版本与哈希，再手动运行 workflow。
