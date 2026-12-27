# 万能换图标工具

给 IPA + 一张图片,自动生成浅/深/着色三版图标,换好输出 IPA。任何软件都能用。

## 用法

```bash
python3 ipa_icon.py 输入.ipa 图片.png
# 输出: 输入-icon.ipa + 输入-icon.preview.png (三版预览)
python3 ipa_icon.py 输入.ipa 图片.png -o 输出.ipa
python3 ipa_icon.py 输入.ipa --inspect        # 只检查包走哪条路线
```

图片放什么都行:
- 透明底 PNG:直接当符号。
- 白底/纯色底图片:自动按角落底色抠图,浅色版保留原底色。
- 满版图(照片类):浅=原图,深=压暗,着色=灰度。`--remove-bg never` 强制满版。

常用选项:`--scale 0.92`(符号大小) `--light-bg #FFFFFF` `--dark-bg #1C1C1E`
`--mode auto|catalog|png` `--no-bump`(不递增 build 号,默认递增防图标缓存)。

## 三版标准

浅色不透明 / 深色深灰底 #1C1C1E + 彩色符号 / 着色透明底 + 亮灰度。

## 两条路线(自动选)

- **catalog**:包里 Assets.car 已有主图标浅/深/着色 1024 版,原地替换像素,
  不动界面资源和备用图标。回退 PNG 同步换浅色版。
- **png**:无 catalog 或 catalog 缺深/着色版时,删 Assets.car,只放透明底
  PNG 图标(120/180/152/167),系统自动生成深/着色。代价:备用图标失效,
  catalog 里的界面资源丢失,工具会打印警告。

## 装之前

需自签;签名工具关「替换图标」和克隆改包名;能删旧版重装最好(清图标缓存,
但删了丢设置,覆盖装可能图标不刷新)。

依赖:Pillow、numpy;catalog 路线另需 lzfse(工具会自动借用
`~/workspace/*/venv` 里已有的,没有则 `pip install pylzfse`)。
