(function (global) {
  'use strict';
  const GN = (global.GolfNikki = global.GolfNikki || {});

  const TARGET_100 = GN.model.STAGES[0].targets;

  function getCompleted18Rounds(entries) {
    return GN.model.sortEntriesDesc(entries).filter(
      (e) => e.kind === 'round' && e.round.roundType === '18H' && e.round.scoreTotal !== null
    );
  }

  function getAllCompletedRounds(entries) {
    return GN.model.sortEntriesDesc(entries).filter(
      (e) => e.kind === 'round' && e.round.scoreTotal !== null
    );
  }

  function evaluateStageProgress(entries, stageMode) {
    const mode = GN.model.safeStr(stageMode, 'auto') || 'auto';
    const stages = GN.model.STAGES;
    const rounds18 = getCompleted18Rounds(entries);
    const recent3 = rounds18.slice(0, 3);
    const recent3Avg = recent3.length
      ? +(recent3.reduce((s, e) => s + e.round.scoreTotal, 0) / recent3.length).toFixed(1)
      : null;

    // 1. Determine sequential auto-graduation starting from Step 1 (sub100)
    let autoIdx = 0;
    const progress = stages.map((st) => {
      const clearCount = rounds18.filter((r) => r.round.scoreTotal <= st.scoreMax).length;
      const graduated = clearCount >= 2 || (recent3.length >= 3 && recent3Avg <= st.scoreMax);
      return {
        id: st.id,
        step: st.step,
        name: st.name,
        shortLabel: st.shortLabel,
        scoreMax: st.scoreMax,
        clearCount,
        neededCount: 2,
        graduated,
        isCurrent: false,
        isAutoCurrent: false
      };
    });

    for (let i = 0; i < progress.length - 1; i++) {
      if (progress[i].graduated) {
        autoIdx = i + 1;
      } else {
        break;
      }
    }
    progress[autoIdx].isAutoCurrent = true;
    const autoStage = stages[autoIdx];

    const isManual = mode !== 'auto' && stages.some((s) => s.id === mode);
    const activeStage = isManual ? GN.model.getStageById(mode) : autoStage;
    progress.forEach((p) => {
      p.isCurrent = p.id === activeStage.id;
    });

    return {
      mode: isManual ? activeStage.id : 'auto',
      isManual,
      activeStage,
      autoStage,
      recent3Avg,
      roundCount18: rounds18.length,
      progress
    };
  }

  function analyzeWeaknesses(entries, stageMode) {
    const stageInfo = evaluateStageProgress(entries, stageMode);
    const stage = stageInfo.activeStage;
    const t = stage.targets;
    const recent = getCompleted18Rounds(entries).slice(0, 5);

    if (!recent.length) {
      const starterTheme = stage.step >= 3 ? '150yd以内のパーオン精度' : 'アイアン芯・ハーフショット';
      return {
        hasData: false,
        stage,
        stageInfo,
        sampleCount: 0,
        avgScore: null,
        avgPutts: null,
        avgGir: null,
        avgYoseOne: null,
        metrics: [],
        topLeak: {
          key: 'foundation',
          title: `まずは「${stage.shortLabel}」に向けた基本づくり`,
          recommendedTheme: starterTheme,
          recommendedDrills: stage.step >= 3
            ? ['番手別キャリー分散チェック', 'ピン3m圏内ウェッジ寄せ', '1mパット連続イン']
            : ['時計9時-3時ハーフ', '8割スイング芯当て', '1mパット連続イン'],
          strokeGainEst: 0,
          summary: `最初の18Hラウンドを記録すると、「${stage.name}」に向けた最優先課題を自動で診断します。`
        }
      };
    }

    const n = recent.length;
    let sumScore = 0, sumPutts = 0, puttsN = 0, sumOb = 0, sumApp = 0, sum3P = 0;
    let sumGir = 0, girN = 0, sumYose = 0;
    const leakVotes = new Map();

    for (const r of recent) {
      const rd = r.round;
      sumScore += rd.scoreTotal;
      if (rd.puttsTotal !== null) { sumPutts += rd.puttsTotal; puttsN++; }
      sumOb += rd.obCount || 0;
      sumApp += rd.approachMiss || 0;
      sum3P += rd.threePutts || 0;
      sumYose += rd.yoseOne || 0;
      if (rd.girCount !== null && rd.girCount !== undefined) {
        sumGir += rd.girCount;
        girN++;
      }
      for (const lk of (rd.leaks || [])) {
        leakVotes.set(lk, (leakVotes.get(lk) || 0) + 1);
      }
    }

    const avgScore = +(sumScore / n).toFixed(1);
    const avgPutts = puttsN > 0 ? +(sumPutts / puttsN).toFixed(1) : null;
    const avgOb = +(sumOb / n).toFixed(1);
    const avgApp = +(sumApp / n).toFixed(1);
    const avg3P = +(sum3P / n).toFixed(1);
    const avgYoseOne = +(sumYose / n).toFixed(1);
    const avgGir = girN > 0 ? +(sumGir / girN).toFixed(1) : null;

    const obLoss = Math.max(0, (avgOb - t.obAvgMax) * 2.0);
    const appLoss = Math.max(0, (avgApp - t.approachAvgMax) * 1.5);
    const puttLoss = Math.max(
      Math.max(0, avg3P - t.threePuttAvgMax) * 1.0,
      avgPutts !== null ? Math.max(0, avgPutts - t.puttsAvgMax) * 0.65 : 0
    );
    const girDeficit = (stage.step >= 3 && avgGir !== null) ? Math.max(0, (t.girAvgMin - avgGir) * 0.85) : 0;
    const yoseDeficit = (stage.step >= 2) ? Math.max(0, (t.yoseOneAvgMin - avgYoseOne) * 0.7) : 0;

    const obRatio = t.obAvgMax === 0
      ? (avgOb === 0 ? 0.25 : Math.min(1.8, +(1.0 + avgOb * 0.6).toFixed(2)))
      : +(avgOb / t.obAvgMax).toFixed(2);

    const metrics = [
      {
        key: 'ob',
        label: 'OB・ペナルティ',
        avg: avgOb,
        target: t.obAvgMax,
        unit: '回',
        ratio: obRatio,
        estLoss: +obLoss.toFixed(1),
        recommendedTheme: stage.step >= 3 ? '持ち球・片側ミス消し' : 'ティーショットOB撲滅',
        recommendedDrills: stage.step >= 3
          ? ['持ち球スタートライン固定', '1球交代（本番想定）']
          : ['8割スイング芯当て', '1球交代（本番想定）']
      },
      {
        key: 'approach',
        label: '100yd以内ミス',
        avg: avgApp,
        target: t.approachAvgMax,
        unit: '回',
        ratio: +(avgApp / Math.max(0.2, t.approachAvgMax)).toFixed(2),
        estLoss: +appLoss.toFixed(1),
        recommendedTheme: '100yd以内の距離感',
        recommendedDrills: stage.step >= 3
          ? ['ピン3m圏内ウェッジ寄せ', '30・50・70yd打ち分け']
          : ['時計9時-3時ハーフ', '30・50・70yd打ち分け', '8時-4時転がし寄せ']
      },
      {
        key: 'threePutt',
        label: '3パット回数',
        avg: avg3P,
        target: t.threePuttAvgMax,
        unit: '回',
        ratio: +(avg3P / Math.max(0.3, t.threePuttAvgMax)).toFixed(2),
        estLoss: +puttLoss.toFixed(1),
        recommendedTheme: 'パット距離感・1m確実',
        recommendedDrills: ['1mパット連続イン', 'ロングパットOK円寄せ']
      },
      {
        key: 'putts',
        label: '合計パット数',
        avg: avgPutts !== null ? avgPutts : t.puttsAvgMax,
        target: t.puttsAvgMax,
        unit: '打',
        ratio: avgPutts !== null ? +(avgPutts / t.puttsAvgMax).toFixed(2) : 1.0,
        estLoss: avgPutts !== null ? +Math.max(0, avgPutts - t.puttsAvgMax).toFixed(1) : 0,
        recommendedTheme: 'パット距離感・1m確実',
        recommendedDrills: ['1mパット連続イン', 'ロングパットOK円寄せ']
      }
    ];

    const leakMap = [
      {
        key: 'ob',
        title: stage.step >= 3
          ? '片側ミス・ペナルティ完全排除がカギ！'
          : 'ティーショット（OB）を減らすのが最速！',
        estLoss: obLoss + (leakVotes.get('ティーショット(OB)') || 0) * 0.4,
        rawGain: Math.max(1, Math.round(obLoss || 2)),
        recommendedTheme: stage.step >= 3 ? '持ち球・片側ミス消し' : 'ティーショットOB撲滅',
        recommendedDrills: stage.step >= 3
          ? ['持ち球スタートライン固定', '1球交代（本番想定）']
          : ['8割スイング芯当て', '1球交代（本番想定）'],
        summary: `直近平均 OB ${avgOb}回（${stage.shortLabel}目安：${t.obAvgMax === 0 ? '0回厳守' : t.obAvgMax + '回以内'}）。狭いホールは刻みと持ち球でコース内に残しましょう。`
      },
      {
        key: 'approach',
        title: stage.step >= 2
          ? '100yd以内のピン寄せ精度をもう一段アップ！'
          : '100yd以内・グリーン周りの往復ミス撲滅！',
        estLoss: appLoss + yoseDeficit + (leakVotes.get('100yd以内・アプローチ') || 0) * 0.4,
        rawGain: Math.max(1, Math.round((appLoss + yoseDeficit) || 2)),
        recommendedTheme: '100yd以内の距離感',
        recommendedDrills: stage.step >= 3
          ? ['ピン3m圏内ウェッジ寄せ', '30・50・70yd打ち分け', 'バンカー一発脱出練習']
          : ['時計9時-3時ハーフ', '30・50・70yd打ち分け', '8時-4時転がし寄せ'],
        summary: `直近平均 100yd内ミス ${avgApp}回・寄せワン ${avgYoseOne}回（${stage.shortLabel}目安：ミス${t.approachAvgMax}回以下 / 寄せワン${t.yoseOneAvgMin}回以上）。`
      },
      {
        key: 'putt',
        title: stage.step >= 2
          ? `3パット撲滅＆平均${t.puttsAvgMax}パット以下へ！`
          : '3パット撲滅（1m確実＆距離感）！',
        estLoss: puttLoss + (leakVotes.get('3パット・パット') || 0) * 0.4,
        rawGain: Math.max(1, Math.round(puttLoss || 2)),
        recommendedTheme: 'パット距離感・1m確実',
        recommendedDrills: ['1mパット連続イン', 'ロングパットOK円寄せ'],
        summary: `直近平均 3パット ${avg3P}回（合計 ${avgPutts ?? '-'}打 / 目安 ${t.puttsAvgMax}打以下）。1.5m以内をルーティン固定で沈めましょう。`
      }
    ];

    if (stage.step >= 3) {
      leakMap.push({
        key: 'gir',
        title: '150yd以内のパーオン率アップが80切りへの近道！',
        estLoss: girDeficit + (leakVotes.get('2打目・アイアン') || 0) * 0.5,
        rawGain: Math.max(1, Math.round(girDeficit || 2)),
        recommendedTheme: '150yd以内のパーオン精度',
        recommendedDrills: ['番手別キャリー分散チェック', '1球交代（本番想定）'],
        summary: `直近平均 パーオン ${avgGir ?? '-'}回（${stage.shortLabel}目安：${t.girAvgMin}回以上）。番手ごとの縦距離（キャリー）のブレ幅を小さくするのが最短です。`
      });
    }

    leakMap.sort((a, b) => b.estLoss - a.estLoss);
    let top = leakMap[0];

    const allTargetsClear = obLoss === 0 && appLoss === 0 && puttLoss === 0 && girDeficit === 0 && yoseDeficit === 0;
    if (avgScore <= stage.scoreMax && allTargetsClear) {
      const nextStage = stage.nextStageId ? GN.model.getStageById(stage.nextStageId) : null;
      top = {
        key: 'stage_clear',
        title: nextStage
          ? `${stage.shortLabel}基準クリア中！次は「${nextStage.name}」へ`
          : 'シングル水準達成中！さらなる精度とバーディ奪取へ',
        rawGain: 2,
        recommendedTheme: nextStage && nextStage.step >= 3 ? '150yd以内のパーオン精度' : '100yd以内の距離感',
        recommendedDrills: ['ピン3m圏内ウェッジ寄せ', '番手別キャリー分散チェック'],
        summary: nextStage
          ? `直近平均 ${avgScore}打で「${stage.shortLabel}」条件を突破中。目標ステージを「${nextStage.shortLabel}」に上げて次の壁に挑みましょう！`
          : `直近平均 ${avgScore}打！高い安定感を維持しつつ、100yd以内のバーディチャンスを増やしていきましょう。`
      };
    }

    return {
      hasData: true,
      stage,
      stageInfo,
      sampleCount: n,
      avgScore,
      avgPutts,
      avgOb,
      avgApp,
      avg3P,
      avgGir,
      avgYoseOne,
      metrics,
      topLeak: {
        key: top.key,
        title: top.title,
        recommendedTheme: top.recommendedTheme,
        recommendedDrills: top.recommendedDrills,
        strokeGainEst: top.rawGain,
        summary: top.summary
      }
    };
  }

  function getTopStarCues(entries, limit) {
    const counts = new Map();
    for (const e of (Array.isArray(entries) ? entries : [])) {
      if (e.kind !== 'practice') continue;
      for (const c of (e.practice.cues || [])) {
        if (!c.star) continue;
        const cur = counts.get(c.name) || { name: c.name, stars: 0, latestDate: '' };
        cur.stars += 1;
        if (e.date > cur.latestDate) cur.latestDate = e.date;
        counts.set(c.name, cur);
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.stars - a.stars || b.latestDate.localeCompare(a.latestDate))
      .slice(0, limit || 3);
  }

  function getTopStarDrills(entries, limit) {
    const counts = new Map();
    for (const e of (Array.isArray(entries) ? entries : [])) {
      if (e.kind !== 'practice') continue;
      for (const d of (e.practice.drills || [])) {
        if (!d.star) continue;
        const cur = counts.get(d.name) || { name: d.name, stars: 0, latestDate: '' };
        cur.stars += 1;
        if (e.date > cur.latestDate) cur.latestDate = e.date;
        counts.set(d.name, cur);
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.stars - a.stars || b.latestDate.localeCompare(a.latestDate))
      .slice(0, limit || 5);
  }

  function getLatestSwingInsight(swings) {
    if (!Array.isArray(swings) || !swings.length) return null;
    const sorted = (GN.swing && GN.swing.sortSwingsDesc) ? GN.swing.sortSwingsDesc(swings) : swings.slice();
    const target = sorted.find((s) => (s.ai && (s.ai.mainFix || s.ai.recommendedDrill || s.ai.nextCue)) || (s.metrics && s.metrics.detected));
    if (!target) return null;
    const score = (GN.swing && GN.swing.getEffectiveScore) ? GN.swing.getEffectiveScore(target) : (target.ai ? target.ai.totalScore : null);
    return {
      id: target.id,
      date: target.date,
      angle: target.angle,
      club: target.club,
      score,
      mainFix: (target.ai && target.ai.mainFix) || (target.metrics && target.metrics.autoComment) || '',
      recommendedDrill: (target.ai && target.ai.recommendedDrill) || '',
      nextCue: (target.ai && target.ai.nextCue) || '',
      progressComment: (target.ai && target.ai.progressComment) || ''
    };
  }

  function buildPracticePrescription(entries, stageMode, swings) {
    const diag = analyzeWeaknesses(entries, stageMode);
    const topCues = getTopStarCues(entries, 3);
    const lastPractice = GN.model.sortEntriesDesc(entries).find((e) => e.kind === 'practice');
    return {
      hasRoundData: diag.hasData,
      stage: diag.stage,
      leakTitle: diag.topLeak.title,
      strokeGainEst: diag.topLeak.strokeGainEst,
      recommendedTheme: diag.topLeak.recommendedTheme,
      recommendedDrills: diag.topLeak.recommendedDrills,
      summary: diag.topLeak.summary,
      topStarCues: topCues,
      lastPracticeTitle: lastPractice ? (lastPractice.title || lastPractice.practice.theme) : '',
      latestSwing: getLatestSwingInsight(swings)
    };
  }

  function getCourseStats(entries, placeName) {
    const clean = GN.model.safeStr(placeName);
    if (!clean) return null;
    const rounds = getAllCompletedRounds(entries).filter((e) => e.place === clean);
    if (!rounds.length) return null;
    const scores = rounds.map((r) => r.round.scoreTotal);
    const putts = rounds.map((r) => r.round.puttsTotal).filter((p) => p !== null);
    return {
      place: clean,
      count: rounds.length,
      avgScore: +(scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1),
      bestScore: Math.min(...scores),
      avgPutts: putts.length ? +(putts.reduce((a, b) => a + b, 0) / putts.length).toFixed(1) : null,
      latestRound: rounds[0]
    };
  }

  function buildRoundBriefing(entries, placeName, windSpeed, clubRules, stageMode, swings) {
    const stageInfo = evaluateStageProgress(entries, stageMode);
    const stage = stageInfo.activeStage;
    const courseStats = getCourseStats(entries, placeName);
    const topCues = getTopStarCues(entries, 2);
    const ws = GN.model.safeNum(windSpeed, null);
    let windAdvice = '風は穏やか。いつも通り自分のキャリー基準で攻めましょう。';
    if (ws !== null) {
      if (ws >= 7) {
        windAdvice = `強風（${ws}m/s）注意！8割のコンパクトスイング＋1〜2番手大きめで転がし優先。`;
      } else if (ws >= 4.5) {
        windAdvice = `やや風あり（${ws}m/s）。向かい風は1番手大きく、安全な広いサイド狙いを徹底。`;
      }
    }
    const defaultStep1Rules = GN.model.GAME_PLAN_RULES;
    const hasCustomRules = Array.isArray(clubRules) && clubRules.length &&
      JSON.stringify(clubRules) !== JSON.stringify(defaultStep1Rules);
    const rules = (stage.step === 1 && hasCustomRules)
      ? clubRules.slice(0, 3)
      : stage.rules.slice(0, 3);

    return {
      stage,
      courseStats,
      windAdvice,
      topStarCues: topCues,
      rules,
      latestSwing: getLatestSwingInsight(swings)
    };
  }

  function checkAchievements(entry, allEntries) {
    if (!entry || entry.kind !== 'round' || entry.round.scoreTotal === null) return [];
    if (entry.round.roundType !== '18H') return [];

    const others = getCompleted18Rounds(allEntries).filter((e) => e.id !== entry.id);
    const badges = [];
    const sc = entry.round.scoreTotal;
    const pt = entry.round.puttsTotal;

    if (sc <= 75) badges.push('👑 祝・75以下達成！');
    else if (sc <= 79) badges.push('🏆 祝・80切り（70台）達成！');
    else if (sc <= 89) badges.push('🏆 祝・90切り達成！');
    else if (sc <= 99) badges.push('🎊 祝・100切り達成！');

    const prevBestScore = others.length ? Math.min(...others.map((e) => e.round.scoreTotal)) : null;
    if (prevBestScore === null || sc < prevBestScore) {
      badges.push('🏆 自己ベスト更新');
    }

    if (pt !== null) {
      const prevPutts = others.map((e) => e.round.puttsTotal).filter((x) => x !== null);
      const prevBestPutt = prevPutts.length ? Math.min(...prevPutts) : null;
      if (prevBestPutt === null || pt < prevBestPutt) {
        badges.push('🏆 最少パット更新');
      }
    }

    if ((entry.round.obCount || 0) === 0) {
      badges.push('✨ OBゼロ達成');
    }
    if ((entry.round.threePutts || 0) === 0 && pt !== null) {
      badges.push('✨ 3パットゼロ');
    }

    if (others.length) {
      const beforeAuto = evaluateStageProgress(others, 'auto').autoStage;
      const withEntry = others.some((x) => x.id === entry.id) ? allEntries : [...others, entry];
      const afterAuto = evaluateStageProgress(withEntry, 'auto').autoStage;
      if (afterAuto.step > beforeAuto.step) {
        badges.push(`🎓 ステージ昇格！次は「${afterAuto.shortLabel}」`);
      }
    }

    return badges;
  }

  GN.insights = {
    TARGET_100,
    getCompleted18Rounds,
    getAllCompletedRounds,
    evaluateStageProgress,
    analyzeWeaknesses,
    getTopStarCues,
    getTopStarDrills,
    buildPracticePrescription,
    getLatestSwingInsight,
    getCourseStats,
    buildRoundBriefing,
    checkAchievements
  };
})(window);
