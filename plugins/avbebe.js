export const meta = {
  id: 'avbebe',
  name: 'AVBebe',
  version: '1.0.8',
  protocol: 1,
  description: 'AVBebe：分类、搜索、详情与 HLS 播放。',
  author: 'community',
  kind: 'source',
  mature: true,
  linkDomains: ['avbebe.com', 'avbebe.love', 'avbebe.org'],
  defaultHeaders: {
    Referer: 'https://avbebe.com/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  },
  timeouts: { read: 20, playback: 30 },
};

const SITE = 'https://avbebe.com';
const ORIGINS = [SITE, 'https://avbebe.love', 'https://avbebe.org'];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// 分类写死在插件里（以 WordPress 分类接口为准，2026-12-10 核对过）：
// 一进去分类马上就出来，不用等联网去拉；站里以后加了新分类再更新插件。
// 中文 slug 必须用 URL 编码形式
const CATEGORIES = [
  { id: '/archives/category/new', label: '新番' },
  { id: '/archives/category/h%e5%8b%95%e7%95%ab%e5%bd%b1%e7%89%87', label: '動畫卡通' },
  { id: '/archives/category/3d%e5%8b%95%e7%95%ab', label: '3D動畫' },
  { id: '/archives/category/%e6%b3%a1%e9%ba%b5%e7%95%aa', label: '泡麵番' },
  { id: '/archives/category/%e9%ab%98%e6%b8%85%e4%b8%ad%e5%ad%97', label: '高清中字' },
  { id: '/archives/category/%e9%a6%ac%e8%b3%bd%e5%85%8b%e7%a0%b4%e8%a7%a3', label: '馬賽克破解' },
  { id: '/archives/category/%e9%ab%98%e6%b8%85%e7%b4%a0%e4%ba%ba', label: '高清素人' },
  { id: '/archives/category/%e9%ab%98%e6%b8%85%e7%b4%a0%e4%ba%ba/%e7%b5%95%e7%be%8e%e9%80%b8%e5%93%81', label: '絕美逸品' },
  { id: '/archives/category/%e8%8f%af%e8%aa%9e%e6%88%90%e4%ba%baai%e5%8a%87', label: '華語成人AI劇' },
  { id: '/archives/category/%e8%8f%af%e8%aa%9eav', label: '華語AV' },
  { id: '/archives/category/%e6%88%90%e4%ba%bah%e6%bc%ab%e7%95%ab', label: '成人H漫畫' },
];

export default function (hg) {
  function origins() {
    const list = [];
    const cur = hg.endpoint && hg.endpoint.current;
    if (cur && typeof cur.url === 'string' && cur.url) list.push(cur.url.replace(/\/$/, ''));
    for (let i = 0; i < ORIGINS.length; i++) {
      if (list.indexOf(ORIGINS[i]) < 0) list.push(ORIGINS[i]);
    }
    return list;
  }

  function origin() {
    return origins()[0];
  }

  function headers() {
    return { 'User-Agent': UA, Referer: origin() + '/' };
  }

  // 播放用的来源引用固定用主站（视频服务器只认 avbebe.com 的引用）
  function playbackHeaders() {
    return { 'User-Agent': UA, Referer: SITE + '/' };
  }

  function fail(code, message, extra) {
    throw new hg.PluginError(code, message, extra);
  }

  // 按域名逐个试：主站不通就换分流站；连上但返回 HTTP 错误就不再换
  async function fetchHtml(url, ctx) {
    const m = String(url).match(/^https?:\/\/[^/]+(\/.*)$/);
    const path = m ? m[1] : '/';
    let lastStatus = 0;
    const list = origins();
    for (let i = 0; i < list.length; i++) {
      try {
        const res = await hg.http.fetch({
          url: list[i] + path,
          headers: headers(),
          responseType: 'text',
          timeoutMs: 15000,
          retry: 1,
          maxBytes: 8 * 1024 * 1024,
          signal: ctx && ctx.signal,
        });
        if (res.ok) return res.data;
        lastStatus = res.status;
        break;
      } catch (e) {
        // 网络不通，换下一个域名试试
      }
    }
    fail('UPSTREAM_ERROR', lastStatus ? '页面暂时不可用（HTTP ' + lastStatus + '）' : '网络连接失败');
  }

  function absUrl(href) {
    if (!href) return '';
    let u;
    if (/^https?:\/\//i.test(href)) u = href;
    else if (href.startsWith('//')) u = 'https:' + href;
    else { const o = origin(); u = href.startsWith('/') ? o + href : o + '/' + href; }
    // 封面文件名常有中文/日文/emoji，未编码时 App 图片加载器会失败显示问号
    try { return encodeURI(decodeURI(u)); } catch (e) { return encodeURI(u); }
  }

  function pageOf(cursor) {
    const n = parseInt(cursor || '1', 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }

  // 详情页地址形如 /archives/<纯数字>
  function isPostUrl(href) {
    return /\/archives\/\d+\/?([?#].*)?$/.test(href || '');
  }

  function cleanText(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  // 站里图片常是懒加载：真地址在 data-src 里，src 常是占位图；占位图和 data: 图不要
  function pickImgSrc(im) {
    const cands = [im.attr('data-src'), im.attr('data-lazy-src'), im.attr('data-original'), im.attr('src')];
    for (let k = 0; k < cands.length; k++) {
      const c = cands[k];
      if (!c) continue;
      if (c.indexOf('data:image') === 0) continue;
      if (/placeholder|lazyload|loading|blank|1x1|pixel|spinner/i.test(c)) continue;
      return c;
    }
    return '';
  }

  // 有些封面地址里的 emoji 在入库时被写成了“?”，而“?”在 URL 里是查询分隔符，
  // 图片就加载不出来。文章 slug 里还留着原来的 emoji，按顺序把它换回去。
  function astralChars(s) {
    const out = [];
    const chars = Array.from(String(s || ''));
    for (let i = 0; i < chars.length; i++) {
      if (chars[i].codePointAt(0) > 0xFFFF) out.push(chars[i]);
    }
    return out;
  }

  // 只取当前站点的接口，超时短、不重试：修封面不能拖慢列表加载
  async function fetchJsonOnce(url, ctx) {
    try {
      const res = await hg.http.fetch({
        url,
        headers: headers(),
        responseType: 'text',
        timeoutMs: 8000,
        retry: 0,
        maxBytes: 2 * 1024 * 1024,
        signal: ctx && ctx.signal,
      });
      if (!res.ok) return null;
      return JSON.parse(res.data);
    } catch (e) {
      return null;
    }
  }

  // 一次取回多个文章的 slug（里面留着原来的 emoji），供修封面用
  async function fetchPostEmojis(ids, ctx) {
    const map = {};
    if (!ids.length) return map;
    const arr = await fetchJsonOnce(origin() + '/wp-json/wp/v2/posts?include=' + ids.join(',') + '&per_page=100', ctx);
    if (!Array.isArray(arr)) return map;
    for (let i = 0; i < arr.length; i++) {
      const p = arr[i];
      if (p && p.id && p.slug) {
        try {
          map[String(p.id)] = astralChars(decodeURIComponent(p.slug));
        } catch (e) { /* slug 解码失败就跳过 */ }
      }
    }
    return map;
  }

  function fixCoverWithEmojis(cover, emojis) {
    if (!cover || cover.indexOf('?') < 0 || !emojis || !emojis.length) return cover;
    // 只修文件名里的“?”（扩展名之前的部分），别动真正的查询参数
    const dot = cover.lastIndexOf('.');
    const head = dot > 0 ? cover.slice(0, dot) : cover;
    const tail = dot > 0 ? cover.slice(dot) : '';
    let n = 0;
    return head.replace(/\?/g, () => (n < emojis.length ? emojis[n++] : '?')) + tail;
  }

  async function parseCards(html, ctx) {
    const doc = hg.html.parse(html);
    const items = [];
    const seen = {};
    const links = doc.select('a');
    for (let i = 0; i < links.length; i++) {
      const el = links[i];
      const href = el.attr('href') || '';
      if (!isPostUrl(href)) continue;
      const id = absUrl(href.split('?')[0].split('#')[0]);
      if (seen[id]) continue;
      seen[id] = true;
      let title = cleanText(el.text());
      const imgs = el.select('img');
      let cover = '';
      for (let j = 0; j < imgs.length && !cover; j++) {
        cover = pickImgSrc(imgs[j]);
        if (!title) title = cleanText(imgs[j].attr('alt'));
      }
      if (!title) continue;
      const item = { id, title, type: 'anime' };
      if (cover) item.cover = absUrl(cover);
      items.push(item);
    }
    // 封面地址里带“?”的，用文章 slug 里的 emoji 修回来：一次接口取回所有 slug
    const bad = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].cover && items[i].cover.indexOf('?') >= 0) {
        const m = items[i].id.match(/\/archives\/(\d+)/);
        if (m) bad.push({ item: items[i], id: m[1] });
      }
    }
    if (bad.length) {
      const ids = [];
      for (let i = 0; i < bad.length; i++) ids.push(bad[i].id);
      const map = await fetchPostEmojis(ids, ctx);
      for (let i = 0; i < bad.length; i++) {
        bad[i].item.cover = fixCoverWithEmojis(bad[i].item.cover, map[bad[i].id]);
      }
    }
    return items;
  }

  // 从播放器 data-item（JSON 字符串）或整页 HTML 里找出 m3u8 地址
  function extractSrc(text) {
    if (!text) return '';
    const t = String(text).replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    try {
      const obj = JSON.parse(t);
      if (obj && Array.isArray(obj.sources) && obj.sources.length) {
        const m3u8 = obj.sources.find(x => x && x.src && /\.m3u8(\?|$)/i.test(String(x.src)));
        if (m3u8) return String(m3u8.src);
      }
    } catch (e) { /* 不是纯 JSON，继续用正则找 */ }
    let m = t.match(/"src"\s*:\s*"(https?:[^"]+?\.m3u8[^"]*)"/);
    if (m) return m[1];
    m = t.match(/(https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*)/);
    if (m) return m[1];
    return '';
  }

  function extractSplash(text) {
    if (!text) return '';
    const t = String(text).replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    try {
      const obj = JSON.parse(t);
      if (obj && obj.splash) return String(obj.splash);
    } catch (e) { /* ignore */ }
    const m = t.match(/"splash"\s*:\s*"(https?:[^"]+)"/);
    return m ? m[1] : '';
  }

  function metaContent(doc, key) {
    const metas = doc.select('meta');
    for (let i = 0; i < metas.length; i++) {
      const el = metas[i];
      if (el.attr('property') === key || el.attr('name') === key) {
        return el.attr('content') || '';
      }
    }
    return '';
  }

  return {
    endpoints: {
      list() {
        return [
          { id: 'main', label: '主站', url: 'https://avbebe.com' },
          { id: 'love', label: '分流 avbebe.love', url: 'https://avbebe.love' },
          { id: 'org', label: '分流 avbebe.org', url: 'https://avbebe.org' },
        ];
      },
    },

    home: {
      async getSections(params, ctx) {
        const html = await fetchHtml(origin() + '/', ctx);
        return { items: [{ id: 'latest', title: '最新', layout: 'grid', items: (await parseCards(html, ctx)).slice(0, 40) }], next: null };
      },
    },

    catalog: {
      async getCategories(params, ctx) {
        // 分类直接用写死的列表，不联网拉接口，进去就出来
        return CATEGORIES.map(c => ({ id: absUrl(c.id), label: c.label }));
      },

      async list(params, ctx) {
        const cat = (params && params.categoryId) || origin() + '/archives/category/new';
        const page = pageOf(params && params.cursor);
        let url = absUrl(cat).replace(/\/$/, '');
        if (page > 1) url += '/page/' + page;
        const html = await fetchHtml(url, ctx);
        const items = await parseCards(html, ctx);
        return { items, next: items.length ? String(page + 1) : null };
      },
    },

    search: {
      async search(params, ctx) {
        const q = params && params.query ? String(params.query).trim() : '';
        if (!q) return { items: [], next: null };
        const page = pageOf(params && params.cursor);
        const url = page > 1
          ? origin() + '/page/' + page + '?s=' + encodeURIComponent(q)
          : origin() + '/?s=' + encodeURIComponent(q);
        const html = await fetchHtml(url, ctx);
        const items = await parseCards(html, ctx);
        return { items, next: items.length ? String(page + 1) : null };
      },
    },

    media: {
      async getDetail(params, ctx) {
        const id = params && params.id;
        if (!id) fail('INVALID_ARGUMENT', '缺少作品 ID');
        const pageUrl = absUrl(id).split('?')[0].split('#')[0];
        const html = await fetchHtml(pageUrl, ctx);
        const doc = hg.html.parse(html);

        const h1 = doc.first('h1');
        let title = h1 ? cleanText(h1.text()) : '';
        if (!title) title = cleanText(metaContent(doc, 'og:title')) || String(id);

        let cover = metaContent(doc, 'og:image');
        const players = doc.select('.flowplayer');
        if (!cover && players.length) cover = extractSplash(players[0].attr('data-item') || '');
        if (cover && cover.indexOf('?') >= 0) {
          const m = pageUrl.match(/\/archives\/(\d+)/);
          if (m) {
            const map = await fetchPostEmojis([m[1]], ctx);
            cover = fixCoverWithEmojis(cover, map[m[1]]);
          }
        }

        const episodes = [];
        if (players.length) {
          for (let i = 0; i < players.length; i++) {
            episodes.push({
              id: pageUrl + '#fp' + i,
              index: i + 1,
              episodeNumber: i + 1,
              label: players.length > 1 ? '第' + (i + 1) + '集' : '播放',
            });
          }
        } else {
          episodes.push({ id: pageUrl + '#fp0', index: 1, episodeNumber: 1, label: '播放' });
        }

        const detail = {
          id: pageUrl,
          title,
          type: 'anime',
          playlists: [{ id: 'main', label: '默认', episodes }],
        };
        if (cover) detail.cover = absUrl(cover);
        return detail;
      },

      async resolvePlayback(params, ctx) {
        const episodeId = params && params.episodeId;
        if (!episodeId) fail('INVALID_ARGUMENT', '缺少分集 ID');
        const m = String(episodeId).match(/#fp(\d+)$/);
        const idx = m ? parseInt(m[1], 10) : 0;
        const pageUrl = absUrl(String(episodeId).replace(/#fp\d+$/, '')).split('?')[0].split('#')[0];
        const html = await fetchHtml(pageUrl, ctx);
        const doc = hg.html.parse(html);
        const players = doc.select('.flowplayer');
        let src = '';
        if (players.length) {
          const el = players[Math.min(idx, players.length - 1)];
          src = extractSrc(el.attr('data-item') || '');
        }
        if (!src) src = extractSrc(html);
        if (!src) fail('UPSTREAM_CHANGED', '未解析到播放地址（该帖子可能没有可播视频）');
        return {
          streams: [{
            url: src,
            kind: 'media',
            format: 'hls',
            headers: playbackHeaders(),
          }],
        };
      },
    },
  };
}
