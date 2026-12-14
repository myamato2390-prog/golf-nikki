(function (global) {
  'use strict';
  const GN = (global.GolfNikki = global.GolfNikki || {});

  const FRONT_CHECK_ITEMS = [
    { key: 'head', label: '頭の位置（左右のブレ）', desc: 'インパクトまで頭の位置が左右に大きく動かず軸が保てているか' },
    { key: 'weight', label: '体重移動（右→左）', desc: 'トップで右足にのり、インパクト〜フィニッシュで左足に乗れているか' },
    { key: 'setup', label: 'スタンス幅・ボール位置', desc: '構えの幅が番手に合っていて、バランス良く構えられているか' },
    { key: 'impact', label: 'インパクトの手の位置', desc: 'すくい打ちにならず、手元がボールより少し先行（ハンドファースト）しているか' },
    { key: 'finish', label: 'フィニッシュのバランス', desc: '左足1本にしっかり乗り切り、ふらつかずに3秒止まれそうか' }
  ];

  const BACK_CHECK_ITEMS = [
    { key: 'posture', label: '前傾角度のキープ', desc: 'アドレスで作った前傾が、トップやインパクトで伸び上がらず保てているか' },
    { key: 'takeaway', label: 'テークバックの軌道', desc: 'クラブを極端にインサイドに引きすぎず、体の回転と一緒に上げられているか' },
    { key: 'top', label: 'トップの位置と形', desc: 'オーバースイングや極端なクロスにならず、振り下ろしやすい位置にあるか' },
    { key: 'downswing', label: 'ダウンスイングの軌道', desc: '肩から突っ込むカット軌道（外から下りる）にならず、内側から振り下ろせているか' },
    { key: 'extension', label: '腰の回転・伸び上がり防止', desc: 'お尻の位置が前に出すぎず（アーリーエクステンション防止）、腰を回せているか' }
  ];

  function getCheckItems(angle) {
    const src = angle === 'front' ? FRONT_CHECK_ITEMS : BACK_CHECK_ITEMS;
    return src.map((item) => ({ key: item.key, label: item.label, desc: item.desc }));
  }

  function toAsciiDigits(str) {
    return String(str || '').replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
  }

  function buildStageInstruction(stage) {
    const step = stage && stage.step ? stage.step : 1;
    if (step <= 1) {
      return '初心者〜100切りを目指す段階です。専門用語や細かすぎる修正は避け、一番スコアに直結する「直すべき1点」を分かりやすく具体的に教えてください。';
    }
    if (step === 2) {
      return '100切りを達成し、90切り（大叩きゼロ・安定性アップ）を目指す段階です。ミスの再現性を減らし、大曲りを防ぐ視点で教えてください。';
    }
    if (step === 3) {
      return '80切りを目指す中上級段階です。ミート率・球筋の再現性・インパクト効率の視点で具体的に分析してください。';
    }
    return '70台・シングルを目指す段階です。再現性・入射角・フェース管理など精度をもう一段上げる視点で分析してください。';
  }

  function buildMetricsText(swing) {
    const m = swing && swing.metrics;
    if (!m || !m.detected) {
      return '・自動骨格計測：今回は未検出（画像を直接見てご判断ください）';
    }
    const lines = [];
    if (m.headMoveXPct !== null && m.headMoveXPct !== undefined) {
      lines.push(`・頭の左右ブレ幅：上半身比 ${m.headMoveXPct}%`);
    }
    if (m.headMoveYPct !== null && m.headMoveYPct !== undefined) {
      lines.push(`・頭の上下沈み込み/浮き：上半身比 ${m.headMoveYPct}%`);
    }
    if (m.spineTiltAddressDeg !== null && m.spineTiltImpactDeg !== null) {
      lines.push(`・前傾角：アドレス ${m.spineTiltAddressDeg}° → インパクト ${m.spineTiltImpactDeg}°（起き上がり差 ${m.spineRiseDeg ?? 0}°）`);
    }
    if (swing.angle === 'front') {
      if (m.hipSwayPct !== null && m.hipSwayPct !== undefined) {
        lines.push(`・腰の横ズレ（スウェー目安）：上半身比 ${m.hipSwayPct}%`);
      }
      if (m.weightShiftPct !== null && m.weightShiftPct !== undefined) {
        lines.push(`・左側への体重移動量：上半身比 ${m.weightShiftPct}%`);
      }
    }
    return lines.length ? lines.join('\n') : '・自動骨格計測：取得済み';
  }

  function buildGeminiPrompt(swing, prevSwing, stage) {
    const sw = swing || {};
    const st = stage || GN.model.STAGES[0];
    const isFront = sw.angle === 'front';
    const angleLabel = isFront ? '正面から' : '後方（飛球線後ろ）から';
    const items = getCheckItems(sw.angle);
    const itemsGuide = items.map((it, idx) => `${idx + 1}. ${it.label}（${it.desc}）`).join('\n');

    const prevLines = prevSwing
      ? [
          '【前回の同じ向きでの解析（改善比較用）】',
          `・前回日付：${prevSwing.date}${prevSwing.ai && prevSwing.ai.totalScore !== null ? ` ／ 前回総合点：${prevSwing.ai.totalScore}点` : ''}`,
          prevSwing.ai && prevSwing.ai.mainFix ? `・前回の直す1点：${prevSwing.ai.mainFix}` : '',
          prevSwing.ai && prevSwing.ai.recommendedDrill ? `・前回のおすすめドリル：${prevSwing.ai.recommendedDrill}` : '',
          '※前回と比べて良くなった点や、まだ残っている点も「経過コメント」に書いてください。'
        ].filter(Boolean).join('\n')
      : '【前回の解析】まだありません（今回が初回の基準になります。経過コメントは「初回の基準を記録しました。次回と比較します」などでOKです）。';

    return [
      'あなたは優しく具体的なゴルフコーチです。添付したスイング画像（またはスイング動画）を見て、コーチングをお願いします。',
      '',
      '【プレーヤーの目標】',
      `・現在の目標：${st.name}（目標スコア ${st.scoreMax}打以下）`,
      `・指導方針：${buildStageInstruction(st)}`,
      '',
      '【今回のスイング情報】',
      `・撮影日：${sw.date || ''}`,
      `・撮影アングル：${angleLabel}`,
      `・使用クラブ：${sw.club || '7I'}`,
      `・今回意識したこと：${sw.focusNote || '特になし'}`,
      '',
      '【アプリで計測した骨格データ（参考値）】',
      buildMetricsText(sw),
      '',
      prevLines,
      '',
      `【チェックしてほしい5項目（${angleLabel}）】`,
      itemsGuide,
      '',
      '【回答フォーマットのお願い】',
      'まず最初に、分かりやすいコーチング解説（褒めたいポイント・写真から見える特徴・次の練習のコツ）を普通に書いてください。',
      'その後、ゴルフ日記アプリに自動取り込みするため、回答のいちばん最後に以下の「---GOLF_NIKKI---」から「---END---」までのブロックを省略せず正確な項目名で必ず付けてください。',
      '',
      '---GOLF_NIKKI---',
      '総合点: 0〜100の整数（数字だけ。例: 74）',
      `項目1: 1〜5の整数 | ${items[0].label}の短いコメント`,
      `項目2: 1〜5の整数 | ${items[1].label}の短いコメント`,
      `項目3: 1〜5の整数 | ${items[2].label}の短いコメント`,
      `項目4: 1〜5の整数 | ${items[3].label}の短いコメント`,
      `項目5: 1〜5の整数 | ${items[4].label}の短いコメント`,
      '良かった点: いちばん褒めたい点を1〜2文で',
      '直す1点: 最優先で直すポイントを1つだけ簡潔に（25〜45文字目安）',
      'おすすめドリル: 打ちっぱなしや自宅でできる練習ドリル名とやり方（30〜50文字目安）',
      '次の意識: 次の練習で頭に入れる短い合言葉（15文字前後）',
      '経過コメント: 前回からの変化や今後の見通しを1〜2文で',
      '---END---'
    ].join('\n');
  }

  function cleanLinePrefix(line) {
    return String(line || '')
      .replace(/^\s*[-*•・]+\s*/, '')
      .replace(/\*\*/g, '')
      .replace(/`/g, '')
      .trim();
  }

  function extractRatingAndComment(valStr) {
    const ascii = toAsciiDigits(valStr).trim();
    if (!ascii) return { rating: 3, comment: '' };

    // Count star symbols like ★★★★☆
    const stars = (ascii.match(/★/g) || []).length;
    let rating = null;
    const numMatch = ascii.match(/([1-5])(?:\s*\/\s*5|\s*点|\s*つ)?/);
    if (stars >= 1 && stars <= 5 && (!numMatch || ascii.indexOf('★') < ascii.indexOf(numMatch[1]))) {
      rating = stars;
    } else if (numMatch) {
      rating = Number(numMatch[1]);
    } else if (stars >= 1 && stars <= 5) {
      rating = stars;
    }

    let comment = valStr;
    const pipeIdx = valStr.search(/[|｜]/);
    if (pipeIdx >= 0) {
      comment = valStr.slice(pipeIdx + 1).trim();
    } else {
      comment = ascii
        .replace(/^[★☆]+\s*/, '')
        .replace(/^[1-5](?:\s*\/\s*5|\s*点)?[\s：:・\-]*/, '')
        .trim();
    }
    comment = comment.replace(/\*\*/g, '').trim();
    return {
      rating: rating !== null ? Math.max(1, Math.min(5, rating)) : 3,
      hasExplicitRating: rating !== null,
      comment
    };
  }

  function parseGeminiReply(rawText, angle) {
    const raw = String(rawText || '').trim();
    const baseItems = getCheckItems(angle === 'front' ? 'front' : 'back');
    if (!raw) {
      return {
        ok: false,
        structuredFound: false,
        totalScore: null,
        items: baseItems.map((it) => ({ key: it.key, label: it.label, rating: 3, comment: '' })),
        goodPoint: '',
        mainFix: '',
        recommendedDrill: '',
        nextCue: '',
        progressComment: '',
        rawText: ''
      };
    }

    const blockMatch = raw.match(/---\s*GOLF_NIKKI\s*---([\s\S]*?)(?:---\s*END\s*---|$)/i);
    const targetText = blockMatch ? blockMatch[1] : raw;
    const lines = targetText.split(/\r?\n/);

    let totalScore = null;
    let goodPoint = '';
    let mainFix = '';
    let recommendedDrill = '';
    let nextCue = '';
    let progressComment = '';
    const itemParsed = new Array(5).fill(null);
    let parsedFields = 0;

    for (const rawLine of lines) {
      const line = cleanLinePrefix(rawLine);
      if (!line) continue;

      const kv = line.match(/^([^:：]+)\s*[:：]\s*(.+)$/);
      if (!kv) continue;
      const key = toAsciiDigits(kv[1]).replace(/\s+/g, '');
      const val = kv[2].replace(/\*\*/g, '').trim();

      if (/^(総合点|合計点|スコア|総合スコア)/.test(key)) {
        const m = toAsciiDigits(val).match(/(\d{1,3})/);
        if (m) {
          totalScore = Math.max(0, Math.min(100, Number(m[1])));
          parsedFields++;
        }
        continue;
      }

      const itemMatch = key.match(/^項目([1-5])$/);
      if (itemMatch) {
        const idx = Number(itemMatch[1]) - 1;
        const parsed = extractRatingAndComment(val);
        itemParsed[idx] = parsed;
        parsedFields++;
        continue;
      }

      if (/^(良かった点|良い点|グッドポイント)/.test(key)) {
        goodPoint = val;
        parsedFields++;
        continue;
      }
      if (/^(直す1点|直すべき1点|最優先課題|改善ポイント|課題)/.test(key)) {
        mainFix = val;
        parsedFields++;
        continue;
      }
      if (/^(おすすめドリル|練習ドリル|ドリル)/.test(key)) {
        recommendedDrill = val;
        parsedFields++;
        continue;
      }
      if (/^(次の意識|意識ワード|お守り意識|合言葉)/.test(key)) {
        nextCue = val;
        parsedFields++;
        continue;
      }
      if (/^(経過コメント|前回比較|経過|総評)/.test(key)) {
        progressComment = val;
        parsedFields++;
        continue;
      }
    }

    // Fallback: match item labels directly if 項目1..5 keys were replaced by label names
    for (let i = 0; i < baseItems.length; i++) {
      if (itemParsed[i]) continue;
      const shortName = baseItems[i].label.split('（')[0];
      for (const rawLine of lines) {
        const line = cleanLinePrefix(rawLine);
        const kv = line.match(/^([^:：]+)\s*[:：]\s*(.+)$/);
        if (!kv) continue;
        if (kv[1].includes(shortName)) {
          itemParsed[i] = extractRatingAndComment(kv[2]);
          parsedFields++;
          break;
        }
      }
    }

    let explicitRatingsCount = 0;
    let ratingSum = 0;
    const items = baseItems.map((it, idx) => {
      const p = itemParsed[idx];
      if (p && p.hasExplicitRating) {
        explicitRatingsCount++;
        ratingSum += p.rating;
      }
      return {
        key: it.key,
        label: it.label,
        rating: p ? p.rating : 3,
        comment: p ? p.comment : ''
      };
    });

    if (totalScore === null && explicitRatingsCount > 0) {
      totalScore = Math.max(0, Math.min(100, Math.round((ratingSum / explicitRatingsCount) * 20)));
    }

    const structuredFound = parsedFields > 0;
    return {
      ok: true,
      structuredFound,
      totalScore,
      items,
      goodPoint,
      mainFix,
      recommendedDrill,
      nextCue,
      progressComment,
      rawText: raw
    };
  }

  GN.swingPrompt = {
    FRONT_CHECK_ITEMS,
    BACK_CHECK_ITEMS,
    getCheckItems,
    buildGeminiPrompt,
    parseGeminiReply
  };
})(window);
