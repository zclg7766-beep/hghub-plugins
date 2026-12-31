export const meta = {
  id: 'xnxx-livecams',
  name: 'XNXX Live',
  version: '1.0.2',
  protocol: 1,
  description: 'XNXX Live Cams：分类、搜索与 HLS 直播播放。',
  author: 'community',
  kind: 'source',
  mature: true,
  linkDomains: ['xnxx-livecams.com', 'chaturbate.com'],
  defaultHeaders: {
    Referer: 'https://www.xnxx-livecams.com/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  },
  timeouts: { read: 20, playback: 30 },
};

const SITE = 'https://www.xnxx-livecams.com';
// 同一套直播间的两个入口：xnxx-livecams 被 Cloudflare 拦（403/超时）时换 chaturbate
const BASES = [SITE, 'https://chaturbate.com'];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const PAGE_SIZE = 60;

// 分类 id 直接是 room-list 接口的查询串（2026-12-28 实测）
const CATEGORIES = [
  { id: 'genders=f', label: '女主播' },
  { id: 'genders=m', label: '男主播' },
  { id: 'genders=c', label: '情侣' },
  { id: 'genders=t', label: '跨性别' },
  { id: 'genders=f&regions=AS', label: '亚洲' },
  { id: 'genders=f&regions=ER', label: '欧洲' },
  { id: 'genders=f&regions=NA', label: '北美' },
  { id: 'genders=f&regions=SA', label: '南美' },
  { id: 'genders=f&regions=O', label: '其他地区' },
];

export default function (hg) {
  function headers(referer) {
    return {
      'User-Agent': UA,
      Referer: referer || SITE + '/female-cams/',
      'X-Requested-With': 'XMLHttpRequest',
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'en-US,en;q=0.9',
    };
  }

  function fail(code, message, extra) {
    throw new hg.PluginError(code, message, extra);
  }

  // 接口经常被 Cloudflare 偶发 403/挂住（实测同一接口时好时坏）：
  // 每个入口重试 3 次，xnxx 不行再换 chaturbate 入口，拿到直连为止。
  async function fetchJsonPath(path, ctx, refererPath) {
    let lastStatus = 0;
    for (let b = 0; b < BASES.length; b++) {
      const base = BASES[b];
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await hg.http.fetch({
            url: base + path,
            headers: headers(base + (refererPath || '/female-cams/')),
            responseType: 'text',
            timeoutMs: 9000,
            retry: 0,
            maxBytes: 4 * 1024 * 1024,
            signal: ctx && ctx.signal,
          });
          if (res.ok) return JSON.parse(res.data);
          lastStatus = res.status;
          // 403/429/5xx 是偶发拦截，继续重试；其他状态换入口
          if (res.status !== 403 && res.status !== 429 && res.status < 500) break;
        } catch (e) {
          // 网络不通/超时，重试
        }
      }
    }
    fail('UPSTREAM_ERROR', lastStatus ? '接口暂时不可用（HTTP ' + lastStatus + '）' : '网络连接失败');
  }

  function pageOf(cursor) {
    const n = parseInt(cursor || '1', 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }

  function roomUrl(username) {
    return SITE + '/' + encodeURIComponent(username) + '/';
  }

  function usernameOf(id) {
    const s = String(id || '').trim();
    const m = s.match(/(?:xnxx-livecams|chaturbate)\.com\/([^/?#]+)/i);
    if (m) return decodeURIComponent(m[1]);
    return s.replace(/^\/|\/$/g, '');
  }

  function toItem(room) {
    if (!room || !room.username) return null;
    // 只列公开直播间：私密/密码房拿不到流
    if (room.current_show && room.current_show !== 'public') return null;
    if (room.has_password) return null;
    const item = {
      id: roomUrl(room.username),
      title: String(room.username),
      type: 'other',
    };
    if (room.img) item.cover = String(room.img);
    return item;
  }

  async function listRooms(query, page, ctx) {
    const offset = (page - 1) * PAGE_SIZE;
    const path = '/api/ts/roomlist/room-list/?' + query +
      '&limit=' + PAGE_SIZE + '&offset=' + offset;
    const data = await fetchJsonPath(path, ctx, '/female-cams/');
    const rooms = data && Array.isArray(data.rooms) ? data.rooms : [];
    const items = [];
    const seen = {};
    for (let i = 0; i < rooms.length; i++) {
      const item = toItem(rooms[i]);
      if (!item || seen[item.id]) continue;
      seen[item.id] = true;
      items.push(item);
    }
    return { items, next: rooms.length >= PAGE_SIZE ? String(page + 1) : null };
  }

  async function roomContext(username, ctx) {
    return fetchJsonPath(
      '/api/chatvideocontext/' + encodeURIComponent(username) + '/',
      ctx,
      '/' + encodeURIComponent(username) + '/'
    );
  }

  return {
    endpoints: {
      list() {
        return [{ id: 'main', label: '主站', url: SITE }, { id: 'cb', label: '备用 chaturbate', url: 'https://chaturbate.com' }];
      },
    },

    home: {
      async getSections(params, ctx) {
        const { items } = await listRooms('genders=f', 1, ctx);
        return {
          items: [{ id: 'female', title: '女主播直播中', layout: 'grid', items: items.slice(0, 40) }],
          next: null,
        };
      },
    },

    catalog: {
      async getCategories(params, ctx) {
        return CATEGORIES.slice();
      },

      async list(params, ctx) {
        const cat = (params && params.categoryId) || 'genders=f';
        // 兼容旧式分类 id（完整 URL 时取查询串）
        const query = String(cat).indexOf('?') >= 0 ? String(cat).split('?')[1] : String(cat);
        return listRooms(query, pageOf(params && params.cursor), ctx);
      },
    },

    search: {
      async search(params, ctx) {
        const q = params && params.query ? String(params.query).trim() : '';
        if (!q) return { items: [], next: null };
        return listRooms('keywords=' + encodeURIComponent(q), pageOf(params && params.cursor), ctx);
      },
    },

    media: {
      async getDetail(params, ctx) {
        const id = params && params.id;
        if (!id) fail('INVALID_ARGUMENT', '缺少主播 ID');
        const username = usernameOf(id);
        if (!username) fail('INVALID_ARGUMENT', '主播 ID 无效');
        let status = '';
        try {
          const data = await roomContext(username, ctx);
          status = data && data.room_status ? String(data.room_status) : '';
        } catch (e) {
          // 详情拿不到状态也先给播放集，播放时再解析
        }
        const label = status === 'public' ? '直播中' : (status ? '状态：' + status : '播放');
        return {
          id: roomUrl(username),
          title: username,
          type: 'other',
          cover: 'https://thumb.live.mmcdn.com/riw/' + encodeURIComponent(username) + '.jpg',
          playlists: [{
            id: 'main',
            label: '直播',
            episodes: [{ id: roomUrl(username) + '#live', index: 1, episodeNumber: 1, label }],
          }],
        };
      },

      async resolvePlayback(params, ctx) {
        const episodeId = params && params.episodeId;
        if (!episodeId) fail('INVALID_ARGUMENT', '缺少分集 ID');
        const username = usernameOf(String(episodeId).replace(/#live$/, ''));
        if (!username) fail('INVALID_ARGUMENT', '主播 ID 无效');

        let src = '';
        let status = '';
        try {
          const data = await roomContext(username, ctx);
          if (data) {
            status = data.room_status ? String(data.room_status) : '';
            if (data.hls_source && /\.m3u8(\?|$)/i.test(String(data.hls_source))) src = String(data.hls_source);
          }
        } catch (e) { /* 走备用接口 */ }

        if (!src) {
          // 备用：edge HLS 接口（表单 POST），两个入口各试 2 次
          for (let b = 0; b < BASES.length && !src; b++) {
            for (let attempt = 0; attempt < 2 && !src; attempt++) {
              try {
                const res = await hg.http.fetch({
                  url: BASES[b] + '/get_edge_hls_url_ajax/',
                  method: 'POST',
                  headers: Object.assign(headers(BASES[b] + '/' + encodeURIComponent(username) + '/'), {
                    'Content-Type': 'application/x-www-form-urlencoded',
                  }),
                  body: { form: { room_slug: username, bandwidth: 'high' } },
                  responseType: 'text',
                  timeoutMs: 9000,
                  retry: 0,
                  signal: ctx && ctx.signal,
                });
                if (res.ok) {
                  const data = JSON.parse(res.data);
                  if (data && data.success && data.url && /\.m3u8(\?|$)/i.test(String(data.url))) src = String(data.url);
                }
              } catch (e) { /* 继续试下一个入口 */ }
            }
          }
        }

        if (!src) {
          if (status && status !== 'public') {
            fail('UPSTREAM_CHANGED', '该主播当前不在公开直播（' + status + '）');
          }
          fail('UPSTREAM_CHANGED', '未解析到直播地址（可能已下播）');
        }
        return {
          streams: [{
            url: src,
            kind: 'media',
            format: 'hls',
            headers: { 'User-Agent': UA, Referer: roomUrl(username), Origin: SITE },
          }],
        };
      },
    },
  };
}
