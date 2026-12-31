/**
 * Циан — SSR-выдача содержит полный JSON объявлений в window._cianConfig['frontend-serp']:
 *   { key: "initialState", value: { results: { offers: [...] }, ... } }
 * Парсер извлекает initialState (без выполнения JS), берёт results.offers и нормализует.
 * Если initialState не найден (бот-капча/смена вёрстки) — откатывается на разбор HTML (MainPrice).
 */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

function num(v) {
  if (v == null) return 0;
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") return parseFloat(v.replace(/[^\d.,]/g, "").replace(",", ".")) || 0;
  if (typeof v === "object" && v.value != null) return num(v.value);
  return 0;
}

function decodeEntities(value) {
  if (typeof value !== "string") return value;
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&laquo;/g, "«")
    .replace(/&raquo;/g, "»")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function stripTags(html) {
  return decodeEntities(String(html || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

async function fetchHtml(url, attempt = 1) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ru-RU,ru;q=0.9",
        "Cache-Control": "no-cache",
      },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  } catch (e) {
    if (attempt < 2) {
      await new Promise((res) => setTimeout(res, 500));
      return fetchHtml(url, attempt + 1);
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Достаёт сбалансированный JSON-объект/массив сразу после регулярного совпадения markerRe. */
function extractJsonAfter(text, markerRe) {
  const m = markerRe.exec(text);
  if (!m) return null;
  const start = m.index + m[0].length;
  let i = start;
  while (i < text.length && /\s/.test(text[i])) i++;
  const open = text[i];
  if (open !== "{" && open !== "[") return null;
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let j = i; j < text.length; j++) {
    const ch = text[j];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return text.slice(i, j + 1);
    }
  }
  return null;
}

/** Ищет массив объявлений в initialState (results.offers либо первое подходящее). */
function findOffersArray(state) {
  if (!state || typeof state !== "object") return null;
  if (Array.isArray(state?.results?.offers) && state.results.offers.length > 0) {
    return state.results.offers;
  }
  const looksLikeOffer = (x) =>
    x && typeof x === "object" && x.id != null && (x.bargainTerms || x.priceRur || x.totalArea || x.roomsCount != null);
  let best = null;
  const seen = new Set();
  const queue = [{ v: state, depth: 0 }];
  while (queue.length > 0) {
    const { v, depth } = queue.shift();
    if (!v || typeof v !== "object" || seen.has(v) || depth > 6) continue;
    seen.add(v);
    if (Array.isArray(v)) {
      const hits = v.filter(looksLikeOffer).length;
      if (hits >= Math.min(3, v.length) && v.length > 0 && (!best || v.length > best.length)) best = v;
      continue;
    }
    for (const key of Object.keys(v)) {
      const child = v[key];
      if (child && typeof child === "object") queue.push({ v: child, depth: depth + 1 });
    }
  }
  return best;
}

function cleanJk(raw) {
  return String(raw || "")
    .replace(/^ЖК\s*/i, "")
    .replace(/[«»"]/g, "")
    .trim();
}

function normalizeCianOffer(o, cityLabel, host) {
  if (!o || typeof o !== "object") return null;
  const bt = o.bargainTerms || {};
  const price = num(bt.priceRur ?? bt.price ?? o.price);
  const area = num(o.totalArea);
  if (price <= 0 || area <= 0) return null;

  const roomsRaw =
    o.roomsCount != null && o.roomsCount !== "" ? Number(o.roomsCount) : NaN;
  const rooms = Number.isFinite(roomsRaw) && roomsRaw >= 0 ? roomsRaw : null;
  // 0 = данных нет (не подставляем выдуманные этажность/этаж)
  const floor = num(o.floorNumber) || 0;
  const totalFloors = num(o.building?.floorsCount) || num(o.newbuilding?.floorsCount) || 0;

  const geo = o.geo || {};
  const geoParts = Array.isArray(geo.address) ? geo.address : [];
  const districtObj = geoParts.find((g) => g && (g.type === "raion" || g.geoType === "district"));
  const districtName = districtObj?.name ? String(districtObj.name).replace(/^р-н\s*/i, "").trim() : "";

  let addr = String(geo.userInput || geo.name || "").replace(/\s+/g, " ").trim();
  if (!addr) {
    addr = geoParts
      .map((g) => g?.name || g?.fullName || "")
      .filter(Boolean)
      .join(", ");
  }
  if (cityLabel && !addr.toLowerCase().includes(cityLabel.toLowerCase())) {
    addr = addr ? `${cityLabel}, ${addr}` : cityLabel;
  }
  if (!addr) addr = cityLabel || "—";

  const jkRaw = geo.jk?.displayName || geo.jk?.name || o.jk?.displayName || o.jk?.name || "";
  const jk = cleanJk(jkRaw);
  const isNew =
    /newbuilding|newBuilding/i.test(String(o.category || "")) ||
    !!o.fromDeveloper ||
    /новостройк/i.test(String(o.newbuilding?.name || ""));

  const features = [];
  if (isNew) features.push("новостройка");
  if (o.fromDeveloper) features.push("от застройщика");
  if (jk) features.push("ЖК: " + jk);
  if (!isNew) features.push("вторичная недвижимость");
  if (bt.saleType === "fz214") features.push("ДДУ (214-ФЗ)");
  if (bt.mortgageAllowed) features.push("ипотека");

  const photos = Array.isArray(o.photos) ? o.photos : [];
  const images = photos
    .map((p) => (typeof p === "string" ? p : p?.fullUrl || p?.thumbnailUrl || p?.url))
    .filter((u) => typeof u === "string" && u.length > 0)
    .slice(0, 6);

  const id = String(o.id ?? o.offerId ?? "");
  let url = String(o.fullUrl || (id ? `https://${host}.cian.ru/sale/flat/${id}/` : `https://${host}.cian.ru/kupit-kvartiru/`));
  if (url.startsWith("/")) url = "https://" + host + ".cian.ru" + url;
  url = url.split("?")[0];

  const roomsLabel =
    rooms == null ? "Квартира" : rooms === 0 ? "Студия" : `${rooms}-комн. квартира`;
  const floorLabel =
    floor > 0 && totalFloors > 0
      ? `, ${floor}/${totalFloors} эт.`
      : floor > 0
        ? `, ${floor} эт.`
        : "";
  const description =
    String(o.description || "").replace(/\s+/g, " ").trim().slice(0, 400) ||
    `${roomsLabel}, ${area} м²${floorLabel}${jk ? `, ЖК «${jk}»` : ""}`;

  return {
    id: id ? `cian-${id}` : undefined,
    sourceId: id || undefined,
    source: "Циан",
    rooms,
    district: districtName || "—",
    address: addr,
    price,
    area,
    floor,
    totalFloors,
    description,
    features: [...new Set(features)],
    url,
    pricePerMeter: Math.round(price / area),
    images,
    publishedAt: o.publishedDate || o.creationDate || null,
    updatedAt: o.updatedDate || null,
    lat: geo.coordinates?.lat ?? null,
    lon: geo.coordinates?.lng ?? geo.coordinates?.lon ?? null,
    jk: jk || undefined,
    _city: cityLabel || undefined,
  };
}

/** Легаси-фоллбэк: разбор HTML-карточек по data-mark="MainPrice" (если initialState недоступен). */
function parseCianLegacy(html, cityLabel) {
  const s = String(html || "")
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<script[\s\S]*?<\/script>/g, "");
  const segs = s.split(/data-mark="MainPrice"/).slice(1);
  const items = [];
  for (const seg of segs) {
    const priceM = (seg.match(/>([\d][\d\s]{1,11}?)\s*₽</) || [])[1] || "";
    const price = num(priceM);
    if (price <= 0) continue;
    const text = stripTags(seg);
    const params = text.match(/(\d)\s*-\s*комн\.[^,]{0,20}?,\s*([\d.,]+)\s*м²\s*,\s*(\d+)\/(\d+)\s*этаж/);
    const area = params ? num(params[2]) : 0;
    // Без площади объявление бесполезно для фильтров и цены за м² — пропускаем
    if (area <= 0) continue;
    const rooms = params ? parseInt(params[1], 10) : null;
    const floor = params ? parseInt(params[3], 10) : 0;
    const totalFloors = params ? parseInt(params[4], 10) : 0;
    const zhk = (text.match(/ЖК\s*«([^»]+)»/) || [])[1] || "";
    const geoLabels = [...seg.matchAll(/data-name="GeoLabel"[^>]*>\s*([^<]{1,90}?)<\/a>/g)].map((m) => m[1].trim());
    let addr = geoLabels.join(", ");
    if (cityLabel && !addr.toLowerCase().includes(cityLabel.toLowerCase())) addr = addr ? `${cityLabel}, ${addr}` : cityLabel;
    const urlM =
      (seg.match(/href="(https?:\/\/(?:www\.)?[^"]*?(?:\/flats\/|kupit-kvartiru|prodazha)[^"]*?)"/) || [])[1] || "";
    const roomsLabel = rooms == null ? "Квартира" : rooms === 0 ? "Студия" : `${rooms}-комн. квартира`;
    const floorLabel = floor > 0 && totalFloors > 0 ? `, ${floor}/${totalFloors} эт.` : "";
    items.push({
      source: "Циан",
      rooms,
      district: "—",
      address: addr || cityLabel || "—",
      price,
      area,
      floor,
      totalFloors,
      description:
        (text.split("₽/м²")[1] || "").trim().slice(0, 220) ||
        `${roomsLabel}, ${area} м²${floorLabel} на Циан`,
      features: zhk ? ["ЖК: " + zhk] : [],
      url: urlM || "https://www.cian.ru/kupit-kvartiru/",
      pricePerMeter: Math.round(price / area),
      _city: cityLabel || undefined,
    });
  }
  return items;
}

async function parseCian(out, sources, citySlug, cityLabel, host) {
  const label = cityLabel || citySlug || "";
  const sub = host || "www";
  const url = `https://${sub}.cian.ru/kupit-kvartiru/`;
  try {
    const html = await fetchHtml(url);
    const low = html.slice(0, 1200).toLowerCase();
    if (/captcha|антибот|доступ ограничен/.test(low) && !/initialState/.test(html)) {
      throw new Error("антибот-капча Циан");
    }

    let added = 0;
    let offers = null;
    const rawState = extractJsonAfter(html, /["']?key["']?\s*:\s*["']?initialState["']?\s*,\s*["']?value["']?\s*:\s*/);
    if (rawState) {
      try {
        offers = findOffersArray(JSON.parse(rawState));
      } catch {
        offers = null;
      }
    }

    if (offers && offers.length > 0) {
      const seen = new Set();
      for (const o of offers) {
        const key = o?.id ?? o?.offerId;
        if (key != null) {
          if (seen.has(key)) continue;
          seen.add(key);
        }
        const apt = normalizeCianOffer(o, label, sub);
        if (apt) {
          out.push(apt);
          added++;
        }
      }
    } else {
      for (const apt of parseCianLegacy(html, label)) {
        out.push(apt);
        added++;
      }
    }

    if (added === 0) throw new Error("в ответе Циан не найдено объявлений");
    sources["Циан"] = { ok: true, count: added };
  } catch (e) {
    sources["Циан"] = { ok: false, error: e.message || String(e) };
  }
}

module.exports = { parseCian, normalizeCianOffer, findOffersArray, extractJsonAfter, parseCianLegacy };
