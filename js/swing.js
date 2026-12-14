(function (global) {
  'use strict';
  const GN = (global.GolfNikki = global.GolfNikki || {});

  const FRAME_KEYS = ['address', 'top', 'impact', 'finish'];
  const FRAME_LABELS = {
    address: '1. アドレス',
    top: '2. トップ',
    impact: '3. インパクト',
    finish: '4. フィニッシュ'
  };
  const SHEET_ORDER = [
    { key: 'address', label: '1. アドレス' },
    { key: 'takeaway', label: '2. テークバック' },
    { key: 'top', label: '3. トップ' },
    { key: 'transition', label: '4. 切り返し' },
    { key: 'impact', label: '5. インパクト' },
    { key: 'finish', label: '6. フィニッシュ' }
  ];

  // MediaPipe Pose 33関節のうちゴルフ解析に使う13関節のみ軽量保存
  const COMPACT_IDS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
  const BONE_PAIRS = [
    [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
    [11, 23], [12, 24], [23, 24],
    [23, 25], [25, 27], [24, 26], [26, 28]
  ];

  const SHOOTING_GUIDE = {
    front: {
      title: '正面（お腹側）からの撮り方',
      position: 'おへそ〜腰の高さで、体の正面（おへそと正対する位置）から撮影',
      distance: 'クラブをトップに上げた時もヘッドまで切れない距離（約3〜4m）',
      tips: [
        '標準（1倍）または少し離れて全身＋クラブが画面に収まるようにする',
        '可能ならiPhoneの「スロー」モードで撮るとインパクト前後が見やすくなります',
        'お顔を出したくない場合は、少し距離を調整して首から下が中心になる向きでもOK（Geminiには体だけでも十分伝わります）'
      ]
    },
    back: {
      title: '後方（飛球線後ろ）からの撮り方',
      position: 'ターゲットラインと平行に、体の後方（おへそと直角方向）の腰〜胸の高さから撮影',
      distance: '後ろから足先〜頭の上まで余裕で入る距離（約3〜4m）',
      tips: [
        'カメラを「手元とボールの延長線上」あたりに置くと前傾やスイング軌道が正確にわかります',
        '三脚・キャディバッグ立てかけ等でスマホを固定すると「前傾の起き上がり」を自動計測しやすくなります',
        '横向き・後方のためお顔はほとんど写りませんが、念のため後ろの通行人が写らない場所だと安心です'
      ]
    }
  };

  let poseLandmarkerPromise = null;

  function round3(n) {
    return Math.round(n * 1000) / 1000;
  }

  function compactLandmarks(rawLandmarks) {
    if (!Array.isArray(rawLandmarks) || !rawLandmarks.length) return null;
    const isKeyed = rawLandmarks.some((p) => p && typeof p.i === 'number');
    const byId = isKeyed
      ? new Map(rawLandmarks.filter((p) => p && typeof p.i === 'number').map((p) => [p.i, p]))
      : null;
    const pts = [];
    for (const id of COMPACT_IDS) {
      const p = byId ? byId.get(id) : rawLandmarks[id];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      pts.push({
        i: id,
        x: round3(Math.max(0, Math.min(1, p.x))),
        y: round3(Math.max(0, Math.min(1, p.y))),
        v: round3(Number.isFinite(p.visibility) ? p.visibility : (Number.isFinite(p.v) ? p.v : 1))
      });
    }
    return pts.length >= 8 ? pts : null;
  }

  function toPtMap(landmarks) {
    const map = new Map();
    if (!Array.isArray(landmarks)) return map;
    for (const p of landmarks) {
      if (p && typeof p.i === 'number') map.set(p.i, p);
    }
    return map;
  }

  function midPt(map, aId, bId) {
    const a = map.get(aId);
    const b = map.get(bId);
    if (a && b) return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return a || b || null;
  }

  function computeSkeletonMetrics(frames, angle) {
    const empty = {
      detected: false,
      headMoveXPct: null,
      headMoveYPct: null,
      spineTiltAddressDeg: null,
      spineTiltImpactDeg: null,
      spineRiseDeg: null,
      hipSwayPct: null,
      weightShiftPct: null,
      autoScore: null,
      autoComment: '骨格が未検出のため、画像とGemini Proでチェックできます。'
    };
    if (!frames || typeof frames !== 'object') return empty;

    const maps = {};
    let detectedCount = 0;
    for (const k of FRAME_KEYS) {
      const f = frames[k];
      if (f && Array.isArray(f.landmarks) && f.landmarks.length >= 8) {
        maps[k] = toPtMap(f.landmarks);
        detectedCount++;
      }
    }
    if (detectedCount < 2 || !maps.address) return empty;

    const addr = maps.address;
    const imp = maps.impact || maps.top || maps.finish || addr;
    const top = maps.top || addr;

    const shAddr = midPt(addr, 11, 12);
    const hipAddr = midPt(addr, 23, 24);
    if (!shAddr || !hipAddr) return empty;

    const torsoLen = Math.max(0.12, Math.hypot(shAddr.x - hipAddr.x, shAddr.y - hipAddr.y));

    const headPts = [addr.get(0), top.get(0), imp.get(0)].filter(Boolean);
    const headBase = addr.get(0);
    let headMoveXPct = null;
    let headMoveYPct = null;
    if (headBase && headPts.length >= 2) {
      const maxDx = Math.max(...headPts.map((p) => Math.abs(p.x - headBase.x)));
      const maxDy = Math.max(...headPts.map((p) => Math.abs(p.y - headBase.y)));
      headMoveXPct = Math.round((maxDx / torsoLen) * 100);
      headMoveYPct = Math.round((maxDy / torsoLen) * 100);
    }

    const calcSpineDeg = (map) => {
      const sh = midPt(map, 11, 12);
      const hp = midPt(map, 23, 24);
      if (!sh || !hp) return null;
      const dx = Math.abs(sh.x - hp.x);
      const dy = Math.max(0.02, hp.y - sh.y);
      return Math.round((Math.atan2(dx, dy) * 180) / Math.PI);
    };

    const spineTiltAddressDeg = calcSpineDeg(addr);
    const spineTiltImpactDeg = calcSpineDeg(imp);
    const spineRiseDeg = (spineTiltAddressDeg !== null && spineTiltImpactDeg !== null)
      ? Math.max(0, spineTiltAddressDeg - spineTiltImpactDeg)
      : null;

    const hipTop = midPt(top, 23, 24);
    const hipImp = midPt(imp, 23, 24);
    const ankleAddr = midPt(addr, 27, 28);
    let hipSwayPct = null;
    let weightShiftPct = null;
    if (hipAddr && hipTop) {
      hipSwayPct = Math.round((Math.abs(hipTop.x - hipAddr.x) / torsoLen) * 100);
    }
    if (hipAddr && hipImp) {
      weightShiftPct = Math.round((Math.abs(hipImp.x - hipAddr.x) / torsoLen) * 100);
    } else if (ankleAddr && hipImp) {
      weightShiftPct = Math.round((Math.abs(hipImp.x - ankleAddr.x) / torsoLen) * 100);
    }

    // Objective score (45..95) + plain-Japanese comment
    let score = 84;
    const notes = [];
    if (angle === 'front') {
      if (headMoveXPct !== null) {
        if (headMoveXPct <= 12) {
          score += 5;
          notes.push(`頭の左右軸が安定（ブレ ${headMoveXPct}%）`);
        } else if (headMoveXPct > 22) {
          score -= Math.min(20, Math.round((headMoveXPct - 18) * 0.7));
          notes.push(`頭が左右に少し動きがち（${headMoveXPct}%）`);
        } else {
          notes.push(`頭のブレは標準範囲（${headMoveXPct}%）`);
        }
      }
      if (hipSwayPct !== null && hipSwayPct > 24) {
        score -= Math.min(12, Math.round((hipSwayPct - 20) * 0.6));
        notes.push(`トップで腰の横ズレ（スウェー ${hipSwayPct}%）ややあり`);
      }
      if (weightShiftPct !== null && weightShiftPct >= 8) {
        notes.push(`踏み込みの体重移動あり（${weightShiftPct}%）`);
      }
    } else {
      if (spineRiseDeg !== null) {
        if (spineRiseDeg <= 6) {
          score += 6;
          notes.push(`前傾キープ良好（起き上がり ${spineRiseDeg}°）`);
        } else if (spineRiseDeg > 12) {
          score -= Math.min(20, Math.round((spineRiseDeg - 9) * 1.1));
          notes.push(`インパクトで前傾が少し起き上がり傾向（+${spineRiseDeg}°）`);
        } else {
          score -= 4;
          notes.push(`前傾変化 ${spineRiseDeg}°（あと一歩でさらに安定）`);
        }
      }
      if (headMoveYPct !== null && headMoveYPct > 18) {
        score -= 6;
        notes.push(`頭の上下動（${headMoveYPct}%）に注意`);
      }
    }

    score = Math.max(45, Math.min(95, Math.round(score)));
    return {
      detected: true,
      headMoveXPct,
      headMoveYPct,
      spineTiltAddressDeg,
      spineTiltImpactDeg,
      spineRiseDeg,
      hipSwayPct,
      weightShiftPct,
      autoScore: score,
      autoComment: notes.length ? notes.join(' ／ ') : '骨格ポイントを取得しました。'
    };
  }

  function normalizeFrame(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      image: typeof src.image === 'string' && src.image.startsWith('data:image/') ? src.image : '',
      timeSec: GN.model.safeNum(src.timeSec, null),
      landmarks: compactLandmarks(src.landmarks)
    };
  }

  function newSwing(angle, club, stageId) {
    const now = new Date().toISOString();
    const d = new Date();
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return normalizeSwing({
      id: GN.model.genId('sw'),
      date: GN.model.todayStr(0),
      time,
      angle: angle === 'front' ? 'front' : 'back',
      club: GN.model.safeStr(club, '7I') || '7I',
      focusNote: '',
      stageId: GN.model.safeStr(stageId, 'sub100') || 'sub100',
      frames: {},
      metrics: null,
      ai: null,
      isSample: false,
      createdAt: now,
      updatedAt: now
    });
  }

  function normalizeSwing(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const now = new Date().toISOString();
    const angle = src.angle === 'front' ? 'front' : 'back';
    const rawFrames = src.frames && typeof src.frames === 'object' ? src.frames : {};
    const frames = {};
    for (const k of FRAME_KEYS) {
      frames[k] = normalizeFrame(rawFrames[k]);
    }

    const baseItems = GN.swingPrompt.getCheckItems(angle);
    const aiSrc = src.ai && typeof src.ai === 'object' ? src.ai : {};
    const rawItems = Array.isArray(aiSrc.items) ? aiSrc.items : [];
    const items = baseItems.map((def, idx) => {
      const it = rawItems[idx] && typeof rawItems[idx] === 'object' ? rawItems[idx] : {};
      const r = GN.model.safeInt(it.rating, 3);
      return {
        key: def.key,
        label: def.label,
        rating: Math.max(1, Math.min(5, r === null ? 3 : r)),
        comment: GN.model.safeStr(it.comment, '')
      };
    });

    const mSrc = src.metrics && typeof src.metrics === 'object' ? src.metrics : null;
    const computed = computeSkeletonMetrics(frames, angle);
    const metrics = computed.detected ? computed : {
      detected: Boolean(mSrc && mSrc.detected),
      headMoveXPct: GN.model.safeInt(mSrc && mSrc.headMoveXPct, null),
      headMoveYPct: GN.model.safeInt(mSrc && mSrc.headMoveYPct, null),
      spineTiltAddressDeg: GN.model.safeInt(mSrc && mSrc.spineTiltAddressDeg, null),
      spineTiltImpactDeg: GN.model.safeInt(mSrc && mSrc.spineTiltImpactDeg, null),
      spineRiseDeg: GN.model.safeInt(mSrc && mSrc.spineRiseDeg, null),
      hipSwayPct: GN.model.safeInt(mSrc && mSrc.hipSwayPct, null),
      weightShiftPct: GN.model.safeInt(mSrc && mSrc.weightShiftPct, null),
      autoScore: GN.model.safeInt(mSrc && mSrc.autoScore, null),
      autoComment: GN.model.safeStr(mSrc && mSrc.autoComment, computed.autoComment)
    };

    const ts = GN.model.safeInt(aiSrc.totalScore, null);
    return {
      id: GN.model.safeStr(src.id) || GN.model.genId('sw'),
      date: /^\d{4}-\d{2}-\d{2}$/.test(GN.model.safeStr(src.date)) ? GN.model.safeStr(src.date) : GN.model.todayStr(0),
      time: GN.model.normalizeTime(src.time) || '12:00',
      angle,
      club: GN.model.safeStr(src.club, '7I') || '7I',
      focusNote: GN.model.safeStr(src.focusNote, ''),
      stageId: GN.model.safeStr(src.stageId, 'sub100') || 'sub100',
      frames,
      metrics,
      ai: {
        hasReply: Boolean(aiSrc.hasReply || ts !== null || aiSrc.mainFix || aiSrc.rawText),
        totalScore: ts !== null ? Math.max(0, Math.min(100, ts)) : null,
        items,
        goodPoint: GN.model.safeStr(aiSrc.goodPoint, ''),
        mainFix: GN.model.safeStr(aiSrc.mainFix, ''),
        recommendedDrill: GN.model.safeStr(aiSrc.recommendedDrill, ''),
        nextCue: GN.model.safeStr(aiSrc.nextCue, ''),
        progressComment: GN.model.safeStr(aiSrc.progressComment, ''),
        rawText: GN.model.safeStr(aiSrc.rawText, '')
      },
      isSample: Boolean(src.isSample),
      createdAt: GN.model.safeStr(src.createdAt) || now,
      updatedAt: GN.model.safeStr(src.updatedAt) || now
    };
  }

  function sortSwingsDesc(list) {
    return (Array.isArray(list) ? list.slice() : []).sort((a, b) => {
      const da = `${a.date || ''} ${a.time || ''}`;
      const db = `${b.date || ''} ${b.time || ''}`;
      if (db !== da) return db.localeCompare(da);
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
  }

  function getEffectiveScore(swing) {
    if (!swing) return null;
    if (swing.ai && typeof swing.ai.totalScore === 'number') return swing.ai.totalScore;
    if (swing.metrics && typeof swing.metrics.autoScore === 'number') return swing.metrics.autoScore;
    return null;
  }

  function renderSkeletonOverlaySvg(landmarks, refLandmarks, angle) {
    if (!Array.isArray(landmarks) || landmarks.length < 6) return '';
    const map = toPtMap(landmarks);
    const refMap = toPtMap(refLandmarks);

    let els = '';
    // Address reference guides in gold dashed lines
    const refHead = refMap.get(0);
    const refSh = midPt(refMap, 11, 12);
    const refHip = midPt(refMap, 23, 24);
    if (angle === 'front' && refHead) {
      const hx = (refHead.x * 100).toFixed(1);
      const hy = (refHead.y * 100).toFixed(1);
      els += `<circle cx="${hx}" cy="${hy}" r="6.5" fill="none" stroke="#f2c14e" stroke-width="0.9" stroke-dasharray="2 1.5" />`;
      els += `<line x1="${hx}" y1="${hy}" x2="${hx}" y2="92" stroke="rgba(242,193,78,0.55)" stroke-width="0.7" stroke-dasharray="2 2" />`;
    } else if (refSh && refHip) {
      els += `<line x1="${(refSh.x * 100).toFixed(1)}" y1="${(refSh.y * 100).toFixed(1)}" x2="${(refHip.x * 100).toFixed(1)}" y2="${(refHip.y * 100).toFixed(1)}" stroke="#f2c14e" stroke-width="1.2" stroke-dasharray="2.2 1.5" />`;
    }

    // Current posture skeleton
    for (const [aId, bId] of BONE_PAIRS) {
      const a = map.get(aId);
      const b = map.get(bId);
      if (!a || !b) continue;
      els += `<line x1="${(a.x * 100).toFixed(1)}" y1="${(a.y * 100).toFixed(1)}" x2="${(b.x * 100).toFixed(1)}" y2="${(b.y * 100).toFixed(1)}" stroke="#38bdf8" stroke-width="1.35" stroke-linecap="round" />`;
    }
    const sh = midPt(map, 11, 12);
    const hp = midPt(map, 23, 24);
    if (sh && hp) {
      els += `<line x1="${(sh.x * 100).toFixed(1)}" y1="${(sh.y * 100).toFixed(1)}" x2="${(hp.x * 100).toFixed(1)}" y2="${(hp.y * 100).toFixed(1)}" stroke="#4ade80" stroke-width="1.4" />`;
    }
    const hd = map.get(0);
    if (hd) {
      els += `<circle cx="${(hd.x * 100).toFixed(1)}" cy="${(hd.y * 100).toFixed(1)}" r="3.4" fill="none" stroke="#38bdf8" stroke-width="1.2" />`;
    }
    for (const p of landmarks) {
      if (p.i === 0) continue;
      els += `<circle cx="${(p.x * 100).toFixed(1)}" cy="${(p.y * 100).toFixed(1)}" r="1.5" fill="#ffffff" stroke="#0284c7" stroke-width="0.6" />`;
    }

    return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" class="swing-overlay-svg" aria-hidden="true">${els}</svg>`;
  }

  function seekVideo(video, timeSec) {
    return new Promise((resolve) => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
      const target = Math.max(0, Math.min(dur - 0.02, timeSec));
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        video.removeEventListener('seeked', finish);
        resolve();
      };
      video.addEventListener('seeked', finish);
      try {
        video.currentTime = target;
      } catch (_) {
        finish();
      }
      setTimeout(finish, 2200);
    });
  }

  async function extractFrameAt(video, timeSec, maxW, quality) {
    await seekVideo(video, timeSec);
    const vw = video.videoWidth || 480;
    const vh = video.videoHeight || 640;
    const targetW = Math.min(maxW || 420, vw);
    const scale = targetW / vw;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(120, Math.round(targetW));
    canvas.height = Math.max(120, Math.round(vh * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return {
      image: canvas.toDataURL('image/jpeg', quality || 0.72),
      timeSec: Math.round(timeSec * 100) / 100
    };
  }

  async function extractSwingFrames(video, startSec, endSec, customTimes) {
    const s = Math.max(0, Number(startSec) || 0);
    const e = Math.max(s + 0.3, Number(endSec) || (video.duration || s + 1.5));
    const span = e - s;
    const times = Object.assign({
      address: s + span * 0.12,
      takeaway: s + span * 0.30,
      top: s + span * 0.50,
      transition: s + span * 0.60,
      impact: s + span * 0.68,
      finish: s + span * 0.90
    }, customTimes || {});

    const frames = {};
    for (const k of FRAME_KEYS) {
      const f = await extractFrameAt(video, times[k], 420, 0.72);
      frames[k] = { image: f.image, timeSec: f.timeSec, landmarks: null };
    }
    const extraFrames = {
      takeaway: await extractFrameAt(video, times.takeaway, 380, 0.68),
      transition: await extractFrameAt(video, times.transition, 380, 0.68)
    };
    return { frames, extraFrames };
  }

  async function ensurePoseLandmarker() {
    if (poseLandmarkerPromise) return poseLandmarkerPromise;
    poseLandmarkerPromise = (async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error('オフラインのため骨格AIを読み込めませんでした');
      }
      const mod = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs');
      const vision = await mod.FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
      );
      const modelUrl = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
      try {
        return await mod.PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: modelUrl, delegate: 'GPU' },
          runningMode: 'IMAGE',
          numPoses: 1
        });
      } catch (_) {
        return await mod.PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: modelUrl, delegate: 'CPU' },
          runningMode: 'IMAGE',
          numPoses: 1
        });
      }
    })();
    try {
      return await poseLandmarkerPromise;
    } catch (err) {
      poseLandmarkerPromise = null;
      throw err;
    }
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('image load failed'));
      img.src = src;
    });
  }

  async function analyzeFramesPose(frames, angle, onProgress) {
    try {
      if (typeof onProgress === 'function') onProgress('骨格AIを準備中...');
      const detector = await ensurePoseLandmarker();
      const updated = {};
      let foundCount = 0;
      for (let i = 0; i < FRAME_KEYS.length; i++) {
        const k = FRAME_KEYS[i];
        const f = frames[k];
        if (!f || !f.image) {
          updated[k] = normalizeFrame(f);
          continue;
        }
        if (typeof onProgress === 'function') onProgress(`骨格を計測中 (${i + 1}/4)...`);
        const img = await loadImage(f.image);
        const res = detector.detect(img);
        const raw = res && res.landmarks && res.landmarks[0] ? res.landmarks[0] : null;
        const compact = compactLandmarks(raw);
        if (compact) foundCount++;
        updated[k] = { image: f.image, timeSec: f.timeSec, landmarks: compact };
      }
      const metrics = computeSkeletonMetrics(updated, angle);
      return { ok: foundCount > 0, frames: updated, metrics };
    } catch (err) {
      return {
        ok: false,
        reason: err && err.message ? err.message : '骨格検出をスキップしました',
        frames,
        metrics: computeSkeletonMetrics(frames, angle)
      };
    }
  }

  function drawSkeletonOnCanvas(ctx, landmarks, refLandmarks, angle, x, y, w, h) {
    if (!Array.isArray(landmarks) || landmarks.length < 6) return;
    const map = toPtMap(landmarks);
    const refMap = toPtMap(refLandmarks);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    const refHead = refMap.get(0);
    const refSh = midPt(refMap, 11, 12);
    const refHip = midPt(refMap, 23, 24);
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#f2c14e';
    ctx.lineWidth = 2.2;
    if (angle === 'front' && refHead) {
      const cx = x + refHead.x * w;
      const cy = y + refHead.y * h;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(10, w * 0.06), 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx, y + h * 0.92);
      ctx.stroke();
    } else if (refSh && refHip) {
      ctx.beginPath();
      ctx.moveTo(x + refSh.x * w, y + refSh.y * h);
      ctx.lineTo(x + refHip.x * w, y + refHip.y * h);
      ctx.stroke();
    }

    ctx.setLineDash([]);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    for (const [aId, bId] of BONE_PAIRS) {
      const a = map.get(aId);
      const b = map.get(bId);
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(x + a.x * w, y + a.y * h);
      ctx.lineTo(x + b.x * w, y + b.y * h);
      ctx.stroke();
    }
    const hd = map.get(0);
    if (hd) {
      ctx.beginPath();
      ctx.arc(x + hd.x * w, y + hd.y * h, Math.max(6, w * 0.032), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  async function renderAnalysisSheetCanvas(swing, extraFrames, stage, showSkeleton) {
    const sw = normalizeSwing(swing);
    const has6 = extraFrames && extraFrames.takeaway && extraFrames.takeaway.image && extraFrames.transition && extraFrames.transition.image;
    const cols = has6 ? 3 : 2;
    const rows = 2;
    const W = has6 ? 1080 : 880;
    const cellW = has6 ? 330 : 406;
    const cellH = has6 ? 360 : 420;
    const padX = 28;
    const gap = 16;
    const topY = 96;
    const H = topY + rows * cellH + gap + 92;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0f291c';
    ctx.fillRect(0, 0, W, H);

    // Header
    ctx.fillStyle = '#f2c14e';
    ctx.font = 'bold 28px sans-serif';
    const angleLabel = sw.angle === 'front' ? '正面' : '後方';
    const stName = stage ? stage.shortLabel : '100切り';
    ctx.fillText(`ゴルフ日記 スイング連続写真（${angleLabel} / ${sw.club} / 目標:${stName}）`, 28, 46);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '20px sans-serif';
    ctx.fillText(`${sw.date}  意識：${sw.focusNote || 'なし'}`, 28, 78);

    const list = has6
      ? SHEET_ORDER.map((item) => {
          if (item.key === 'takeaway') return { label: item.label, frame: extraFrames.takeaway };
          if (item.key === 'transition') return { label: item.label, frame: extraFrames.transition };
          return { label: item.label, frame: sw.frames[item.key] };
        })
      : FRAME_KEYS.map((k) => ({ label: FRAME_LABELS[k], frame: sw.frames[k] }));

    const refLandmarks = sw.frames.address ? sw.frames.address.landmarks : null;

    for (let idx = 0; idx < list.length; idx++) {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = padX + col * (cellW + gap);
      const y = topY + row * (cellH + gap);

      ctx.fillStyle = '#193b29';
      roundRect(ctx, x, y, cellW, cellH, 14);
      ctx.fill();

      const fr = list[idx].frame;
      if (fr && fr.image) {
        try {
          const img = await loadImage(fr.image);
          ctx.save();
          roundRect(ctx, x, y, cellW, cellH, 14);
          ctx.clip();
          const scale = Math.min(cellW / img.width, cellH / img.height);
          const dw = img.width * scale;
          const dh = img.height * scale;
          const dx = x + (cellW - dw) / 2;
          const dy = y + (cellH - dh) / 2;
          ctx.drawImage(img, dx, dy, dw, dh);
          if (showSkeleton !== false && fr.landmarks) {
            drawSkeletonOnCanvas(ctx, fr.landmarks, refLandmarks, sw.angle, dx, dy, dw, dh);
          }
          ctx.restore();
        } catch (_) {}
      }

      // Label badge
      ctx.fillStyle = 'rgba(10, 24, 17, 0.82)';
      roundRect(ctx, x + 10, y + 10, 170, 32, 8);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(list[idx].label, x + 20, y + 32);
    }

    // Footer with skeleton summary
    const fy = topY + rows * cellH + gap + 34;
    ctx.fillStyle = '#dcfce7';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`自動計測メモ：${sw.metrics.autoComment || '画像のみでOK'}`, 28, fy);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '16px sans-serif';
    ctx.fillText('黄色の点線＝アドレス基準線 ／ 水色＝体の軸・関節ライン', 28, fy + 30);

    return canvas;
  }

  async function renderSwingShareCanvas(swing, playerName) {
    const sw = normalizeSwing(swing);
    const W = 780;
    const H = 1040;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#edf3ef';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, 28, 28, W - 56, H - 56, 28);
    ctx.fill();

    // Banner
    ctx.save();
    roundRect(ctx, 28, 28, W - 56, 170, 28);
    ctx.clip();
    const grad = ctx.createLinearGradient(28, 28, W - 28, 198);
    grad.addColorStop(0, '#0f3d55');
    grad.addColorStop(1, '#1b5e3a');
    ctx.fillStyle = grad;
    ctx.fillRect(28, 28, W - 56, 170);
    ctx.restore();

    ctx.fillStyle = '#f2c14e';
    roundRect(ctx, 52, 48, 215, 34, 17);
    ctx.fill();
    ctx.fillStyle = '#14231b';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(`🎥 スイング解析 (${sw.angle === 'front' ? '正面' : '後方'})`, 66, 71);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(`${sw.date}  使用：${sw.club}`, 52, 124);
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '20px sans-serif';
    ctx.fillText(sw.focusNote ? `意識：${sw.focusNote.slice(0, 26)}` : 'ゴルフ日記 スイングレポート', 52, 162);

    const effScore = getEffectiveScore(sw);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(ctx, W - 185, 52, 130, 118, 20);
    ctx.fill();
    ctx.fillStyle = '#f2c14e';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(effScore !== null ? String(effScore) : '--', W - 120, 124);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(sw.ai.totalScore !== null ? 'AI総合点' : '骨格スコア', W - 120, 152);
    ctx.textAlign = 'left';

    // 4 frames row
    const refLm = sw.frames.address.landmarks;
    const fw = 158;
    const fh = 212;
    for (let i = 0; i < FRAME_KEYS.length; i++) {
      const k = FRAME_KEYS[i];
      const fx = 52 + i * (fw + 14);
      const fy = 220;
      ctx.fillStyle = '#13281d';
      roundRect(ctx, fx, fy, fw, fh, 12);
      ctx.fill();
      const fr = sw.frames[k];
      if (fr && fr.image) {
        try {
          const img = await loadImage(fr.image);
          ctx.save();
          roundRect(ctx, fx, fy, fw, fh, 12);
          ctx.clip();
          const sc = Math.min(fw / img.width, fh / img.height);
          const dw = img.width * sc;
          const dh = img.height * sc;
          const dx = fx + (fw - dw) / 2;
          const dy = fy + (fh - dh) / 2;
          ctx.drawImage(img, dx, dy, dw, dh);
          if (fr.landmarks) drawSkeletonOnCanvas(ctx, fr.landmarks, refLm, sw.angle, dx, dy, dw, dh);
          ctx.restore();
        } catch (_) {}
      }
      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      roundRect(ctx, fx + 6, fy + 6, 98, 24, 6);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(FRAME_LABELS[k], fx + 12, fy + 22);
    }

    // Advice boxes
    const boxes = [
      { title: '👍 良かった点', text: sw.ai.goodPoint || sw.metrics.autoComment, bg: '#ecfdf5', fg: '#14532d' },
      { title: '🎯 いちばん直す1点', text: sw.ai.mainFix || 'Gemini Proに相談して課題を取り込めます', bg: '#fef2f2', fg: '#7f1d1d' },
      { title: '🏋️ おすすめドリル ／ 次の意識', text: [sw.ai.recommendedDrill, sw.ai.nextCue ? `【意識】${sw.ai.nextCue}` : ''].filter(Boolean).join('  ／  ') || '-', bg: '#fefce8', fg: '#713f12' },
      { title: '📈 改善経過コメント', text: sw.ai.progressComment || '同じアングルで次回のスイングと並べて比較できます。', bg: '#f1f5f9', fg: '#1e293b' }
    ];
    let by = 456;
    for (const b of boxes) {
      ctx.fillStyle = b.bg;
      roundRect(ctx, 52, by, W - 104, 114, 16);
      ctx.fill();
      ctx.fillStyle = b.fg;
      ctx.font = 'bold 19px sans-serif';
      ctx.fillText(b.title, 70, by + 32);
      ctx.font = '19px sans-serif';
      const lines = (GN.share && GN.share.wrapLines)
        ? GN.share.wrapLines(ctx, b.text, W - 140, 2)
        : [String(b.text || '').slice(0, 34), String(b.text || '').slice(34, 68)].filter(Boolean);
      lines.forEach((ln, idx) => ctx.fillText(ln, 70, by + 64 + idx * 28));
      by += 126;
    }

    ctx.fillStyle = '#5c7065';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(playerName ? `プレーヤー：${playerName}  ｜  ゴルフ日記` : 'ゴルフ日記 ― スイング改善ログ', 52, H - 52);
    return canvas;
  }

  function makeDemoStickImage(landmarks, angle, titleText, subText) {
    const W = 280;
    const H = 350;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#143123');
    g.addColorStop(1, '#224c37');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, H * 0.86, W, H * 0.14);

    // Draw golfer silhouette using landmarks
    const map = toPtMap(landmarks);
    const hd = map.get(0);
    const sh = midPt(map, 11, 12);
    const hp = midPt(map, 23, 24);
    const rWr = map.get(16);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    for (const [aId, bId] of BONE_PAIRS) {
      const a = map.get(aId);
      const b = map.get(bId);
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(a.x * W, a.y * H);
      ctx.lineTo(b.x * W, b.y * H);
      ctx.stroke();
    }
    if (sh && hp) {
      ctx.beginPath();
      ctx.moveTo(sh.x * W, sh.y * H);
      ctx.lineTo(hp.x * W, hp.y * H);
      ctx.stroke();
    }
    if (hd) {
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(hd.x * W, hd.y * H, 15, 0, Math.PI * 2);
      ctx.fill();
    }
    if (rWr) {
      // Draw golf club line
      ctx.strokeStyle = '#f2c14e';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(rWr.x * W, rWr.y * H);
      if (subText === 'top') ctx.lineTo((rWr.x - 0.18) * W, (rWr.y - 0.1) * H);
      else if (subText === 'finish') ctx.lineTo((rWr.x - 0.12) * W, (rWr.y + 0.18) * H);
      else ctx.lineTo((rWr.x + 0.16) * W, Math.min(0.86, rWr.y + 0.34) * H);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(10, H - 36, 130, 24);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(titleText, 18, H - 19);
    return canvas.toDataURL('image/jpeg', 0.78);
  }

  function makeSampleLandmarkSet(spineRiseAmount) {
    // Side/back view synthetic landmarks (golfer facing right, 0..1 normalized)
    const rise = spineRiseAmount || 0;
    const base = (shX, shY, hpX, hpY, wrX, wrY) => [
      { i: 0, x: round3(shX + 0.03), y: round3(shY - 0.09), v: 1 },
      { i: 11, x: round3(shX - 0.02), y: round3(shY), v: 1 },
      { i: 12, x: round3(shX + 0.02), y: round3(shY + 0.01), v: 1 },
      { i: 13, x: round3((shX + wrX) / 2 - 0.02), y: round3((shY + wrY) / 2 + 0.04), v: 1 },
      { i: 14, x: round3((shX + wrX) / 2 + 0.02), y: round3((shY + wrY) / 2 + 0.03), v: 1 },
      { i: 15, x: round3(wrX - 0.01), y: round3(wrY), v: 1 },
      { i: 16, x: round3(wrX), y: round3(wrY), v: 1 },
      { i: 23, x: round3(hpX - 0.02), y: round3(hpY), v: 1 },
      { i: 24, x: round3(hpX + 0.02), y: round3(hpY), v: 1 },
      { i: 25, x: round3(hpX + 0.05), y: 0.71, v: 1 },
      { i: 26, x: round3(hpX + 0.06), y: 0.71, v: 1 },
      { i: 27, x: 0.44, y: 0.86, v: 1 },
      { i: 28, x: 0.47, y: 0.86, v: 1 }
    ];
    return {
      address: base(0.55, 0.34, 0.42, 0.55, 0.58, 0.55),
      top: base(0.52, 0.32, 0.42, 0.54, 0.35, 0.19),
      impact: base(0.55 - rise * 0.09, 0.34 - rise * 0.06, 0.42 + rise * 0.04, 0.55 - rise * 0.03, 0.57, 0.52),
      finish: base(0.45, 0.30, 0.46, 0.52, 0.34, 0.25)
    };
  }

  function createSampleSwings() {
    const lmOld = makeSampleLandmarkSet(0.75);
    const lmNew = makeSampleLandmarkSet(0.22);

    const oldSwing = normalizeSwing({
      id: 'sample-sw-1',
      date: GN.model.todayStr(-18),
      time: '19:30',
      angle: 'back',
      club: '7I',
      focusNote: 'まずは思い切って振り切る',
      stageId: 'sub100',
      isSample: true,
      frames: {
        address: { image: makeDemoStickImage(lmOld.address, 'back', '見本・以前', 'address'), timeSec: 0.2, landmarks: lmOld.address },
        top: { image: makeDemoStickImage(lmOld.top, 'back', '見本・以前', 'top'), timeSec: 0.8, landmarks: lmOld.top },
        impact: { image: makeDemoStickImage(lmOld.impact, 'back', '見本・以前', 'impact'), timeSec: 1.05, landmarks: lmOld.impact },
        finish: { image: makeDemoStickImage(lmOld.finish, 'back', '見本・以前', 'finish'), timeSec: 1.45, landmarks: lmOld.finish }
      },
      ai: {
        hasReply: true,
        totalScore: 66,
        items: [
          { key: 'posture', label: '前傾角度のキープ', rating: 2, comment: 'インパクトで少し体が起き上がっています' },
          { key: 'takeaway', label: 'テークバックの軌道', rating: 4, comment: '真っ直ぐきれいに上がっています' },
          { key: 'top', label: 'トップの位置と形', rating: 3, comment: 'コンパクトで良い位置です' },
          { key: 'downswing', label: 'ダウンスイングの軌道', rating: 3, comment: '少し上から入りやすい傾向あり' },
          { key: 'extension', label: '腰の回転・伸び上がり防止', rating: 2, comment: '打つ瞬間にお尻が前に出ています' }
        ],
        goodPoint: 'テークバックの上げ方が素直でバランスが良いです！',
        mainFix: 'インパクトで体が起き上がり、手元が浮きやすい点',
        recommendedDrill: 'お尻を壁やイスに軽く当てたまま連続素振り（離さない意識）',
        nextCue: 'お尻の位置を残す',
        progressComment: '初回の基準スイングです。前傾を保てると一気にミート率が上がります。'
      }
    });

    const newSwingSample = normalizeSwing({
      id: 'sample-sw-2',
      date: GN.model.todayStr(-2),
      time: '18:45',
      angle: 'back',
      club: '7I',
      focusNote: 'お尻の位置を残して前傾キープ',
      stageId: 'sub100',
      isSample: true,
      frames: {
        address: { image: makeDemoStickImage(lmNew.address, 'back', '見本・今回', 'address'), timeSec: 0.2, landmarks: lmNew.address },
        top: { image: makeDemoStickImage(lmNew.top, 'back', '見本・今回', 'top'), timeSec: 0.85, landmarks: lmNew.top },
        impact: { image: makeDemoStickImage(lmNew.impact, 'back', '見本・今回', 'impact'), timeSec: 1.1, landmarks: lmNew.impact },
        finish: { image: makeDemoStickImage(lmNew.finish, 'back', '見本・今回', 'finish'), timeSec: 1.5, landmarks: lmNew.finish }
      },
      ai: {
        hasReply: true,
        totalScore: 81,
        items: [
          { key: 'posture', label: '前傾角度のキープ', rating: 4, comment: '前回より起き上がりが大きく改善しました！' },
          { key: 'takeaway', label: 'テークバックの軌道', rating: 4, comment: '安定した良い軌道です' },
          { key: 'top', label: 'トップの位置と形', rating: 4, comment: '力みのない良いトップです' },
          { key: 'downswing', label: 'ダウンスイングの軌道', rating: 4, comment: '手元が低い位置から下りています' },
          { key: 'extension', label: '腰の回転・伸び上がり防止', rating: 4, comment: 'お尻の位置がきれいに残っています' }
        ],
        goodPoint: 'インパクトまで前傾とお尻の位置がしっかり保てるようになりました！',
        mainFix: 'フィニッシュで左足に9割乗るまで回り切ること',
        recommendedDrill: '打ち終わりに右足のかかとを完全に上げて3秒バランス保持',
        nextCue: '左足で3秒止まる',
        progressComment: '18日前の前回（66点）から前傾キープが劇的に改善し＋15点アップ！芯に当たりやすくなっています。'
      }
    });

    return sortSwingsDesc([oldSwing, newSwingSample]);
  }

  GN.swing = {
    FRAME_KEYS,
    FRAME_LABELS,
    SHOOTING_GUIDE,
    compactLandmarks,
    computeSkeletonMetrics,
    newSwing,
    normalizeSwing,
    sortSwingsDesc,
    getEffectiveScore,
    renderSkeletonOverlaySvg,
    extractFrameAt,
    extractSwingFrames,
    analyzeFramesPose,
    renderAnalysisSheetCanvas,
    renderSwingShareCanvas,
    createSampleSwings
  };
})(window);
