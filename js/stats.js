(function (global) {
  'use strict';
  const GN = (global.GolfNikki = global.GolfNikki || {});

  function getAvailableYears(entries) {
    const set = new Set();
    for (const e of (Array.isArray(entries) ? entries : [])) {
      if (e.date && e.date.length >= 4) set.add(e.date.slice(0, 4));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }

  function computeSummaryStats(entries, yearFilter, stageMode) {
    const list = (Array.isArray(entries) ? entries : []).filter((e) => {
      if (!yearFilter || yearFilter === 'all') return true;
      return e.date.startsWith(yearFilter);
    });

    const stageInfo = GN.insights.evaluateStageProgress(entries, stageMode);
    const stage = stageInfo.activeStage;

    const rounds18 = list.filter((e) => e.kind === 'round' && e.round.roundType === '18H' && e.round.scoreTotal !== null);
    const allRounds = list.filter((e) => e.kind === 'round' && e.round.scoreTotal !== null);
    const practices = list.filter((e) => e.kind === 'practice');

    const scores18 = rounds18.map((r) => r.round.scoreTotal);
    const putts18 = rounds18.map((r) => r.round.puttsTotal).filter((p) => p !== null);
    const girs18 = rounds18.map((r) => r.round.girCount).filter((g) => g !== null && g !== undefined);
    const yoses18 = rounds18.map((r) => r.round.yoseOne || 0);

    const bestScore18 = scores18.length ? Math.min(...scores18) : null;
    const avgScore18 = scores18.length ? +(scores18.reduce((a, b) => a + b, 0) / scores18.length).toFixed(1) : null;
    const bestPutts18 = putts18.length ? Math.min(...putts18) : null;
    const avgPutts18 = putts18.length ? +(putts18.reduce((a, b) => a + b, 0) / putts18.length).toFixed(1) : null;
    const avgGir18 = girs18.length ? +(girs18.reduce((a, b) => a + b, 0) / girs18.length).toFixed(1) : null;
    const avgYoseOne18 = yoses18.length ? +(yoses18.reduce((a, b) => a + b, 0) / yoses18.length).toFixed(1) : null;
    const sub100Count = scores18.filter((s) => s <= 99).length;
    const sub90Count = scores18.filter((s) => s <= 89).length;
    const sub80Count = scores18.filter((s) => s <= 79).length;
    const single70sCount = scores18.filter((s) => s <= 75).length;

    const totalBalls = practices.reduce((sum, p) => sum + (p.practice.balls || 0), 0);

    // Course breakdown
    const courseMap = new Map();
    for (const r of allRounds) {
      const name = r.place || '(コース未記入)';
      const cur = courseMap.get(name) || { place: name, count: 0, scores: [], putts: [] };
      cur.count += 1;
      cur.scores.push(r.round.scoreTotal);
      if (r.round.puttsTotal !== null) cur.putts.push(r.round.puttsTotal);
      courseMap.set(name, cur);
    }
    const courseStats = Array.from(courseMap.values()).map((c) => ({
      place: c.place,
      count: c.count,
      bestScore: Math.min(...c.scores),
      avgScore: +(c.scores.reduce((a, b) => a + b, 0) / c.scores.length).toFixed(1),
      avgPutts: c.putts.length ? +(c.putts.reduce((a, b) => a + b, 0) / c.putts.length).toFixed(1) : null
    })).sort((a, b) => b.count - a.count || a.bestScore - b.bestScore);

    return {
      stage,
      stageInfo,
      roundCount18: rounds18.length,
      totalRoundCount: allRounds.length,
      practiceCount: practices.length,
      totalBalls,
      bestScore18,
      avgScore18,
      bestPutts18,
      avgPutts18,
      avgGir18,
      avgYoseOne18,
      sub100Count,
      sub90Count,
      sub80Count,
      single70sCount,
      targetScore: stage.scoreMax,
      stageShort: stage.shortLabel,
      gapToTarget: avgScore18 !== null ? Math.max(0, +(avgScore18 - stage.scoreMax).toFixed(1)) : null,
      gapTo100: avgScore18 !== null ? Math.max(0, +(avgScore18 - 99).toFixed(1)) : null,
      topDrills: GN.insights.getTopStarDrills(list, 5),
      topCues: GN.insights.getTopStarCues(list, 5),
      courseStats
    };
  }


  // ===== ホール別の細かい数字（18ホールの内訳から。入力を増やさずに計算だけで出す） =====
  // パーオン：打数 − パット ≦ パー − 2 ／ ボギーオン以内：打数 − パット ≦ パー − 1
  // 寄せワン率：パーオンしなかったホールのうち、パット1回以下（チップインを含む）
  // FWキープ率・OB率：パー4・パー5 の「1打目」が入っているホールだけ
  function pct(a, b) {
    return b > 0 ? Math.round((a / b) * 100) : null;
  }

  function aggregateHoles(rounds) {
    const acc = {
      roundCount: rounds.length, holeCount: 0, gir: 0, bogeyOn: 0, onePutt: 0, threePutt: 0,
      girThreePutt: 0, missGir: 0, yoseOne: 0, teeHoles: 0, fw: 0, left: 0, right: 0, ob: 0,
      par: { 3: { n: 0, sum: 0 }, 4: { n: 0, sum: 0 }, 5: { n: 0, sum: 0 } }
    };
    for (const r of rounds) {
      for (const h of r.round.holes || []) {
        const sc = GN.model.safeInt(h.score, null);
        const pt = GN.model.safeInt(h.putts, null);
        const par = [3, 4, 5].includes(Number(h.par)) ? Number(h.par) : 4;
        if (sc !== null && sc > 0) {
          acc.par[par].n++;
          acc.par[par].sum += sc;
        }
        if (sc !== null && sc > 0 && pt !== null && pt >= 0 && pt <= sc) {
          acc.holeCount++;
          const toGreen = sc - pt;
          const isGir = toGreen <= par - 2;
          if (isGir) acc.gir++;
          if (toGreen <= par - 1) acc.bogeyOn++;
          if (pt <= 1) acc.onePutt++;
          if (pt >= 3) acc.threePutt++;
          if (isGir && pt >= 3) acc.girThreePutt++;
          if (!isGir) {
            acc.missGir++;
            if (pt <= 1) acc.yoseOne++;
          }
        }
        if (par >= 4 && h.tee) {
          acc.teeHoles++;
          if (h.tee === '◯') acc.fw++;
          else if (h.tee === '左') acc.left++;
          else if (h.tee === '右') acc.right++;
          else if (h.tee === 'OB') acc.ob++;
        }
      }
    }
    const parTypes = [3, 4, 5].map((p) => {
      const t = acc.par[p];
      const avg = t.n ? +(t.sum / t.n).toFixed(2) : null;
      return { par: p, count: t.n, avg, overPar: avg !== null ? +(avg - p).toFixed(2) : null };
    });
    return {
      roundCount: acc.roundCount,
      holeCount: acc.holeCount,
      girRate: pct(acc.gir, acc.holeCount),
      girPerRound: acc.holeCount ? +((acc.gir / acc.holeCount) * 18).toFixed(1) : null,
      bogeyOnRate: pct(acc.bogeyOn, acc.holeCount),
      onePuttRate: pct(acc.onePutt, acc.holeCount),
      threePuttRate: pct(acc.threePutt, acc.holeCount),
      girThreePutts: acc.girThreePutt,
      girThreePuttsPer18: acc.holeCount ? +((acc.girThreePutt / acc.holeCount) * 18).toFixed(1) : null,
      girCount: acc.gir,
      yoseOneRate: pct(acc.yoseOne, acc.missGir),
      missGirCount: acc.missGir,
      teeHoles: acc.teeHoles,
      fwRate: pct(acc.fw, acc.teeHoles),
      leftRate: pct(acc.left, acc.teeHoles),
      rightRate: pct(acc.right, acc.teeHoles),
      obRate: pct(acc.ob, acc.teeHoles),
      parTypes
    };
  }

  function computeHoleStats(entries, yearFilter, recentN) {
    const n = recentN || 3;
    const rounds = GN.model.sortEntriesDesc((Array.isArray(entries) ? entries : []).filter((e) => {
      if (!e || e.kind !== 'round' || !e.round || !e.round.useHoleDetail) return false;
      if (yearFilter && yearFilter !== 'all' && !String(e.date || '').startsWith(yearFilter)) return false;
      return (e.round.holes || []).some((h) => GN.model.safeInt(h.score, null) !== null);
    }));
    const all = aggregateHoles(rounds);
    const recent = rounds.length > n ? aggregateHoles(rounds.slice(0, n)) : null;

    // いちばん打数を落としているホールの長さ（3ホール以上あるものだけ）
    let worst = null;
    for (const t of all.parTypes) {
      if (t.count >= 3 && t.overPar !== null && (!worst || t.overPar > worst.overPar)) worst = t;
    }
    return { all, recent, recentN: n, worstParType: worst };
  }

  GN.stats = {
    getAvailableYears,
    computeSummaryStats,
    computeHoleStats
  };
})(window);
