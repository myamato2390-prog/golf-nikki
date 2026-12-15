(function (global) {
  'use strict';
  const GN = (global.GolfNikki = global.GolfNikki || {});

  // ゴルフ場・練習場の「地図から登録」
  // - 近くを探す：OpenStreetMap（Overpass API）で現在地のまわりのゴルフ場・練習場を一覧
  // - 名前で探す：OpenStreetMap（Nominatim）で名前検索
  // - リンクを貼る：Google マップ／Apple マップのリンクや「34.12, 133.45」のような座標を読み取る
  // 保存は端末内（kv `placeSpots`）だけ。地図サービスに送るのは「探す」を押したときの現在地か入力した名前だけ。

  const OVERPASS_ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter'
  ];
  const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
  const NEARBY_RADIUS_M = 25000;

  const KIND_LABELS = { course: 'ゴルフ場', range: '練習場', other: 'その他' };

  function toNum(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function validLatLon(lat, lon) {
    return lat !== null && lon !== null && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 && !(lat === 0 && lon === 0);
  }

  function roundCoord(n) {
    return Math.round(n * 1e6) / 1e6;
  }

  function normalizeSpot(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    const name = String(s.name || '').trim();
    let lat = toNum(s.lat);
    let lon = toNum(s.lon);
    if (!validLatLon(lat, lon)) { lat = null; lon = null; }
    const kind = KIND_LABELS[s.kind] ? s.kind : 'other';
    return {
      name,
      kind,
      lat: lat === null ? null : roundCoord(lat),
      lon: lon === null ? null : roundCoord(lon),
      address: String(s.address || '').trim(),
      source: String(s.source || '').trim(),
      osmId: String(s.osmId || '').trim(),
      updatedAt: String(s.updatedAt || '')
    };
  }

  function normalizeSpots(list) {
    const out = [];
    const seen = new Set();
    for (const raw of (Array.isArray(list) ? list : [])) {
      const s = normalizeSpot(raw);
      if (!s.name || seen.has(s.name)) continue;
      seen.add(s.name);
      out.push(s);
    }
    return out;
  }

  function hasCoords(spot) {
    return !!(spot && spot.lat !== null && spot.lon !== null && validLatLon(spot.lat, spot.lon));
  }

  function findSpot(list, name) {
    const key = String(name || '').trim();
    if (!key) return null;
    return (Array.isArray(list) ? list : []).find((s) => s && s.name === key) || null;
  }

  // 同じ名前があれば上書き（座標が無い新情報で座標を消さない）
  function upsertSpot(list, spot) {
    const s = normalizeSpot(Object.assign({}, spot, { updatedAt: new Date().toISOString() }));
    if (!s.name) return normalizeSpots(list);
    const cur = normalizeSpots(list);
    const idx = cur.findIndex((x) => x.name === s.name);
    if (idx === -1) {
      cur.push(s);
    } else {
      const prev = cur[idx];
      cur[idx] = {
        name: s.name,
        kind: s.kind !== 'other' ? s.kind : prev.kind,
        lat: hasCoords(s) ? s.lat : prev.lat,
        lon: hasCoords(s) ? s.lon : prev.lon,
        address: s.address || prev.address,
        source: hasCoords(s) ? s.source : prev.source,
        osmId: hasCoords(s) ? s.osmId : prev.osmId,
        updatedAt: s.updatedAt
      };
    }
    return cur;
  }

  function removeSpot(list, name) {
    return normalizeSpots(list).filter((s) => s.name !== name);
  }

  // バックアップの「足すだけ」：今ある方を優先し、座標の無いものだけ相手の座標で補う
  function mergeSpots(current, incoming) {
    const out = normalizeSpots(current);
    for (const inc of normalizeSpots(incoming)) {
      const idx = out.findIndex((x) => x.name === inc.name);
      if (idx === -1) {
        out.push(inc);
      } else if (!hasCoords(out[idx]) && hasCoords(inc)) {
        out[idx] = Object.assign({}, out[idx], {
          lat: inc.lat, lon: inc.lon, source: inc.source, osmId: inc.osmId,
          kind: out[idx].kind !== 'other' ? out[idx].kind : inc.kind,
          address: out[idx].address || inc.address
        });
      }
    }
    return out;
  }

  function distanceKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const rad = (d) => (d * Math.PI) / 180;
    const dLat = rad(lat2 - lat1);
    const dLon = rad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function guessKindFromName(name) {
    const n = String(name || '');
    if (/練習場|打ちっぱなし|打ちっ放し|ゴルフセンター|ゴルフガーデン|ドライビングレンジ|インドア|ゴルフスタジオ|シミュレーション|driving\s*range/i.test(n)) return 'range';
    if (/カントリー|ＣＣ|\bCC\b|ゴルフクラブ|ゴルフ倶楽部|ゴルフリンクス|ゴルフ場|ゴルフコース|ショートコース|golf\s*(club|course|links)/i.test(n)) return 'course';
    return 'other';
  }

  function classifyOsmTags(tags) {
    const t = tags || {};
    const byName = guessKindFromName(t.name);
    if (t.golf === 'driving_range') return 'range';
    if (t.leisure === 'golf_course') return byName === 'range' ? 'range' : 'course';
    if (t.sport === 'golf') return byName === 'course' ? 'course' : 'range';
    return byName;
  }

  function buildOverpassQuery(lat, lon, radiusM) {
    const r = Math.round(radiusM || NEARBY_RADIUS_M);
    const a = `(around:${r},${lat},${lon})`;
    return `[out:json][timeout:20];(` +
      `nwr["leisure"="golf_course"]["name"]${a};` +
      `nwr["golf"="driving_range"]["name"]${a};` +
      `nwr["leisure"~"^(sports_centre|pitch|sports_hall)$"]["sport"="golf"]["name"]${a};` +
      `);out center tags 120;`;
  }

  function osmAddress(tags) {
    const t = tags || {};
    if (t['addr:full']) return t['addr:full'];
    return [t['addr:province'], t['addr:city'], t['addr:quarter'], t['addr:neighbourhood'], t['addr:block_number'], t['addr:housenumber']]
      .filter(Boolean).join('');
  }

  function parseOverpassResult(json, originLat, originLon) {
    const els = json && Array.isArray(json.elements) ? json.elements : [];
    const byName = new Map();
    for (const el of els) {
      const tags = el.tags || {};
      const name = String(tags['name:ja'] || tags.name || '').trim();
      if (!name) continue;
      const lat = toNum(el.lat !== undefined ? el.lat : el.center && el.center.lat);
      const lon = toNum(el.lon !== undefined ? el.lon : el.center && el.center.lon);
      if (!validLatLon(lat, lon)) continue;
      const item = {
        name,
        kind: classifyOsmTags(tags),
        lat: roundCoord(lat),
        lon: roundCoord(lon),
        address: osmAddress(tags),
        source: 'osm',
        osmId: `${el.type || 'x'}/${el.id}`,
        distanceKm: validLatLon(originLat, originLon) ? +distanceKm(originLat, originLon, lat, lon).toFixed(1) : null
      };
      // ゴルフ場の中にある練習場など、同じ名前は近い方だけ残す
      const prev = byName.get(name);
      if (!prev || (item.distanceKm !== null && prev.distanceKm !== null && item.distanceKm < prev.distanceKm)) {
        byName.set(name, item);
      }
    }
    return Array.from(byName.values()).sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
  }

  function shortenJpAddress(display) {
    // Nominatim の display_name は「名前, 番地, 町, 市, 県, 郵便番号, 日本」の順なので、読みやすく並べ直す
    const parts = String(display || '').split(',').map((s) => s.trim()).filter(Boolean);
    const rest = parts.slice(1).filter((p) => p !== '日本' && !/^\d{3}-?\d{4}$/.test(p));
    return rest.reverse().join(' ');
  }

  function parseNominatimResult(json, originLat, originLon) {
    const list = Array.isArray(json) ? json : [];
    const out = [];
    const seen = new Set();
    for (const r of list) {
      const lat = toNum(r.lat);
      const lon = toNum(r.lon);
      if (!validLatLon(lat, lon)) continue;
      const name = String((r.namedetails && (r.namedetails['name:ja'] || r.namedetails.name)) || r.name || String(r.display_name || '').split(',')[0] || '').trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const tags = {
        name,
        leisure: r.category === 'leisure' ? r.type : '',
        golf: r.category === 'golf' ? r.type : '',
        sport: r.extratags && r.extratags.sport ? r.extratags.sport : ''
      };
      out.push({
        name,
        kind: classifyOsmTags(tags),
        lat: roundCoord(lat),
        lon: roundCoord(lon),
        address: shortenJpAddress(r.display_name),
        source: 'osm',
        osmId: r.osm_type && r.osm_id ? `${r.osm_type}/${r.osm_id}` : '',
        distanceKm: validLatLon(originLat, originLon) ? +distanceKm(originLat, originLon, lat, lon).toFixed(1) : null
      });
    }
    // ゴルフ関連を上に
    const rank = (x) => (x.kind === 'other' ? 1 : 0);
    return out.sort((a, b) => rank(a) - rank(b));
  }

  function safeDecode(s) {
    try { return decodeURIComponent(String(s).replace(/\+/g, ' ')); } catch (_) { return String(s); }
  }

  // Google マップ／Apple マップのリンク・共有文・座標を読み取る
  // 返り値: { lat, lon, name } / { lat:null, lon:null, name, shortLink:true } / null
  function parseMapInput(text) {
    const src = String(text || '').trim();
    if (!src) return null;
    const pick = (a, b) => {
      const lat = toNum(a);
      const lon = toNum(b);
      return validLatLon(lat, lon) ? { lat: roundCoord(lat), lon: roundCoord(lon) } : null;
    };

    let coords = null;
    let m = src.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
    if (m) coords = pick(m[1], m[2]);
    if (!coords) {
      m = src.match(/[?&](?:q|ll|query|sll|daddr|destination|center|coordinate)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(?:\+|%20)?(-?\d+(?:\.\d+)?)/i);
      if (m) coords = pick(m[1], m[2]);
    }
    if (!coords) {
      m = src.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
      if (m) coords = pick(m[1], m[2]);
    }
    if (!coords) {
      const plain = src.replace(/[（(]/g, ' ').replace(/[）)]/g, ' ').replace(/，/g, ',').replace(/．/g, '.');
      // カンマ区切りなら小数1けたから、空白区切りなら小数3けた以上（住所の番地などと間違えないため）
      m = plain.match(/(-?\d{1,2}\.\d+)\s*[,、]\s*(-?\d{1,3}\.\d+)/) ||
        plain.match(/(-?\d{1,2}\.\d{3,})\s+(-?\d{1,3}\.\d{3,})/);
      if (m) coords = pick(m[1], m[2]);
    }

    // 名前：Google の /maps/place/名前/、Apple の q= / name=、共有文の1行目
    let name = '';
    m = src.match(/\/maps\/place\/([^/@?]+)/);
    if (m) name = safeDecode(m[1]);
    if (!name) {
      m = src.match(/maps\.apple\.com\/[^\s]*[?&](?:q|name)=([^&\s]+)/i);
      if (m) {
        const cand = safeDecode(m[1]);
        if (!/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(cand)) name = cand;
      }
    }
    if (!name) {
      const firstLine = src.split(/\r?\n/).map((l) => l.trim()).find((l) => l && !/https?:\/\//i.test(l) && !/^-?\d{1,3}\.\d+\s*[,、\s]\s*-?\d{1,3}\.\d+$/.test(l));
      if (firstLine && firstLine.length <= 40 && !/^〒|^\d{3}-\d{4}/.test(firstLine)) name = firstLine;
    }
    name = name.replace(/\s+/g, ' ').trim();

    if (coords) return { lat: coords.lat, lon: coords.lon, name };
    if (/https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|maps\.apple\/|maps\.apple\.com)/i.test(src) || /https?:\/\//i.test(src)) {
      return { lat: null, lon: null, name, shortLink: true };
    }
    return null;
  }

  function mapLinks(spot) {
    if (!hasCoords(spot)) {
      const q = encodeURIComponent(spot && spot.name ? spot.name : '');
      return {
        apple: `https://maps.apple.com/?q=${q}`,
        google: `https://www.google.com/maps/search/?api=1&query=${q}`
      };
    }
    const ll = `${spot.lat},${spot.lon}`;
    return {
      apple: `https://maps.apple.com/?ll=${ll}&q=${encodeURIComponent(spot.name || '')}`,
      google: `https://www.google.com/maps/search/?api=1&query=${ll}`
    };
  }

  function kindLabel(kind) {
    return KIND_LABELS[kind] || KIND_LABELS.other;
  }

  function kindIcon(kind) {
    return kind === 'course' ? '⛳' : kind === 'range' ? '🏌️' : '📍';
  }

  // ===== 通信 =====
  function ensureOnline() {
    if (global.navigator && global.navigator.onLine === false) {
      throw new Error('オフラインのため地図で探せません（電波のある所で試してください）');
    }
  }

  async function fetchWithTimeout(url, options, ms) {
    const ctrl = global.AbortController ? new global.AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
    try {
      return await fetch(url, Object.assign({}, options || {}, ctrl ? { signal: ctrl.signal } : {}));
    } catch (err) {
      if (err && err.name === 'AbortError') throw new Error('地図サービスの応答がありません（少し待ってもう一度）');
      throw new Error('地図サービスにつながりませんでした');
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function searchNearby(lat, lon, radiusM) {
    ensureOnline();
    const body = 'data=' + encodeURIComponent(buildOverpassQuery(lat, lon, radiusM));
    let lastErr = null;
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const res = await fetchWithTimeout(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
          body
        }, 25000);
        if (!res.ok) {
          lastErr = new Error(res.status === 429 || res.status === 504
            ? '地図サービスが混み合っています（少し待ってもう一度）'
            : `地図サービスのエラー (${res.status})`);
          continue;
        }
        return parseOverpassResult(await res.json(), lat, lon);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('近くの場所を探せませんでした');
  }

  async function searchByName(query, originLat, originLon) {
    ensureOnline();
    const q = String(query || '').trim();
    if (q.length < 2) throw new Error('名前を2文字以上入れてください');
    const params = new URLSearchParams({
      format: 'jsonv2',
      q,
      countrycodes: 'jp',
      'accept-language': 'ja',
      limit: '15',
      namedetails: '1',
      extratags: '1'
    });
    const res = await fetchWithTimeout(`${NOMINATIM_URL}?${params.toString()}`, { headers: { Accept: 'application/json' } }, 15000);
    if (!res.ok) {
      throw new Error(res.status === 429 ? '地図サービスが混み合っています（少し待ってもう一度）' : `地図サービスのエラー (${res.status})`);
    }
    return parseNominatimResult(await res.json(), originLat, originLon);
  }

  function getPrecisePosition() {
    return new Promise((resolve, reject) => {
      if (!global.navigator || !global.navigator.geolocation) {
        reject(new Error('位置情報が使えないブラウザです'));
        return;
      }
      global.navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy }),
        (err) => reject(new Error(err && err.code === 1
          ? '位置情報が許可されていません（iPhone の設定 → Safari → 位置情報）'
          : '現在地を取得できませんでした')),
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
      );
    });
  }

  GN.places = {
    KIND_LABELS,
    normalizeSpot,
    normalizeSpots,
    hasCoords,
    findSpot,
    upsertSpot,
    removeSpot,
    mergeSpots,
    distanceKm,
    guessKindFromName,
    classifyOsmTags,
    buildOverpassQuery,
    parseOverpassResult,
    parseNominatimResult,
    parseMapInput,
    mapLinks,
    kindLabel,
    kindIcon,
    searchNearby,
    searchByName,
    getPrecisePosition
  };
})(window);
