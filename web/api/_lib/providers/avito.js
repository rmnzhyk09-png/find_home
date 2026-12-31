/**
 * Авито — SSR-выдача карточек объявлений (schema.org Product в HTML).
 * Серверные запросы часто упираются в антибот (429/439/captcha) — в этом случае
 * источник честно помечается ok:false, остальные площадки продолжают работать.
 * Карточка: <div data-marker="item" data-item-id="..."> c <a itemprop="url" data-marker="item-title">,
 * <meta itemprop="price" content="...">, блоком data-marker="item-address" и фото.
 */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

function num(v) {
  if (v == null) return 0;
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") return parseFloat(v.replace(/[^\d.,]/g, "").replace(",", ".")) || 0;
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

function parseTitle(title) {
  const t = String(title || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  let m = t.match(/(\d+)\s*-\s*к\.?\s*квартира,?\s*([\d.,]+)\s*м²,?\s*(\d+)\s*\/\s*(\d+)\s*эт/i);
  if (m) {
    return { rooms: parseInt(m[1], 10), area: num(m[2]), floor: parseInt(m[3], 10), totalFloors: parseInt(m[4], 10) };
  }
  m = t.match(/студи[яю],?\s*([\d.,]+)\s*м²(?:,?\s*(\d+)\s*\/\s*(\d+)\s*эт)?/i);
  if (m) {
    return { rooms: 0, area: num(m[1]), floor: m[2] ? parseInt(m[2], 10) : 0, totalFloors: m[3] ? parseInt(m[3], 10) : 0 };
  }
  m = t.match(/(\d+)\s*-?\s*комн\.?\s*квартира,?\s*([\d.,]+)\s*м²/i);
  if (m) {
    return { rooms: parseInt(m[1], 10), area: num(m[2]), floor: 0, totalFloors: 0 };
  }
  const areaOnly = t.match(/([\d.,]+)\s*м²/);
  return { rooms: null, area: areaOnly ? num(areaOnly[1]) : 0, floor: 0, totalFloors: 0 };
}

function normalizeAvitoCard(chunk, cityLabel) {
  const idM = chunk.match(/data-item-id="(\d+)"/);
  const id = idM ? idM[1] : "";
  let url = "";
  const titleAnchor = chunk.match(/data-marker="item-title"[^>]*href="([^"]+)"/) || chunk.match(/href="([^"]+)"[^>]*data-marker="item-title"/);
  const urlProp = chunk.match(/itemprop="url"[^>]*href="([^"]+)"/) || chunk.match(/href="([^"]+)"[^>]*itemprop="url"/);
  url = titleAnchor?.[1] || urlProp?.[1] || "";
  if (url) {
    url = decodeEntities(url).split("?")[0];
    if (url.startsWith("/")) url = "https://www.avito.ru" + url;
  }
  if (!id && !url) return null;

  const titleAttr = chunk.match(/data-marker="item-title"[^>]*title="([^"]+)"/) || chunk.match(/title="([^"]+)"[^>]*data-marker="item-title"/);
  let title = titleAttr ? decodeEntities(titleAttr[1]) : "";
  if (!title) {
    const a = chunk.match(/data-marker="item-title"[^>]*>([\s\S]*?)<\/a>/);
    title = stripTags(a?.[1] || "");
  }
  const parsed = parseTitle(title);

  const priceM =
    chunk.match(/itemprop="price"[^>]*content="(\d+)"/) ||
    chunk.match(/content="(\d+)"[^>]*itemprop="price"/) ||
    chunk.match(/data-marker="item-price"[^>]*>([\s\S]*?)<\/p>/);
  let price = priceM ? num(priceM[1].replace(/<[^>]+>/g, " ")) : 0;
  if (price <= 0) {
    const pText = stripTags(priceM?.[1] || "");
    price = num(pText);
  }
  if (price <= 0) return null;

  let area = parsed.area;
  let rooms = parsed.rooms;
  if (area <= 0 || rooms == null) {
    const text = stripTags(chunk);
    if (area <= 0) {
      const am = text.match(/([\d.,]+)\s*м²/);
      if (am) area = num(am[1]);
    }
    if (rooms == null) {
      const rm = text.match(/(\d+)\s*-\s*к\.\s*квартира/i);
      const sm = /студи/i.test(text);
      // Если комнатность не распознана — оставляем null, а не выдумываем 1
      rooms = sm ? 0 : rm ? parseInt(rm[1], 10) : null;
    }
  }
  // Без площади объявление бесполезно для фильтров и цены за м² — пропускаем
  if (area <= 0) return null;

  // 0 = данных нет (не подставляем выдуманные этажность/этаж)
  const floor = parsed.floor || 0;
  const totalFloors = parsed.totalFloors || 0;

  // Адрес/ЖК из блока item-address (вёрстка Авито меняется — берём аккуратный фрагмент текста)
  let addr = "";
  const addrIdx = chunk.indexOf('data-marker="item-address"');
  if (addrIdx >= 0) {
    const tagEnd = chunk.indexOf('>', addrIdx);
    const tail = tagEnd >= 0 ? chunk.slice(tagEnd + 1) : "";
    const endMark = tail.search(/data-marker="item-(?!address)|data-marker="item-title"|<\/div>\s*<\/div>\s*<div[^>]+data-marker="item-/);
    const seg = endMark > 0 ? tail.slice(0, endMark) : tail.slice(0, 3500);
    addr = stripTags(seg)
      .replace(/\s*\d,\d\s*·\s*\d+\s*отзыв\w*/gi, " ")
      .replace(/\s*·\s*/g, ", ")
      .replace(/,\s*,/g, ",")
      .trim()
      .slice(0, 160);
  }
  if (!addr) addr = cityLabel || "—";
  if (cityLabel && !addr.toLowerCase().includes(cityLabel.toLowerCase())) {
    addr = cityLabel + ", " + addr;
  }

  // Фото: ищем внутри блока фото карточки, иначе первое изображение с img.avito.st
  let img = "";
  const photoIdx = chunk.indexOf('data-marker="item-photo"');
  const photoScope = photoIdx >= 0 ? chunk.slice(photoIdx, photoIdx + 6000) : chunk.slice(0, 8000);
  const imgM =
    photoScope.match(/<img[^>]+src="(https:\/\/[^"]+)"/) ||
    photoScope.match(/<img[^>]+data-src="(https:\/\/[^"]+)"/) ||
    chunk.match(/<img[^>]+src="(https:\/\/[^"]*img\.avito\.st[^"]+)"/);
  if (imgM) img = decodeEntities(imgM[1]);

  const roomsLabel =
    rooms == null ? "Квартира" : rooms === 0 ? "Студия" : `${rooms}-комн. квартира`;
  const floorLabel =
    floor > 0 && totalFloors > 0
      ? `, ${floor}/${totalFloors} эт.`
      : floor > 0
        ? `, ${floor} эт.`
        : "";
  const description = `${roomsLabel}, ${area} м²${floorLabel} на Авито`;

  return {
    id: id ? `avito-${id}` : undefined,
    sourceId: id || undefined,
    source: "Авито",
    rooms,
    district: "—",
    address: addr,
    price,
    area,
    floor,
    totalFloors,
    description,
    features: [],
    url: url || "https://www.avito.ru/",
    pricePerMeter: Math.round(price / area),
    images: img ? [img] : [],
    publishedAt: null,
    updatedAt: null,
    _city: cityLabel || undefined,
  };
}

function parseAvitoHtml(html, cityLabel) {
  const text = String(html || "");
  const starts = [];
  const re = /data-marker="item"(?=[\s>])/g;
  let m;
  while ((m = re.exec(text)) !== null) starts.push(m.index);
  if (starts.length === 0) return [];
  const items = [];
  const seen = new Set();
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i];
    // начало карточки — немного назад до открывающего <div ... data-marker="item"
    const chunk = text.slice(start, starts[i + 1] ?? Math.min(text.length, start + 60000));
    const apt = normalizeAvitoCard(chunk, cityLabel);
    if (!apt) continue;
    const key = apt.sourceId || apt.url;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(apt);
  }
  return items;
}

async function parseAvito(out, sources, citySlug, cityLabel, avitoSlug) {
  const label = cityLabel || citySlug || "Москва";
  const slug = avitoSlug || "moskva";
  const url = `https://www.avito.ru/${slug}/kvartiry/prodam`;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    let r;
    try {
      r = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          "User-Agent": UA,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "ru-RU,ru;q=0.9",
          "Cache-Control": "no-cache",
        },
      });
    } finally {
      clearTimeout(timer);
    }
    const status = r.status;
    const html = await r.text();
    if (status === 429 || status === 439 || /too-many-requests|Доступ ограничен|firewall|captcha/i.test(html.slice(0, 4000))) {
      throw new Error(`антибот-защита Авито (HTTP ${status})`);
    }
    if (!r.ok) throw new Error(`HTTP ${status}`);

    const items = parseAvitoHtml(html, label);
    for (const apt of items) out.push(apt);
    if (items.length === 0) throw new Error("в ответе Авито не найдено карточек объявлений");
    sources["Авито"] = { ok: true, count: items.length };
  } catch (e) {
    sources["Авито"] = { ok: false, error: e.message || String(e) };
  }
}

module.exports = { parseAvito, parseAvitoHtml, normalizeAvitoCard, parseTitle };
