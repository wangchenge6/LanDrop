// LanDrop 官网 Worker：/api/latest 读取 GitHub Releases（不走 API，避免匿名限流）
// 结果放入 Worker Cache API 缓存（120 秒），对外响应 no-store，避免 CDN / 浏览器长缓存。
const REPO = "wangchenge6/LanDrop";
const CACHE_TTL = 120;

function jsonOut(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "Pragma": "no-cache",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

function unescapeXml(s) {
  return String(s || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function parseLatestAtom(xml, preferTag = "") {
  const entries = [...String(xml).matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => m[1]);
  if (!entries.length) throw new Error("no release entry");

  let entry = entries[0];
  if (preferTag) {
    const hit = entries.find((e) => e.includes(`/releases/tag/${preferTag}"`));
    if (hit) entry = hit;
  }

  const linkHref = (entry.match(/<link[^>]*rel="alternate"[^>]*href="([^"]+)"/) || [])[1] || "";
  const tagMatch = linkHref.match(/\/releases\/tag\/([^/?#"]+)/);
  const tagName = tagMatch ? tagMatch[1] : "";
  if (!tagName) throw new Error("no release tag");
  const tag = tagName.replace(/^v/i, "");

  const updated = (entry.match(/<updated>([^<]+)<\/updated>/) || [])[1] || "";
  const title = unescapeXml((entry.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "");
  const rawContent = (entry.match(/<content type="html">([\s\S]*?)<\/content>/) || [])[1] || "";
  const content = unescapeXml(rawContent);

  // 发布说明里的 SHA-256 表格：每行依次为 文件名 / 平台 / 大小 / SHA-256
  const parsed = {};
  // 只解析表格行（<tr>...</tr>）内的文件名，避免命中正文里的命令示例。
  for (const rowMatch of content.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const row = rowMatch[1];
    const name = (row.match(/<code>([^<\s\/\\=]+\.(?:exe|apk|deb|AppImage))<\/code>/i) || [])[1];
    if (!name) continue;
    const sha = (row.match(/\b([0-9a-fA-F]{64})\b/) || [])[1];
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1].replace(/<[^>]+>/g, "").trim());
    let size = 0;
    for (const c of cells) {
      const digits = c.replace(/[^\d]/g, "");
      if (/^[\d,]+\s*(字节|bytes?|B)?$/i.test(c) && digits) { size = Number(digits); break; }
    }
    parsed[name] = { name, size, sha256: sha ? sha.toLowerCase() : undefined };
  }

  const pick = (re, fallbackName) => {
    const name = Object.keys(parsed).find((n) => re.test(n)) || fallbackName;
    const p = parsed[name] || {};
    return {
      name,
      size: p.size || 0,
      url: `https://github.com/${REPO}/releases/download/${encodeURIComponent(tagName)}/${encodeURIComponent(name)}`,
      ...(p.sha256 ? { sha256: p.sha256 } : {}),
    };
  };

  const assets = [
    pick(/\.exe$/i, `LanDrop-${tag}-x64.exe`),
    pick(/\.apk$/i, `LanDrop-${tag}-universal.apk`),
    pick(/\.deb$/i, `LanDrop-${tag}-amd64.deb`),
    pick(/\.AppImage$/i, `LanDrop-${tag}-amd64.AppImage`),
  ];

  return {
    tag,
    tagName,
    name: title || `LanDrop ${tagName}`,
    htmlUrl: linkHref || `https://github.com/${REPO}/releases/tag/${tagName}`,
    publishedAt: updated,
    assets,
  };
}

async function resolveLatestTag() {
  try {
    const res = await fetch(`https://github.com/${REPO}/releases/latest`, {
      method: "GET",
      redirect: "manual",
      headers: { "User-Agent": "landrop-site-worker" },
    });
    const loc = res.headers.get("location") || "";
    const m = loc.match(/\/releases\/tag\/([^/?#]+)/);
    if (m) return decodeURIComponent(m[1]);
  } catch {}
  return "";
}

async function fillMissingSizes(assets) {
  await Promise.all(assets.map(async (a) => {
    if (a.size > 0) return;
    try {
      const res = await fetch(a.url, {
        method: "HEAD",
        redirect: "follow",
        headers: { "User-Agent": "landrop-site-worker" },
        cf: { cacheTtl: CACHE_TTL, cacheEverything: true },
      });
      const len = Number(res.headers.get("content-length") || 0);
      if (len > 0) a.size = len;
    } catch {}
  }));
  return assets;
}

async function fetchLatest() {
  const [preferTag, atomRes] = await Promise.all([
    resolveLatestTag(),
    fetch(`https://github.com/${REPO}/releases.atom`, {
      headers: {
        "User-Agent": "landrop-site-worker",
        "Accept": "application/atom+xml, application/xml, text/xml",
      },
      cf: { cacheTtl: CACHE_TTL, cacheEverything: true },
    }),
  ]);
  if (!atomRes.ok) throw new Error(`github atom ${atomRes.status}`);
  const data = parseLatestAtom(await atomRes.text(), preferTag);
  await fillMissingSizes(data.assets);
  return data;
}

export { parseLatestAtom };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/latest" || url.pathname === "/api/release") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return jsonOut({ error: "method not allowed" }, 405);
      }
      const cache = caches.default;
      const cacheKey = new Request(new URL("/api/release", url.origin).toString(), { method: "GET" });
      const cached = await cache.match(cacheKey);
      if (cached) {
        try { return jsonOut(await cached.json()); } catch {}
      }
      try {
        const data = await fetchLatest();
        const cacheResp = new Response(JSON.stringify(data), {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": `public, max-age=${CACHE_TTL}`,
            "Access-Control-Allow-Origin": "*",
          },
        });
        ctx.waitUntil(cache.put(cacheKey, cacheResp));
        return jsonOut(data);
      } catch (err) {
        return jsonOut({ error: String((err && err.message) || err) }, 502);
      }
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("Not found", { status: 404 });
  },
};
