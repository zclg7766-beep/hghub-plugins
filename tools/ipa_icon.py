#!/usr/bin/env python3
"""万能换图标: IPA + 一张图片 -> 三版图标 (浅/深/着色) 换好输出 IPA.

用法:
  ipa_icon.py 输入.ipa 图片.png [-o 输出.ipa] [--mode auto|catalog|png]
              [--scale 0.92] [--remove-bg auto|always|never]
              [--light-bg auto|#FFFFFF] [--dark-bg #1C1C1E]
              [--preview 预览.png] [--inspect] [--no-bump]

标准 (chunlei 2026-12-27, 2026-12-29 映匣 1.8.69 实测修正):
  图标用透明底符号 PNG, 系统自动生成浅/深/着色三版.
  每个 app 更新保留旧图标: 把旧图标图片放进来即可.

总结教训 (2026-12-29 映匣 1.8.69, 折腾多版后实测):
  1. catalog 路线原地替换三版 rendition 不可靠: 深色能生效,
     着色版系统不认、不变色 (透明底亮灰/不透明黑底都试过);
     删掉备用图标后深/着色都不变. 不要再走这条路换主图标.
  2. 正确做法 = pngkeep 路线: 从原包改, 不叠加改过的包;
     plist 只写 CFBundleIconFiles, 不写 CFBundleIconName;
     放透明底符号 PNG (120/180/152/167), 系统自动生成三版;
     Assets.car 原样保留 (里面有界面资源, 删了应用会缺图);
     删 CFBundleAlternateIcons 自带备用图标 (只有浅色版,
     选中后着色不变色还会盖掉主图标).
  3. Antunes 就是透明底 PNG 路线, 深/着色一直正常, 可作参照.
  4. 应用内的图标选择/商店等入口写死在程序里, 改文件删不掉.
  5. 预览图第三张垫的蓝色只是示意, 不是实际着色效果.
  6. pngkeep 不是万能 (2026-12-31 映匣 1.8.71 实测): 原包主图标
     本身是深色底 (catalog 浅色 rendition 角落 #201E1E), 且
     catalog 带 AppIcon-Dark-<尺寸>/AppIcon-Tinted-<尺寸> 小尺寸
     rendition 时, 透明底符号 PNG 在普通 (浅色) 模式下被系统
     垫成黑底, 预览的白底不算数. 这种包改走 catalog 不透明
     整图路线: 浅色白底/深色 #1C1C1E/着色黑底灰阶, 替换全部
     主图标 MLEC rendition (含带尺寸后缀的 dark/tinted),
     回退 PNG 也写不透明浅色版, 保留 CFBundleIconName,
     删备用图标. inspect 会提示这种包.
  7. catalog 深色 rendition 的 MLEC flag 用 3 (不透明), 不要用
     原包透明符号的 flag 1, 否则深色底可能被系统重新垫色;
     浅色/着色同样 flag 3 (Cloudn/映匣 1.8.70 做法).

路线:
  pngkeep  推荐. 透明底 PNG 符号 + 保留 Assets.car 界面资源 +
           删备用图标, 系统自动生成三版 (2026-12-29 实测有效).
  png      同上但删 Assets.car, 界面资源会丢失, 一般不要用.
  catalog  原地替换 rendition, 着色不变色, 已弃用 (仅 --inspect 参考).
  auto     默认 pngkeep.

依赖: Pillow, numpy, lzfse (catalog 路线). lzfse 缺失时自动借用
~/workspace/*/venv 里已有的 lzfse.
"""
import argparse, glob, io, os, plistlib, re, struct, sys, zipfile

try:
    from PIL import Image, ImageDraw
    import numpy as np
except ImportError as e:
    sys.exit(f"缺依赖 {e.name}: pip install pillow numpy")


def load_lzfse():
    try:
        import lzfse
        return lzfse
    except ImportError:
        pass
    # 工具同目录的 lzfse.py + liblzfse.so (本仓库 tools 旁的本地副本)
    here = os.path.dirname(os.path.abspath(__file__))
    if os.path.exists(os.path.join(here, "lzfse.py")):
        sys.path.insert(0, here)
        try:
            import lzfse
            return lzfse
        except Exception:
            sys.path.pop(0)
    for pat in ("~/workspace/*/venv/lib/python*/site-packages",
                "~/workspace/*/*/venv/lib/python*/site-packages"):
        for d in sorted(glob.glob(os.path.expanduser(pat))):
            if glob.glob(os.path.join(d, "lzfse*.so")) or \
               glob.glob(os.path.join(d, "liblzfse*.so")):
                sys.path.insert(0, d)
                try:
                    import lzfse
                    return lzfse
                except ImportError:
                    sys.path.pop(0)
    return None


# ---------- 图片 -> 三版 ----------
def parse_color(s):
    s = s.lstrip("#")
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4)) + (255,)


def corner_color(im):
    a = np.asarray(im.convert("RGB")).astype(int)
    h, w = a.shape[:2]
    k = max(2, min(h, w) // 20)
    patches = [a[:k, :k], a[:k, -k:], a[-k:, :k], a[-k:, -k:]]
    meds = [np.median(p.reshape(-1, 3), axis=0) for p in patches]
    spread = max(np.abs(meds[i] - meds[j]).max()
                 for i in range(4) for j in range(i + 1, 4))
    return np.median(meds, axis=0), spread


def remove_bg(im, bg):
    """按角落底色抠图, 边缘羽化. 返回 RGBA."""
    a = np.asarray(im.convert("RGB")).astype(float)
    dist = np.sqrt(((a - bg) ** 2).sum(axis=2))
    alpha = np.clip((dist - 18) / 42.0, 0, 1) * 255
    out = np.dstack([a, alpha]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def make_variants(path, scale=0.92, remove="auto",
                  light_bg="auto", dark_bg="#1C1C1E"):
    src = Image.open(path).convert("RGBA")
    has_alpha = src.getchannel("A").getextrema()[0] < 250
    bg_rgb, spread = corner_color(src)
    symbol, note = None, ""
    if has_alpha:
        symbol, note = src, "图片带透明底, 直接当符号"
        light = (255, 255, 255, 255)
    elif remove != "never" and (remove == "always" or spread < 40):
        cand = remove_bg(src, bg_rgb)
        frac = (np.asarray(cand.getchannel("A")) < 128).mean()
        if 0.03 < frac < 0.92:
            symbol = cand
            note = f"按角落底色抠图 (底色 {tuple(int(x) for x in bg_rgb)}, 抠掉 {frac:.0%})"
            light = tuple(int(x) for x in bg_rgb) + (255,)
        else:
            note = f"抠图比例异常 ({frac:.0%}), 按满版图处理"
    if symbol is None:  # 满版图: 浅=原图, 深=压暗原图垫深灰边, 着色=灰度
        note = note or "满版图 (角落底色不统一)"
        full = src.resize((1024, 1024), Image.LANCZOS) \
            if src.size != (1024, 1024) else src
        # 居中裁方
        w, h = src.size
        s = min(w, h)
        full = src.crop(((w - s) // 2, (h - s) // 2,
                         (w + s) // 2, (h + s) // 2)).resize((1024, 1024), Image.LANCZOS)
        light_im = full.convert("RGBA")
        light_im.putalpha(255)
        dark_im = Image.blend(full, Image.new("RGBA", (1024, 1024),
                              parse_color(dark_bg)), 0.45)
        dark_im.putalpha(255)
        gray = np.asarray(full.convert("L")).astype(float)
        tinted = Image.fromarray(np.dstack(
            [np.clip(120 + gray * 0.53, 0, 255)] * 3 +
            [np.full_like(gray, 255)]).astype(np.uint8), "RGBA")
        # 满版着色不透明会发白的风险: 用亮度当 alpha 的反相不可靠, 保持不透明灰度
        return light_im, dark_im, tinted, full, note

    if light_bg != "auto":
        light = parse_color(light_bg)
    bbox = symbol.getchannel("A").getbbox()
    if bbox:
        symbol = symbol.crop(bbox)
    size = max(1, int(1024 * scale))
    w, h = symbol.size
    r = min(size / w, size / h)
    symbol = symbol.resize((max(1, int(w * r)), max(1, int(h * r))), Image.LANCZOS)
    canvas = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    canvas.alpha_composite(symbol, ((1024 - symbol.width) // 2,
                                    (1024 - symbol.height) // 2))
    light_im = Image.new("RGBA", (1024, 1024), light)
    light_im.alpha_composite(canvas)
    dark_im = Image.new("RGBA", (1024, 1024), parse_color(dark_bg))
    dark_im.alpha_composite(canvas)
    # 着色: 不透明黑底 + 浅灰符号 (2026-12-29 教训: 透明底+亮灰会被系统渲染成白色)
    lum = np.asarray(canvas.convert("L")).astype(float)
    alpha = np.asarray(canvas.getchannel("A")).astype(float)
    gray = np.where(alpha > 128, np.clip(90 + lum * 0.65, 0, 255), 0)
    alpha = np.full_like(alpha, 255)
    tinted = Image.fromarray(np.dstack([gray, gray, gray, alpha]).astype(np.uint8), "RGBA")
    return light_im, dark_im, tinted, canvas, note


def make_preview(light, dark, tinted, out):
    tiles = []
    for im, bg in [(light, (255, 255, 255, 255)),
                   (dark, (28, 28, 30, 255)),
                   (tinted, (30, 70, 140, 255))]:  # 着色垫示例蓝
        t = Image.new("RGBA", (1024, 1024), bg)
        t.alpha_composite(im)
        mask = Image.new("L", (1024, 1024), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, 1023, 1023], 225, fill=255)
        t.putalpha(mask)
        tiles.append(t.resize((341, 341), Image.LANCZOS))
    prev = Image.new("RGBA", (341 * 3 + 40, 361), (128, 128, 128, 255))
    for i, t in enumerate(tiles):
        prev.alpha_composite(t, (10 + i * 351, 10))
    prev.convert("RGB").save(out)


# ---------- Assets.car ----------
def car_blocks(car):
    magic, ver, nb, ioff, ilen, voff, vlen = struct.unpack(">8s6I", car[:32])
    count = struct.unpack(">I", car[ioff:ioff + 4])[0]
    blocks = []
    for i in range(count):
        off, length = struct.unpack(">2I", car[ioff + 4 + i * 8:ioff + 12 + i * 8])
        blocks.append(bytearray(car[off:off + length]) if length else bytearray())
    return (magic, ver, nb, voff, vlen), blocks


def car_rebuild(head, blocks, car):
    magic, ver, nb, voff, vlen = head
    out, idx = bytearray(512), []
    for blk in blocks:
        if not blk:
            idx.append((0, 0)); continue
        while len(out) % 16:
            out.append(0)
        idx.append((len(out), len(blk))); out += blk
    while len(out) % 16:
        out.append(0)
    new_voff = len(out); out += car[voff:voff + vlen]
    while len(out) % 16:
        out.append(0)
    new_ioff = len(out); out += struct.pack(">I", len(blocks))
    for off, length in idx:
        out += struct.pack(">2I", off, length)
    out[:32] = struct.pack(">8s6I", magic, ver, nb, new_ioff,
                           len(out) - new_ioff, new_voff, vlen)
    return bytes(out)


EXACT = {
    # 含带尺寸后缀的 rendition, 如 AppIcon-Dark-180.png (映匣 1.8.71:
    # dark/tinted 只有 180 的 MLEC 像素块, 其余尺寸是引用块)
    "light": re.compile(r"^appicon(1024)?\.png$", re.I),
    "dark": re.compile(r"^appicon(1024)?[-_ ]?dark([-_ ]?\d+)?\.png$", re.I),
    "tinted": re.compile(r"^appicon(1024)?[-_ ]?tinted([-_ ]?\d+)?\.png$", re.I),
}


def classify_car(car):
    """返回 {appearance: [block_index...]}, 非图标 ISTC 数.
    只认带 MLEC 像素的块; 338 字节左右的同名块是引用/属性块, 不替换."""
    _, blocks = car_blocks(car)
    found, other = {"light": [], "dark": [], "tinted": []}, 0
    for i, blk in enumerate(blocks):
        if len(blk) <= 288 or blk[:4] != b"ISTC":
            continue
        name = bytes(blk[40:168]).split(b"\0")[0].decode(errors="replace")
        w, h = struct.unpack("<2I", blk[12:20])
        hit = None
        if w and w == h and bytes(blk[288:292]) == b"MLEC":
            for app, rx in EXACT.items():
                if rx.match(name):
                    hit = app; break
        if hit:
            found[hit].append(i)
        else:
            other += 1
    return found, other


def mlec(im, appearance, lzfse):
    # flag 一律 3 (不透明整图); 深色原包常是 flag 1 透明符号, 照抄
    # 会让系统重新垫底色 (2026-12-31 映匣 1.8.71 教训).
    w, h = im.size
    if appearance == "tinted":  # GA8: 灰+alpha
        raw, stride, flag = im.convert("LA").tobytes(), w * 2, 3
    else:  # BGRA
        r, g, b, a = im.convert("RGBA").split()
        raw = Image.merge("RGBA", (b, g, r, a)).tobytes()
        stride, flag = w * 4, 3
    out = b"MLEC" + struct.pack("<3I", flag, 4, 4)
    y = 0
    while y < h:
        rows = min(341, h - y)
        comp = lzfse.compress(raw[y * stride:(y + rows) * stride])
        out += b"KCBC" + b"\0" * 8 + struct.pack("<2I", rows, len(comp)) + comp
        y += rows
    return out


def patch_car(car, variants, lzfse):
    found, _ = classify_car(car)
    head, blocks = car_blocks(car)
    bodies = {}
    replaced = {}
    for app, idxs in found.items():
        for i in idxs:
            blk = blocks[i]
            w, h = struct.unpack("<2I", blk[12:20])
            if (app, w, h) not in bodies:
                im = variants[app]
                if im.size != (w, h):
                    im = im.resize((w, h), Image.LANCZOS)
                bodies[(app, w, h)] = mlec(im, app, lzfse)
            body = bodies[(app, w, h)]
            hdr = bytearray(blk[:288])
            if app == "tinted":
                hdr[24:28] = b" 8AG"
                hdr[28:32] = struct.pack("<I", 2)
                if struct.unpack("<2I", hdr[276:284]) == (1007, 4):
                    hdr[284:288] = struct.pack("<I", w * 2)
            else:
                hdr[24:28] = b"BGRA"
                hdr[28:32] = struct.pack("<I", 4)
                if struct.unpack("<2I", hdr[276:284]) == (1007, 4):
                    hdr[284:288] = struct.pack("<I", w * 4)
            hdr[180:184] = struct.pack("<I", len(body))
            blocks[i] = bytearray(bytes(hdr) + body)
            replaced[app] = replaced.get(app, 0) + 1
    return car_rebuild(head, blocks, car), replaced


# ---------- IPA ----------
def find_app(zin):
    apps = sorted({n.split("/")[1] for n in zin.namelist()
                   if n.startswith("Payload/") and n.count("/") >= 2
                   and n.split("/")[1].endswith(".app")})
    if not apps:
        sys.exit("不是 IPA: Payload 下没有 .app")
    # 主 app = 有 Info.plist 且路径最短者
    for a in apps:
        if f"Payload/{a}/Info.plist" in zin.namelist():
            return f"Payload/{a}/"
    return f"Payload/{apps[0]}/"


def bump_build(plist):
    v = str(plist.get("CFBundleVersion", "1"))
    if v.isdigit():
        plist["CFBundleVersion"] = str(int(v) + 1)
    elif re.fullmatch(r"[\d.]+", v):
        parts = v.split("."); parts[-1] = str(int(parts[-1] or 0) + 1)
        plist["CFBundleVersion"] = ".".join(parts)
    else:
        plist["CFBundleVersion"] = v + ".1"
    return plist["CFBundleVersion"]


PNG_SIZES = [("AppIcon60x60@2x.png", 120), ("AppIcon60x60@3x.png", 180),
             ("AppIcon76x76@2x~ipad.png", 152),
             ("AppIcon83.5x83.5@2x~ipad.png", 167)]


def main():
    ap = argparse.ArgumentParser(description="IPA + 图片 -> 换好三版图标的 IPA")
    ap.add_argument("ipa"); ap.add_argument("image", nargs="?")
    ap.add_argument("-o", "--out")
    ap.add_argument("--mode", choices=["auto", "catalog", "png", "pngkeep"], default="auto")
    ap.add_argument("--scale", type=float, default=0.92, help="符号占图标比例")
    ap.add_argument("--remove-bg", choices=["auto", "always", "never"], default="auto")
    ap.add_argument("--light-bg", default="auto")
    ap.add_argument("--dark-bg", default="#1C1C1E")
    ap.add_argument("--preview", help="预览图路径 (默认与输出同名 .preview.png)")
    ap.add_argument("--inspect", action="store_true", help="只检查包, 不改")
    ap.add_argument("--no-bump", action="store_true")
    ap.add_argument("--remove-alternate", action="store_true",
                    help="删掉全部备用图标 (CFBundleAlternateIcons), 只留主图标; "
                         "备用图标无着色版, 选中后着色模式会变白")
    args = ap.parse_args()

    zin = zipfile.ZipFile(args.ipa)
    prefix = find_app(zin)
    plist = plistlib.loads(zin.read(prefix + "Info.plist"))
    car_name = prefix + "Assets.car"
    has_car = car_name in zin.namelist()
    found, other = (classify_car(zin.read(car_name)) if has_car
                    else ({"light": [], "dark": [], "tinted": []}, 0))
    png_icons = [n for n in zin.namelist()
                 if n.startswith(prefix) and "/" not in n[len(prefix):]
                 and os.path.basename(n).lower().startswith("appicon")
                 and n.lower().endswith(".png")]
    print(f"app: {prefix}  bundle: {plist.get('CFBundleIdentifier')}  "
          f"版本: {plist.get('CFBundleShortVersionString')} ({plist.get('CFBundleVersion')})")
    print(f"Assets.car: {'有 ' + str(len(zin.read(car_name)) // 1024) + 'KB' if has_car else '无'}"
          f"  主图标 rendition: " +
          ", ".join(f"{k}x{len(v)}" for k, v in found.items()) +
          f"  其他 ISTC: {other}  PNG 图标: {len(png_icons)}")
    alt = sum(len(plist.get(k, {}).get("CFBundleAlternateIcons", {}))
              for k in ("CFBundleIcons", "CFBundleIcons~ipad"))
    if alt:
        print(f"注意: 有备用图标 {alt // 2} 个 (只有浅色版, 无着色版, "
              f"选中后着色模式会变白并盖掉主图标); "
              f"加 --remove-alternate 可全部删掉.")
    # catalog 只要有浅色 MLEC 就能走; dark/tinted 有就一并替换,
    # 没有的靠系统从不透明浅色整图生成 (不要因此放弃 catalog).
    catalog_ok = has_car and bool(found["light"])
    mode = args.mode
    if mode == "auto":
        mode = "pngkeep"  # 2026-12-29 实测: catalog 着色不变色
    print(f"路线: {mode}" + ("" if catalog_ok or mode == "png"
          else " (catalog 无浅色 rendition, 强制 catalog 会失败)"))
    if mode in ("png", "pngkeep") and (found["dark"] or found["tinted"]):
        print("警告: catalog 带 dark/tinted rendition, 透明底符号在浅色"
              "模式可能被系统垫黑底 (2026-12-31 映匣 1.8.71 实测); "
              "这种包优先 --mode catalog 不透明整图.")
    if args.inspect:
        return
    if not args.image:
        sys.exit("缺图片参数")
    if mode == "catalog" and not catalog_ok:
        sys.exit("catalog 无浅色 rendition, 原地替换不了. 用 --mode pngkeep "
                 "(透明底 PNG, 系统自动生成三版).")
    if mode == "png" and has_car:
        print(f"警告: 将删除 Assets.car ({len(zin.read(car_name))//1024}KB, "
              f"含 {other} 个非主图标 ISTC): 备用图标失效, 界面资源可能丢失.")

    light, dark, tinted, symbol, note = make_variants(
        args.image, args.scale, args.remove_bg, args.light_bg, args.dark_bg)
    print(f"图片处理: {note}")
    variants = {"light": light, "dark": dark, "tinted": tinted}

    out = args.out or re.sub(r"\.ipa$", "", args.ipa, flags=re.I) + "-icon.ipa"
    preview = args.preview or re.sub(r"\.ipa$", "", out, flags=re.I) + ".preview.png"
    make_preview(light, dark, tinted, preview)

    new_car, replaced = None, {}
    if mode == "catalog":
        lzfse = load_lzfse()
        if lzfse is None:
            sys.exit("缺 lzfse (catalog 路线需要): pip install pylzfse, "
                     "或用 --mode png")
        new_car, replaced = patch_car(zin.read(car_name), variants, lzfse)
        print(f"catalog 已替换: {replaced}")
        if len(found["light"]) > max(len(found["dark"]), len(found["tinted"])) * 2:
            print("注意: 浅色 rendition 远多于深/着色 (含备用图标同名), "
                  "已全部替换成新图标, 备用图标将与主图标相同.")

    if args.remove_alternate:
        for k in ("CFBundleIcons", "CFBundleIcons~ipad"):
            if isinstance(plist.get(k), dict):
                plist[k].pop("CFBundleAlternateIcons", None)
        print("已删掉全部备用图标, 只留主图标.")
    if not args.no_bump:
        print(f"build: {plist.get('CFBundleVersion')} -> {bump_build(plist)}")

    # PNG 路线: 透明底符号 PNG + plist 只写 IconFiles (不写 IconName)
    extra = {}
    if mode in ("png", "pngkeep"):
        for name, size in PNG_SIZES:
            buf = io.BytesIO()
            symbol.resize((size, size), Image.LANCZOS).save(buf, "PNG")
            extra[prefix + name] = buf.getvalue()
        primary = {"CFBundleIconFiles": ["AppIcon60x60", "AppIcon76x76"]}
        plist["CFBundleIcons"] = {"CFBundlePrimaryIcon": primary}
        plist["CFBundleIcons~ipad"] = {"CFBundlePrimaryIcon": primary}
        print("已删自带备用图标, 图标走透明底 PNG, 系统自动生成三版.")
    new_plist = plistlib.dumps(plist, fmt=plistlib.FMT_BINARY)

    # catalog 路线: 回退 PNG 换不透明浅色版. 原包 PNG 常是 CgBI
    # 优化格式, Pillow 读不了, 按文件名推尺寸, 不能留原图标 PNG.
    fallback = {}
    if mode == "catalog":
        size_by_name = dict(PNG_SIZES)
        for n in png_icons:
            base = os.path.basename(n)
            try:
                old = Image.open(io.BytesIO(zin.read(n)))
                old.load()
                size = old.size
            except Exception:
                s = size_by_name.get(base)
                if not s:
                    m = re.search(r"(\d+(?:\.\d+)?)x\d+@(\d+)x", base)
                    s = int(float(m.group(1)) * int(m.group(2))) if m else 180
                size = (s, s)
            buf = io.BytesIO()
            light.resize(size, Image.LANCZOS).convert("RGB").save(buf, "PNG")
            fallback[n] = buf.getvalue()

    skip = set()
    if mode in ("png", "pngkeep"):
        if mode == "png":
            skip.add(car_name)  # pngkeep 保留 Assets.car 界面资源
        skip.update(png_icons)  # 旧 PNG 图标全换新尺寸集
    written = set()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for item in zin.infolist():
            if item.filename in skip or item.filename in written:
                continue
            if item.filename == car_name and new_car is not None:
                data = new_car
            elif item.filename == prefix + "Info.plist":
                data = new_plist
            elif item.filename in fallback:
                data = fallback[item.filename]
            elif item.filename in extra:
                data = extra.pop(item.filename)
            else:
                data = zin.read(item.filename)
            z.writestr(item, data)
            written.add(item.filename)
        for name, data in extra.items():
            z.writestr(name, data)

    # 自检: 重开输出包核对
    z2 = zipfile.ZipFile(out)
    assert z2.testzip() is None, "zip 损坏"
    p2 = plistlib.loads(z2.read(prefix + "Info.plist"))
    checks = [f"bundle={p2.get('CFBundleIdentifier')}",
              f"build={p2.get('CFBundleVersion')}"]
    if mode == "catalog":
        f2, _ = classify_car(z2.read(car_name))
        checks.append("rendition=" + ",".join(f"{k}x{len(v)}" for k, v in f2.items()))
        assert f2["light"], "浅色 rendition 丢失"
    else:
        if mode == "png":
            assert car_name not in z2.namelist()
        for name, size in PNG_SIZES:
            im = Image.open(io.BytesIO(z2.read(prefix + name)))
            assert im.size == (size, size) and im.getpixel((0, 0))[3] == 0, name
        checks.append("PNG 透明底 x4 角 alpha=0")
    # 三版像素自检
    assert light.getpixel((0, 0))[3] == 255
    assert dark.getpixel((0, 0))[:3] == parse_color(args.dark_bg)[:3]
    if symbol.getpixel((0, 0))[3] == 0:
        assert tinted.getpixel((0, 0)) == (0, 0, 0, 255), '着色版必须不透明黑底'
    print("自检通过: " + "  ".join(checks))
    print(f"输出: {out} ({os.path.getsize(out)//1024}KB)  预览: {preview}")
    print("提醒: 需自签; 签名关「替换图标」和克隆改包名; 能删旧版重装最好清图标缓存.")


if __name__ == "__main__":
    main()
