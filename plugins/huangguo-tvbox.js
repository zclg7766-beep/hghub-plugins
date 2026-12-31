// 黄果短剧 映匣/TVBox JS 源 v1.0.0（2026-12-31 实测接口）
// 接口：huangguoai.com /api/videos、/api/videos/category/{id}、/api/search、
// /api/videos/{id}、POST /api/videos/{id}/episodes/{ep}/playback
// 播放返回直连 m3u8（streams.main），parse:0 直连播放，不走解析跳转。
// 封面为 AES 密文，映匣无法解密，故不填 vod_pic，避免破图。
// host 提供 req(url,{method,headers,data}) -> {code,content,headers}

const BASE = 'https://huangguoai.com';
const HEADERS = {
  'Referer': 'https://huangguoai.com/',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'application/json',
};
const SIZE = 24;

async function api(path, query, body) {
  let url = BASE + path;
  const qs = [];
  for (const [k, v] of Object.entries(query || {})) {
    if (v !== undefined && v !== null && v !== '') qs.push(k + '=' + encodeURIComponent(String(v)));
  }
  if (qs.length) url += '?' + qs.join('&');
  const headers = Object.assign({}, HEADERS);
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await req(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    data: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = JSON.parse(res.content); } catch (e) {}
  if (data && typeof data.status === 'number') {
    if (data.status !== 1) return null;
    return data.data !== undefined ? data.data : null;
  }
  return data;
}

function strip(s) {
  return String(s == null ? '' : s).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function vod(row) {
  const remarks = [];
  const count = Number(row.episode_count || row.total_episodes || 0);
  if (row.is_finished === true || row.is_finished === 1) remarks.push('完结');
  else if (count > 0) remarks.push('连载');
  if (count > 0) remarks.push('共' + count + '集');
  if (Array.isArray(row.tags) && row.tags.length) remarks.push(row.tags.slice(0, 3).join('/'));
  return {
    vod_id: String(row.id),
    vod_name: strip(row.title) || ('作品 ' + row.id),
    vod_pic: '',
    vod_remarks: remarks.join(' · '),
    vod_year: row.created_at ? String(row.created_at).slice(0, 4) : '',
    vod_content: strip(row.description || row.desc || ''),
  };
}

function listResult(data, page) {
  const items = ((data && data.items) || []).filter(r => r && r.id).map(vod);
  const pagination = (data && data.pagination) || {};
  const pages = Number(pagination.pages || 0);
  return JSON.stringify({
    page,
    pagecount: pages > 0 ? pages : (items.length >= SIZE ? page + 1 : page),
    limit: SIZE,
    total: Number(pagination.total || items.length),
    list: items,
  });
}

const CLASSES = [
  { type_id: 'all', type_name: '全部短剧' },
  { type_id: 'ai-duanju', type_name: 'AI短剧' },
  { type_id: 'ai-manju', type_name: 'AI漫剧' },
];

async function init(cfg) {}

async function home(filter) {
  return JSON.stringify({ class: CLASSES, filters: {} });
}

async function homeVod() {
  const data = await api('/api/videos', { page: 1, size: SIZE });
  const items = ((data && data.items) || []).filter(r => r && r.id).map(vod);
  return JSON.stringify({ list: items });
}

async function category(tid, pg, filter, extend) {
  const page = parseInt(pg || '1', 10) || 1;
  const id = String(tid || 'all');
  const path = id === 'all' ? '/api/videos' : '/api/videos/category/' + encodeURIComponent(id);
  const data = await api(path, { page, size: SIZE });
  return listResult(data, page);
}

async function search(wd, quick, pg) {
  const page = parseInt(pg || '1', 10) || 1;
  const data = await api('/api/search', { q: String(wd || ''), type: 'video', page, size: SIZE });
  return listResult(data, page);
}

async function detail(id) {
  const vid = String(Array.isArray(id) ? id[0] : id);
  const data = await api('/api/videos/' + encodeURIComponent(vid));
  if (!data) return JSON.stringify({ list: [] });
  let eps = Array.isArray(data.episodes) ? data.episodes.filter(e => e && e.ep_num) : [];
  if (!eps.length) {
    const count = Math.min(Number(data.episode_count || data.total_episodes || 0), 5000);
    eps = Array.from({ length: count }, (_, i) => ({ ep_num: i + 1 }));
  }
  const seen = new Set();
  const epStr = eps
    .filter(e => { const n = Number(e.ep_num); if (!n || seen.has(n)) return false; seen.add(n); return true; })
    .sort((a, b) => Number(a.ep_num) - Number(b.ep_num))
    .map(e => '第' + Number(e.ep_num) + '集$' + vid + '|' + Number(e.ep_num))
    .join('#');
  const item = vod(data);
  item.vod_play_from = '黄果短剧';
  item.vod_play_url = epStr;
  return JSON.stringify({ list: [item] });
}

async function play(flag, id, vipFlags) {
  const parts = String(id).split('|');
  const vid = parts[0], ep = parts[1] || '1';
  let url = '';
  const data = await api(
    '/api/videos/' + encodeURIComponent(vid) + '/episodes/' + encodeURIComponent(ep) + '/playback',
    null, {}
  );
  const streams = (data && data.streams) || {};
  url = String((data && data.video_url) || streams.main || streams.hevc || '');
  if (!url) {
    const old = await api('/api/videos/' + encodeURIComponent(vid) + '/play', { ep, page_texts: 0 });
    url = String((old && (old.video_url || old.video_url_hevc)) || '');
  }
  // 只给直连 m3u8，parse:0；拿不到就不给，不走解析跳转
  if (!/\.m3u8($|\?)/i.test(url)) return JSON.stringify({ parse: 0, url: '' });
  return JSON.stringify({
    parse: 0,
    url,
    header: { 'Referer': 'https://huangguoai.com/', 'User-Agent': HEADERS['User-Agent'] },
  });
}

export default { init, home, homeVod, category, detail, play, search };
