export const meta = {
  id: 'bilitv',
  name: 'BiliTV 逼里工作室',
  version: '1.0.0',
  protocol: 1,
  description: 'BiliTV（逼里工作室）：分类、搜索、详情与 HLS 播放。免费预览集可直接播放，正片需站内 VIP/解锁。',
  author: 'community',
  kind: 'source',
  mature: true,
  linkDomains: ['bilitv.ai'],
  defaultHeaders: {
    Referer: 'https://bilitv.ai/',
    'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  },
  timeouts: { read: 20, playback: 30 },
};

const SITE = 'https://bilitv.ai';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

// 分类来自 /api/v1/short-drama-taxonomy（2026-12-30 核对）：
// 类别/逼里工作室(2)，主题/Bili影院(3)、上新专区(4)。接口拉不到时用这份兜底。
const FALLBACK_CATEGORIES = [
  { id: 'all', label: '全部' },
  { id: '4', label: '上新专区' },
  { id: '3', label: 'Bili影院' },
  { id: '2', label: '逼里工作室' },
];

export default function (hg) {
  function fail(code, message, extra) {
    throw new hg.PluginError(code, message, extra);
  }

  function headers(extra) {
    return Object.assign({ 'User-Agent': UA, Referer: SITE + '/', Accept: 'application/json' }, extra || {});
  }

  function absUrl(u) {
    if (!u) return '';
    if (/^https?:\/\//i.test(u)) return u;
    return SITE + (u.startsWith('/') ? u : '/' + u);
  }

  function pageOf(cursor) {
    const n = parseInt(cursor || '1', 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }

  // 接口统一返回 { code, data, message }
  async function apiGet(path, ctx) {
    let res;
    try {
      res = await hg.http.fetch({
        url: SITE + path,
        headers: headers(),
        responseType: 'json',
        timeoutMs: 15000,
        retry: 1,
        signal: ctx && ctx.signal,
      });
    } catch (e) {
      fail('UPSTREAM_ERROR', '网络连接失败');
    }
    if (!res.ok) fail('UPSTREAM_ERROR', '页面暂时不可用（HTTP ' + res.status + '）');
    const body = res.data;
    if (!body || body.code !== 200) {
      fail('UPSTREAM_ERROR', (body && body.message) || '接口返回异常');
    }
    return body.data;
  }

  function toItem(row) {
    const item = {
      id: String(row.id),
      title: String(row.title || '').trim(),
      type: 'short',
    };
    const cover = row.coverUrl || row.landscapeCoverUrl || row.mobileCoverUrl;
    if (cover) item.cover = absUrl(cover);
    if (row.synopsis || row.description) item.description = String(row.synopsis || row.description).trim();
    const remarks = [];
    if (row.episodeCount) remarks.push('共' + row.episodeCount + '集');
    if (row.isVip || row.accessPolicy === 4) remarks.push('VIP');
    if (remarks.length) item.remark = remarks.join(' · ');
    if (Array.isArray(row.tags) && row.tags.length) {
      item.tags = row.tags.map(t => t.name).filter(Boolean);
    }
    return item;
  }

  async function listDramas(params, ctx) {
    const page = pageOf(params && params.cursor);
    const qs = ['page=' + page, 'pageSize=20', 'includePlayback=0'];
    if (params && params.query) qs.push('query=' + encodeURIComponent(params.query));
    if (params && params.tagId && params.tagId !== 'all') qs.push('tagId=' + encodeURIComponent(params.tagId));
    const data = await apiGet('/api/v1/short-dramas?' + qs.join('&'), ctx);
    const rows = (data && data.items) || [];
    const items = rows.map(toItem).filter(it => it.title);
    const total = (data && data.total) || 0;
    const hasNext = items.length > 0 && page * 20 < total;
    return { items, next: hasNext ? String(page + 1) : null };
  }

  // 播放授权：先 GET /api/v1/blibli/session 拿游客 csrfToken（同时下发会话 Cookie，
  // 靠运行时 Cookie 罐保持），再 POST playback，带 X-Playback-* 头（平台固定 5，
  // 其它值服务端回 410 下架）。返回带 token 的 manifest.m3u8 地址。
  let csrfToken = '';
  async function refreshSession(ctx) {
    const data = await apiGet('/api/v1/blibli/session', ctx);
    csrfToken = (data && data.csrfToken) || '';
    return csrfToken;
  }

  async function requestPlayback(dramaId, episodeId, ctx) {
    if (!csrfToken) await refreshSession(ctx);
    for (let attempt = 0; attempt < 2; attempt++) {
      let res;
      try {
        res = await hg.http.fetch({
          url: SITE + '/api/v1/short-dramas/' + dramaId + '/episodes/' + episodeId + '/playback',
          method: 'POST',
          // 注意：不能带空 JSON body，服务端会回“请求参数无效”；无 body 才成功
          headers: headers({
            Referer: SITE + '/play/' + dramaId,
            Origin: SITE,
            'X-CSRF-Token': csrfToken,
            'X-Playback-Platform': '5',
            'X-Playback-Is-Encrypt': '0',
            'X-Playback-Line': '0',
          }),
          responseType: 'json',
          timeoutMs: 20000,
          retry: 0,
          signal: ctx && ctx.signal,
        });
      } catch (e) {
        fail('UPSTREAM_ERROR', '网络连接失败');
      }
      const body = res.data || {};
      if (res.ok && body.code === 200 && body.data && body.data.url) return body.data;
      const errCode = body.data && body.data.errorCode;
      // csrf 过期/会话失效时刷新一次再试
      if (attempt === 0 && (res.status === 401 || errCode === 'SHORT_DRAMA_UNAUTHENTICATED')) {
        await refreshSession(ctx);
        continue;
      }
      if (errCode === 'SHORT_DRAMA_VIP_REQUIRED') {
        fail('CONTENT_LOCKED', '这一集需要站内 VIP 才能看，免费预览集可以先看');
      }
      if (errCode === 'SHORT_DRAMA_FORBIDDEN' || res.status === 403 || res.status === 401
        || /登录|VIP|权益|解锁/.test(body.message || '')) {
        fail('CONTENT_LOCKED', '这一集暂时无权观看（需登录/VIP/解锁），免费预览集可以先看');
      }
      if (errCode === 'SHORT_DRAMA_OFFLINE' || res.status === 410) {
        fail('NOT_FOUND', '内容已下架，请选择其他内容');
      }
      if (errCode === 'SHORT_DRAMA_AD_REQUIRED') {
        fail('CONTENT_LOCKED', '这一集需要看广告解锁，插件里暂时播不了');
      }
      fail('UPSTREAM_ERROR', body.message || ('播放授权失败（HTTP ' + res.status + '）'));
    }
    fail('UPSTREAM_ERROR', '播放授权失败');
  }

  return {
    endpoints: {
      list() {
        return [{ id: 'main', label: '主站', url: SITE }];
      },
    },

    home: {
      async getSections(params, ctx) {
        const [latest, newest] = await Promise.all([
          listDramas({ cursor: '1' }, ctx),
          apiGet('/api/v1/blibli/homepage', ctx).catch(() => null),
        ]);
        const sections = [];
        const newestRows = newest && Array.isArray(newest.newest) ? newest.newest : [];
        if (newestRows.length) {
          sections.push({
            id: 'newest',
            title: '最新上架',
            layout: 'grid',
            items: newestRows.map(r => toItem({
              id: r.dramaId, title: r.title, coverUrl: r.coverUrl,
              mobileCoverUrl: r.mobileCoverUrl, description: r.description, isVip: r.isVip,
            })).filter(it => it.title).slice(0, 20),
          });
        }
        sections.push({ id: 'latest', title: '全部作品', layout: 'grid', items: latest.items });
        return { items: sections, next: null };
      },
    },

    catalog: {
      async getCategories(params, ctx) {
        try {
          const data = await apiGet('/api/v1/short-drama-taxonomy', ctx);
          const cats = [{ id: 'all', label: '全部' }];
          const groups = (data && data.items) || [];
          // 主题（上新专区/Bili影院）排前面，类别排后面
          const tags = [];
          for (const g of groups) {
            for (const t of (g.tags || [])) tags.push(t);
          }
          tags.sort((a, b) => b.id - a.id);
          for (const t of tags) cats.push({ id: String(t.id), label: t.name });
          if (cats.length > 1) return cats;
        } catch (e) { /* 接口拉不到就用写死的兜底 */ }
        return FALLBACK_CATEGORIES.slice();
      },

      async list(params, ctx) {
        return listDramas({ cursor: params && params.cursor, tagId: params && params.categoryId }, ctx);
      },
    },

    search: {
      async search(params, ctx) {
        const q = params && params.query ? String(params.query).trim() : '';
        if (!q) return { items: [], next: null };
        return listDramas({ cursor: params && params.cursor, query: q }, ctx);
      },
    },

    media: {
      async getDetail(params, ctx) {
        const id = params && params.id;
        if (!id) fail('INVALID_ARGUMENT', '缺少作品 ID');
        const dramaId = String(id).match(/\d+/);
        if (!dramaId) fail('INVALID_ARGUMENT', '作品 ID 不正确');
        const data = await apiGet('/api/v1/short-dramas/' + dramaId[0], ctx);
        const drama = (data && data.drama) || {};
        const rows = (data && data.episodes) || [];
        const episodes = rows
          .filter(e => e.published !== false && e.hasVideo !== false)
          .map((e, i) => {
            const isPreview = e.episodeNo === 0;
            let label = isPreview ? '免费预览' : '第' + e.episodeNo + '集';
            if (!e.playable) label += ' 🔒';
            return {
              id: dramaId[0] + ':' + e.id,
              index: i + 1,
              episodeNumber: e.episodeNo,
              label,
            };
          });
        if (!episodes.length) {
          episodes.push({ id: dramaId[0] + ':0', index: 1, episodeNumber: 0, label: '播放' });
        }
        const detail = {
          id: String(drama.id || dramaId[0]),
          title: String(drama.title || id).trim(),
          type: 'short',
          playlists: [{ id: 'main', label: '默认', episodes }],
        };
        const cover = drama.coverUrl || drama.landscapeCoverUrl;
        if (cover) detail.cover = absUrl(cover);
        if (drama.synopsis) detail.description = String(drama.synopsis).trim();
        if (Array.isArray(drama.tags) && drama.tags.length) {
          detail.tags = drama.tags.map(t => t.name).filter(Boolean);
        }
        return detail;
      },

      async resolvePlayback(params, ctx) {
        const episodeId = params && params.episodeId;
        if (!episodeId) fail('INVALID_ARGUMENT', '缺少分集 ID');
        const m = String(episodeId).match(/^(\d+):(\d+)$/);
        if (!m) fail('INVALID_ARGUMENT', '分集 ID 不正确');
        const data = await requestPlayback(m[1], m[2], ctx);
        const url = absUrl(data.url);
        return {
          streams: [{
            url,
            kind: 'media',
            format: /\.m3u8(\?|$)/i.test(url) ? 'hls' : 'mp4',
            headers: { 'User-Agent': UA, Referer: SITE + '/play/' + m[1] },
          }],
        };
      },
    },
  };
}
