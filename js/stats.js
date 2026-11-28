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

  GN.stats = {
    getAvailableYears,
    computeSummaryStats
  };
})(window);
