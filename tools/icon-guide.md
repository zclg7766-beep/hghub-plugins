# IPA 换图标经验（实测）

我们折腾很多版才摸清的做法，分享出来少走弯路。

## 铁律
- 从原包一次改完，不要在改过的版本上叠加。
- 删掉应用自带备用图标（CFBundleAlternateIcons），不然深色/着色可能不变。
- 图标留白 2.5 毫米，里面的标不要太大也不要太小。
- 签名时关「替换图标」和克隆改包名。
- 旧版先留着，真机确认新版没问题再删。

## 两条路线
1. 透明底符号（pngkeep）：plist 只写 CFBundleIconFiles、不写 CFBundleIconName，Assets.car 原样保留，系统自动生成深色/着色。适合彩色符号图标。
2. 原图整图（catalog）：浅色白底原图、深色 #1C1C1E 底、着色灰阶，替换 Assets.car 里 light/dark/tinted rendition，保留 CFBundleIconName。适合大厂原图标那种整图。深色 rendition 的 MLEC flag 要用 3（不透明），纯黑底太黑、深灰 #1C1C1E 跟其它图标一致。纯黑符号在深色/着色会消失，要反色（白云黑箭头那种）。

## 坑
- catalog 路线着色曾不变色，预览对不等于装上对，必须真机看浅/深/着色三版。
- 工具 scale 会把符号填满，烘焙好的留白会被吃掉，注意缩放比例。
- 源图白框残留会在图标里留一圈细线，要去白边腐蚀边缘。
- Bundle ID 末尾加个点会导致内容打不开；加数字共存也可能让功能变差，先测核心功能。

工具：tools/ipa_icon.py（pngkeep 默认路线）
