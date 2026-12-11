// 看剧AI HGhub 插件 v1.0.0（2026-12-11 实测：片库/搜索/详情/选集/播放接口）
export const meta = {
  id: 'kanju-ai',
  name: '看剧AI',
  version: '1.0.0',
  protocol: 1,
  description: '看剧AI：电影、电视剧、动漫、综艺、短剧，分类浏览与搜索播放。',
  author: 'community',
  kind: 'source',
  linkDomains: ['kanju.ai', 'kanju87.com'],
  timeouts: { read: 30, playback: 60 },
};

// pure JS SHA-256 + HMAC (no host crypto needed)
const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
function sha256(bytes){
  let h=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const l=bytes.length, bitLen=l*8;
  const withOne=[...bytes,0x80];
  while(withOne.length%64!==56)withOne.push(0);
  for(let i=7;i>=0;i--)withOne.push(Math.floor(bitLen/Math.pow(2,i*8))&0xff);
  const rotr=(x,n)=>(x>>>n)|(x<<(32-n));
  for(let off=0;off<withOne.length;off+=64){
    const w=new Array(64);
    for(let i=0;i<16;i++)w[i]=(withOne[off+i*4]<<24)|(withOne[off+i*4+1]<<16)|(withOne[off+i*4+2]<<8)|withOne[off+i*4+3];
    for(let i=16;i<64;i++){const s0=rotr(w[i-15],7)^rotr(w[i-15],18)^(w[i-15]>>>3);const s1=rotr(w[i-2],17)^rotr(w[i-2],19)^(w[i-2]>>>10);w[i]=(w[i-16]+s0+w[i-7]+s1)|0;}
    let [a,b,c,d,e,f,g,hh]=h;
    for(let i=0;i<64;i++){
      const S1=rotr(e,6)^rotr(e,11)^rotr(e,25), ch=(e&f)^(~e&g), t1=(hh+S1+ch+K[i]+w[i])|0;
      const S0=rotr(a,2)^rotr(a,13)^rotr(a,22), maj=(a&b)^(a&c)^(b&c), t2=(S0+maj)|0;
      hh=g;g=f;f=e;e=(d+t1)|0;d=c;c=b;b=a;a=(t1+t2)|0;
    }
    h=[(h[0]+a)|0,(h[1]+b)|0,(h[2]+c)|0,(h[3]+d)|0,(h[4]+e)|0,(h[5]+f)|0,(h[6]+g)|0,(h[7]+hh)|0];
  }
  const out=[];for(const x of h)for(let i=3;i>=0;i--)out.push((x>>>(i*8))&0xff);
  return out;
}
const utf8=s=>{const out=[];for(let i=0;i<s.length;i++){let c=s.codePointAt(i);if(c>0xffff)i++;if(c<0x80)out.push(c);else if(c<0x800)out.push(0xc0|(c>>6),0x80|(c&63));else if(c<0x10000)out.push(0xe0|(c>>12),0x80|((c>>6)&63),0x80|(c&63));else out.push(0xf0|(c>>18),0x80|((c>>12)&63),0x80|((c>>6)&63),0x80|(c&63));}return out;};
const hex=bs=>bs.map(b=>b.toString(16).padStart(2,'0')).join('');
function hmacSha256Hex(keyStr,msgStr){
  let key=utf8(keyStr); if(key.length>64)key=sha256(key);
  while(key.length<64)key.push(0);
  const ipad=key.map(b=>b^0x36), opad=key.map(b=>b^0x5c);
  return hex(sha256([...opad,...sha256([...ipad,...utf8(msgStr)])]));
}

export default function (hg) {
  const BASES = ['https://kanju.ai', 'https://kanju87.com'];
  const SIGN_KEY = '557d0e4ae929f438da6bd84412374e6086b8af09b3fed54bf22601d5bf8c54a0';
  const episodeTokens = new Map();

  function fail(code, message) { throw new hg.PluginError(code, message); }

  function nonce() {
    let s = '';
    for (let i = 0; i < 32; i++) s += '0123456789abcdef'[Math.floor(Math.random() * 16)];
    return s;
  }

  async function api(path, query, ctx, body) {
    const method = body === undefined ? 'GET' : 'POST';
    let lastErr = null;
    for (const base of BASES) {
      const url = new URL(path, base);
      for (const [k, v] of Object.entries(query || {})) {
        if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
      }
      const ts = String(Date.now()), nc = nonce();
      const signature = hmacSha256Hex(SIGN_KEY, [method, url.pathname + url.search, ts, nc].join('\n'));
      try {
        const res = await hg.http.fetch({
          url: url.href, method,
          body: body === undefined ? undefined : { json: body },
          responseType: 'json', signal: ctx && ctx.signal, timeoutMs: 20000,
          headers: {
            Accept: 'application/json',
            'X-AI-Movie-Site-Host': url.host,
            'x-ai-movie-timestamp': ts,
            'x-ai-movie-nonce': nc,
            'x-ai-movie-signature': signature,
          },
        });
        if (res.ok) return res.data;
        if (res.status === 401) fail('AUTH_REQUIRED', '站点需要游客会话，正在重试');
        if (res.status === 402 || res.status === 403) fail('CONTENT_LOCKED', '该线路需要权限或额度已用完，换一条线路试试');
        if (res.status === 404) fail('NOT_FOUND', '站点未找到该内容');
        if (res.status === 429) fail('RATE_LIMITED', '请求太频繁，稍等一下再试');
        lastErr = new hg.PluginError('UPSTREAM_ERROR', '站点请求失败（' + res.status + '）');
      } catch (e) {
        if (e && e.code && e.code !== 'UPSTREAM_ERROR') throw e;
        lastErr = e;
      }
    }
    throw lastErr || new hg.PluginError('UPSTREAM_ERROR', '网络连接失败');
  }

  const item = row => ({
    id: row.id, title: row.title,
    type: ({ series: 'series', movie: 'movie', anime: 'anime', variety: 'variety', short_drama: 'short' })[row.content_kind] || 'other',
    cover: row.poster_url, backdrop: row.backdrop_url, year: row.year,
    description: row.description || row.synopsis, tags: row.genres, remark: row.remarks,
  });

  function paging(cursor, limit) {
    return { limit: Math.max(1, Math.min(48, limit || 20)),
      ...(cursor ? (/^\d+$/.test(cursor) ? { page: cursor } : { cursor }) : { page: 1 }) };
  }

  async function browse(query, ctx) {
    const data = await api('/v1/browse/catalog', query, ctx);
    if (!Array.isArray(data.cards)) fail('UPSTREAM_CHANGED', '站点片库结构已变化');
    return { items: data.cards.map(item),
      next: data.pagination && data.pagination.has_more
        ? (data.pagination.next_cursor || String(data.pagination.next_page)) : null };
  }

  async function episodePage(mediaId, playlistId, cursor, limit, ctx) {
    const offset = cursor ? Number(cursor) : 0;
    const data = await api('/v1/catalog/' + encodeURIComponent(playlistId || mediaId) + '/episodes',
      { limit: Math.min(limit || 48, 100), offset }, ctx);
    if (!Array.isArray(data.episodes)) fail('UPSTREAM_CHANGED', '站点分集结构已变化');
    const items = [];
    data.episodes.forEach((ep, index) => {
      if (!ep.id || !ep.token) return;
      episodeTokens.set(mediaId + '|' + ep.id, ep.token);
      items.push({ id: ep.id, index: offset + index + 1,
        label: ep.title || ep.display_name || ('第 ' + (offset + index + 1) + ' 集'),
        episodeNumber: ep.episode_number || undefined });
    });
    return { items, next: data.episode_pagination && data.episode_pagination.has_more
      ? String(offset + data.episode_pagination.returned_count) : null };
  }

  async function guest(ctx) {
    let id = null;
    try { id = await hg.storage.get('kanju-guest-id'); } catch (e) {}
    if (!id) {
      id = 'web_' + nonce() + nonce();
      try { await hg.storage.set('kanju-guest-id', id); } catch (e) {}
    }
    await api('/v1/users/anonymous', null, ctx, { anonymous_id: id });
  }

  async function withGuest(fn, ctx) {
    try { return await fn(); }
    catch (e) {
      if (!e || e.code !== 'AUTH_REQUIRED') throw e;
      await guest(ctx);
      return fn();
    }
  }

  return {
    home: {
      async getSections({ cursor }, ctx) {
        const data = await api('/v1/feed/home', { scope: 'public', mode: 'preview', sections: 3, cards: 10, cursor }, ctx);
        if (!Array.isArray(data.sections)) fail('UPSTREAM_CHANGED', '站点首页结构已变化');
        const items = [];
        for (const section of data.sections) {
          if (section.browse && section.browse.path === '/v1/browse/catalog') {
            try { await hg.storage.set('kanju-section:' + section.id, section.browse.params || {}, { ttlSec: 3600 }); } catch (e) {}
          }
          items.push({ id: section.id, title: section.title, layout: 'row',
            items: (section.cards || []).map(item),
            more: !!(section.browse && section.browse.path === '/v1/browse/catalog') });
        }
        return { items, next: data.next_cursor || null };
      },
      async listSection({ sectionId, cursor, limit }, ctx) {
        let params = null;
        try { params = await hg.storage.get('kanju-section:' + sectionId); } catch (e) {}
        if (!params) { await this.getSections({}, ctx); params = await hg.storage.get('kanju-section:' + sectionId); }
        if (!params) fail('NOT_FOUND', '分区已变化，请刷新首页');
        return browse({ ...params, ...paging(cursor, limit) }, ctx);
      },
    },
    catalog: {
      async getCategories(_, ctx) {
        return [
          { id: 'movie', label: '电影' }, { id: 'series', label: '电视剧' },
          { id: 'anime', label: '动漫' }, { id: 'variety', label: '综艺' },
          { id: 'short_drama', label: '短剧' },
        ];
      },
      list({ categoryId, cursor, limit }, ctx) {
        return browse({ kind: categoryId, ...paging(cursor, limit) }, ctx);
      },
    },
    search: {
      search({ query, cursor, limit }, ctx) {
        return browse({ q: query, query_mode: 'fast_v3', search_fields: 'all', ...paging(cursor, limit) }, ctx);
      },
    },
    media: {
      async getDetail({ id }, ctx) {
        const detail = await api('/v1/catalog/' + encodeURIComponent(id) + '/detail', null, ctx);
        if (!detail.id || !detail.title) fail('UPSTREAM_CHANGED', '站点详情结构已变化');
        const page = await episodePage(id, detail.selected_variant_id || id, null, 48, ctx);
        return { ...item(detail), description: detail.description || detail.synopsis,
          playlists: [{ id: detail.selected_variant_id || id, label: detail.title, episodes: page.items, next: page.next }] };
      },
      listEpisodes({ mediaId, playlistId, cursor, limit }, ctx) {
        return episodePage(mediaId, playlistId, cursor, limit, ctx);
      },
      async resolvePlayback({ mediaId, playlistId, episodeId, serverId }, ctx) {
        let token = episodeTokens.get(mediaId + '|' + episodeId);
        if (!token) {
          let cursor = null; const seen = new Set();
          do {
            if (seen.has(cursor)) break; seen.add(cursor);
            const page = await episodePage(mediaId, playlistId, cursor, 100, ctx);
            token = episodeTokens.get(mediaId + '|' + episodeId);
            cursor = page.next;
          } while (!token && cursor);
        }
        if (!token) fail('NOT_FOUND', '分集已变化，请重新选集');
        const resolved = await withGuest(
          () => api('/v1/playback/resolve/' + encodeURIComponent(token), { view: 'compact' }, ctx), ctx);
        if (!Array.isArray(resolved.line_options) || !resolved.line_options.length) {
          fail('UPSTREAM_CHANGED', '站点未返回可用线路');
        }
        const keyOf = l => l.provider_id
          ? JSON.stringify([l.provider_id, l.resolve_mode || '', l.label || l.provider_name || '']) : l.id;
        const seenIds = new Set();
        const lines = resolved.line_options.filter(l => {
          const id = keyOf(l); if (seenIds.has(id)) return false; seenIds.add(id); return true;
        });
        const selected = lines.find(l => keyOf(l) === serverId) || lines.find(l => l.selected) || lines[0];
        let line = selected;
        if (line.url_kind === 'resolve_ticket' || (line.url && line.url.startsWith('resolve://'))) {
          const ticket = line.url.slice('resolve://'.length);
          line = (await withGuest(
            () => api('/v1/playback/resolve-line', { view: 'compact' }, ctx, { ticket }), ctx)).line;
        }
        if (!line || !line.url || !/^https:\/\//.test(line.url)) fail('UPSTREAM_CHANGED', '站点播放地址结构已变化');
        const url = new URL(line.url);
        const fromType = type => {
          const v = String(type || '').toLowerCase().split(';')[0].trim().replace(/_/g, '/');
          if (['hls', 'm3u8', 'application/vnd.apple.mpegurl', 'application/x-mpegurl'].includes(v)) return 'hls';
          if (['mp4', 'progressive', 'video/mp4', 'video/webm'].includes(v)) return 'progressive';
          return null;
        };
        const format = fromType(line.url_kind) || fromType(line.mime_type)
          || fromType(url.searchParams.get('mime_type'))
          || (/\.m3u8$/i.test(url.pathname) ? 'hls'
            : /\.(mp4|m4v|webm)$/i.test(url.pathname) ? 'progressive' : null);
        const expires = url.searchParams.get('x-expires');
        return {
          servers: lines.map(l => ({ id: keyOf(l), label: l.label || l.provider_name || l.id })),
          streams: [{ url: line.url, ...(format ? { format } : { kind: 'external' }),
            label: line.label, serverId: keyOf(selected) }],
          ...(expires && Number.isFinite(Number(expires)) ? { expiresAt: Number(expires) * 1000 } : {}),
        };
      },
    },
  };
}
