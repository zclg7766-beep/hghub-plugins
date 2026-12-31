# IPA 换图标经验（实测）

我们折腾很多版才摸清的做法，分享出来少走弯路。

## 铁律
- 从原包一次改完，不要在改过的版本上叠加。
- 删掉应用自带备用图标（CFBundleAlternateIcons），不然深色/着色可能不变。
- 图标留白 2.5 毫米，里面的标不要太大也不要太小。
- 签名时关「替换图标」和克隆改包名。
- 旧版先留着，真机确认新版没问题再删。

## 路线（2026-12-31 定版）
一律 catalog 不透明整图：浅色白底、深色 #1C1C1E、着色黑底灰阶，替换 Assets.car 里全部主图标 MLEC rendition（含带尺寸后缀的 dark/tinted，只认带像素的块、同名引用块不动），回退 PNG 也写不透明浅色版（原包 PNG 常是 CgBI 读不了，按文件名推尺寸），保留 CFBundleIconName，删备用图标。深/浅/着色 rendition 的 MLEC flag 一律 3（不透明），不要照抄原包透明符号的 flag 1。纯黑底太黑、深灰 #1C1C1E 跟其它图标一致；纯黑符号在深色/着色会消失，要反色（白云黑箭头那种）。
- catalog 只有浅色 rendition 时（如 One 2.2.0 light×2、无 dark/tinted）：只替换浅色整图真机深色/着色不变（2026-12-31 实测，系统不会从不透明浅色整图生成）。要新增 dark/tinted rendition，工具已自动做：克隆浅色 1024 ISTC 块改名 AppIcon-Dark.png / AppIcon-Tinted.png 换 MLEC 像素（深 BGRA、着色 GA8，flag 3）；rendition key 首个 u16 是外观（0=Any/浅、1=Dark、10=Tintable，对照 Antunes/Cloudn/映匣原包），新 key+ISTC 块填 BOM 空槽，RENDITIONS 单叶节点条目按 key 元组升序插入，APPEARANCEKEYS 补 UIAppearanceDark=1 / ISAppearanceTintable=10（按名字排序），BOM 头 nb 更新为最大已用块号。FACETKEYS AppIcon 值、BITMAPKEYS 6849 值、plist CFBundleIconName、ISTC 头 One 与能变色的 Antunes/Cloudn 本就相同，不用改。仅支持 RENDITIONS/APPEARANCEKEYS 单叶 B 树的小 catalog，多层树大 catalog 不自动新增、工具会警告。
- 新增 rendition 第一版真机仍白底（2026-12-31 One build 33 实测），根因不在像素/key：BOM B 树叶节点条目表后隔 4 字节还有内联 key 副本（固定 key 长的树），节点长 = blockSize + 条目数×key长（One 4240=4096+8×18，Cloudn 9216=4096+256×20），只改条目表会把新条目写进内联 key 区，系统按内联 key 查找认不到新 rendition。定版做法：叶节点整体重写（条目表+内联 key 同步、节点按公式变长），两棵树 tree 头总条目数（偏移16 BE）同步，CARHEADER 偏移16 LE 的 rendition 总数同步；APPEARANCEKEYS 原包只有 Any 时是固定 key 长15，补进长度不同的 Dark/Tintable 后转可变长树（tree 头偏移21 key长写 ffffffff，叶节点截回 blockSize、无内联 key），与 Cloudn/映匣/Antunes 外观树逐字节同形态。工具重写原包叶节点已验证逐字节一致；新包仍待真机确认三版变色。
- 透明底符号（pngkeep）已弃用：plist 只写 CFBundleIconFiles、不写 CFBundleIconName、放透明底符号 PNG，普通（浅色）模式必被系统垫成黑底。仅 catalog 无浅色 rendition 时兜底，用前先接受浅色黑底。

## 坑
- 透明底符号浅色必黑（2026-12-31 两次实测）：映匣 1.8.71 原包主图标是深色底、catalog 带 AppIcon-Dark-<尺寸>/AppIcon-Tinted-<尺寸> 小尺寸 rendition，透明底符号浅色垫黑底；One 2.2.0 catalog 只有 light×2、无 dark/tinted，透明底符号照样浅色黑底（同屏映匣 catalog 白底版正常）。结论：不是某个包的特例，是 pngkeep 路线本身的问题，以后一律 catalog 不透明整图，工具默认路线已改 catalog，pngkeep 会明确警告。
- catalog 路线着色曾不变色，预览对不等于装上对，必须真机看浅/深/着色三版。
- 工具 scale 会把符号填满，烘焙好的留白会被吃掉，注意缩放比例。
- 源图白框残留会在图标里留一圈细线，要去白边腐蚀边缘。
- Bundle ID 末尾加个点会导致内容打不开；加数字共存也可能让功能变差，先测核心功能。

工具：tools/ipa_icon.py（默认 catalog 不透明整图；pngkeep 透明底浅色必黑，仅兜底并警告）

## 制图识别优化（2026-12-31 实测）
从一张图自动抠主体、生成浅/深/着色三版时踩过的坑：
- 问题：主体浅色部分（白/奶油/浅灰衣服）贴着图片边缘，会被当成背景种子蔓延掉；被轮廓包住的白色区域又会被当成洞抠掉，结果只剩头、衣服没了。深色版还会把白衣服反成黑色，融进深色底。
- 做法：底色只从四角建模，不要拿整条边缘当背景种子；背景蔓延加距离和边缘限制，走到描边就停；蔓延误吞的区域要救回（被描边包住的浅色是主体，不是洞）；带衣服/肚子/眼白的主体保留原有明暗，不要整体反色；只有纯符号（黑云、黑音符那种）深色版才反色。
- 验证：白/浅蓝/浅灰衣服贴边、衣服不贴边、眼白、渐变天空+云、字母 O 的洞仍是洞、黑符号反白、白符号不变黑、透明底、JPEG 噪点背景等用例全过。真机/原图效果仍要重新生成确认，旧三版不会自动变。
