(function (global) {
  'use strict';
  const GN = (global.GolfNikki = global.GolfNikki || {});

  function createDefaultClubBag() {
    return {
      clubs: [
        { name: '1W', active: true, carry: 200, note: '8割スイングでフェアウェイ狙い' },
        { name: '5W', active: true, carry: 175, note: '狭いホールのティーショットにも' },
        { name: '4U', active: true, carry: 158, note: 'ラフや長い2打目の救世主' },
        { name: '6I', active: true, carry: 145, note: '' },
        { name: '7I', active: true, carry: 135, note: '基準アイアン・困ったらコレ' },
        { name: '8I', active: true, carry: 124, note: '' },
        { name: '9I', active: true, carry: 112, note: '' },
        { name: 'PW', active: true, carry: 100, note: '花道からの転がしにも最強' },
        { name: 'AW', active: true, carry: 85, note: '50〜85ydの主役' },
        { name: 'SW', active: true, carry: 65, note: 'バンカー・高い球用' },
        { name: 'PT', active: true, carry: 0, note: 'グリーン周りの転がし（パター寄せ）' }
      ],
      wedges: {
        PW: { small8_4: 35, half9_3: 70, full10_2: 100 },
        AW: { small8_4: 30, half9_3: 58, full10_2: 85 },
        SW: { small8_4: 20, half9_3: 45, full10_2: 65 }
      },
      courseRules: GN.model.GAME_PLAN_RULES.slice()
    };
  }

  function normalizeClubBag(raw) {
    const def = createDefaultClubBag();
    if (!raw || typeof raw !== 'object') return def;

    const rawClubs = Array.isArray(raw.clubs) ? raw.clubs : def.clubs;
    const clubs = rawClubs
      .filter((c) => c && typeof c === 'object' && GN.model.safeStr(c.name))
      .map((c) => ({
        name: GN.model.safeStr(c.name),
        active: c.active !== false,
        carry: Math.max(0, GN.model.safeInt(c.carry, 0) || 0),
        note: GN.model.safeStr(c.note, '')
      }));

    const wedges = {};
    const rawW = raw.wedges && typeof raw.wedges === 'object' ? raw.wedges : {};
    for (const key of ['PW', 'AW', 'SW']) {
      const w = rawW[key] && typeof rawW[key] === 'object' ? rawW[key] : {};
      wedges[key] = {
        small8_4: Math.max(0, GN.model.safeInt(w.small8_4, def.wedges[key].small8_4) || 0),
        half9_3: Math.max(0, GN.model.safeInt(w.half9_3, def.wedges[key].half9_3) || 0),
        full10_2: Math.max(0, GN.model.safeInt(w.full10_2, def.wedges[key].full10_2) || 0)
      };
    }

    const courseRules = Array.isArray(raw.courseRules) && raw.courseRules.length
      ? raw.courseRules.map((x) => GN.model.safeStr(x)).filter(Boolean)
      : def.courseRules.slice();

    return {
      clubs: clubs.length ? clubs : def.clubs,
      wedges,
      courseRules
    };
  }

  function applyMeasuredCarries(bag, measuredCarries) {
    const next = normalizeClubBag(bag);
    if (!measuredCarries || typeof measuredCarries !== 'object') return next;
    for (const [clubName, carry] of Object.entries(measuredCarries)) {
      const val = GN.model.safeInt(carry, null);
      if (!val || val <= 0) continue;
      const found = next.clubs.find((c) => c.name === clubName);
      if (found) {
        found.carry = val;
        found.active = true;
      } else {
        next.clubs.push({ name: clubName, active: true, carry: val, note: '' });
      }
      if (next.wedges[clubName]) {
        next.wedges[clubName].full10_2 = val;
      }
    }
    return next;
  }

  function suggestClubForYardage(targetYards, bag) {
    const yd = GN.model.safeInt(targetYards, null);
    if (!yd || yd <= 0) return [];
    const data = normalizeClubBag(bag);
    const candidates = [];

    if (yd <= 20) {
      candidates.push({
        label: 'PT（パター）または PW 8時-4時転がし',
        carry: yd,
        diff: 0,
        tip: '100切り鉄則：花道からならパターで転がすのが一番ミスなし！'
      });
    }

    for (const club of data.clubs) {
      if (!club.active || !club.carry || club.name === 'PT') continue;
      candidates.push({
        label: `${club.name} フルショット`,
        carry: club.carry,
        diff: Math.abs(club.carry - yd),
        tip: club.note || '無理に飛ばさずキャリー基準で選択'
      });
    }

    const swingLabels = [
      { key: 'small8_4', text: '8時-4時（小）' },
      { key: 'half9_3', text: '9時-3時（ハーフ）' },
      { key: 'full10_2', text: 'フルショット' }
    ];
    for (const [wName, swings] of Object.entries(data.wedges)) {
      for (const sl of swingLabels) {
        if (sl.key === 'full10_2') continue;
        const c = swings[sl.key];
        if (!c || c <= 0) continue;
        candidates.push({
          label: `${wName} ${sl.text}`,
          carry: c,
          diff: Math.abs(c - yd),
          tip: '振り幅とリズムを一定にしてキャリーで合わせる'
        });
      }
    }

    return candidates
      .sort((a, b) => a.diff - b.diff || b.carry - a.carry)
      .slice(0, 3);
  }

  async function loadClubBag() {
    const saved = await GN.db.getKv('clubBag', null);
    return normalizeClubBag(saved);
  }

  async function saveClubBag(bag) {
    const clean = normalizeClubBag(bag);
    await GN.db.setKv('clubBag', clean);
    return clean;
  }

  GN.clubs = {
    createDefaultClubBag,
    normalizeClubBag,
    applyMeasuredCarries,
    suggestClubForYardage,
    loadClubBag,
    saveClubBag
  };
})(window);
