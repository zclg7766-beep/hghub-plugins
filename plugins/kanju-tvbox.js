// 看剧AI 映匣/TVBox JS 源 v1.0.1（2026-12-11 实测接口）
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

const BASE = 'https://kanju.ai';
const SIGN_KEY = '557d0e4ae929f438da6bd84412374e6086b8af09b3fed54bf22601d5bf8c54a0';
let cookie = '';

function nonce() {
  let s = '';
  for (let i = 0; i < 32; i++) s += '0123456789abcdef'[Math.floor(Math.random() * 16)];
  return s;
}

async function api(path, query, body) {
  const method = body === undefined ? 'GET' : 'POST';
  let url = BASE + path;
  const qs = [];
  for (const [k, v] of Object.entries(query || {})) {
    if (v !== undefined && v !== null && v !== '') qs.push(k + '=' + encodeURIComponent(String(v)));
  }
  if (qs.length) url += '?' + qs.join('&');
  const ts = String(Date.now()), nc = nonce();
  const pathname = path + (qs.length ? '?' + qs.join('&') : '');
  const signature = hmacSha256Hex(SIGN_KEY, [method, pathname, ts, nc].join('\n'));
  const headers = {
    'Accept': 'application/json',
    'Content-Type': 'application/json',
    'X-AI-Movie-Site-Host': 'kanju.ai',
    'x-ai-movie-timestamp': ts,
    'x-ai-movie-nonce': nc,
    'x-ai-movie-signature': signature,
    'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
  };
  if (cookie) headers['Cookie'] = cookie;
  const res = await req(url, { method, headers, data: body === undefined ? undefined : JSON.stringify(body) });
  const setCookie = res.headers && (res.headers['set-cookie'] || res.headers['Set-Cookie']);
  if (setCookie) {
    const m = String(setCookie).match(/ai_movie_session=[^;,]+/);
    if (m) cookie = m[0];
  }
  let data = null;
  try { data = JSON.parse(res.content); } catch (e) {}
  return { status: res.code || (data && !data.error ? 200 : 0), data };
}

async function guest() {
  await api('/v1/users/anonymous', null, { anonymous_id: 'web_' + nonce() + nonce() });
}

async function apiRetry(path, query, body) {
  let r = await api(path, query, body);
  if (r.status === 401 || (r.data && r.data.error)) {
    await guest();
    r = await api(path, query, body);
  }
  return r.data;
}

function vod(row) {
  return {
    vod_id: row.id,
    vod_name: row.title,
    vod_pic: row.poster_url || '',
    vod_remarks: row.remarks || (row.year ? String(row.year) : ''),
    vod_year: row.year ? String(row.year) : '',
    vod_content: row.description || row.synopsis || '',
  };
}

async function browse(query) {
  const data = await apiRetry('/v1/browse/catalog', query);
  const cards = (data && data.cards) || [];
  return {
    page: query.page || 1,
    pagecount: data && data.pagination && data.pagination.has_more ? (query.page || 1) + 1 : (query.page || 1),
    limit: query.limit || 24,
    total: cards.length,
    list: cards.map(vod),
  };
}

async function init(cfg) {}

async function home(filter) {
  return JSON.stringify({
    class: [
      { type_id: 'movie', type_name: '电影' },
      { type_id: 'series', type_name: '电视剧' },
      { type_id: 'anime', type_name: '动漫' },
      { type_id: 'variety', type_name: '综艺' },
      { type_id: 'short_drama', type_name: '短剧' },
    ],
    filters: {},
  });
}

async function homeVod() {
  const data = await apiRetry('/v1/feed/home', { scope: 'public', mode: 'preview', sections: 1, cards: 24 });
  const cards = data && data.sections && data.sections[0] ? (data.sections[0].cards || []) : [];
  return JSON.stringify({ list: cards.map(vod) });
}

async function category(tid, pg, filter, extend) {
  const page = parseInt(pg || '1', 10) || 1;
  if (tid === 'anime') {
    // Upstream anime rows often carry placeholder posters; skip them so
    // Yingxia does not show a wall of black covers.
    const cards = [];
    for (let p = page; p < page + 4 && cards.length < 24; p++) {
      const data = await apiRetry('/v1/browse/catalog', { kind: tid, page: p, limit: 24 });
      for (const c of (data && data.cards) || []) {
        if (c.poster_url && !c.poster_url.includes('placeholder-poster')) cards.push(c);
      }
    }
    return JSON.stringify({
      page, pagecount: page + 1, limit: 24, total: cards.length,
      list: cards.slice(0, 24).map(vod),
    });
  }
  return JSON.stringify(await browse({ kind: tid, page, limit: 24 }));
}

async function detail(id) {
  const mediaId = Array.isArray(id) ? id[0] : id;
  const d = await apiRetry('/v1/catalog/' + encodeURIComponent(mediaId) + '/detail');
  const variantId = d.selected_variant_id || mediaId;
  let episodes = [];
  let offset = 0;
  for (let i = 0; i < 10; i++) {
    const page = await apiRetry('/v1/catalog/' + encodeURIComponent(variantId) + '/episodes', { limit: 100, offset });
    const eps = (page && page.episodes) || [];
    episodes = episodes.concat(eps.filter(e => e.id && e.token));
    if (!page || !page.episode_pagination || !page.episode_pagination.has_more) break;
    offset += page.episode_pagination.returned_count;
  }
  const epStr = episodes.map((e, i) =>
    (e.title || e.display_name || ('第' + (i + 1) + '集')).replace(/[$#]/g, ' ') + '$' + e.token).join('#');
  let playFrom = '看剧AI';
  let playUrl = epStr;
  if (episodes.length) {
    try {
      const resolved = await apiRetry('/v1/playback/resolve/' + encodeURIComponent(episodes[0].token), { view: 'compact' });
      const lines = (resolved && resolved.line_options) || [];
      const labels = [];
      for (const l of lines) {
        const label = (l.label || l.provider_name || '线路').replace(/[$#]/g, ' ');
        if (!labels.includes(label)) labels.push(label);
      }
      if (labels.length) {
        playFrom = labels.join('$$$');
        playUrl = labels.map(() => epStr).join('$$$');
      }
    } catch (e) {}
  }
  return JSON.stringify({
    list: [{
      vod_id: mediaId,
      vod_name: d.title,
      vod_pic: d.poster_url || '',
      vod_remarks: d.remarks || '',
      vod_year: d.year ? String(d.year) : '',
      vod_content: d.description || d.synopsis || '',
      vod_play_from: playFrom,
      vod_play_url: playUrl,
    }],
  });
}

async function play(flag, id, vipFlags) {
  const resolved = await apiRetry('/v1/playback/resolve/' + encodeURIComponent(id), { view: 'compact' });
  const lines = (resolved && resolved.line_options) || [];
  if (!lines.length) return JSON.stringify({ parse: 0, url: '' });
  const preferred = lines.find(l => (l.label || l.provider_name) === flag) || lines.find(l => l.selected) || lines[0];
  const candidates = [preferred, ...lines.filter(l => l !== preferred)];
  let line = null;
  for (const cand of candidates) {
    try {
      let cur = cand;
      if (cur.url_kind === 'resolve_ticket' || (cur.url && cur.url.startsWith('resolve://'))) {
        const ticket = cur.url.slice('resolve://'.length);
        const r = await apiRetry('/v1/playback/resolve-line', { view: 'compact' }, { ticket });
        cur = r && r.line;
      }
      if (cur && cur.url && /^https:\/\//.test(cur.url)) { line = cur; break; }
    } catch (e) {}
  }
  if (!line || !line.url) return JSON.stringify({ parse: 0, url: '' });
  return JSON.stringify({
    parse: 0,
    url: line.url,
    header: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15' },
  });
}

async function search(wd, quick, pg) {
  const page = parseInt(pg || '1', 10) || 1;
  return JSON.stringify(await browse({ q: wd, query_mode: 'fast_v3', search_fields: 'all', page, limit: 24 }));
}

export default { init, home, homeVod, category, detail, play, search };
