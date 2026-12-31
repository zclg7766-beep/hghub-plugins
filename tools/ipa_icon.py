#!/usr/bin/env python3
"""万能换图标: IPA + 一张图片 -> 三版图标 (浅/深/着色) 换好输出 IPA.

用法:
  ipa_icon.py 输入.ipa 图片.png [-o 输出.ipa] [--mode auto|catalog|png|pngkeep]
              [--scale 0.667] [--remove-bg auto|always|never]
              [--light-bg auto|#FFFFFF] [--dark-bg #1C1C1E]
              [--preview 预览.png] [--inspect] [--no-bump] [--build 32]
              [--remove-alternate]

标准 (2026-12-31 映匣 1.8.71 + One 2.2.0 两次实测修正):
  图标一律 catalog 不透明整图: 浅色白底 / 深色 #1C1C1E /
  着色黑底灰阶, 替换 Assets.car 主图标 rendition.
  透明底符号 PNG 在普通 (浅色) 模式会被系统垫成黑底, 不要再用.
  留白 2.5mm 约等于符号宽占图标 0.667 (--scale 0.667).
  每个 app 更新保留旧图标: 把旧图标图片放进来即可.

总结教训:
  1. 透明底符号浅色必黑 (2026-12-31 两次实测): 映匣 1.8.71
     catalog 带 dark/tinted 小尺寸 rendition, 黑了; One 2.2.0
     catalog 只有 lightx2、无 dark/tinted, 照样黑. 所以不是
     某个包的特例, 是 pngkeep 路线本身的问题: plist 只写
     CFBundleIconFiles、不写 CFBundleIconName、放透明底符号,
     浅色模式系统就垫黑底, 预览垫白底不算数.
  2. 正确做法 = catalog 不透明整图: 从原包改, 不叠加改过的包;
     浅色白底 / 深色 #1C1C1E / 着色黑底灰阶, 替换 Assets.car
     全部主图标 MLEC rendition (含带尺寸后缀的 dark/tinted,
     只认带像素的块, 同名引用块不动), 回退 PNG 也写不透明
     浅色版 (原包 PNG 常是 CgBI 读不了, 按文件名推尺寸),
     保留 CFBundleIconName, 删 CFBundleAlternateIcons
     自带备用图标 (只有浅色版, 选中后着色不变色还会盖掉主图标).
     catalog 只有浅色 rendition 时 (如 One 2.2.0 lightx2) 只替换
     浅色整图, 真机深色/着色不变 (2026-12-31 实测, 系统不会从
     不透明浅色整图生成深/着色). 工具会自动新增 dark/tinted
     rendition: 克隆浅色 1024 ISTC 块改名 AppIcon-Dark.png /
     AppIcon-Tinted.png 并换 MLEC 像素, rendition key 首个 u16
     是外观 (0=Any/浅, 1=Dark, 10=Tintable, 对照 Antunes/
     Cloudn/GlassForSlabs 原包), 新 key+ISTC 块填进 BOM 空槽,
     RENDITIONS 单叶节点按 key 元组排序插入条目, APPEARANCEKEYS
     补 UIAppearanceDark=1 / ISAppearanceTintable=10 (按名字排序),
     更新 BOM 头 nb. 仅支持 RENDITIONS/APPEARANCEKEYS 都是单叶
     B 树的小 catalog; 多层树 (映匣/Cloudn 那种) 不自动新增,
     会明确警告.
     2026-12-31 One 三种模式版真机深/着色仍白底, 排查定版:
     BOM B 树叶节点不只有 (value,key) 条目表, 固定 key 长的树
     (RENDITIONS) 条目表后隔 4 字节还有一份内联 key 副本按
     条目顺序排列, 节点长度 = blockSize + 条目数*key长
     (One 4240=4096+8*18, Cloudn 9216=4096+256*20); 只改
     条目表会把新条目写进内联 key 区, 系统按内联 key 查找
     就认不到新增 rendition. 还必须同步: 两棵树的 tree 头
     总条目数 (偏移16 BE u32), CARHEADER 偏移16 LE u32 的
     rendition 总数. APPEARANCEKEYS 原包只有 UIAppearanceAny
     时是固定 key 长15 的树, 补进长度不同的 Dark/Tintable
     名字后要转成可变长树 (tree 头偏移21 key长写 ffffffff, 叶节点截回 blockSize、无内联 key), 这正是
     Cloudn/映匣/Antunes 能变色包的外观树形态. FACETKEYS
     AppIcon 值与 BITMAPKEYS 6849 值 One 与 Antunes 本就相同,
     不用改; ISTC 头与 Cloudn Dark/Tinted 逐项相同.
  3. catalog 深色 rendition 的 MLEC flag 用 3 (不透明), 不要照抄
     原包透明符号的 flag 1, 否则深色底可能被系统重新垫色;
     浅色/着色同样 flag 3 (Cloudn / 映匣 1.8.70 做法).
  4. Antunes 旧包是透明底 PNG 路线且当时正常, 只能作历史参照,
     不能再当默认做法; 新包一律 catalog 不透明整图.
  5. 应用内的图标选择/商店等入口写死在程序里, 改文件删不掉.
  6. 预览图第三张垫的蓝色只是示意, 不是实际着色效果.

路线:
  catalog  推荐/默认. 不透明整图替换 Assets.car 主图标 rendition
           + 回退 PNG 不透明浅色版 + 保留 CFBundleIconName
           + 删备用图标.
  pngkeep  不推荐. 透明底 PNG 符号浅色模式必垫黑底 (两次实测),
           仅 catalog 无浅色 rendition 时兜底, 用前先接受黑底.
  png      同 pngkeep 且删 Assets.car, 界面资源会丢失, 不要用.
  auto     默认 catalog; catalog 无浅色 rendition 时才退 pngkeep
           并明确警告浅色黑底.

依赖: Pillow, numpy, lzfse (catalog 路线). lzfse 缺失时自动借用
工具同目录 lzfse.py 或 ~/workspace/*/venv 里已有的 lzfse.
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
    # dark/tinted 只有 180 的 MLEC 像素块, 其余尺寸是引用块);
    # Icon Composer 命名 (玻璃助手 2.3):
    # AppIcon1024x1024_UIAppearanceAny/Dark_<uuid>.png,
    # AppIcon1024x1024_ISAppearanceTintable_<uuid>.png
    "light": re.compile(r"^appicon(1024)?\.png$|uiappearanceany", re.I),
    "dark": re.compile(
        r"^appicon(1024)?[-_ ]?dark([-_ ]?\d+)?\.png$|uiappearancedark", re.I),
    "tinted": re.compile(
        r"^appicon(1024)?[-_ ]?tinted([-_ ]?\d+)?\.png$|isappearancetintable",
        re.I),
}
# classify 顺序: tinted/dark 先于 light, 免得 UIAppearanceAny 的
# light 正则抢走带外观名的块 (EXACT 字典序 light 在前, 需显式排序)
_CLASSIFY_ORDER = ("tinted", "dark", "light")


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
            for app in _CLASSIFY_ORDER:
                if EXACT[app].search(name):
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
    _CAR_VARS.clear(); _CAR_VARS.update(bom_vars(car))
    _HEAD_OVERRIDE[0] = None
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
    added, why = add_missing_appearances(head, blocks, variants, lzfse)
    if why:
        print(f"注意: 未能新增 dark/tinted rendition: {why}")
    if _HEAD_OVERRIDE[0] is not None:
        head = _HEAD_OVERRIDE[0]
    return car_rebuild(head, blocks, car), replaced, added


# 外观: rendition key 首个 u16 (对照 Antunes/Cloudn/GlassForSlabs 原包)
APPEARANCES = {"dark": (1, b"UIAppearanceDark", b"AppIcon-Dark.png"),
               "tinted": (10, b"ISAppearanceTintable", b"AppIcon-Tinted.png")}


def bom_vars(car):
    _, _, _, _, _, voff, _ = struct.unpack(">8s6I", car[:32])
    out, p = {}, voff + 4
    for _ in range(struct.unpack(">I", car[voff:voff + 4])[0]):
        idx, ln = struct.unpack(">I", car[p:p + 4])[0], car[p + 4]
        out[car[p + 5:p + 5 + ln].decode()] = idx
        p += 5 + ln
    return out


def tree_leaf(blocks, tree_idx):
    """单叶 B 树返回 (leaf_idx, [(value_idx, key_idx)...]); 多层返回 None.
    叶节点: u16 BE isLeaf=1, u16 BE count, u32 fwd, u32 bwd,
    之后 count 个 (value, key) u32 BE 对, 其余是填充."""
    tree = blocks[tree_idx]
    if tree[:4] != b"tree" or len(tree) < 12:
        return None
    child = struct.unpack(">I", tree[8:12])[0]
    if child >= len(blocks):
        return None
    node = blocks[child]
    if len(node) < 12:
        return None
    is_leaf, count = struct.unpack(">2H", node[:4])
    if is_leaf != 1 or 12 + count * 8 > len(node):
        return None
    entries = [struct.unpack(">2I", node[12 + i * 8:20 + i * 8])
               for i in range(count)]
    return child, entries


def tree_info(blocks, tree_idx):
    """BOM tree 头: magic, version, child, blockSize, 总条目数,
    标志字节, u32 BE key 长 (ffffffff=可变长).
    对照 One/Antunes/Cloudn/映匣原包逐项核对 (2026-12-31)."""
    tree = bytes(blocks[tree_idx])
    if tree[:4] != b"tree" or len(tree) < 29:
        return None
    child, block_size, count = struct.unpack(">3I", tree[8:20])
    keylen = struct.unpack(">I", tree[21:25])[0]
    return {"child": child, "block_size": block_size, "count": count,
            "variable": keylen == 0xFFFFFFFF,
            "keylen": 0 if keylen == 0xFFFFFFFF else keylen}


def leaf_write(blocks, leaf_idx, entries, key_blobs=None,
               block_size=4096, fixed_keylen=None):
    """重写单叶节点. 固定 key 长: 条目表后隔 4 字节是内联 key
    副本 (按条目顺序), 节点长 = blockSize + 条目数*key长;
    只写条目表会写坏内联 key 区, 系统就认不到新条目
    (2026-12-31 One 深/着色白底根因). 可变长: 节点长 =
    blockSize, 无内联 key, 靠 key 块本身查找."""
    old = bytes(blocks[leaf_idx])
    if fixed_keylen:
        if key_blobs is None or len(key_blobs) != len(entries) or \
                any(len(b) != fixed_keylen for b in key_blobs):
            return False
        size = block_size + len(entries) * fixed_keylen
        if 16 + len(entries) * (8 + fixed_keylen) > size:
            return False
    else:
        size = block_size
        if 12 + len(entries) * 8 > size:
            return False
    node = bytearray(size)
    node[:12] = old[:12]
    node[0:2] = struct.pack(">H", 1)
    node[2:4] = struct.pack(">H", len(entries))
    for i, (v, k) in enumerate(entries):
        node[12 + i * 8:20 + i * 8] = struct.pack(">2I", v, k)
    if fixed_keylen:
        off = 16 + len(entries) * 8
        for blob in key_blobs:
            node[off:off + fixed_keylen] = blob
            off += fixed_keylen
    blocks[leaf_idx] = node
    return True


def tree_header_write(blocks, tree_idx, total_count, variable=False):
    """同步 tree 头总条目数; variable=True 时转可变长树形态
    (Cloudn/映匣/Antunes 外观树: 偏移21 key长写 ffffffff)."""
    tree = bytearray(blocks[tree_idx])
    tree[16:20] = struct.pack(">I", total_count)
    if variable:
        tree[21:25] = b"\xff\xff\xff\xff"
    blocks[tree_idx] = tree


def add_missing_appearances(head, blocks, variants, lzfse):
    """catalog 缺 dark/tinted 时新增 rendition (见文件头教训 2).
    返回 ({appearance: 新增数}, 失败原因或 ''). 已齐全时 ({}, '')."""
    # 先按名字看缺什么; 齐全就不用动结构
    names = set()
    for blk in blocks:
        if len(blk) > 292 and blk[:4] == b"ISTC" and blk[288:292] == b"MLEC":
            name = bytes(blk[40:168]).split(b"\0")[0].decode(errors="replace")
            for app in _CLASSIFY_ORDER:
                if EXACT[app].search(name):
                    names.add(app)
    missing = [a for a in APPEARANCES if a not in names]
    if not missing:
        return {}, ""
    # 需要原 car 的 vars 才能定位树; head 里没有, 由 patch_car 传入的
    # blocks 顺序推断不可靠, 所以 vars 索引存在模块级缓存里 (见下).
    vs = _CAR_VARS
    if not vs or "RENDITIONS" not in vs or "APPEARANCEKEYS" not in vs:
        return {}, "找不到 RENDITIONS/APPEARANCEKEYS 树"
    rend = tree_leaf(blocks, vs["RENDITIONS"])
    appear = tree_leaf(blocks, vs["APPEARANCEKEYS"])
    if not rend or not appear:
        return {}, "RENDITIONS/APPEARANCEKEYS 不是单叶 B 树 (大 catalog), 不自动新增"
    rend_leaf, rend_entries = rend
    app_leaf, app_entries = appear
    rend_info = tree_info(blocks, vs["RENDITIONS"])
    app_info = tree_info(blocks, vs["APPEARANCEKEYS"])
    if not rend_info or not app_info or rend_info["variable"]:
        return {}, "RENDITIONS/APPEARANCEKEYS tree 头形态不认识, 不敢新增"
    if rend_info["count"] != len(rend_entries) or \
            app_info["count"] != len(app_entries):
        return {}, "tree 头条目数与单叶条目数不一致, 不敢新增"

    def key_tuple(kidx):
        blk = blocks[kidx]
        return struct.unpack("<%dH" % (len(blk) // 2), blk[:len(blk) // 2 * 2])

    # 浅色 1024 模板: key 外观=0, ISTC 名匹配 light, 带 MLEC
    templates = []
    for vidx, kidx in rend_entries:
        blk = blocks[vidx]
        if len(blk) <= 292 or blk[:4] != b"ISTC" or blk[288:292] != b"MLEC":
            continue
        name = bytes(blk[40:168]).split(b"\0")[0].decode(errors="replace")
        if not EXACT["light"].search(name) or EXACT["dark"].search(name) or EXACT["tinted"].search(name):
            continue
        kt = key_tuple(kidx)
        if kt and kt[0] == 0:
            templates.append((kt, vidx))
    if not templates:
        return {}, "RENDITIONS 里找不到外观=0 的浅色主图标 rendition 作模板"
    keylen = len(blocks[rend_entries[0][1]]) if rend_entries else 0
    if any(len(blocks[k]) != keylen for _, k in rend_entries):
        return {}, "rendition key 长度不一致, 不敢新增"
    if rend_info["keylen"] != keylen:
        return {}, "RENDITIONS tree 头 key 长与 key 块不一致, 不敢新增"

    def alloc(data):
        for i in range(1, len(blocks)):
            if not blocks[i]:
                blocks[i] = bytearray(data)
                return i
        blocks.append(bytearray(data))
        return len(blocks) - 1

    added = {}
    new_entries = list(rend_entries)
    for app in missing:
        code, _, fname = APPEARANCES[app]
        for kt, vidx in templates:
            blk = blocks[vidx]
            w, h = struct.unpack("<2I", blk[12:20])
            im = variants[app]
            if im.size != (w, h):
                im = im.resize((w, h), Image.LANCZOS)
            body = mlec(im, app, lzfse)
            hdr = bytearray(blk[:288])
            hdr[40:168] = fname + b"\0" * (128 - len(fname))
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
            new_key = (code,) + kt[1:]
            kidx = alloc(struct.pack("<%dH" % len(new_key), *new_key))
            nidx = alloc(bytes(hdr) + body)
            new_entries.append((nidx, kidx))
            added[app] = added.get(app, 0) + 1
    # B 树条目按 key 元组升序 (原包即如此), 插入后整体重排;
    # 内联 key 副本必须同步重写, tree 头总数同步 (见教训 2)
    new_entries.sort(key=lambda e: key_tuple(e[1]))
    if not leaf_write(blocks, rend_leaf, new_entries,
                      key_blobs=[bytes(blocks[k]) for _, k in new_entries],
                      block_size=rend_info["block_size"],
                      fixed_keylen=keylen):
        return {}, "RENDITIONS 叶节点容量不足"
    tree_header_write(blocks, vs["RENDITIONS"], len(new_entries))

    # APPEARANCEKEYS 补外观名 -> 代码, 按名字字节序. 原树固定
    # key 长 (只有 UIAppearanceAny 时长15) 而新名字长度不同,
    # 必须转可变长树, 与 Cloudn/映匣/Antunes 外观树一致.
    have = {bytes(blocks[k]) for _, k in app_entries}
    new_app = list(app_entries)
    for app in missing:
        code, aname, _ = APPEARANCES[app]
        if aname in have:
            continue
        kidx = alloc(aname)
        vidx = alloc(struct.pack("<H", code))
        new_app.append((vidx, kidx))
    new_app.sort(key=lambda e: bytes(blocks[e[1]]))
    app_blobs = [bytes(blocks[k]) for _, k in new_app]
    app_variable = app_info["variable"] or \
        any(len(b) != app_info["keylen"] for b in app_blobs)
    if not leaf_write(blocks, app_leaf, new_app,
                      key_blobs=None if app_variable else app_blobs,
                      block_size=app_info["block_size"],
                      fixed_keylen=None if app_variable
                      else app_info["keylen"]):
        return {}, "APPEARANCEKEYS 叶节点容量不足"
    tree_header_write(blocks, vs["APPEARANCEKEYS"], len(new_app),
                      variable=app_variable)

    # CARHEADER 偏移16 LE u32 = rendition 总数 (One 8 / Cloudn
    # 815 / 映匣 3278), 新增后同步; 与旧总数对不上就不乱改.
    if "CARHEADER" in vs:
        ch = bytearray(blocks[vs["CARHEADER"]])
        if len(ch) >= 20 and \
                struct.unpack("<I", ch[16:20])[0] == len(rend_entries):
            ch[16:20] = struct.pack("<I", len(new_entries))
            blocks[vs["CARHEADER"]] = ch

    # BOM 头 nb = 最大已用块索引 (原包 nb 即如此)
    head = list(head)
    head[2] = max(i for i, b in enumerate(blocks) if b)
    _HEAD_OVERRIDE[0] = tuple(head)
    return added, ""


_CAR_VARS = {}
_HEAD_OVERRIDE = [None]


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
    ap.add_argument("--mode", choices=["auto", "catalog", "png", "pngkeep"], default="auto",
                    help="默认 auto=catalog 不透明整图; pngkeep 透明底浅色必黑, 仅兜底")
    ap.add_argument("--scale", type=float, default=0.92, help="符号占图标比例")
    ap.add_argument("--remove-bg", choices=["auto", "always", "never"], default="auto")
    ap.add_argument("--light-bg", default="auto")
    ap.add_argument("--dark-bg", default="#1C1C1E")
    ap.add_argument("--preview", help="预览图路径 (默认与输出同名 .preview.png)")
    ap.add_argument("--inspect", action="store_true", help="只检查包, 不改")
    ap.add_argument("--no-bump", action="store_true")
    ap.add_argument("--build", help="直接指定 CFBundleVersion (避开旧包图标缓存时跳号)")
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
        # 2026-12-31 映匣 1.8.71 + One 2.2.0 两次实测:
        # 透明底符号浅色必垫黑底, 默认 catalog 不透明整图.
        mode = "catalog" if catalog_ok else "pngkeep"
    print(f"路线: {mode}" + ("" if catalog_ok or mode == "png"
          else " (catalog 无浅色 rendition, 强制 catalog 会失败)"))
    if mode in ("png", "pngkeep"):
        print("警告: 透明底符号在普通 (浅色) 模式会被系统垫成黑底 "
              "(2026-12-31 映匣 1.8.71 + One 2.2.0 两次实测), "
              "预览白底不算数; 能走 catalog 不透明整图就不要用这条.")
    if args.inspect:
        return
    if not args.image:
        sys.exit("缺图片参数")
    if mode == "catalog" and not catalog_ok:
        sys.exit("catalog 无浅色 rendition, 原地替换不了. 只能 --mode pngkeep "
                 "兜底, 但透明底符号浅色模式会被垫黑底.")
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
        new_car, replaced, added = patch_car(zin.read(car_name), variants, lzfse)
        print(f"catalog 已替换: {replaced}" +
              (f"  新增 rendition: {added} (待真机确认三版变色)" if added else ""))
        if (not found["dark"] or not found["tinted"]) and not added:
            print("注意: catalog 无 dark/tinted rendition 且未能新增, "
                  "深/着色真机不会变色 (系统不会从浅色整图生成).")
        if (found["dark"] or found["tinted"]) and len(found["light"]) > max(len(found["dark"]), len(found["tinted"])) * 2:
            print("注意: 浅色 rendition 远多于深/着色 (含备用图标同名), "
                  "已全部替换成新图标, 备用图标将与主图标相同.")

    if args.remove_alternate:
        for k in ("CFBundleIcons", "CFBundleIcons~ipad"):
            if isinstance(plist.get(k), dict):
                plist[k].pop("CFBundleAlternateIcons", None)
        print("已删掉全部备用图标, 只留主图标.")
    if args.build:
        print(f"build: {plist.get('CFBundleVersion')} -> {args.build} (指定)")
        plist["CFBundleVersion"] = args.build
    elif not args.no_bump:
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
