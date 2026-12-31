// AVBebe 映匣/TVBox JS 源 v1.3.0（2026-12-31）
// v1.3.0 修华语成人AI剧不能播：这类帖子详情页没有 flowplayer/m3u8，
// 只有一个 iframe 嵌入页 play.52cute.com/e/<code>，集数列表在嵌入页的
// data-series 里（第1-20集等），每集的直连 m3u8 在各自嵌入页的
// <source> 里。详情解析出全部集数，play() 时现拉该集嵌入页取 m3u8
// （地址带时效 token、可能绑 IP，不能在详情里提前嵌好）。
// 同时撤掉 v1.2.0 的 HTTP「流畅」线路：实测 http 播放列表直接 403，
// 默认线路反而播不了；改回单条 HTTPS 线路。
// v1.1.0 提速：域名并行竞速（不再逐个串行等超时）；详情直接把 m3u8
// 嵌进播放 id，play() 不再重复拉详情页，点播即出地址。
// 与 HGhub AVBebe 插件 v1.0.7 同一套站点逻辑，改成映匣 spider 接口：
// 分类/搜索/详情走站点页面（/archives/category/...、/?s=、/archives/<id>），
// 播放从详情页 flowplayer 的 data-item 里取直连 m3u8，parse:0 直连播放，
// 不走解析跳转；拿不到 m3u8 就返回空。
// 域名互备：avbebe.love 最快优先，其次 avbebe.com、avbebe.org，
// 记住能用的域名；播放 Referer 固定 avbebe.com（视频服务器只认主站引用）。
// host 提供 req(url,{method,headers,data}) -> {code,content,headers}

const SITE = 'https://avbebe.com';
const ORIGINS = ['https://avbebe.love', SITE, 'https://avbebe.org'];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

let workingOrigin = null;

async function rawReq(url, headers) {
  try {
    let p = req(url, { method: 'GET', headers: headers || { 'User-Agent': UA, Referer: SITE + '/' } });
    // 单条线路最多等 6 秒，挂住就放弃，不拖死整页
    if (typeof setTimeout === 'function') {
      p = Promise.race([
        Promise.resolve(p).catch(() => null),
        new Promise(resolve => setTimeout(() => resolve(null), 6000)),
      ]);
    }
    const res = await p;
    if (!res) return null;
    if (typeof res === 'string') return res;
    if (res.code && Number(res.code) >= 400) return null;
    return res.content != null ? String(res.content) : (res.data != null ? String(res.data) : null);
  } catch (e) {
    return null;
  }
}

const htmlCache = {};    // 页面 60 秒缓存（打开页面重复请求只发一次）
const htmlInflight = {}; // 并发相同请求去重

async function fetchPath(path) {
  const hit = htmlCache[path];
  if (hit && Date.now() - hit.at < 60000) return hit.html;
  if (htmlInflight[path]) return htmlInflight[path];
  const p = (async () => {
    // 已知能用的域名先单独试（快）；不行再三个域名并行竞速，
    // 谁先返回用谁，不再逐个串行等超时（手机上某个域名被墙时
    // 旧版每页都要先等满 8 秒才切下一个，看起来就是很慢）。
    if (workingOrigin) {
      const html = await rawReq(workingOrigin + path, { 'User-Agent': UA, Referer: workingOrigin + '/' });
      if (html && html.length > 500) {
        htmlCache[path] = { at: Date.now(), html };
        return html;
      }
      workingOrigin = null;
    }
    const attempts = ORIGINS.map(origin =>
      rawReq(origin + path, { 'User-Agent': UA, Referer: origin + '/' })
        .then(html => (html && html.length > 500 ? { origin, html } : null))
        .catch(() => null)
    );
    const winner = await new Promise(resolve => {
      let left = attempts.length;
      for (const a of attempts) {
        a.then(r => {
          if (r) resolve(r);
          else if (--left === 0) resolve(null);
        });
      }
    });
    if (winner) {
      workingOrigin = winner.origin;
      htmlCache[path] = { at: Date.now(), html: winner.html };
      return winner.html;
    }
    return '';
  })().then(html => { delete htmlInflight[path]; return html; });
  htmlInflight[path] = p;
  return p;
}

function decodeEntities(s) {
  return String(s == null ? '' : s)
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (m, n) => { try { return String.fromCodePoint(Number(n)); } catch (e) { return m; } })
    .replace(/&amp;/g, '&');
}

function strip(s) {
  return decodeEntities(String(s == null ? '' : s).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function absUrl(href) {
  if (!href) return '';
  let u = decodeEntities(href).trim();
  if (/^https?:\/\//i.test(u)) { /* 已是完整地址 */ }
  else if (u.startsWith('//')) u = 'https:' + u;
  else u = (workingOrigin || SITE) + (u.startsWith('/') ? u : '/' + u);
  // 封面文件名常有中文/日文，未编码时图片加载器会失败
  try { return encodeURI(decodeURI(u)); } catch (e) { return encodeURI(u); }
}

function attr(tag, name) {
  const m = new RegExp(name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i').exec(tag || '');
  return m ? decodeEntities(m[1] != null ? m[1] : m[2]) : '';
}

function pickImg(inner) {
  const imgs = String(inner).match(/<img\b[^>]*>/gi) || [];
  for (const tag of imgs) {
    for (const name of ['data-src', 'data-lazy-src', 'data-original', 'src']) {
      const c = attr(tag, name);
      if (!c || c.indexOf('data:image') === 0) continue;
      if (/placeholder|lazyload|loading|blank|1x1|pixel|spinner/i.test(c)) continue;
      return c;
    }
  }
  // 首页轮播卡封面不在 <img> 里，在 div 的 data-bg / background-image 里
  const bg = /data-bg\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(String(inner))
    || /background-image\s*:\s*url\(["']?([^"')]+)["']?\)/i.exec(String(inner));
  if (bg) {
    const c = decodeEntities(bg[1] != null ? bg[1] : bg[2]);
    if (c && c.indexOf('data:image') !== 0) return c;
  }
  return '';
}

function imgAlt(inner) {
  const imgs = String(inner).match(/<img\b[^>]*>/gi) || [];
  for (const tag of imgs) {
    const alt = strip(attr(tag, 'alt'));
    if (alt) return alt;
  }
  return '';
}

// 列表卡片：同一文章常有图片链接和标题链接两个 <a>，按 id 合并封面与标题
function parseCards(html) {
  const byId = {};
  const order = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html || ''))) {
    const href = attr(m[1], 'href');
    const idm = /\/archives\/(\d+)\/?(?:[?#].*)?$/.exec(href || '');
    if (!idm) continue;
    const id = idm[1];
    if (!byId[id]) { byId[id] = { vod_id: id, vod_name: '', vod_pic: '', vod_remarks: '', vod_year: '', vod_content: '' }; order.push(id); }
    const item = byId[id];
    if (!item.vod_pic) {
      const cover = pickImg(m[2]);
      if (cover) item.vod_pic = absUrl(cover);
    }
    if (!item.vod_name) {
      item.vod_name = strip(m[2]) || imgAlt(m[2]) || strip(attr(m[1], 'title'));
    }
  }
  return order.map(id => byId[id]).filter(v => v.vod_name);
}

function listResult(list, page) {
  return JSON.stringify({
    page,
    pagecount: list.length ? page + 1 : page,
    limit: list.length || 24,
    total: list.length,
    list,
  });
}

// 分类同 HGhub 插件（WordPress 分类，中文 slug 用 URL 编码形式）
const CLASSES = [
  { type_id: '/archives/category/new', type_name: '新番' },
  { type_id: '/archives/category/h%e5%8b%95%e7%95%ab%e5%bd%b1%e7%89%87', type_name: '動畫卡通' },
  { type_id: '/archives/category/3d%e5%8b%95%e7%95%ab', type_name: '3D動畫' },
  { type_id: '/archives/category/%e6%b3%a1%e9%ba%b5%e7%95%aa', type_name: '泡麵番' },
  { type_id: '/archives/category/%e9%ab%98%e6%b8%85%e4%b8%ad%e5%ad%97', type_name: '高清中字' },
  { type_id: '/archives/category/%e9%a6%ac%e8%b3%bd%e5%85%8b%e7%a0%b4%e8%a7%a3', type_name: '馬賽克破解' },
  { type_id: '/archives/category/%e9%ab%98%e6%b8%85%e7%b4%a0%e4%ba%ba', type_name: '高清素人' },
  { type_id: '/archives/category/%e9%ab%98%e6%b8%85%e7%b4%a0%e4%ba%ba/%e7%b5%95%e7%be%8e%e9%80%b8%e5%93%81', type_name: '絕美逸品' },
  { type_id: '/archives/category/%e8%8f%af%e8%aa%9e%e6%88%90%e4%ba%baai%e5%8a%87', type_name: '華語成人AI劇' },
  { type_id: '/archives/category/%e8%8f%af%e8%aa%9eav', type_name: '華語AV' },
  { type_id: '/archives/category/%e6%88%90%e4%ba%bah%e6%bc%ab%e7%95%be', type_name: '成人H漫畫' },
];

async function init(cfg) {}

async function home(filter) {
  return JSON.stringify({ class: CLASSES, filters: {} });
}

async function homeVod() {
  const html = await fetchPath('/');
  return JSON.stringify({ list: parseCards(html).slice(0, 40) });
}

async function category(tid, pg, filter, extend) {
  const page = parseInt(pg || '1', 10) || 1;
  let path = String(tid || CLASSES[0].type_id);
  if (!path.startsWith('/')) path = '/' + path;
  if (page > 1) path = path.replace(/\/$/, '') + '/page/' + page;
  const html = await fetchPath(path);
  return listResult(parseCards(html), page);
}

async function search(wd, quick, pg) {
  const page = parseInt(pg || '1', 10) || 1;
  const q = encodeURIComponent(String(wd || '').trim());
  if (!q) return listResult([], page);
  const path = page > 1 ? '/page/' + page + '?s=' + q : '/?s=' + q;
  const html = await fetchPath(path);
  return listResult(parseCards(html), page);
}

function metaContent(html, key) {
  const metas = String(html || '').match(/<meta\b[^>]*>/gi) || [];
  for (const tag of metas) {
    if (attr(tag, 'property') === key || attr(tag, 'name') === key) return attr(tag, 'content');
  }
  return '';
}

// 详情页每个 flowplayer 的 data-item 里有一条 sources[].src（m3u8）
function playerSrcs(html) {
  const srcs = [];
  const re = /data-item\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let m;
  while ((m = re.exec(html || ''))) {
    const text = decodeEntities(m[1] != null ? m[1] : m[2]);
    let src = '';
    try {
      const obj = JSON.parse(text);
      if (obj && Array.isArray(obj.sources) && obj.sources[0] && obj.sources[0].src) src = String(obj.sources[0].src);
    } catch (e) { /* 不是纯 JSON，用正则找 */ }
    if (!src) {
      const mm = text.match(/"src"\s*:\s*"(https?:[^"]+?\.m3u8[^"]*)"/) || text.match(/(https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*)/);
      if (mm) src = mm[1];
    }
    if (src) srcs.push(src.replace(/\\\//g, '/'));
  }
  if (!srcs.length) {
    const mm = String(html || '').match(/(https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*)/);
    if (mm) srcs.push(decodeEntities(mm[1]).replace(/\\\//g, '/'));
  }
  return srcs;
}

// 华语成人AI剧等帖子：详情页只有 iframe 嵌入页，没有 m3u8
function embedCodes(html) {
  const codes = [];
  const re = /play\.52cute\.com\/e\/([A-Za-z0-9]+)/g;
  let m;
  while ((m = re.exec(html || ''))) {
    if (!codes.includes(m[1])) codes.push(m[1]);
  }
  return codes;
}

async function fetchEmbed(code) {
  return rawReq('https://play.52cute.com/e/' + code, { 'User-Agent': UA, Referer: SITE + '/' });
}

// 嵌入页 data-series 里有整部剧的集数列表 [{id,number,title}]
function seriesEpisodes(embedHtml) {
  const m = /data-series\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(embedHtml || '');
  if (!m) return [];
  try {
    const obj = JSON.parse(decodeEntities(m[1] != null ? m[1] : m[2]));
    if (obj && Array.isArray(obj.episodes)) {
      return obj.episodes
        .filter(e => e && e.id)
        .map(e => ({ id: String(e.id), number: Number(e.number) || 0 }));
    }
  } catch (e) { /* 解析不了就当单集 */ }
  return [];
}

function embedSrc(embedHtml) {
  const m = /<source\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i.exec(embedHtml || '')
    || String(embedHtml || '').match(/(https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*)/);
  if (!m) return '';
  return decodeEntities(m[1] != null ? m[1] : m[2]).replace(/\\\//g, '/');
}

function postId(id) {
  const s = String(Array.isArray(id) ? id[0] : id);
  const m = /\/archives\/(\d+)/.exec(s);
  return m ? m[1] : s.replace(/[^0-9]/g, '');
}

async function detail(id) {
  const pid = postId(id);
  if (!pid) return JSON.stringify({ list: [] });
  const html = await fetchPath('/archives/' + pid);
  if (!html) return JSON.stringify({ list: [] });
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const title = (h1 ? strip(h1[1]) : '') || strip(metaContent(html, 'og:title')) || pid;
  const cover = metaContent(html, 'og:image');
  const srcs = playerSrcs(html);
  let eps;
  if (srcs.length) {
    // 直连 m3u8 直接嵌进播放 id，play() 不用再拉一遍详情页
    // （旧版点播还要重拉 150KB+ 页面，域名慢时要等好几秒才出画面）
    eps = srcs.map((u, i) =>
      (srcs.length > 1 ? '第' + (i + 1) + '集' : '播放') + '$u:' + encodeURIComponent(u));
  } else {
    // 没有 m3u8：华语成人AI剧这类帖子走 iframe 嵌入页，
    // 拉嵌入页拿 data-series 集数列表，播放 id 只存每集的 video id，
    // play() 时现拉该集嵌入页取带时效 token 的 m3u8
    const seen = {};
    eps = [];
    for (const code of embedCodes(html)) {
      const embedHtml = await fetchEmbed(code);
      const list = seriesEpisodes(embedHtml);
      const items = list.length ? list : [{ id: code, number: 0 }];
      for (const ep of items) {
        if (seen[ep.id]) continue;
        seen[ep.id] = 1;
        eps.push({ name: ep.number ? '第' + ep.number + '集' : '', id: ep.id });
      }
    }
    eps = eps.map((ep, i) =>
      (ep.name || (eps.length > 1 ? '第' + (i + 1) + '集' : '播放')) + '$e:' + ep.id);
    if (!eps.length) eps = ['播放$' + pid + '|0'];
  }
  return JSON.stringify({
    list: [{
      vod_id: pid,
      vod_name: title,
      vod_pic: cover ? absUrl(cover) : '',
      vod_remarks: '',
      vod_year: '',
      vod_content: strip(metaContent(html, 'og:description')),
      vod_play_from: 'AVBebe',
      vod_play_url: eps.join('#'),
    }],
  });
}

async function play(flag, id, vipFlags) {
  const raw = String(id);
  let url = '';
  let referer = SITE + '/';
  if (raw.startsWith('u:')) {
    // 详情已嵌好的直连地址，立即返回，不拉页面
    try { url = decodeURIComponent(raw.slice(2)); } catch (e) { url = ''; }
  } else if (raw.startsWith('e:')) {
    // AI剧嵌入页：现拉该集嵌入页取 m3u8（带时效 token，可能绑 IP，
    // 必须在播放当下由手机自己取，不能提前嵌在详情里）
    const code = raw.slice(2).replace(/[^A-Za-z0-9]/g, '');
    if (!code) return JSON.stringify({ parse: 0, url: '' });
    url = embedSrc(await fetchEmbed(code));
    referer = 'https://play.52cute.com/e/' + code;
  } else {
    const parts = raw.split('|');
    const pid = postId(parts[0]);
    const idx = parseInt(parts[1] || '0', 10) || 0;
    if (!pid) return JSON.stringify({ parse: 0, url: '' });
    const html = await fetchPath('/archives/' + pid);
    const srcs = playerSrcs(html);
    url = srcs[Math.min(idx, srcs.length - 1)] || '';
    if (!url) {
      // 旧缓存详情走的这条：AI剧帖子没有 m3u8，转嵌入页取
      const codes = embedCodes(html);
      if (codes.length) {
        url = embedSrc(await fetchEmbed(codes[0]));
        referer = 'https://play.52cute.com/e/' + codes[0];
      }
    }
  }
  // 只给直连 m3u8，parse:0；拿不到就不给，不走解析跳转
  if (!/\.m3u8($|\?)/i.test(url)) return JSON.stringify({ parse: 0, url: '' });
  const header = { 'Referer': referer, 'User-Agent': UA };
  if (referer.startsWith('https://play.52cute.com/')) header['Origin'] = 'https://play.52cute.com';
  return JSON.stringify({ parse: 0, url, header });
}

export default { init, home, homeVod, category, detail, play, search };
