// 黄果短剧 HGhub 插件 v1.0.0（2026-12-22 实测：列表/分类/搜索/详情/加密播放接口）
// 播放走源站 dx150-edge-v1 加密通道：ECDH P-256 + HKDF-SHA256 + AES-GCM，
// P-256 用纯 JS BigInt 实现，HMAC/AES-GCM 用宿主 hg.crypto。
export const meta = {
  id: 'huangguo',
  name: '黄果短剧',
  version: '1.0.0',
  protocol: 1,
  description: '黄果短剧：AI短剧、AI漫剧，分类浏览、搜索与播放。',
  author: 'community',
  kind: 'source',
  mature: true,
  linkDomains: ['huangguoai.io', 'huangguoai.com'],
  defaultHeaders: {
    Referer: 'https://huangguoai.io/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  },
  timeouts: { read: 30, playback: 60 },
};

const ORIGINS = ['https://huangguoai.io', 'https://huangguoai.com'];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
// 封面是 AES-128-CBC 加密的二进制图片，宿主原生变换解密（key/iv 为 Base64）
const COVER_TRANSFORM = {
  type: 'aes-cbc',
  key: 'ZjVkOTY1ZGY3NTMzNjI3MA==',
  iv: 'OTdiNjAzOTRhYmMyZmJlMQ==',
  padding: 'pkcs7',
};
const CATEGORIES = [
  { id: 'all', label: '全部短剧' },
  { id: 'ai-duanju', label: 'AI短剧' },
  { id: 'ai-manju', label: 'AI漫剧' },
];

// ---------- 字节/编码小工具（纯 JS，不依赖宿主 codec） ----------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64encode(bytes, urlSafe) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    s += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)];
    s += i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : '=';
    s += i + 2 < bytes.length ? B64[c & 63] : '=';
  }
  return urlSafe ? s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : s;
}
function b64decode(text) {
  const s = String(text || '').replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  const out = [];
  let acc = 0, bits = 0;
  for (const ch of s) {
    const v = B64.indexOf(ch);
    if (v < 0) continue;
    acc = (acc << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 0xff); }
  }
  return new Uint8Array(out);
}
function utf8Encode(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.codePointAt(i);
    if (c > 0xffff) i++;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return new Uint8Array(out);
}
function utf8Decode(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i];
    if (b < 0x80) { s += String.fromCharCode(b); i += 1; }
    else if ((b & 0xe0) === 0xc0) { s += String.fromCharCode(((b & 31) << 6) | (bytes[i + 1] & 63)); i += 2; }
    else if ((b & 0xf0) === 0xe0) { s += String.fromCharCode(((b & 15) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63)); i += 3; }
    else {
      const cp = ((b & 7) << 18) | ((bytes[i + 1] & 63) << 12) | ((bytes[i + 2] & 63) << 6) | (bytes[i + 3] & 63);
      s += String.fromCodePoint(cp); i += 4;
    }
  }
  return s;
}
function concatBytes(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0); out.set(b, a.length);
  return out;
}

// ---------- P-256 ECDH（纯 JS BigInt） ----------
const P256 = {
  p: BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
  a: BigInt('0xffffffff00000001000000000000000000000000fffffffffffffffffffffffc'),
  gx: BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
  gy: BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5'),
  n: BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
};
function mod(x, p) { const r = x % p; return r >= 0n ? r : r + p; }
function modInv(x, p) {
  let [a, b] = [mod(x, p), p], [u, v] = [1n, 0n];
  while (b !== 0n) { const q = a / b; [a, b] = [b, a - q * b]; [u, v] = [v, u - q * v]; }
  return mod(u, p);
}
function pointAdd(p1, p2) {
  const { p, a } = P256;
  if (!p1) return p2;
  if (!p2) return p1;
  let m;
  if (p1.x === p2.x) {
    if (mod(p1.y + p2.y, p) === 0n) return null;
    m = mod((3n * p1.x * p1.x + a) * modInv(2n * p1.y, p), p);
  } else {
    m = mod((p2.y - p1.y) * modInv(p2.x - p1.x, p), p);
  }
  const x = mod(m * m - p1.x - p2.x, p);
  return { x, y: mod(m * (p1.x - x) - p1.y, p) };
}
function pointMul(k, point) {
  let result = null, addend = point;
  while (k > 0n) {
    if (k & 1n) result = pointAdd(result, addend);
    addend = pointAdd(addend, addend);
    k >>= 1n;
  }
  return result;
}
function bytesToBigInt(bytes) {
  let x = 0n;
  for (const b of bytes) x = (x << 8n) | BigInt(b);
  return x;
}
function bigIntTo32(x) {
  const out = new Uint8Array(32);
  for (let i = 31; i >= 0; i--) { out[i] = Number(x & 0xffn); x >>= 8n; }
  return out;
}

export default function (hg) {
  function fail(code, message) { throw new hg.PluginError(code, message); }

  function origins() {
    const list = [];
    const cur = hg.endpoint && hg.endpoint.current;
    if (cur && typeof cur.url === 'string' && cur.url) list.push(cur.url.replace(/\/$/, ''));
    for (const o of ORIGINS) if (!list.includes(o)) list.push(o);
    return list;
  }

  async function request(path, ctx, body) {
    let lastErr = null;
    for (const base of origins()) {
      try {
        const res = await hg.http.fetch({
          url: base + path,
          method: body === undefined ? 'GET' : 'POST',
          body: body === undefined ? undefined : { json: body },
          headers: { 'User-Agent': UA, Referer: base + '/', Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
          responseType: 'json',
          timeoutMs: 20000,
          signal: ctx && ctx.signal,
        });
        if (res.ok) return { base, data: res.data };
        if (res.status === 404) fail('NOT_FOUND', '站点未找到该内容');
        if (res.status === 410) fail('NOT_FOUND', '内容已下线');
        if (res.status === 429) fail('RATE_LIMITED', '请求太频繁，稍等一下再试');
        lastErr = new hg.PluginError('UPSTREAM_ERROR', '站点请求失败（' + res.status + '）');
      } catch (e) {
        if (e && e.code && e.code !== 'UPSTREAM_ERROR') throw e;
        lastErr = e;
      }
    }
    throw lastErr || new hg.PluginError('UPSTREAM_ERROR', '网络连接失败');
  }

  async function api(path, ctx) {
    const { data } = await request(path, ctx);
    if (!data || data.data === undefined) fail('UPSTREAM_CHANGED', '站点接口结构已变化');
    return data.data;
  }

  function coverRef(url) {
    if (!url) return undefined;
    return { url, headers: { 'User-Agent': UA, Referer: origins()[0] + '/' }, transform: COVER_TRANSFORM };
  }

  function toItem(row) {
    const total = row.total_episodes || row.episode_count;
    return {
      id: String(row.id),
      title: row.title,
      type: 'short',
      cover: coverRef(row.cover),
      description: row.description,
      tags: Array.isArray(row.tags) ? row.tags : undefined,
      score: typeof row.score === 'number' ? row.score : undefined,
      status: row.is_finished ? 'finished' : 'ongoing',
      episodeCount: row.episode_count || undefined,
      totalEpisodes: total || undefined,
      badge: row.is_finished ? '完结' : (total ? total + '集' : undefined),
      author: row.author && row.author.name
        ? { id: String(row.author.id || ''), name: row.author.name } : undefined,
    };
  }

  function pageOf(cursor) {
    const n = parseInt(cursor || '1', 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }
  function sizeOf(limit) { return Math.max(1, Math.min(48, limit || 24)); }

  async function listPage(path, cursor, limit, ctx) {
    const page = pageOf(cursor);
    const sep = path.includes('?') ? '&' : '?';
    const data = await api(path + sep + 'page=' + page + '&size=' + sizeOf(limit), ctx);
    if (!Array.isArray(data.items)) fail('UPSTREAM_CHANGED', '站点列表结构已变化');
    const pg = data.pagination || {};
    return {
      items: data.items.filter(r => r && r.id && r.title).map(toItem),
      next: pg.pages && page < pg.pages ? String(page + 1) : null,
      total: pg.total || undefined,
    };
  }

  // ---------- dx150-edge-v1 加密播放 ----------
  function randomPrivate() {
    let bytes;
    if (hg.crypto && hg.crypto.randomBytes) bytes = hg.crypto.randomBytes(32);
    else { bytes = new Uint8Array(32); for (let i = 0; i < 32; i++) bytes[i] = Math.floor(Math.random() * 256); }
    return (bytesToBigInt(bytes) % (P256.n - 1n)) + 1n;
  }

  function hkdf32(ikm, salt, info) {
    if (!hg.crypto || !hg.crypto.hmac) fail('UPSTREAM_CHANGED', '宿主缺少 crypto 能力，无法解析播放');
    const prk = hg.crypto.hmac('sha256', salt, ikm);
    return hg.crypto.hmac('sha256', prk, concatBytes(utf8Encode(info), new Uint8Array([1])));
  }

  async function dxPlayback(id, ep, ctx) {
    if (!hg.crypto || !hg.crypto.aesEncrypt || !hg.crypto.aesDecrypt) {
      fail('UPSTREAM_CHANGED', '宿主缺少 crypto 能力，无法解析播放');
    }
    const priv = randomPrivate();
    const pubPoint = pointMul(priv, { x: P256.gx, y: P256.gy });
    const pubRaw = concatBytes(new Uint8Array([4]),
      concatBytes(bigIntTo32(pubPoint.x), bigIntTo32(pubPoint.y)));

    const { base, data: hello } = await request('/api/playback/request', ctx,
      { v: 1, type: 'hello', client_pub: b64encode(pubRaw, true) });
    if (!hello || hello.v !== 1 || hello.type !== 'hello' || !hello.server_pub) {
      fail('UPSTREAM_CHANGED', '站点播放握手结构已变化');
    }
    const serverRaw = b64decode(hello.server_pub);
    if (serverRaw.length !== 65 || serverRaw[0] !== 4) fail('UPSTREAM_CHANGED', '站点播放公钥结构已变化');
    const serverPoint = {
      x: bytesToBigInt(serverRaw.slice(1, 33)),
      y: bytesToBigInt(serverRaw.slice(33, 65)),
    };
    const sharedPoint = pointMul(priv, serverPoint);
    if (!sharedPoint) fail('UPSTREAM_CHANGED', '站点播放密钥协商失败');
    const shared = bigIntTo32(sharedPoint.x);
    const salt = b64decode(hello.salt || '');
    const info = ['dx150-edge-v1', 'playback', hello.site, hello.kid, hello.sid].join('\n');
    const reqKey = hkdf32(shared, salt, info + '\nreq');
    const resKey = hkdf32(shared, salt, info + '\nres');

    const seq = 1;
    const ts = Math.floor(Date.now() / 1000) + ((hello.server_time || 0) - Math.floor(Date.now() / 1000));
    const nonce = new Uint8Array(12);
    nonce[11] = seq & 0xff; nonce[10] = (seq >> 8) & 0xff;
    nonce[9] = (seq >> 16) & 0xff; nonce[8] = (seq >> 24) & 0xff;
    const packet = {
      method: 'POST',
      path: '/api/videos/' + id + '/episodes/' + ep + '/playback',
      body: b64encode(utf8Encode('{}')),
      content_type: 'application/json',
      visitor_id: '',
    };
    const aadReq = utf8Encode([info, 'req', seq, ts].join('\n'));
    const cipher = hg.crypto.aesEncrypt(
      { mode: 'gcm', key: reqKey, iv: nonce, aad: aadReq },
      utf8Encode(JSON.stringify({ request: packet })));

    const res = await hg.http.fetch({
      url: base + '/api/playback/request',
      method: 'POST',
      body: { json: { v: 1, type: 'call', kid: hello.kid, sid: hello.sid, seq, ts, ciphertext: b64encode(cipher, true) } },
      headers: { 'User-Agent': UA, Referer: base + '/', Accept: 'application/json', 'Content-Type': 'application/json' },
      responseType: 'json',
      timeoutMs: 20000,
      signal: ctx && ctx.signal,
    });
    if (!res.ok || !res.data || !res.data.ciphertext) {
      fail('UPSTREAM_ERROR', '站点播放请求失败（' + res.status + '）');
    }
    const aadRes = utf8Encode([info, 'res', seq, ts].join('\n'));
    const plain = hg.crypto.aesDecrypt(
      { mode: 'gcm', key: resKey, iv: nonce, aad: aadRes },
      b64decode(res.data.ciphertext));
    const inner = JSON.parse(utf8Decode(plain));
    if (inner.status !== 200) {
      if (inner.status === 404 || inner.status === 410) fail('NOT_FOUND', '该集已下线或不存在');
      fail('UPSTREAM_ERROR', '站点播放解析失败（' + inner.status + '）');
    }
    const body = JSON.parse(utf8Decode(b64decode(inner.body || '')));
    const streams = (body.data && body.data.streams) || {};
    return { streams, cdn: (body.data && body.data.cdn) || {} };
  }

  return {
    endpoints: {
      list() {
        return [
          { id: 'io', label: '主站 huangguoai.io', url: 'https://huangguoai.io' },
          { id: 'com', label: '备用 huangguoai.com', url: 'https://huangguoai.com' },
        ];
      },
    },
    home: {
      async getSections({ cursor }, ctx) {
        const page = await listPage('/api/videos?sort=hot', cursor, 24, ctx);
        return {
          items: [{ id: 'hot', title: '热门短剧', layout: 'grid', items: page.items, more: !!page.next }],
          next: page.next,
        };
      },
      listSection({ cursor, limit }, ctx) {
        return listPage('/api/videos?sort=hot', cursor, limit, ctx);
      },
    },
    catalog: {
      async getCategories() { return CATEGORIES; },
      list({ categoryId, cursor, limit }, ctx) {
        if (!categoryId || categoryId === 'all') return listPage('/api/videos', cursor, limit, ctx);
        return listPage('/api/videos/category/' + encodeURIComponent(categoryId), cursor, limit, ctx);
      },
    },
    search: {
      search({ query, cursor, limit }, ctx) {
        const q = String(query || '').trim();
        if (!q) return { items: [], next: null };
        return listPage('/api/search?q=' + encodeURIComponent(q), cursor, limit, ctx);
      },
    },
    media: {
      async getDetail({ id }, ctx) {
        if (!id) fail('INVALID_ARGUMENT', '缺少作品 ID');
        const data = await api('/api/videos/' + encodeURIComponent(id), ctx);
        if (!data.id || !data.title) fail('UPSTREAM_CHANGED', '站点详情结构已变化');
        const eps = Array.isArray(data.episodes) ? data.episodes : [];
        const episodes = eps
          .filter(e => e && e.ep_num)
          .map((e, i) => ({
            id: String(e.ep_num),
            index: i + 1,
            episodeNumber: e.ep_num,
            label: e.title || ('第' + e.ep_num + '集'),
            durationSec: e.duration || undefined,
          }));
        if (!episodes.length) {
          const total = data.total_episodes || data.episode_count || 1;
          for (let i = 1; i <= total; i++) {
            episodes.push({ id: String(i), index: i, episodeNumber: i, label: '第' + i + '集' });
          }
        }
        return {
          ...toItem(data),
          playlists: [{ id: 'main', label: '默认', episodes }],
        };
      },
      async resolvePlayback({ mediaId, episodeId }, ctx) {
        const id = String(mediaId || '').replace(/\D/g, '');
        const ep = String(episodeId || '1').replace(/\D/g, '') || '1';
        if (!id) fail('INVALID_ARGUMENT', '缺少作品 ID');
        const { streams, cdn } = await dxPlayback(id, ep, ctx);
        const headers = { 'User-Agent': UA, Referer: origins()[0] + '/' };
        if (cdn && cdn.authKey) headers[cdn.authKey] = cdn.authValue || '';
        const out = [];
        if (streams.main) out.push({ url: streams.main, kind: 'media', format: 'hls', label: '默认', headers });
        if (streams.hevc) out.push({ url: streams.hevc, kind: 'media', format: 'hls', codec: 'hevc', label: 'HEVC', headers });
        if (!out.length && streams.preview) {
          out.push({ url: streams.preview, kind: 'media', format: 'hls', label: '预览', headers });
        }
        if (!out.length) fail('UPSTREAM_CHANGED', '站点未返回可用播放地址');
        return { streams: out };
      },
    },
  };
}
