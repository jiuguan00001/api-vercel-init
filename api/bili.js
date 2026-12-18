// Vercel Serverless Function: api/bili.js
// Put this file into your forked api-vercel-init repo at: api/bili.js
// Vercel will auto-deploy it to: https://<your-domain>.vercel.app/api/bili

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Bili-Cookie');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function getCookie(req) {
  const fromHeader = req.headers['x-bili-cookie'];
  if (fromHeader && typeof fromHeader === 'string') return fromHeader.trim();
  const fromQuery = req.query?.cookie;
  if (fromQuery && typeof fromQuery === 'string') return fromQuery.trim();
  return '';
}

function extractCookieHeader(headers) {
  let raw = [];
  if (typeof headers.getSetCookie === 'function') {
    raw = headers.getSetCookie();
  } else {
    const single = headers.get('set-cookie');
    if (single) raw = single.split(/,(?=\s*[A-Za-z0-9_-]+=)/);
  }
  const pairs = [];
  for (const item of raw) {
    const part = String(item).split(';')[0].trim();
    if (part && part.includes('=')) pairs.push(part);
  }
  return pairs.join('; ');
}

function decodeXmlEntities(s) {
  return String(s || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

async function biliFetchJson(url, cookie = '', referer = 'https://www.bilibili.com/') {
  const headers = {
    'User-Agent': UA,
    Referer: referer,
    Accept: 'application/json, text/plain, */*',
  };
  if (cookie) headers.Cookie = cookie;
  const resp = await fetch(url, { headers });
  const text = await resp.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch (_) {
    json = { code: resp.status, message: 'Non-JSON response', raw: text.slice(0, 300) };
  }
  return { resp, json };
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const action = String(req.query?.action || 'ping').trim();
  const cookie = getCookie(req);

  try {
    if (action === 'ping') {
      return res.status(200).json({ ok: true, service: 'bili-proxy', version: '1.0.0' });
    }

    if (action === 'qr_gen') {
      const { json } = await biliFetchJson(
        'https://passport.bilibili.com/x/passport-login/web/qrcode/generate',
        '',
        'https://passport.bilibili.com/'
      );
      return res.status(200).json(json);
    }

    if (action === 'qr_poll') {
      const key = String(req.query?.key || '').trim();
      if (!key) return res.status(400).json({ code: -1, message: 'missing key' });
      const { resp, json } = await biliFetchJson(
        `https://passport.bilibili.com/x/passport-login/web/qrcode/poll?qrcode_key=${encodeURIComponent(key)}`,
        '',
        'https://passport.bilibili.com/'
      );
      let outCookie = extractCookieHeader(resp.headers);
      if (!outCookie && json?.data?.url) {
        try {
          const u = new URL(json.data.url);
          const keys = ['DedeUserID', 'DedeUserID__ckMd5', 'SESSDATA', 'bili_jct', 'sid'];
          const pairs = keys
            .filter((k) => u.searchParams.get(k))
            .map((k) => `${k}=${u.searchParams.get(k)}`);
          if (pairs.length) outCookie = pairs.join('; ');
        } catch (_) {}
      }
      return res.status(200).json({ ...json, cookie: outCookie });
    }

    if (action === 'nav') {
      const { json } = await biliFetchJson('https://api.bilibili.com/x/web-interface/nav', cookie);
      return res.status(200).json(json);
    }

    if (action === 'feed') {
      const { json } = await biliFetchJson(
        'https://api.bilibili.com/x/web-interface/index/top/rcmd?fresh_type=3&version=1&ps=18',
        cookie
      );
      if (json?.code === 0 && Array.isArray(json?.data?.item) && json.data.item.length) {
        return res.status(200).json(json);
      }
      const pop = await biliFetchJson('https://api.bilibili.com/x/web-interface/popular?ps=20&pn=1', cookie);
      return res.status(200).json(pop.json);
    }

    if (action === 'popular') {
      const pn = Number(req.query?.pn) || 1;
      const { json } = await biliFetchJson(
        `https://api.bilibili.com/x/web-interface/popular?ps=20&pn=${pn}`,
        cookie
      );
      return res.status(200).json(json);
    }

    if (action === 'dynamic') {
      if (!cookie) return res.status(401).json({ code: -101, message: '请先扫码登录 B 站' });
      const { json } = await biliFetchJson(
        'https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/all?type=video',
        cookie,
        'https://t.bilibili.com/'
      );
      return res.status(200).json(json);
    }

    if (action === 'search') {
      const keyword = String(req.query?.keyword || '').trim();
      if (!keyword) return res.status(400).json({ code: -1, message: 'missing keyword' });
      const page = Number(req.query?.page) || 1;
      const { json } = await biliFetchJson(
        `https://api.bilibili.com/x/web-interface/search/type?search_type=video&page=${page}&keyword=${encodeURIComponent(keyword)}`,
        cookie,
        'https://search.bilibili.com/'
      );
      return res.status(200).json(json);
    }

    if (action === 'view') {
      const bvid = String(req.query?.bvid || '').trim();
      if (!bvid) return res.status(400).json({ code: -1, message: 'missing bvid' });
      const { json } = await biliFetchJson(
        `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`,
        cookie
      );
      return res.status(200).json(json);
    }

    if (action === 'reply') {
      const oid = String(req.query?.oid || '').trim();
      const sort = String(req.query?.sort || '2');
      const pn = Number(req.query?.pn) || 1;
      if (!oid) return res.status(400).json({ code: -1, message: 'missing oid' });
      const { json } = await biliFetchJson(
        `https://api.bilibili.com/x/v2/reply?type=1&oid=${encodeURIComponent(oid)}&sort=${encodeURIComponent(sort)}&pn=${pn}&ps=20`,
        cookie
      );
      return res.status(200).json(json);
    }

    if (action === 'danmaku') {
      const cid = String(req.query?.cid || '').trim();
      if (!cid) return res.status(400).json({ code: -1, message: 'missing cid' });
      const resp = await fetch(`https://api.bilibili.com/x/v1/dm/list.so?oid=${encodeURIComponent(cid)}`, {
        headers: { 'User-Agent': UA, Referer: 'https://www.bilibili.com/' },
      });
      const xml = await resp.text();
      const list = [];
      const re = /<d p="([^"]+)">([\s\S]*?)<\/d>/g;
      let m;
      while ((m = re.exec(xml)) !== null) {
        const parts = m[1].split(',');
        const time = Number(parts[0]) || 0;
        const text = decodeXmlEntities(m[2]).trim();
        if (text) list.push({ time, text });
      }
      list.sort((a, b) => a.time - b.time);
      return res.status(200).json({ code: 0, count: list.length, list: list.slice(0, 600) });
    }

    if (action === 'live_list') {
      if (!cookie) return res.status(401).json({ code: -101, message: '请先扫码登录 B 站' });
      const { json } = await biliFetchJson(
        'https://api.live.bilibili.com/xlive/web-ucenter/user/following?page=1&page_size=24&ignoreRecord=1&hit_ab=true',
        cookie,
        'https://live.bilibili.com/'
      );
      return res.status(200).json(json);
    }

    return res.status(404).json({ code: -404, message: `Unknown action: ${action}` });
  } catch (err) {
    return res.status(500).json({ code: -500, message: err?.message || 'Internal error' });
  }
}
