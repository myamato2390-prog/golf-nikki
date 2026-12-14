(function (global) {
  'use strict';
  const GN = (global.GolfNikki = global.GolfNikki || {});

  function buildExportSheets(entries, clubBag, yearFilter, stageMode, swings) {
    const list = GN.model.sortEntriesDesc(entries).filter((e) => !yearFilter || yearFilter === 'all' || e.date.startsWith(yearFilter));
    const rounds = list.filter((e) => e.kind === 'round');
    const practices = list.filter((e) => e.kind === 'practice');
    const stats = GN.stats.computeSummaryStats(entries, yearFilter, stageMode);
    const diag = GN.insights.analyzeWeaknesses(entries, stageMode);

    const roundRows = [
      ['日付', 'ゴルフ場', '種別', 'ティー', 'ひとこと', '合計スコア', '前半', '後半', 'パット数', 'OB数', 'アプローチ大ミス', '3パット', '寄せワン', 'パーオン数', '損した原因', '天気', '風', 'ベストショット', 'メモ']
    ];
    for (const r of rounds) {
      const rd = r.round;
      roundRows.push([
        r.date, r.place, rd.roundType, rd.tee, r.title,
        rd.scoreTotal ?? '', rd.scoreOut ?? '', rd.scoreIn ?? '',
        rd.puttsTotal ?? '', rd.obCount, rd.approachMiss, rd.threePutts, rd.yoseOne, rd.girCount ?? '',
        (rd.leaks || []).join(' / '),
        r.weather,
        r.windDir ? `${r.windDir} ${r.windSpeed ?? ''}m/s` : '',
        rd.bestShot, r.memo
      ]);
    }

    const practiceRows = [
      ['日付', '練習場・場所', '種別', '今日のテーマ', 'ひとこと', '球数', '手応え', '番手', 'ドリル(★=ハマった)', '意識ワード(★=ハマった)', '実測キャリー', 'メモ']
    ];
    for (const p of practices) {
      const pr = p.practice;
      const carries = Object.entries(pr.measuredCarries || {}).map(([k, v]) => `${k}:${v}yd`).join(' ');
      practiceRows.push([
        p.date, p.place, pr.type, pr.theme, p.title,
        pr.balls ?? '', pr.feeling,
        pr.clubs.map((c) => c.name + (c.star ? '★' : '')).join(' '),
        pr.drills.map((d) => d.name + (d.star ? '★' : '')).join(' / '),
        pr.cues.map((c) => c.name + (c.star ? '★' : '')).join(' / '),
        carries, p.memo
      ]);
    }

    const bag = GN.clubs.normalizeClubBag(clubBag);
    const clubRows = [
      ['番手', '使用', 'フルキャリー(yd)', 'メモ'],
      ...bag.clubs.map((c) => [c.name, c.active ? '◯' : '-', c.carry, c.note]),
      [],
      ['ウェッジ振り幅表', '8時-4時(小)', '9時-3時(ハーフ)', 'フル'],
      ...['PW', 'AW', 'SW'].map((k) => [k, bag.wedges[k].small8_4, bag.wedges[k].half9_3, bag.wedges[k].full10_2])
    ];

    const summaryRows = [
      ['項目', '数値'],
      ['集計期間', yearFilter === 'all' || !yearFilter ? '全期間' : `${yearFilter}年`],
      ['現在の目標ステージ', diag.stage ? diag.stage.name : 'Step 1：100切り'],
      ['18Hラウンド回数', stats.roundCount18],
      ['ベストスコア(18H)', stats.bestScore18 ?? ''],
      ['平均スコア(18H)', stats.avgScore18 ?? ''],
      ['100切り達成回数', stats.sub100Count],
      ['90切り達成回数', stats.sub90Count],
      ['80切り達成回数', stats.sub80Count],
      ['平均パット(18H)', stats.avgPutts18 ?? ''],
      ['平均パーオン(18H)', stats.avgGir18 ?? ''],
      ['総練習回数', stats.practiceCount],
      ['総練習球数', stats.totalBalls],
      ['現在の最優先弱点', diag.topLeak.title],
      [],
      ['★ハマった意識ランキング', '回数'],
      ...stats.topCues.map((c) => [c.name, c.stars]),
      [],
      ['★ハマったドリルランキング', '回数'],
      ...stats.topDrills.map((d) => [d.name, d.stars])
    ];

    const sheets = [
      { name: 'ラウンド一覧', rows: roundRows },
      { name: '練習一覧', rows: practiceRows },
      { name: 'マイ飛距離表', rows: clubRows },
      { name: '上達サマリー', rows: summaryRows }
    ];

    if (Array.isArray(swings) && swings.length) {
      const sortSwings = (GN.swing && GN.swing.sortSwingsDesc) ? GN.swing.sortSwingsDesc : (x) => x;
      const swingRows = [
        ['日付', '時刻', 'アングル', 'クラブ', 'AI総合点', '骨格自動スコア', '頭左右ブレ(%)', '前傾起き上がり(°)', '良かった点', '直す1点', 'おすすめドリル', '次の意識', '経過コメント']
      ];
      for (const s of sortSwings(swings)) {
        const ai = s.ai || {};
        const m = s.metrics || {};
        swingRows.push([
          s.date,
          s.time,
          s.angle === 'front' ? '正面' : '後方',
          s.club,
          ai.totalScore ?? '',
          m.autoScore ?? '',
          m.headMoveXPct ?? '',
          m.spineRiseDeg ?? '',
          ai.goodPoint || '',
          ai.mainFix || '',
          ai.recommendedDrill || '',
          ai.nextCue || '',
          ai.progressComment || ''
        ]);
      }
      sheets.push({ name: 'スイング解析', rows: swingRows });
    }

    return sheets;
  }

  function createExcelFile(entries, clubBag, yearFilter, stageMode, swings) {
    const sheets = buildExportSheets(entries, clubBag, yearFilter, stageMode, swings);
    const bytes = GN.xlsx.buildWorkbookBytes(sheets);
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const filename = `ゴルフ日記_${GN.model.todayStr(0)}.xlsx`;
    return { blob, filename };
  }

  GN.exporter = {
    buildExportSheets,
    createExcelFile
  };
})(window);
