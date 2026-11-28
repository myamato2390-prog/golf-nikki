(function (global) {
  'use strict';
  const GN = (global.GolfNikki = global.GolfNikki || {});

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    const str = String(text || '').replace(/\r/g, '');
    if (!str) return [];
    const lines = [];
    for (const para of str.split('\n')) {
      let line = '';
      for (const ch of para) {
        const test = line + ch;
        if (ctx.measureText(test).width > maxWidth && line) {
          lines.push(line);
          line = ch;
          if (maxLines && lines.length >= maxLines) return lines;
        } else {
          line = test;
        }
      }
      if (line) {
        lines.push(line);
        if (maxLines && lines.length >= maxLines) return lines;
      }
    }
    return lines;
  }

  function renderCardCanvas(entry, allEntries, playerName, stageMode) {
    const W = 780;
    const H = 1040;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const isRound = entry.kind === 'round';
    const themeMain = isRound ? '#1b5e3a' : '#175b7d';
    const themeDark = isRound ? '#103c24' : '#0f3d55';
    const accentGold = '#f2c14e';

    // Outer background
    ctx.fillStyle = '#edf3ef';
    ctx.fillRect(0, 0, W, H);

    // Card surface
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, 28, 28, W - 56, H - 56, 28);
    ctx.fill();

    // Header banner
    ctx.save();
    roundRect(ctx, 28, 28, W - 56, 220, 28);
    ctx.clip();
    const grad = ctx.createLinearGradient(28, 28, W - 28, 248);
    grad.addColorStop(0, themeDark);
    grad.addColorStop(1, themeMain);
    ctx.fillStyle = grad;
    ctx.fillRect(28, 28, W - 56, 220);

    // Subtle decorative circle
    ctx.fillStyle = 'rgba(242, 193, 78, 0.16)';
    ctx.beginPath();
    ctx.arc(W - 95, 90, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Kind badge & Date
    ctx.fillStyle = accentGold;
    roundRect(ctx, 56, 54, isRound ? 175 : 150, 38, 19);
    ctx.fill();
    ctx.fillStyle = '#14231b';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(isRound ? '⛳ ラウンド記録' : '🏌️ 練習記録', 72, 80);

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(`${entry.date}  ${entry.startTime || ''}`, 56, 128);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    const placeLine = (entry.place || (isRound ? 'コース未記入' : '練習場未記入')).slice(0, 20);
    ctx.fillText(placeLine, 56, 174);

    const weatherLine = [entry.weather, entry.windDir ? `${entry.windDir}${entry.windSpeed !== null ? ' ' + entry.windSpeed + 'm/s' : ''}` : '', entry.temp !== null ? `${entry.temp}℃` : ''].filter(Boolean).join(' / ');
    if (weatherLine) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = '20px sans-serif';
      ctx.fillText(weatherLine, 56, 214);
    }

    let y = 278;

    // Achievement badges if round
    if (isRound) {
      const badges = GN.insights.checkAchievements(entry, allEntries || [entry]);
      if (badges.length) {
        ctx.fillStyle = '#fff6d8';
        roundRect(ctx, 56, y, W - 112, 48, 12);
        ctx.fill();
        ctx.strokeStyle = accentGold;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#7c5300';
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText(badges.slice(0, 2).join('   '), 74, y + 32);
        y += 66;
      }

      // Score hero box
      ctx.fillStyle = '#f4f8f5';
      roundRect(ctx, 56, y, W - 112, 152, 18);
      ctx.fill();

      ctx.fillStyle = '#5c6e64';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(`トータル (${entry.round.roundType})`, 82, y + 36);

      ctx.fillStyle = themeDark;
      ctx.font = 'bold 76px sans-serif';
      const scText = entry.round.scoreTotal !== null ? String(entry.round.scoreTotal) : '--';
      ctx.fillText(scText, 80, y + 116);

      ctx.fillStyle = '#2d4437';
      ctx.font = 'bold 24px sans-serif';
      const outIn = (entry.round.scoreOut !== null || entry.round.scoreIn !== null)
        ? `前半 ${entry.round.scoreOut ?? '-'} / 後半 ${entry.round.scoreIn ?? '-'}`
        : '';
      ctx.fillText(outIn, 270, y + 54);
      ctx.fillText(`パット: ${entry.round.puttsTotal ?? '--'}打（3パット ${entry.round.threePutts || 0}回）`, 270, y + 92);
      ctx.fillText(`OB: ${entry.round.obCount || 0}回  /  アプローチ大ミス: ${entry.round.approachMiss || 0}回`, 270, y + 130);
      y += 174;
    } else {
      // Practice hero box
      ctx.fillStyle = '#f2f7fa';
      roundRect(ctx, 56, y, W - 112, 126, 18);
      ctx.fill();

      ctx.fillStyle = '#4f6470';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(`今日のテーマ：${entry.practice.theme || '基礎練習'}`, 80, y + 38);

      ctx.fillStyle = themeDark;
      ctx.font = 'bold 54px sans-serif';
      ctx.fillText(`${entry.practice.balls !== null ? entry.practice.balls + ' 球' : '-- 球'}`, 80, y + 102);

      ctx.fillStyle = '#1f4f68';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(`${entry.practice.type}  ／  手応え ${entry.practice.feeling || '-'}`, 320, y + 94);
      y += 148;
    }

    // Title
    if (entry.title) {
      ctx.fillStyle = '#18241e';
      ctx.font = 'bold 28px sans-serif';
      const tLines = wrapLines(ctx, `「${entry.title}」`, W - 120, 2);
      for (const ln of tLines) {
        ctx.fillText(ln, 56, y + 24);
        y += 38;
      }
      y += 10;
    }

    // Details box
    ctx.fillStyle = '#fafbfa';
    roundRect(ctx, 56, y, W - 112, 230, 16);
    ctx.fill();
    ctx.strokeStyle = '#dce5df';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    let dy = y + 36;
    if (isRound) {
      ctx.fillStyle = '#1b5e3a';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('🔍 ラウンド振り返り & 次の課題', 78, dy);
      dy += 36;
      ctx.fillStyle = '#26342c';
      ctx.font = '22px sans-serif';
      const leaks = (entry.round.leaks && entry.round.leaks.length) ? entry.round.leaks.join('・') : '未選択';
      ctx.fillText(`一番損した原因：${leaks}`, 78, dy);
      dy += 36;
      if (entry.round.bestShot) {
        const bLines = wrapLines(ctx, `★ナイスショット：${entry.round.bestShot}`, W - 156, 2);
        for (const bl of bLines) {
          ctx.fillText(bl, 78, dy);
          dy += 30;
        }
      }
      const nextDiag = GN.insights.analyzeWeaknesses(allEntries || [entry], stageMode);
      ctx.fillStyle = '#9e5308';
      ctx.font = 'bold 21px sans-serif';
      ctx.fillText(`▶ 次のおすすめ練習：${nextDiag.topLeak.recommendedTheme}`, 78, dy + 8);
    } else {
      ctx.fillStyle = '#175b7d';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('★ ハマった意識・ドリル・番手', 78, dy);
      dy += 36;
      const cues = GN.model.sortStarFirst(entry.practice.cues).map((c) => (c.star ? '★' : '・') + c.name);
      const drills = GN.model.sortStarFirst(entry.practice.drills).map((d) => (d.star ? '★' : '・') + d.name);
      const clubs = GN.model.sortStarFirst(entry.practice.clubs).map((cl) => cl.name + (cl.star ? '★' : ''));
      ctx.fillStyle = '#22313a';
      ctx.font = '21px sans-serif';
      for (const ln of wrapLines(ctx, `意識：${cues.join(' / ') || 'なし'}`, W - 156, 2)) {
        ctx.fillText(ln, 78, dy); dy += 30;
      }
      for (const ln of wrapLines(ctx, `ドリル：${drills.join(' / ') || 'なし'}`, W - 156, 2)) {
        ctx.fillText(ln, 78, dy); dy += 30;
      }
      ctx.fillText(`番手：${clubs.join(' ') || 'なし'}`, 78, dy);
    }

    y += 252;

    // Memo lines
    if (entry.memo && y < H - 110) {
      ctx.fillStyle = '#4d5d54';
      ctx.font = '20px sans-serif';
      const mLines = wrapLines(ctx, `メモ：${entry.memo}`, W - 116, 3);
      for (const ml of mLines) {
        if (y > H - 96) break;
        ctx.fillText(ml, 56, y);
        y += 28;
      }
    }

    // Footer
    const cardStage = GN.insights.evaluateStageProgress(allEntries || [entry], stageMode).activeStage;
    ctx.fillStyle = '#75877d';
    ctx.font = 'bold 19px sans-serif';
    const owner = playerName ? `${playerName} のゴルフ日記` : `ゴルフ日記（${cardStage.shortLabel}ナビ）`;
    ctx.fillText(owner, 56, H - 54);
    ctx.textAlign = 'right';
    ctx.fillText('Golf-Nikki', W - 56, H - 54);
    ctx.textAlign = 'left';

    return canvas;
  }

  function renderSummaryCanvas(stats, diagnosis, playerName, yearLabel) {
    const stageShort = (diagnosis && diagnosis.stage && diagnosis.stage.shortLabel) || (stats && stats.stageShort) || '100切り';
    const W = 780;
    const H = 960;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#eef4f0';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, 28, 28, W - 56, H - 56, 28);
    ctx.fill();

    ctx.save();
    roundRect(ctx, 28, 28, W - 56, 168, 28);
    ctx.clip();
    const grad = ctx.createLinearGradient(28, 28, W - 28, 196);
    grad.addColorStop(0, '#103c24');
    grad.addColorStop(1, '#1b5e3a');
    ctx.fillStyle = grad;
    ctx.fillRect(28, 28, W - 56, 168);
    ctx.restore();

    ctx.fillStyle = '#f2c14e';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(`🏆 ${stageShort}上達レポート（${yearLabel === 'all' ? '全期間' : yearLabel + '年'}）`, 56, 78);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px sans-serif';
    ctx.fillText(playerName ? `${playerName} の成績まとめ` : 'ゴルフ日記 成績まとめ', 56, 134);

    // 4 KPI boxes
    const kpis = [
      { label: 'ベストスコア(18H)', val: stats.bestScore18 !== null ? `${stats.bestScore18}` : '--', sub: `100切り ${stats.sub100Count}回` },
      { label: '平均スコア(18H)', val: stats.avgScore18 !== null ? `${stats.avgScore18}` : '--', sub: `平均パット ${stats.avgPutts18 ?? '--'}` },
      { label: 'ラウンド回数', val: `${stats.totalRoundCount}回`, sub: `18H: ${stats.roundCount18}回` },
      { label: '練習回数・球数', val: `${stats.practiceCount}回`, sub: `計 ${stats.totalBalls}球` }
    ];

    let kx = 56, ky = 224;
    kpis.forEach((k, i) => {
      const boxW = 324;
      const boxH = 128;
      const x = kx + (i % 2) * (boxW + 20);
      const y = ky + Math.floor(i / 2) * (boxH + 18);
      ctx.fillStyle = '#f4f8f5';
      roundRect(ctx, x, y, boxW, boxH, 16);
      ctx.fill();
      ctx.fillStyle = '#5a6e62';
      ctx.font = 'bold 19px sans-serif';
      ctx.fillText(k.label, x + 20, y + 34);
      ctx.fillStyle = '#103c24';
      ctx.font = 'bold 46px sans-serif';
      ctx.fillText(k.val, x + 20, y + 86);
      ctx.fillStyle = '#2d5740';
      ctx.font = '18px sans-serif';
      ctx.fillText(k.sub, x + 20, y + 114);
    });

    let y = 528;
    ctx.fillStyle = '#fff8e1';
    roundRect(ctx, 56, y, W - 112, 148, 16);
    ctx.fill();
    ctx.strokeStyle = '#f2c14e';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#855300';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(`🎯 現在の最優先テーマ（${stageShort}作戦）`, 78, y + 38);
    ctx.fillStyle = '#232d27';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(diagnosis.topLeak.title, 78, y + 78);
    ctx.font = '20px sans-serif';
    for (const ln of wrapLines(ctx, diagnosis.topLeak.summary, W - 156, 2)) {
      ctx.fillText(ln, 78, y + 110);
      y += 26;
    }

    y = 704;
    ctx.fillStyle = '#18241e';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('★ ハマった意識 TOP3', 56, y);
    y += 34;
    ctx.font = '21px sans-serif';
    ctx.fillStyle = '#2d4437';
    const cues = stats.topCues.slice(0, 3);
    if (!cues.length) {
      ctx.fillText('練習記録で「★ハマった」を付けるとここに並びます', 56, y);
    } else {
      cues.forEach((c, idx) => {
        ctx.fillText(`${idx + 1}. ★${c.name}（${c.stars}回）`, 56, y);
        y += 34;
      });
    }

    ctx.fillStyle = '#75877d';
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(`ゴルフ日記（${stageShort}最速ナビ）`, 56, H - 54);
    return canvas;
  }

  function canvasToPngBlob(canvas) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    });
  }

  GN.share = {
    renderCardCanvas,
    renderSummaryCanvas,
    canvasToPngBlob
  };
})(window);
