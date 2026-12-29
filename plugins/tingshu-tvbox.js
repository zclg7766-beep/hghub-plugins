// 七猫听书 映匣/TVBox JS 源 v1.0.0（2026-12-29 实测接口）
// 内容以完结/免费/热门为主：分类默认完结榜、热播榜在前，列表标注完结与集数。
// 接口约定同 kanju-tvbox.js：host 提供 req(url,{method,headers,data}) -> {code,content,headers}
// 签名 sign = md5(排序后的 k=v 拼接 + KEY)，纯 JS MD5，无需 host crypto。

function md5(input) {
  const S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,
             5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
             4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,
             6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  const K = [];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
  const bytes = [];
  for (let i = 0; i < input.length; i++) {
    let c = input.codePointAt(i);
    if (c > 0xffff) i++;
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 0; i < 8; i++) bytes.push(Math.floor(bitLen / Math.pow(2, i * 8)) & 0xff);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const leftRotate = (x, c) => (x << c) | (x >>> (32 - c));
  for (let off = 0; off < bytes.length; off += 64) {
    const M = [];
    for (let i = 0; i < 16; i++)
      M[i] = bytes[off + i * 4] | (bytes[off + i * 4 + 1] << 8) | (bytes[off + i * 4 + 2] << 16) | (bytes[off + i * 4 + 3] << 24);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) | 0;
      A = D; D = C; C = B;
      B = (B + leftRotate(F, S[i])) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  const hexWord = (w) => {
    let s = '';
    for (let i = 0; i < 4; i++) s += ((w >>> (i * 8)) & 0xff).toString(16).padStart(2, '0');
    return s;
  };
  return hexWord(a0) + hexWord(b0) + hexWord(c0) + hexWord(d0);
}

const QM_KEY = 'd3dGiJc651gSQ8w1';
const IMEI = '2937357107';
// 七猫 App 固定头（来自公开书源规则，含静态 qm-params；若失效需更新此头）
const HEADERS = {
  'channel': 'unknown',
  'app-version': '81200',
  'application-id': 'com.kmxs.reader',
  'platform': 'android',
  'reg': '0',
  'is-white': '0',
  'net-env': '4',
  'User-Agent': 'okhttp/4.9.0',
  'qm-params': 'cL75OzT7pKGWG2x14qJQm3GjGzDzGTZ50KGjGzDjmqR7uKU1pKGWG5GjGzk2uz2Tp3U1pKGWG5GjGzk2uz2TpRJwpC7TpqYMGTZ50KGjGz2Qpq-5C5GrDTxEDT4wDhIe0TKUpn45yK7Q4q05C5G5yK7QBlk2BKGWG-U7Gn45yK7D4q2-GTZ5G5w5BlT1pKU7BLUT4qDZp3GWG5GjGSsZBlY2yqn2uzRjGTZ505GjGSD2OED1BlrQmqI5C5GwG5w5OlJUOzD2uq2-GTZ50KGjGSDM4Ck14UJe4lJLp3GWGT95yK7ecC0QuzRLGTZ50e95yK7Uuq2-GTZ54hT50z0epnk2Dq4l0nOnCnGY0e9M0hfL4hD5DN0Upn45yK7EBNGQmqU2m3GWGTKl0hOlDT9UDn0LCnR-D5GjGSuj45UUmqI5C5G56I==',
  'sign': 'bee23b056be4ca0040df33fadc265927',
  'no-permiss': '0',
};

function query(params) {
  const o = Object.assign({}, params);
  const t = Object.keys(o).sort().map(k => k + '=' + o[k]).join('');
  o.sign = md5(t + QM_KEY);
  return Object.keys(o).map(k => k + '=' + encodeURIComponent(String(o[k]))).join('&');
}

async function api(url) {
  const res = await req(url, { method: 'GET', headers: HEADERS });
  try { return JSON.parse(res.content); } catch (e) { return null; }
}

function strip(s) {
  return String(s == null ? '' : s).replace(/<[^>]+>/g, '').replace(/&[a-zA-Z#0-9]+;/g, ' ').trim();
}

function albumIdOf(row) {
  if (row.album_id) return String(row.album_id);
  const sp = row.stat_params;
  if (sp) {
    try { const o = JSON.parse(String(sp)); if (o.albumid || o.album_id) return String(o.albumid || o.album_id); } catch (e) {}
    const m = String(sp).match(/albumid\D+(\d+)/);
    if (m) return m[1];
  }
  return '';
}

function vod(row, forceOver) {
  const remarks = [];
  const at = String(row.audio_type == null ? '' : row.audio_type);
  if (at === '1') remarks.push('真人');
  else if (at === '2') remarks.push('多角色');
  else if (at) remarks.push('AI');
  const ov = String(row.is_over == null ? '' : row.is_over);
  if (ov === '1' || forceOver) remarks.push('完结');
  else if (ov === '0') remarks.push('连载');
  const num = String(row.total_num || row.chapter_num || '').replace(/[^0-9]/g, '');
  if (num && num !== '0') remarks.push('共' + num + '集');
  return {
    vod_id: albumIdOf(row),
    vod_name: strip(row.title || row.original_title),
    vod_pic: row.image_link || '',
    vod_remarks: remarks.join(' · '),
    vod_year: '',
    vod_content: strip(row.intro || row.sub_title || ''),
  };
}

function listResult(data, page, hasMore, forceOver) {
  const books = (data && data.data && data.data.books) || [];
  const list = books.filter(b => albumIdOf(b)).map(b => vod(b, forceOver));
  return JSON.stringify({
    page,
    pagecount: hasMore && list.length ? page + 1 : page,
    limit: list.length || 30,
    total: list.length,
    list,
  });
}

// 分类：完结榜/热播榜优先（用户要完结、免费、人气高）
const CLASSES = [
  { type_id: 'lb:0:end_list', type_name: '完结榜' },
  { type_id: 'lb:0:hot_play_list', type_name: '热播榜' },
  { type_id: 'lb:0:rec_list', type_name: '推荐榜' },
  { type_id: 'cat:0', type_name: '热门' },
  { type_id: 'lb:1399:hot_play_list', type_name: '真人' },
  { type_id: 'lb:923:hot_play_list', type_name: '小说' },
  { type_id: 'lb:717:hot_play_list', type_name: '玄幻' },
  { type_id: 'lb:758:hot_play_list', type_name: '都市' },
  { type_id: 'lb:27:hot_play_list', type_name: '悬疑' },
  { type_id: 'lb:669:hot_play_list', type_name: '历史' },
  { type_id: 'lb:925:hot_play_list', type_name: '相声评书' },
  { type_id: 'lb:795:hot_play_list', type_name: '文学' },
  { type_id: 'lb:773:hot_play_list', type_name: '古言' },
  { type_id: 'lb:772:hot_play_list', type_name: '现言' },
];

async function init(cfg) {}

async function home(filter) {
  return JSON.stringify({ class: CLASSES, filters: {} });
}

async function homeVod() {
  // 首页直接给完结榜，人气高且完结
  const data = await api('https://api-bc.wtzw.com/api/v1/album/leader-board?' + query({
    rank_type: 'end_list', category_id: '0', category_type: '0',
    read_preference: '', book_privacy: '1', gender: '3', imei_ip: IMEI,
  }));
  const books = (data && data.data && data.data.books) || [];
  return JSON.stringify({ list: books.filter(b => albumIdOf(b)).map(b => vod(b, true)) });
}

async function category(tid, pg, filter, extend) {
  const page = parseInt(pg || '1', 10) || 1;
  const parts = String(tid || 'lb:0:end_list').split(':');
  if (parts[0] === 'cat') {
    const data = await api('https://api-bc.wtzw.com/api/v1/album/second-list?' + query({
      category_id: parts[1] || '0', page_no: String(page), gender: '3', imei_ip: IMEI,
    }));
    return listResult(data, page, true);
  }
  // 榜单接口无分页，只第一页有内容
  if (page > 1) return JSON.stringify({ page, pagecount: 1, limit: 30, total: 0, list: [] });
  const cid = parts[1] || '0';
  const data = await api('https://api-bc.wtzw.com/api/v1/album/leader-board?' + query({
    rank_type: parts[2] || 'end_list', category_id: cid,
    category_type: cid === '0' ? '0' : '2',
    read_preference: '', book_privacy: '1', gender: '3', imei_ip: IMEI,
  }));
  return listResult(data, page, false, parts[2] === 'end_list');
}

async function search(wd, quick, pg) {
  const page = parseInt(pg || '1', 10) || 1;
  const data = await api('https://api-bc.wtzw.com/search/v1/words?' + query({
    wd: String(wd), tab: '1', page: String(page), gender: '3', imei_ip: IMEI,
  }));
  const books = (data && data.data && data.data.books) || [];
  // 完结的排前面
  books.sort((a, b) => (String(b.is_over) === '1' ? 1 : 0) - (String(a.is_over) === '1' ? 1 : 0));
  return listResult({ data: { books } }, page, books.length >= 10);
}

function epName(t, i) {
  return String(t.title || ('第' + (i + 1) + '集')).replace(/[$#]/g, ' ');
}

async function detail(id) {
  const aid = String(Array.isArray(id) ? id[0] : id);
  const d = await api('https://api-bc.wtzw.com/api/v2/album/detail?' + query({ album_id: aid, imei_ip: IMEI }));
  const book = (d && d.data && d.data.book) || {};
  const bid = book.id ? String(book.id) : '';
  const lines = []; // {name, eps}

  // 音色表：type5=AI/TTS（优先 10 多角色对话），type3=真人专辑
  let voices = [];
  try {
    const pi = await api('https://api-ks.wtzw.com/api/v1/get-player-info?' + query({ album_id: aid, book_id: aid, imei_ip: IMEI }));
    voices = (pi && pi.data && pi.data.voice_list) || [];
  } catch (e) {}
  const ttsVoice = voices.find(v => String(v.voice_id) === '10' && String(v.voice_type) === '5')
    || voices.find(v => String(v.voice_type) === '5');
  const realVoice = voices.find(v => String(v.voice_type) === '3');

  // 真人专辑链
  const albumAid = realVoice ? String(realVoice.voice_id) : aid;
  try {
    const toc = await api('https://api-ks.wtzw.com/api/v1/album/chapter-list?' + query({ album_id: albumAid, source: '4', imei_ip: IMEI }));
    const cl = (toc && toc.data && (toc.data.chapter_list || toc.data.chapter_lists)) || [];
    if (cl.length) {
      lines.push({
        name: '真人',
        eps: cl.map((t, i) => epName(t, i) + '$A|' + albumAid + '|' + t.id).join('#'),
      });
    }
  } catch (e) {}

  // AI/TTS 链（小说章节表 + listen）
  if (ttsVoice && bid) {
    try {
      const toc = await api('https://xiaoshuo.wtzw.com/api/v1/chapter/chapter-list?' + query({ id: bid, qma: '1', imei_ip: IMEI }));
      const cl = (toc && toc.data && (toc.data.chapter_lists || toc.data.chapter_list)) || [];
      if (cl.length) {
        lines.push({
          name: String(ttsVoice.voice_name || 'AI朗读').replace(/[$#]/g, ' '),
          eps: cl.map((t, i) => epName(t, i) + '$T|' + bid + '|' + t.id + '|' + (t.content_md5 || '') + '|' + ttsVoice.voice_id).join('#'),
        });
      }
    } catch (e) {}
  }

  const remarks = [];
  if (String(book.is_over) === '1') remarks.push('完结');
  else if (String(book.is_over) === '0') remarks.push('连载');
  if (book.chapter_list_desc) remarks.push(strip(book.chapter_list_desc));
  if (book.actors) remarks.push(strip(book.actors));

  return JSON.stringify({
    list: [{
      vod_id: aid,
      vod_name: strip(book.title),
      vod_pic: book.image_link || '',
      vod_remarks: remarks.join(' · '),
      vod_year: '',
      vod_content: strip(book.intro || ''),
      vod_play_from: lines.map(l => l.name).join('$$$'),
      vod_play_url: lines.map(l => l.eps).join('$$$'),
    }],
  });
}

async function play(flag, id, vipFlags) {
  const parts = String(id).split('|');
  let url = '';
  if (parts[0] === 'A') {
    const d = await api('https://api-ks.wtzw.com/api/v1/album/preload-audio-list?' + query({
      album_id: parts[1], chapter_ids: parts[2], imei_ip: IMEI,
    }));
    const l = (d && d.data && (d.data.voice_list || d.data.chapter_list)) || [];
    if (l.length) url = String(l[0].voice_url || '');
  } else if (parts[0] === 'T') {
    const d = await api('https://api-ks.wtzw.com/api/v1/listen/preload-chapter-list?' + query({
      book_id: parts[1], chapter_id: parts[2], voice_id: parts[4] || '8',
      content_md5: parts[3] || '', imei_ip: IMEI,
    }));
    const l = (d && d.data && (d.data.voice_list || d.data.chapter_list)) || [];
    if (l.length) url = String(l[0].voice_url || '');
  }
  if (!url) return JSON.stringify({ parse: 0, url: '' });
  return JSON.stringify({
    parse: 0,
    url,
    header: { 'User-Agent': 'okhttp/4.9.0' },
  });
}

export default { init, home, homeVod, category, detail, play, search };
