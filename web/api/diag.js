/**
 * GET /api/diag?city=novosibirsk — диагностика доступности источников с текущего рантайма
 * (Vercel serverless / локально). По каждому парсеру показывает время, ok, count/error и пример.
 */
const parser = require("./_lib/parser");

const PROBES = [
  ["ДомКлик", (out, sources, city) => parser.parseDomClickSource(out, sources, city)],
  ["Циан", (out, sources, city) => parser.parseCian(out, sources, city)],
  ["Авито", (out, sources, city) => parser.parseAvito(out, sources, city)],
  ["M2.ru", (out, sources, city) => parser.parseM2(out, sources, city)],
  ["Дом.РФ", (out, sources, city) => parser.parseDomRf(out, sources, city)],
];

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();

  try {
    const url = new URL(req.url, "http://localhost");
    const city = (url.searchParams.get("city") || "novosibirsk").replace(/[^a-z-]/g, "");
    const started = Date.now();

    const settled = await Promise.all(
      PROBES.map(async ([name, fn]) => {
        const out = [];
        const sources = {};
        const t0 = Date.now();
        try {
          await fn(out, sources, city);
        } catch (e) {
          sources[name] = { ok: false, error: e.message || String(e) };
        }
        const st = sources[name] || { ok: false, error: "нет результата" };
        const sample = out[0]
          ? {
              source: out[0].source,
              rooms: out[0].rooms,
              address: out[0].address,
              price: out[0].price,
              area: out[0].area,
              images: (out[0].images || []).length,
            }
          : null;
        return [name, { ...st, ms: Date.now() - t0, sample }];
      })
    );

    const sources = Object.fromEntries(settled);
    res.status(200).json({
      city,
      cityName: parser.cityName(city),
      node: process.version,
      region: process.env.VERCEL_REGION || "local",
      ms: Date.now() - started,
      checkedAt: new Date().toISOString(),
      sources,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
