/**
 * ДомКлик — публичный SEARCH_BFF (reverse-api-engineer):
 *   1) GET /api/suggester/v1?text=<город>&searched_types=cities  → guid города
 *   2) GET /api/offers/v1?address=<guid>&deal_type=sale&category=living&offer_type=flat&limit=20&offset=N
 * BFF не требует Qrator-cookie и доступен с серверлесс-функций (в отличие от HTML domclick.ru).
 */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/128.0 Safari/537.36";

const BFF = "https://bff-search-web.domclick.ru";
const HEADERS = {
  "User-Agent": UA,
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "ru-RU,ru;q=0.9",
  Origin: "https://domclick.ru",
  Referer: "https://domclick.ru/",
};

const PAGE_SIZE = 20;
const MAX_OFFERS = 40;
const guidCache = new Map();

function num(v) {
  if (v == null) return 0;
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") return parseFloat(v.replace(/[^\d.,]/g, "").replace(",", ".")) || 0;
  if (typeof v === "object" && v.value != null) return num(v.value);
  return 0;
}

function safeJson(value) {
  if (!value) return null;
  if (typeof value === "object") return value;
  if (typeof value !== "string") return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

async function getJson(url, timeout = 9000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, { headers: HEADERS, signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

async function resolveCityGuid(cityLabel) {
  const key = String(cityLabel || "").toLowerCase().trim();
  if (!key) return null;
  if (guidCache.has(key)) return guidCache.get(key);
  const url = `${BFF}/api/suggester/v1?text=${encodeURIComponent(cityLabel)}&searched_types=cities&limit=10`;
  const data = await getJson(url);
  const groups = Array.isArray(data?.result) ? data.result : [];
  const items = groups.flatMap((g) => (Array.isArray(g?.items) ? g.items : []));
  const norm = (s) => String(s || "").toLowerCase().replace(/ё/g, "е").trim();
  const found =
    items.find((it) => norm(it.title) === norm(cityLabel)) ||
    items.find((it) => norm(it.title).startsWith(norm(cityLabel))) ||
    items[0];
  const guid = found?.guid || null;
  if (guid) guidCache.set(key, guid);
  return guid;
}

async function fetchPage(guid, offset) {
  const qs = new URLSearchParams({
    address: guid,
    deal_type: "sale",
    category: "living",
    offer_type: "flat",
    limit: String(PAGE_SIZE),
    offset: String(offset),
  });
  const data = await getJson(`${BFF}/api/offers/v1?${qs.toString()}`);
  return Array.isArray(data?.result?.items) ? data.result.items : [];
}

function normalizeDomClick(o, cityLabel) {
  if (!o || typeof o !== "object") return null;
  const price = num(o.price);
  const oi = o.objectInfo || {};
  const area = num(oi.area);
  if (price <= 0 || area <= 0) return null;

  const roomsRaw = oi.rooms != null && oi.rooms !== "" ? Number(oi.rooms) : NaN;
  const rooms = Number.isFinite(roomsRaw) && roomsRaw >= 0 ? roomsRaw : null;
  // 0 = данных нет (не подставляем выдуманные этажность/этаж)
  const floor = num(oi.floor) || 0;
  const totalFloors = num(o.house?.floors) || 0;

  let addr = String(o.address?.displayName || "").replace(/\s+/g, " ").trim();
  if (cityLabel && !addr.toLowerCase().includes(cityLabel.toLowerCase())) {
    addr = addr ? `${cityLabel}, ${addr}` : cityLabel;
  }
  if (!addr) addr = cityLabel || "—";

  const features = [];
  const jk = o.flatComplex?.name
    ? String(o.flatComplex.name).replace(/^ЖК\s*/i, "").replace(/[«»"]/g, "").trim()
    : "";
  if (jk) features.push("ЖК: " + jk);
  const buildYear = num(o.house?.buildYear);
  if (buildYear >= new Date().getFullYear() - 2) features.push("новостройка");
  if (o.isOwner) {
    features.push("от собственника");
    features.push("без комиссии");
  } else {
    const seller = safeJson(o.seller);
    const agent = seller?.agent;
    if (agent?.isAgency) features.push("агентство");
    else if (agent?.isAgent || agent?.isOwner === false) features.push("риелтор");
  }
  if (o.isRosreestrApproved) features.push("проверено Росреестром");
  const sub = Array.isArray(o.address?.subways) ? o.address.subways[0] : null;
  if (sub?.name) {
    const t = num(sub.remoteness?.time);
    features.push(`метро: ${sub.name}${t > 0 ? ` (${t} мин)` : ""}`);
  }

  const photos = Array.isArray(o.photos) ? o.photos : [];
  const images = photos
    .map((p) => (typeof p === "string" ? p : p?.url))
    .filter((u) => typeof u === "string" && u.length > 0)
    .slice(0, 6)
    .map((u) => (u.startsWith("http") ? u : `https://img.dmclk.ru/c960x640q80${u.startsWith("/") ? "" : "/"}${u}`));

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

  const id = o.id != null ? String(o.id) : "";
  const url = o.path || (id ? `https://domclick.ru/card/sale__flat__${id}` : "https://domclick.ru/");

  return {
    id: id ? `domclick-${id}` : undefined,
    sourceId: id || undefined,
    source: "ДомКлик",
    rooms,
    district: o.address?.districtName || "—",
    address: addr,
    price,
    area,
    floor,
    totalFloors,
    description,
    features: [...new Set(features)],
    url,
    pricePerMeter: num(o.squarePrice) || Math.round(price / area),
    images,
    isOwner: !!o.isOwner,
    verified: !!o.isRosreestrApproved,
    publishedAt: o.publishedDate || null,
    updatedAt: o.updatedDate || null,
    lat: o.location?.lat ?? null,
    lon: o.location?.lon ?? null,
    jk: jk || undefined,
    subway: sub?.name || undefined,
    _city: cityLabel || undefined,
  };
}

/**
 * Парсит выдачу ДомКлик через SEARCH_BFF.
 * @param {Array} out общий массив результатов
 * @param {Object} sources статусы источников
 * @param {string} citySlug slug города (для совместимости)
 * @param {string} cityLabel название города на русском
 */
async function parseDomClick(out, sources, citySlug, cityLabel) {
  const label = cityLabel || citySlug || "Москва";
  try {
    const guid = await resolveCityGuid(label);
    if (!guid) throw new Error(`город не найден в геосервисе ДомКлик: ${label}`);

    const offsets = [0, PAGE_SIZE];
    const settled = await Promise.allSettled(offsets.map((off) => fetchPage(guid, off)));
    const raw = [];
    for (const s of settled) {
      if (s.status === "fulfilled" && Array.isArray(s.value)) raw.push(...s.value);
    }
    if (raw.length === 0) {
      const firstErr = settled.find((s) => s.status === "rejected");
      if (firstErr) throw new Error(firstErr.reason?.message || "BFF недоступен");
    }

    const seen = new Set();
    let added = 0;
    for (const rawItem of raw) {
      const o = rawItem;
      if (!o || seen.has(o.id)) continue;
      seen.add(o.id);
      const apt = normalizeDomClick(o, label);
      if (apt) {
        out.push(apt);
        added++;
      }
      if (added >= MAX_OFFERS) break;
    }
    sources["ДомКлик"] = { ok: true, count: added };
  } catch (e) {
    sources["ДомКлик"] = { ok: false, error: e.message || String(e) };
  }
}

module.exports = { parseDomClick, normalizeDomClick, resolveCityGuid };
