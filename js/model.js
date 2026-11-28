(function (global) {
  'use strict';
  const GN = (global.GolfNikki = global.GolfNikki || {});

  const PRACTICE_TYPES = ['打ちっぱなし', 'インドア測定器', 'アプローチ・パット', '自宅・素振り', 'レッスン'];
  const PRACTICE_THEMES = [
    '100yd以内の距離感',
    'ティーショットOB撲滅',
    'アイアン芯・ハーフショット',
    'グリーン周り寄せ（転がし）',
    'パット距離感・1m確実',
    '150yd以内のパーオン精度',
    'バンカー・悪ライ脱出',
    '持ち球・片側ミス消し',
    'スイング基礎・レッスン復習'
  ];
  const DEFAULT_DRILLS = [
    '時計9時-3時ハーフ',
    '8時-4時転がし寄せ',
    '30・50・70yd打ち分け',
    '8割スイング芯当て',
    '1球交代（本番想定）',
    '1mパット連続イン',
    'ロングパットOK円寄せ',
    '番手別キャリー分散チェック',
    'バンカー一発脱出練習',
    '持ち球スタートライン固定',
    'ピン3m圏内ウェッジ寄せ',
    '素振り・リズム確認'
  ];
  const DEFAULT_CUES = [
    'フィニッシュで3秒止まる',
    'リズム一定で振る',
    '頭を残して軸キープ',
    'グリップゆるめ（力み抜き）',
    '振り幅は肩から肩まで',
    'フェースの向きだけ意識'
  ];
  const CLUB_NAMES = ['1W', '5W', '4U', '5U', '6I', '7I', '8I', '9I', 'PW', 'AW', 'SW', 'PT'];
  const ROUND_TYPES = ['18H', 'ハーフ9H', 'ショートコース'];
  const TEE_OPTIONS = ['白(レギュラー)', '青(バック)', '赤(フロント)', '黄(シニア)'];
  const WEATHERS = ['晴れ', '薄曇り', '曇り', '小雨', '雨'];
  const WIND_DIRS = ['無風', '北', '北東', '東', '南東', '南', '南西', '西', '北西'];
  const FEELINGS = ['◎', '◯', '△'];
  const TEE_MISS_OPTIONS = ['OBなし・安定', '右へスライス/プッシュ', '左へフック/引っかけ', 'チョロ・テンプラ', '両方に出る'];
  const IRON_MISS_OPTIONS = ['概ね良好', '手前にショート', 'ダフり多め', 'トップ多め', '左右にブレる'];
  const LEAK_CATEGORIES = [
    'ティーショット(OB)',
    '2打目・アイアン',
    '100yd以内・アプローチ',
    'バンカー',
    '3パット・パット',
    'コース戦略・無理攻め'
  ];
  const GAME_PLAN_RULES = [
    'ボギーオン（Par4は3打乗せ）で花丸',
    'ピンではなくグリーン中央を狙う',
    '林・トラブルは真横に出してダボで止める',
    '花道20yd以内はパターかPWで転がす'
  ];
  const STAGES = [
    {
      id: 'sub100',
      step: 1,
      shortLabel: '100切り',
      name: 'Step 1：100切り',
      badgeLabel: '🎯 Step1: 100切り',
      scoreMax: 99,
      nextStageId: 'sub90',
      targets: {
        obAvgMax: 2.0,
        approachAvgMax: 2.0,
        threePuttAvgMax: 3.0,
        puttsAvgMax: 36.0,
        girAvgMin: 2.0,
        yoseOneAvgMin: 1.5
      },
      tagline: '大叩き（＋3以上）をなくし、ボギーオンで99打以下を達成する',
      rules: [
        'ボギーオン（Par4は3打乗せ）で花丸',
        'ピンではなくグリーン中央を狙う',
        '林・トラブルは真横に出してダボで止める',
        '花道20yd以内はパターかPWで転がす'
      ]
    },
    {
      id: 'sub90',
      step: 2,
      shortLabel: '90切り',
      name: 'Step 2：90切り',
      badgeLabel: '🎯 Step2: 90切り',
      scoreMax: 89,
      nextStageId: 'sub80',
      targets: {
        obAvgMax: 1.0,
        approachAvgMax: 1.0,
        threePuttAvgMax: 1.5,
        puttsAvgMax: 34.0,
        girAvgMin: 4.0,
        yoseOneAvgMin: 3.0
      },
      tagline: 'ダボをなくし、100yd以内と寄せワンでボギーペース＋パーを拾う',
      rules: [
        'ダボ以上を打たない（連続ボギーは大成功）',
        '100yd以内は確実にグリーン面へ乗せる',
        '1.5m以内のショートパットはルーティン固定',
        'Par5の3打目を得意なウェッジ距離に残す'
      ]
    },
    {
      id: 'sub80',
      step: 3,
      shortLabel: '80切り',
      name: 'Step 3：80切り',
      badgeLabel: '🎯 Step3: 80切り',
      scoreMax: 79,
      nextStageId: 'single',
      targets: {
        obAvgMax: 0.3,
        approachAvgMax: 0.5,
        threePuttAvgMax: 1.0,
        puttsAvgMax: 32.0,
        girAvgMin: 6.0,
        yoseOneAvgMin: 5.0
      },
      tagline: '150yd以内のパーオン率を高め、外しても寄せワンで凌ぐ',
      rules: [
        '150yd以内のアイアン縦距離（キャリー）を揃える',
        'ピン位置に対し外しても寄る広いサイドを狙う',
        '持ち球（フェードorドロー）を決めて片側ミスを消す',
        'バンカー・悪ライは一発脱出でボギー死守'
      ]
    },
    {
      id: 'single',
      step: 4,
      shortLabel: '70台・シングル',
      name: 'Step 4：70台・シングル',
      badgeLabel: '👑 Step4: 70台',
      scoreMax: 75,
      nextStageId: null,
      targets: {
        obAvgMax: 0.0,
        approachAvgMax: 0.3,
        threePuttAvgMax: 0.5,
        puttsAvgMax: 30.0,
        girAvgMin: 9.0,
        yoseOneAvgMin: 6.0
      },
      tagline: '確率マネジメントを徹底し、100yd以内からバーディ機会を作る',
      rules: [
        'ショートサイド（狭い側）とペナルティを完全排除',
        '100yd以内をピン3m圏内につけてバーディを狙う',
        '風・気温・ライに応じた番手と弾道の微調整',
        'ミス直後の感情リセットとプリショットルーティン厳守'
      ]
    }
  ];

  function getStageById(id) {
    return STAGES.find((s) => s.id === id) || STAGES[0];
  }
  const DEFAULT_PARS = [4, 4, 3, 4, 5, 4, 3, 4, 5, 4, 5, 4, 3, 4, 4, 3, 5, 4];

  function safeStr(v, fallback) {
    if (v === null || v === undefined) return fallback === undefined ? '' : fallback;
    return String(v).trim();
  }

  function safeInt(v, fallback) {
    if (v === null || v === undefined || v === '') return fallback === undefined ? null : fallback;
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n) : (fallback === undefined ? null : fallback);
  }

  function safeNum(v, fallback) {
    if (v === null || v === undefined || v === '') return fallback === undefined ? null : fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : (fallback === undefined ? null : fallback);
  }

  function todayStr(offsetDays) {
    const d = new Date();
    if (typeof offsetDays === 'number' && offsetDays !== 0) {
      d.setDate(d.getDate() + offsetDays);
    }
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function genId(prefix) {
    const rand = Math.random().toString(36).slice(2, 8);
    return `${prefix || 'gn'}-${Date.now().toString(36)}-${rand}`;
  }

  function normalizeTime(raw) {
    const s = safeStr(raw);
    if (!s) return '';
    const colon = s.match(/^(\d{1,2}):(\d{2})$/);
    if (colon) {
      const hh = Number(colon[1]);
      const mm = Number(colon[2]);
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      }
      return '';
    }
    const digits = s.replace(/\D/g, '');
    if (digits.length === 3) {
      const hh = Number(digits.slice(0, 1));
      const mm = Number(digits.slice(1, 3));
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      }
    } else if (digits.length === 4) {
      const hh = Number(digits.slice(0, 2));
      const mm = Number(digits.slice(2, 4));
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      }
    }
    return '';
  }

  function createDefaultHoles() {
    return DEFAULT_PARS.map((par, idx) => ({
      h: idx + 1,
      par,
      score: null,
      putts: null,
      tee: ''
    }));
  }

  function normalizeStarList(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Map();
    for (const item of arr) {
      if (typeof item === 'string') {
        const name = safeStr(item);
        if (name && !seen.has(name)) seen.set(name, { name, star: false });
      } else if (item && typeof item === 'object') {
        const name = safeStr(item.name);
        if (name) {
          const prev = seen.get(name);
          seen.set(name, { name, star: Boolean(item.star || (prev && prev.star)) });
        }
      }
    }
    return Array.from(seen.values());
  }

  function sortStarFirst(arr) {
    return normalizeStarList(arr).sort((a, b) => (b.star ? 1 : 0) - (a.star ? 1 : 0));
  }

  function toggleStarItem(list, name) {
    const clean = safeStr(name);
    if (!clean) return normalizeStarList(list);
    const items = normalizeStarList(list);
    const idx = items.findIndex((i) => i.name === clean);
    if (idx === -1) {
      items.push({ name: clean, star: false });
    } else if (!items[idx].star) {
      items[idx] = { name: clean, star: true };
    } else {
      items.splice(idx, 1);
    }
    return items;
  }

  function getStarState(list, name) {
    const clean = safeStr(name);
    const found = normalizeStarList(list).find((i) => i.name === clean);
    if (!found) return 0;
    return found.star ? 2 : 1;
  }

  function recalcFromHoles(roundObj) {
    const r = Object.assign({}, roundObj);
    const holes = Array.isArray(r.holes) ? r.holes : createDefaultHoles();
    if (!r.useHoleDetail) {
      if (r.scoreOut !== null && r.scoreIn !== null) {
        r.scoreTotal = r.scoreOut + r.scoreIn;
      }
      if (r.puttsOut !== null && r.puttsIn !== null) {
        r.puttsTotal = r.puttsOut + r.puttsIn;
      }
      return r;
    }

    let outS = 0, outCount = 0;
    let inS = 0, inCount = 0;
    let outP = 0, outPCount = 0;
    let inP = 0, inPCount = 0;
    let holeOb = 0;
    let holeThreePutts = 0;
    let holeGir = 0;
    let holeGirCounted = 0;

    for (let i = 0; i < holes.length; i++) {
      const h = holes[i];
      const sc = safeInt(h.score, null);
      const pt = safeInt(h.putts, null);
      const par = safeInt(h.par, 4) || 4;
      if (sc !== null) {
        if (i < 9) { outS += sc; outCount++; }
        else { inS += sc; inCount++; }
      }
      if (pt !== null) {
        if (i < 9) { outP += pt; outPCount++; }
        else { inP += pt; inPCount++; }
        if (pt >= 3) holeThreePutts++;
      }
      if (sc !== null && pt !== null) {
        holeGirCounted++;
        if ((sc - pt) <= (par - 2)) holeGir++;
      }
      if (h.tee === 'OB') holeOb++;
    }

    if (outCount > 0 || inCount > 0) {
      r.scoreOut = outCount > 0 ? outS : null;
      r.scoreIn = inCount > 0 ? inS : null;
      r.scoreTotal = (outCount > 0 ? outS : 0) + (inCount > 0 ? inS : 0);
    }
    if (outPCount > 0 || inPCount > 0) {
      r.puttsOut = outPCount > 0 ? outP : null;
      r.puttsIn = inPCount > 0 ? inP : null;
      r.puttsTotal = (outPCount > 0 ? outP : 0) + (inPCount > 0 ? inP : 0);
      r.threePutts = Math.max(safeInt(r.threePutts, 0) || 0, holeThreePutts);
    }
    if (holeGirCounted > 0) {
      r.girCount = holeGir;
    }
    if (holeOb > 0) {
      r.obCount = Math.max(safeInt(r.obCount, 0) || 0, holeOb);
    }
    return r;
  }

  function newEntry(kind) {
    const k = kind === 'round' ? 'round' : 'practice';
    const now = new Date().toISOString();
    return normalizeEntry({
      id: genId(k === 'round' ? 'rd' : 'pr'),
      kind: k,
      date: todayStr(0),
      place: '',
      startTime: k === 'round' ? '08:00' : '19:00',
      endTime: '',
      weather: '',
      windDir: '',
      windSpeed: null,
      temp: null,
      title: '',
      memo: '',
      photos: [],
      isSample: false,
      createdAt: now,
      updatedAt: now
    });
  }

  function normalizeEntry(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const kind = src.kind === 'round' ? 'round' : 'practice';
    const now = new Date().toISOString();

    const pSrc = src.practice && typeof src.practice === 'object' ? src.practice : {};
    const rSrc = src.round && typeof src.round === 'object' ? src.round : {};

    const rawHoles = Array.isArray(rSrc.holes) ? rSrc.holes : [];
    const holes = createDefaultHoles().map((def, idx) => {
      const h = rawHoles[idx] && typeof rawHoles[idx] === 'object' ? rawHoles[idx] : {};
      return {
        h: idx + 1,
        par: safeInt(h.par, def.par) || def.par,
        score: safeInt(h.score, null),
        putts: safeInt(h.putts, null),
        tee: safeStr(h.tee, '')
      };
    });

    const measured = {};
    if (pSrc.measuredCarries && typeof pSrc.measuredCarries === 'object') {
      for (const key of Object.keys(pSrc.measuredCarries)) {
        const val = safeInt(pSrc.measuredCarries[key], null);
        if (val !== null && val > 0) measured[safeStr(key)] = val;
      }
    }

    let roundObj = {
      roundType: ROUND_TYPES.includes(rSrc.roundType) ? rSrc.roundType : '18H',
      tee: safeStr(rSrc.tee, '白(レギュラー)'),
      companions: safeStr(rSrc.companions, ''),
      scoreOut: safeInt(rSrc.scoreOut, null),
      scoreIn: safeInt(rSrc.scoreIn, null),
      scoreTotal: safeInt(rSrc.scoreTotal, null),
      puttsOut: safeInt(rSrc.puttsOut, null),
      puttsIn: safeInt(rSrc.puttsIn, null),
      puttsTotal: safeInt(rSrc.puttsTotal, null),
      obCount: safeInt(rSrc.obCount, 0) || 0,
      teeMiss: safeStr(rSrc.teeMiss, ''),
      ironMiss: safeStr(rSrc.ironMiss, ''),
      approachMiss: safeInt(rSrc.approachMiss, 0) || 0,
      yoseOne: safeInt(rSrc.yoseOne, 0) || 0,
      girCount: safeInt(rSrc.girCount, null),
      threePutts: safeInt(rSrc.threePutts, 0) || 0,
      leaks: Array.isArray(rSrc.leaks) ? rSrc.leaks.map((x) => safeStr(x)).filter(Boolean) : [],
      bestShot: safeStr(rSrc.bestShot, ''),
      useHoleDetail: Boolean(rSrc.useHoleDetail),
      holes
    };
    roundObj = recalcFromHoles(roundObj);

    const photos = Array.isArray(src.photos)
      ? src.photos.filter((p) => typeof p === 'string' && p.startsWith('data:image/')).slice(0, 3)
      : [];

    return {
      id: safeStr(src.id) || genId(kind === 'round' ? 'rd' : 'pr'),
      kind,
      date: /^\d{4}-\d{2}-\d{2}$/.test(safeStr(src.date)) ? safeStr(src.date) : todayStr(0),
      place: safeStr(src.place, ''),
      startTime: normalizeTime(src.startTime),
      endTime: normalizeTime(src.endTime),
      weather: safeStr(src.weather, ''),
      windDir: safeStr(src.windDir, ''),
      windSpeed: safeNum(src.windSpeed, null),
      temp: safeNum(src.temp, null),
      title: safeStr(src.title, ''),
      memo: safeStr(src.memo, ''),
      photos,
      isSample: Boolean(src.isSample),
      createdAt: safeStr(src.createdAt) || now,
      updatedAt: safeStr(src.updatedAt) || now,
      practice: {
        type: PRACTICE_TYPES.includes(pSrc.type) ? pSrc.type : '打ちっぱなし',
        theme: safeStr(pSrc.theme, ''),
        balls: safeInt(pSrc.balls, null),
        clubs: normalizeStarList(pSrc.clubs),
        drills: normalizeStarList(pSrc.drills),
        cues: normalizeStarList(pSrc.cues),
        measuredCarries: measured,
        feeling: FEELINGS.includes(pSrc.feeling) ? pSrc.feeling : ''
      },
      round: roundObj
    };
  }

  function isPostIncomplete(entry) {
    if (!entry) return false;
    if (entry.kind === 'round') {
      return entry.round.scoreTotal === null;
    }
    const p = entry.practice;
    const hasPracticePost = (p.balls !== null && p.balls > 0) || p.clubs.length > 0 || p.drills.length > 0 || p.cues.length > 0 || Boolean(p.feeling);
    return !hasPracticePost && !entry.title;
  }

  function sortEntriesDesc(list) {
    return (Array.isArray(list) ? list : []).slice().sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      const tA = a.startTime || '00:00';
      const tB = b.startTime || '00:00';
      if (tA !== tB) return tB.localeCompare(tA);
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }

  function createSampleEntries() {
    const rawSamples = [
      {
        id: 'sample-rd-1',
        kind: 'round',
        date: todayStr(-28),
        place: 'みどり丘ゴルフクラブ',
        startTime: '08:12',
        endTime: '14:10',
        weather: '薄曇り',
        windDir: '北西',
        windSpeed: 4.5,
        temp: 16,
        title: 'OBと3パットで108。まず大怪我を減らしたい',
        memo: 'ドライバーが右へOB3発。後半は5Wでティーショットを刻んだら少し落ち着いた。パットは短い1mを外しまくって41パット。',
        isSample: true,
        round: {
          roundType: '18H',
          tee: '白(レギュラー)',
          scoreOut: 56,
          scoreIn: 52,
          scoreTotal: 108,
          puttsOut: 21,
          puttsIn: 20,
          puttsTotal: 41,
          obCount: 5,
          teeMiss: '右へスライス/プッシュ',
          ironMiss: '手前にショート',
          approachMiss: 4,
          yoseOne: 1,
          girCount: 1,
          threePutts: 6,
          leaks: ['ティーショット(OB)', '3パット・パット'],
          bestShot: '15番Par3で7Iがナイスオンしてパー'
        }
      },
      {
        id: 'sample-pr-1',
        kind: 'practice',
        date: todayStr(-22),
        place: 'サンライズ練習場',
        startTime: '19:15',
        endTime: '20:30',
        weather: '晴れ',
        windDir: '無風',
        windSpeed: 1.2,
        temp: 14,
        title: '8割スイングでフィニッシュ3秒止まる練習',
        memo: '力むと必ず右にスライス。8割の力で最後までバランス良く振り切ると真っすぐ飛ぶことが分かった！',
        isSample: true,
        practice: {
          type: '打ちっぱなし',
          theme: 'ティーショットOB撲滅',
          balls: 100,
          clubs: [{ name: '1W', star: true }, { name: '5W', star: false }, { name: '7I', star: false }],
          drills: [{ name: '8割スイング芯当て', star: true }, { name: '1球交代（本番想定）', star: false }],
          cues: [{ name: 'フィニッシュで3秒止まる', star: true }, { name: 'グリップゆるめ（力み抜き）', star: false }],
          measuredCarries: { '1W': 198, '7I': 136 },
          feeling: '◎'
        }
      },
      {
        id: 'sample-rd-2',
        kind: 'round',
        date: todayStr(-14),
        place: '瀬戸内カントリー',
        startTime: '08:30',
        endTime: '14:25',
        weather: '晴れ',
        windDir: '南',
        windSpeed: 5.8,
        temp: 18,
        title: 'OBは2回に激減！でもグリーン周りで往復して102',
        memo: 'ティーショットは8割スイングがハマって安定。ただ50yd前後のアプローチでトップとザックリが出てダボ・トリになったのが悔しい。',
        isSample: true,
        round: {
          roundType: '18H',
          tee: '白(レギュラー)',
          scoreOut: 52,
          scoreIn: 50,
          scoreTotal: 102,
          puttsOut: 19,
          puttsIn: 18,
          puttsTotal: 37,
          obCount: 2,
          teeMiss: 'OBなし・安定',
          ironMiss: '手前にショート',
          approachMiss: 5,
          yoseOne: 2,
          girCount: 2,
          threePutts: 3,
          leaks: ['100yd以内・アプローチ'],
          bestShot: '8番の打ち下ろしを5Wでフェアウェイ真ん中へ運べた'
        }
      },
      {
        id: 'sample-pr-2',
        kind: 'practice',
        date: todayStr(-9),
        place: 'サンライズ練習場',
        startTime: '19:30',
        endTime: '21:00',
        weather: '晴れ',
        windDir: '北',
        windSpeed: 2.0,
        temp: 13,
        title: 'AW・SWの9時-3時でキャリー50yd・60ydを固定',
        memo: 'トップトレーサーで自分の本当キャリーを計測。SWフルは65yd、AW9時-3時がちょうど60yd。30・50・70ydを交互に打ったら距離感が掴めた！',
        isSample: true,
        practice: {
          type: '打ちっぱなし',
          theme: '100yd以内の距離感',
          balls: 120,
          clubs: [{ name: 'AW', star: true }, { name: 'SW', star: true }, { name: 'PW', star: false }, { name: '7I', star: false }],
          drills: [{ name: '時計9時-3時ハーフ', star: true }, { name: '30・50・70yd打ち分け', star: true }, { name: '8時-4時転がし寄せ', star: false }],
          cues: [{ name: '振り幅は肩から肩まで', star: false }, { name: 'リズム一定で振る', star: true }],
          measuredCarries: { '7I': 138, 'PW': 102, 'AW': 88, 'SW': 66 },
          feeling: '◎'
        }
      },
      {
        id: 'sample-pr-3',
        kind: 'practice',
        date: todayStr(-4),
        place: '自宅パターマット',
        startTime: '21:00',
        endTime: '21:25',
        weather: '',
        windDir: '',
        windSpeed: null,
        temp: null,
        title: '1mパット15球連続＆素振りでリズム確認',
        memo: '週末のラウンドに向けて1mだけは絶対に外さない練習。手首を固めて肩だけで「イチ・ニ」とリズム一定を意識したら18連続で入った。',
        isSample: true,
        practice: {
          type: '自宅・素振り',
          theme: 'パット距離感・1m確実',
          balls: 40,
          clubs: [{ name: 'PT', star: true }],
          drills: [{ name: '1mパット連続イン', star: true }, { name: '素振り・リズム確認', star: false }],
          cues: [{ name: 'リズム一定で振る', star: true }, { name: '頭を残して軸キープ', star: true }],
          measuredCarries: {},
          feeling: '◎'
        }
      },
      {
        id: 'sample-rd-3',
        kind: 'round',
        date: todayStr(-1),
        place: 'みどり丘ゴルフクラブ',
        startTime: '08:06',
        endTime: '13:55',
        weather: '晴れ',
        windDir: '東',
        windSpeed: 2.8,
        temp: 15,
        title: '祝・初100切り97達成！アプローチとパットが激変',
        memo: 'ピンを狙わずグリーン真ん中狙いを徹底。花道からはPWとパターで転がしたらアプローチ大ミスが1回だけに！最終18番50ydをAW9時-3時で寄せてパーで締められた。',
        isSample: true,
        round: {
          roundType: '18H',
          tee: '白(レギュラー)',
          scoreOut: 50,
          scoreIn: 47,
          scoreTotal: 97,
          puttsOut: 17,
          puttsIn: 17,
          puttsTotal: 34,
          obCount: 1,
          teeMiss: 'OBなし・安定',
          ironMiss: '概ね良好',
          approachMiss: 1,
          yoseOne: 5,
          girCount: 4,
          threePutts: 1,
          leaks: ['2打目・アイアン'],
          bestShot: '最終18番50ydをAWの9時-3時でピン横1.5mに寄せてパー！'
        }
      }
    ];
    return sortEntriesDesc(rawSamples.map(normalizeEntry));
  }

  GN.model = {
    PRACTICE_TYPES,
    PRACTICE_THEMES,
    DEFAULT_DRILLS,
    DEFAULT_CUES,
    CLUB_NAMES,
    ROUND_TYPES,
    TEE_OPTIONS,
    WEATHERS,
    WIND_DIRS,
    FEELINGS,
    TEE_MISS_OPTIONS,
    IRON_MISS_OPTIONS,
    LEAK_CATEGORIES,
    GAME_PLAN_RULES,
    STAGES,
    DEFAULT_PARS,
    getStageById,
    safeStr,
    safeInt,
    safeNum,
    todayStr,
    genId,
    normalizeTime,
    createDefaultHoles,
    normalizeStarList,
    sortStarFirst,
    toggleStarItem,
    getStarState,
    recalcFromHoles,
    newEntry,
    normalizeEntry,
    isPostIncomplete,
    sortEntriesDesc,
    createSampleEntries
  };
})(window);
