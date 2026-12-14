(function (global) {
  'use strict';
  const GN = (global.GolfNikki = global.GolfNikki || {});

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderScoreTrendSvg(rounds, stage) {
    const targetScore = (stage && stage.scoreMax) || 99;
    const stageShort = (stage && stage.shortLabel) || '100切り';
    const list = (Array.isArray(rounds) ? rounds : [])
      .filter((e) => e.kind === 'round' && e.round.roundType === '18H' && e.round.scoreTotal !== null)
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));

    if (!list.length) {
      return `<div class="chart-empty">18Hのラウンドを記録すると、${esc(stageShort)}ライン（${targetScore}打）とスコア推移グラフが表示されます。</div>`;
    }

    const recent = list.slice(-12);
    const W = 360;
    const H = 195;
    const padL = 36;
    const padR = 16;
    const padT = 22;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const scores = recent.map((e) => e.round.scoreTotal);
    const minVal = Math.min(targetScore - 7, Math.min(...scores) - 4);
    const maxVal = Math.max(targetScore + 7, Math.max(...scores) + 4);
    const span = Math.max(10, maxVal - minVal);

    const xOf = (idx) => {
      if (recent.length === 1) return padL + plotW / 2;
      return padL + (idx / (recent.length - 1)) * plotW;
    };
    const yOf = (val) => padT + ((val - minVal) / span) * plotH;

    // Target line
    const yTarget = yOf(targetScore);
    const stepGrid = span > 30 ? 10 : 5;
    const firstGrid = Math.ceil(minVal / stepGrid) * stepGrid;
    let grids = '';
    for (let v = firstGrid; v <= maxVal; v += stepGrid) {
      const y = yOf(v);
      grids += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-width="1" />`;
      grids += `<text x="${padL - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--text-muted)">${v}</text>`;
    }

    // Moving average (3 rounds)
    const maPoints = [];
    for (let i = 0; i < recent.length; i++) {
      const start = Math.max(0, i - 2);
      const slice = scores.slice(start, i + 1);
      const avg = slice.reduce((a, b) => a + b, 0) / slice.length;
      maPoints.push(`${xOf(i).toFixed(1)},${yOf(avg).toFixed(1)}`);
    }

    const mainPoints = recent.map((e, i) => `${xOf(i).toFixed(1)},${yOf(e.round.scoreTotal).toFixed(1)}`);
    let dots = '';
    recent.forEach((e, i) => {
      const x = xOf(i);
      const y = yOf(e.round.scoreTotal);
      const sc = e.round.scoreTotal;
      const isClear = sc <= targetScore;
      const fill = isClear ? '#f2c14e' : '#2e9e62';
      const dateLabel = e.date.slice(5).replace('-', '/');
      dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${fill}" stroke="#fff" stroke-width="1.5" />`;
      dots += `<text x="${x.toFixed(1)}" y="${(y - 9).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="${isClear ? '#d49a1a' : 'var(--text-main)'}">${sc}</text>`;
      if (e.round.puttsTotal !== null) {
        dots += `<text x="${x.toFixed(1)}" y="${(y + 15).toFixed(1)}" text-anchor="middle" font-size="9" fill="var(--text-muted)">(${e.round.puttsTotal}p)</text>`;
      }
      if (recent.length <= 7 || i === 0 || i === recent.length - 1 || i % 2 === 0) {
        dots += `<text x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="9.5" fill="var(--text-muted)">${esc(dateLabel)}</text>`;
      }
    });

    return `
      <svg viewBox="0 0 ${W} ${H}" class="svg-chart" role="img" aria-label="スコア推移グラフ">
        ${grids}
        <rect x="${padL}" y="${padT}" width="${plotW}" height="${Math.max(0, yTarget - padT).toFixed(1)}" fill="rgba(46, 158, 98, 0.08)" />
        <line x1="${padL}" y1="${yTarget.toFixed(1)}" x2="${W - padR}" y2="${yTarget.toFixed(1)}" stroke="#e05a47" stroke-width="1.5" stroke-dasharray="5 3" />
        <text x="${W - padR}" y="${(yTarget - 4).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="700" fill="#e05a47">${esc(stageShort)}ライン (${targetScore})</text>
        ${recent.length >= 2 ? `<polyline fill="none" stroke="rgba(242,193,78,0.6)" stroke-width="2" stroke-dasharray="3 3" points="${maPoints.join(' ')}" />` : ''}
        ${recent.length >= 2 ? `<polyline fill="none" stroke="#2e9e62" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" points="${mainPoints.join(' ')}" />` : ''}
        ${dots}
      </svg>`;
  }

  function renderLeakBalanceSvg(diagnosis) {
    const stageShort = (diagnosis && diagnosis.stage && diagnosis.stage.shortLabel) || '100切り';
    if (!diagnosis || !diagnosis.hasData) {
      return `<div class="chart-empty">18Hのラウンドデータが増えると、${esc(stageShort)}安全帯との比較グラフが表示されます。</div>`;
    }

    const metrics = diagnosis.metrics || [];
    const W = 360;
    const rowH = 38;
    const H = 26 + metrics.length * rowH;
    const labelW = 108;
    const barX = labelW + 6;
    const barMaxW = W - barX - 66;
    const safeZoneW = barMaxW * 0.55; // 1.0x target ends at 55% width

    let rows = `
      <rect x="${barX}" y="18" width="${safeZoneW.toFixed(1)}" height="${(metrics.length * rowH - 6).toFixed(1)}" rx="4" fill="rgba(46, 158, 98, 0.12)" />
      <line x1="${(barX + safeZoneW).toFixed(1)}" y1="14" x2="${(barX + safeZoneW).toFixed(1)}" y2="${H - 4}" stroke="#2e9e62" stroke-width="1.5" stroke-dasharray="3 2" />
      <text x="${(barX + safeZoneW).toFixed(1)}" y="11" text-anchor="middle" font-size="9.5" font-weight="700" fill="#2e9e62">${esc(stageShort)}安全ライン</text>
    `;

    metrics.forEach((m, i) => {
      const y = 26 + i * rowH;
      const safeRatio = Number.isFinite(m.ratio) ? m.ratio : 1.0;
      const ratioClamped = Math.min(1.8, Math.max(0.08, safeRatio));
      const fillW = Math.min(barMaxW, ratioClamped * safeZoneW);
      const isOver = safeRatio > 1.02;
      const color = isOver ? '#e05a47' : '#2e9e62';
      const targetText = m.target === 0 ? '0回厳守' : `目安 ${m.target}${esc(m.unit)}以下`;

      rows += `<text x="2" y="${y + 14}" font-size="11.5" font-weight="600" fill="var(--text-main)">${esc(m.label)}</text>`;
      rows += `<rect x="${barX}" y="${y + 2}" width="${barMaxW}" height="16" rx="8" fill="var(--chart-track)" />`;
      rows += `<rect x="${barX}" y="${y + 2}" width="${fillW.toFixed(1)}" height="16" rx="8" fill="${color}" />`;
      rows += `<text x="${barX + barMaxW + 6}" y="${y + 14}" font-size="11" font-weight="700" fill="${isOver ? '#e05a47' : 'var(--text-main)'}">${m.avg}${esc(m.unit)}</text>`;
      rows += `<text x="2" y="${y + 28}" font-size="9.5" fill="var(--text-muted)">${targetText}</text>`;
    });

    return `<svg viewBox="0 0 ${W} ${H}" class="svg-chart" role="img" aria-label="${esc(stageShort)}弱点バランス診断">${rows}</svg>`;
  }

  function renderSwingTrendSvg(swings, angleFilter) {
    const normalize = GN.swing && GN.swing.normalizeSwing ? GN.swing.normalizeSwing : (x) => x;
    const effScore = GN.swing && GN.swing.getEffectiveScore ? GN.swing.getEffectiveScore : (s) => (s && s.ai ? s.ai.totalScore : null);
    const list = (Array.isArray(swings) ? swings : [])
      .map(normalize)
      .filter((s) => (!angleFilter || angleFilter === 'all' || s.angle === angleFilter) && effScore(s) !== null)
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

    if (!list.length) {
      return '<div class="chart-empty">スイング解析を保存すると、総合点（100点満点）の上達推移グラフが表示されます。</div>';
    }

    const recent = list.slice(-12);
    const W = 360;
    const H = 175;
    const padL = 34;
    const padR = 16;
    const padT = 20;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const scores = recent.map(effScore);
    const minVal = Math.max(0, Math.min(45, Math.min(...scores) - 8));
    const maxVal = 100;
    const span = Math.max(20, maxVal - minVal);

    const xOf = (idx) => (recent.length === 1 ? padL + plotW / 2 : padL + (idx / (recent.length - 1)) * plotW);
    const yOf = (val) => padT + ((maxVal - val) / span) * plotH;

    let grids = '';
    for (const v of [50, 60, 70, 80, 90, 100]) {
      if (v < minVal || v > maxVal) continue;
      const y = yOf(v);
      grids += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-width="1" />`;
      grids += `<text x="${padL - 5}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="9.5" fill="var(--text-muted)">${v}</text>`;
    }

    const y80 = yOf(80);
    const mainPoints = recent.map((s, i) => `${xOf(i).toFixed(1)},${yOf(effScore(s)).toFixed(1)}`);
    let dots = '';
    recent.forEach((s, i) => {
      const sc = effScore(s);
      const x = xOf(i);
      const y = yOf(sc);
      const isHigh = sc >= 80;
      const fill = s.angle === 'front' ? '#175b7d' : '#2e9e62';
      const dateLabel = s.date.slice(5).replace('-', '/');
      dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${isHigh ? '#f2c14e' : fill}" stroke="#fff" stroke-width="1.5" />`;
      dots += `<text x="${x.toFixed(1)}" y="${(y - 8).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--text-main)">${sc}</text>`;
      if (recent.length <= 7 || i === 0 || i === recent.length - 1 || i % 2 === 0) {
        dots += `<text x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="9.5" fill="var(--text-muted)">${esc(dateLabel)}</text>`;
      }
    });

    return `
      <svg viewBox="0 0 ${W} ${H}" class="svg-chart" role="img" aria-label="スイング総合点推移">
        ${grids}
        <rect x="${padL}" y="${padT}" width="${plotW}" height="${Math.max(0, y80 - padT).toFixed(1)}" fill="rgba(46, 158, 98, 0.09)" />
        <line x1="${padL}" y1="${y80.toFixed(1)}" x2="${W - padR}" y2="${y80.toFixed(1)}" stroke="#2e9e62" stroke-width="1.2" stroke-dasharray="4 3" />
        <text x="${W - padR}" y="${(y80 - 4).toFixed(1)}" text-anchor="end" font-size="9" font-weight="700" fill="#2e9e62">安定ライン (80点)</text>
        ${recent.length >= 2 ? `<polyline fill="none" stroke="#175b7d" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" points="${mainPoints.join(' ')}" />` : ''}
        ${dots}
      </svg>`;
  }

  function renderSwingMetricTrendSvg(swings, angle) {
    const isFront = angle === 'front';
    const valFn = isFront
      ? (s) => (s.metrics && s.metrics.detected && s.metrics.headMoveXPct !== null ? s.metrics.headMoveXPct : null)
      : (s) => (s.metrics && s.metrics.detected && s.metrics.spineRiseDeg !== null ? s.metrics.spineRiseDeg : null);
    const label = isFront ? '頭の左右ブレ（上半身比%）※低いほど安定' : '前傾の起き上がり角度（°）※0°に近いほど安定';
    const goodMax = isFront ? 12 : 6;
    const unit = isFront ? '%' : '°';

    const list = (Array.isArray(swings) ? swings : [])
      .filter((s) => s && s.angle === angle && valFn(s) !== null)
      .slice()
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
      .slice(-10);

    if (!list.length) {
      return `<div class="chart-empty">${isFront ? '正面' : '後方'}の骨格計測データが増えると「${esc(label.split('※')[0])}」の推移が表示されます。</div>`;
    }

    const W = 360;
    const H = 148;
    const padL = 34;
    const padR = 16;
    const padT = 22;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const vals = list.map(valFn);
    const maxVal = Math.max(goodMax * 2, Math.max(...vals) + 4, 15);
    const xOf = (idx) => (list.length === 1 ? padL + plotW / 2 : padL + (idx / (list.length - 1)) * plotW);
    const yOf = (v) => padT + ((maxVal - v) / maxVal) * plotH;
    const yGood = yOf(goodMax);
    const pts = list.map((s, i) => `${xOf(i).toFixed(1)},${yOf(valFn(s)).toFixed(1)}`);

    let dots = '';
    list.forEach((s, i) => {
      const v = valFn(s);
      const x = xOf(i);
      const y = yOf(v);
      const ok = v <= goodMax;
      dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="${ok ? '#2e9e62' : '#e05a47'}" stroke="#fff" stroke-width="1.3" />`;
      dots += `<text x="${x.toFixed(1)}" y="${(y - 7).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--text-main)">${v}${unit}</text>`;
      dots += `<text x="${x.toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="9" fill="var(--text-muted)">${esc(s.date.slice(5).replace('-', '/'))}</text>`;
    });

    return `
      <div style="font-size:11.5px;font-weight:800;color:var(--text-muted);margin-bottom:4px;">${esc(label)}</div>
      <svg viewBox="0 0 ${W} ${H}" class="svg-chart" role="img" aria-label="${esc(label)}">
        <rect x="${padL}" y="${yGood.toFixed(1)}" width="${plotW}" height="${Math.max(0, (padT + plotH) - yGood).toFixed(1)}" fill="rgba(46, 158, 98, 0.1)" />
        <line x1="${padL}" y1="${yGood.toFixed(1)}" x2="${W - padR}" y2="${yGood.toFixed(1)}" stroke="#2e9e62" stroke-width="1.2" stroke-dasharray="4 3" />
        <text x="${W - padR}" y="${(yGood - 4).toFixed(1)}" text-anchor="end" font-size="9" font-weight="700" fill="#2e9e62">合格圏 ≤${goodMax}${unit}</text>
        ${list.length >= 2 ? `<polyline fill="none" stroke="#0f766e" stroke-width="2.2" points="${pts.join(' ')}" />` : ''}
        ${dots}
      </svg>`;
  }

  GN.chart = {
    renderScoreTrendSvg,
    renderLeakBalanceSvg,
    renderSwingTrendSvg,
    renderSwingMetricTrendSvg
  };
})(window);
