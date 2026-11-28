(function (global) {
  'use strict';
  const GN = (global.GolfNikki = global.GolfNikki || {});

  const state = {
    entries: [],
    clubBag: null,
    favoritePlaces: [],
    customDrills: [],
    customCues: [],
    playerName: '',
    appTitle: 'ゴルフ日記',
    stageMode: 'auto',
    theme: 'light',
    activeTab: 'cards',
    cardFilter: 'all',
    cardIndex: 0,
    searchCriteria: null,
    editingEntry: null,
    entrySubTab: 'pre',
    lastSavedTime: '',
    statsYear: 'all',
    yardageQuery: '',
    lastDeleted: null,
    deleteConfirmId: null,
    preparedShareFile: null,
    preparedShareUrl: ''
  };

  function esc(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function $(sel, root) {
    return (root || document).querySelector(sel);
  }

  function $all(sel, root) {
    return Array.from((root || document).querySelectorAll(sel));
  }

  function showToast(msg, actionLabel, actionFn) {
    const box = $('#toast-box');
    if (!box) return;
    box.innerHTML = `<span>${esc(msg)}</span>`;
    if (actionLabel && typeof actionFn === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mini-pill-btn';
      btn.textContent = actionLabel;
      btn.onclick = () => {
        box.classList.add('hidden');
        actionFn();
      };
      box.appendChild(btn);
    }
    box.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      box.classList.add('hidden');
    }, actionLabel ? 5500 : 2800);
  }

  function openModal(title, htmlContent, onBind) {
    $('#modal-title').textContent = title;
    const body = $('#modal-body');
    body.innerHTML = htmlContent;
    $('#app-modal').classList.remove('hidden');
    if (typeof onBind === 'function') onBind(body);
  }

  function closeModal() {
    $('#app-modal').classList.add('hidden');
    if (state.preparedShareUrl) {
      try { URL.revokeObjectURL(state.preparedShareUrl); } catch (_) {}
      state.preparedShareUrl = '';
    }
    state.preparedShareFile = null;
  }

  function applyTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    const btn = $('#btn-theme-toggle');
    if (btn) btn.textContent = state.theme === 'dark' ? '☀️' : '🌙';
  }

  function getCurrentStageInfo() {
    return GN.insights.evaluateStageProgress(state.entries, state.stageMode);
  }

  function updateHeader() {
    const titleEl = $('#app-title-text');
    if (titleEl) titleEl.textContent = state.appTitle || 'ゴルフ日記';
    const stagePill = $('#btn-stage-pill');
    if (stagePill) {
      const info = getCurrentStageInfo();
      stagePill.textContent = `${info.activeStage.badgeLabel}${info.isManual ? '(手動)' : ''} ▾`;
    }
    const hasSample = state.entries.some((e) => e.isSample);
    const banner = $('#sample-banner');
    if (banner) banner.classList.toggle('hidden', !hasSample);
  }

  function getFilteredCardEntries() {
    let list = state.entries;
    if (state.searchCriteria) {
      list = GN.search.filterEntries(list, state.searchCriteria);
    }
    if (state.cardFilter !== 'all') {
      list = list.filter((e) => e.kind === state.cardFilter);
    }
    return GN.model.sortEntriesDesc(list);
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    $all('.view').forEach((el) => el.classList.toggle('active', el.id === `view-${tabName}`));
    $all('.nav-tab').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tabName));

    if (tabName === 'cards') renderCards();
    else if (tabName === 'entry') {
      if (!state.editingEntry) startNewEntry('practice');
      renderEntryForm();
    } else if (tabName === 'clubs') renderClubs();
    else if (tabName === 'stats') renderStats();
    else if (tabName === 'more') renderMore();
  }

  function startNewEntry(kind) {
    const entry = GN.model.newEntry(kind || 'practice');
    state.editingEntry = entry;
    state.entrySubTab = 'pre';
    state.lastSavedTime = '';
  }

  function editEntryById(id) {
    const found = state.entries.find((e) => e.id === id);
    if (!found) return;
    state.editingEntry = GN.model.normalizeEntry(JSON.parse(JSON.stringify(found)));
    state.entrySubTab = GN.model.isPostIncomplete(found) ? 'post' : 'pre';
    state.lastSavedTime = '';
    switchTab('entry');
  }

  async function persistEditingEntry(silent) {
    if (!state.editingEntry) return;
    const saved = await GN.db.saveEntry(state.editingEntry);
    const idx = state.entries.findIndex((e) => e.id === saved.id);
    if (idx >= 0) state.entries[idx] = saved;
    else state.entries.unshift(saved);
    state.entries = GN.model.sortEntriesDesc(state.entries);
    state.editingEntry = saved;

    if (saved.place && !state.favoritePlaces.includes(saved.place)) {
      state.favoritePlaces.push(saved.place);
      await GN.db.setKv('favoritePlaces', state.favoritePlaces);
    }
    if (saved.kind === 'practice' && saved.practice.measuredCarries && Object.keys(saved.practice.measuredCarries).length) {
      state.clubBag = GN.clubs.applyMeasuredCarries(state.clubBag, saved.practice.measuredCarries);
      await GN.clubs.saveClubBag(state.clubBag);
    }

    const now = new Date();
    state.lastSavedTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const statusEl = $('#save-status-text');
    if (statusEl) statusEl.textContent = `✓ 自動保存 ${state.lastSavedTime}`;
    updateHeader();

    if (!silent && saved.kind === 'round' && saved.round.scoreTotal !== null) {
      const achs = GN.insights.checkAchievements(saved, state.entries);
      if (achs.length) {
        showToast(achs[0]);
      }
    }
  }

  function renderCards() {
    updateHeader();
    const list = getFilteredCardEntries();
    if (state.cardIndex >= list.length) state.cardIndex = Math.max(0, list.length - 1);

    $all('.filter-pill').forEach((p) => p.classList.toggle('active', p.dataset.filter === state.cardFilter));
    const searchBar = $('#search-active-bar');
    if (searchBar) {
      searchBar.classList.toggle('hidden', !state.searchCriteria);
      if (state.searchCriteria) {
        $('#search-active-label').textContent = `検索絞り込み中（${list.length}件）`;
      }
    }

    const counterEl = $('#card-counter');
    if (counterEl) counterEl.textContent = list.length ? `${state.cardIndex + 1} / ${list.length}` : '0 / 0';
    $('#btn-prev-card').disabled = state.cardIndex <= 0;
    $('#btn-next-card').disabled = state.cardIndex >= list.length - 1;

    const stage = $('#card-stage');
    if (!list.length) {
      stage.innerHTML = `
        <div class="diary-card" style="justify-content:center;align-items:center;padding:24px;text-align:center;">
          <div style="font-size:38px;margin-bottom:8px;">⛳</div>
          <div style="font-weight:800;font-size:16px;margin-bottom:6px;">まだ記録がありません</div>
          <div style="font-size:13px;color:var(--text-muted);margin-bottom:14px;">下の「➕ 記録」から練習やラウンドを残してみましょう！</div>
          <button id="btn-empty-new" class="btn btn-primary" type="button">➕ 最初の記録をつける</button>
        </div>`;
      const btn = $('#btn-empty-new');
      if (btn) btn.onclick = () => { startNewEntry('practice'); switchTab('entry'); };
      return;
    }

    const entry = list[state.cardIndex];
    const isRound = entry.kind === 'round';
    const photoStyle = entry.photos && entry.photos.length
      ? `style="background-image:url('${entry.photos[0]}');"`
      : '';
    const weatherText = [
      entry.weather,
      entry.windDir ? `${entry.windDir}${entry.windSpeed !== null ? ' ' + entry.windSpeed + 'm/s' : ''}` : '',
      entry.temp !== null ? `${entry.temp}℃` : ''
    ].filter(Boolean).join('・');

    let bodyHtml = '';
    if (isRound) {
      const rd = entry.round;
      const achs = GN.insights.checkAchievements(entry, state.entries);
      const courseStat = GN.insights.getCourseStats(state.entries, entry.place);
      const leakChips = (rd.leaks || []).map((l) => `<span class="chip is-alert">${esc(l)}</span>`).join('') || '<span class="chip">未選択</span>';
      const outInText = (rd.scoreOut !== null || rd.scoreIn !== null)
        ? `前 ${rd.scoreOut ?? '-'} / 後 ${rd.scoreIn ?? '-'}`
        : rd.roundType;

      bodyHtml = `
        ${achs.length ? `<div class="badge-row">${achs.slice(0, 3).map((b) => `<span class="ach-badge">${esc(b)}</span>`).join('')}</div>` : ''}
        <div class="hero-metrics">
          <div class="big-score-box">
            <span class="big-score-num">${rd.scoreTotal !== null ? rd.scoreTotal : '--'}</span>
            <span class="big-score-unit">打 (${esc(outInText)})</span>
          </div>
          <div class="sub-metrics">
            <span>パット ${rd.puttsTotal ?? '--'}</span>
            <span>OB ${rd.obCount}回</span>
            <span>3パット ${rd.threePutts}回</span>
            <span>100内ミス ${rd.approachMiss}回</span>
          </div>
        </div>
        ${entry.title ? `<div class="card-title-line">「${esc(entry.title)}」</div>` : ''}
        <div class="card-detail-grid">
          <div class="detail-box">
            <div class="detail-label">損した原因</div>
            <div class="chip-flow">${leakChips}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">ミス傾向・寄せワン</div>
            <div class="chip-flow">
              ${rd.teeMiss ? `<span class="chip">${esc(rd.teeMiss)}</span>` : ''}
              ${rd.yoseOne ? `<span class="chip is-star">寄せワン ${rd.yoseOne}回</span>` : ''}
            </div>
          </div>
          ${rd.bestShot ? `<div class="detail-box full"><div class="detail-label">★ 今日のナイスショット</div><div style="font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(rd.bestShot)}</div></div>` : ''}
        </div>
        ${entry.memo ? `<div class="card-memo-box" id="btn-read-memo"><div class="card-memo-clamp">${esc(entry.memo)}</div></div>` : ''}
        <div class="card-foot-bar">
          <span>${courseStat ? `このコース 全${courseStat.count}回・平均${courseStat.avgScore}・ベスト${courseStat.bestScore}` : 'コース初記録'}</span>
          <span>◀ スワイプでめくる ▶</span>
        </div>`;
    } else {
      const pr = entry.practice;
      const clubs = GN.model.sortStarFirst(pr.clubs).slice(0, 6);
      const drills = GN.model.sortStarFirst(pr.drills).slice(0, 4);
      const cues = GN.model.sortStarFirst(pr.cues).slice(0, 4);
      const carriesText = Object.entries(pr.measuredCarries || {}).map(([k, v]) => `${k}:${v}yd`).join(' / ');

      bodyHtml = `
        <div class="hero-metrics">
          <div class="big-score-box">
            <span class="big-score-num">${pr.balls !== null ? pr.balls : '--'}</span>
            <span class="big-score-unit">球 / ${esc(pr.type)}</span>
          </div>
          <div class="sub-metrics">
            <span>手応え ${esc(pr.feeling || '-')}</span>
            <span>${esc(entry.startTime || '')}${entry.endTime ? '〜' + esc(entry.endTime) : ''}</span>
          </div>
        </div>
        <div class="card-title-line">${entry.title ? `「${esc(entry.title)}」` : `テーマ：${esc(pr.theme || '基礎練習')}`}</div>
        <div class="card-detail-grid">
          <div class="detail-box">
            <div class="detail-label">★ ハマった意識</div>
            <div class="chip-flow">
              ${cues.length ? cues.map((c) => `<span class="chip ${c.star ? 'is-star' : ''}">${c.star ? '★' : ''}${esc(c.name)}</span>`).join('') : '<span class="chip">未記入</span>'}
            </div>
          </div>
          <div class="detail-box">
            <div class="detail-label">練習ドリル</div>
            <div class="chip-flow">
              ${drills.length ? drills.map((d) => `<span class="chip ${d.star ? 'is-star' : ''}">${d.star ? '★' : ''}${esc(d.name)}</span>`).join('') : '<span class="chip">未記入</span>'}
            </div>
          </div>
          <div class="detail-box full">
            <div class="detail-label">練習した番手 ${carriesText ? `（実測: ${esc(carriesText)}）` : ''}</div>
            <div class="chip-flow">
              ${clubs.length ? clubs.map((cl) => `<span class="chip ${cl.star ? 'is-star' : ''}">${esc(cl.name)}${cl.star ? '★' : ''}</span>`).join('') : '<span class="chip">未選択</span>'}
            </div>
          </div>
        </div>
        ${entry.memo ? `<div class="card-memo-box" id="btn-read-memo"><div class="card-memo-clamp">${esc(entry.memo)}</div></div>` : ''}
        <div class="card-foot-bar">
          <span>テーマ：${esc(pr.theme || '自由練習')}</span>
          <span>◀ スワイプでめくる ▶</span>
        </div>`;
    }

    stage.innerHTML = `
      <article class="diary-card ${isRound ? 'is-round' : 'is-practice'}">
        <div class="card-hero-head ${entry.photos && entry.photos.length ? 'has-photo' : ''}" ${photoStyle}>
          <div class="card-head-top">
            <span class="kind-chip">${isRound ? '⛳ ラウンド' : '🏌️ 練習'}</span>
            <div class="card-head-actions">
              <button id="btn-share-card" class="card-mini-btn" type="button">📤 LINE共有</button>
              <button id="btn-edit-card" class="card-mini-btn" type="button">✏️ 編集</button>
            </div>
          </div>
          <div class="card-date-row">
            <span>${esc(entry.date)} ${esc(entry.startTime || '')}</span>
            <span>${esc(weatherText)}</span>
          </div>
          <h2 class="card-place">${esc(entry.place || (isRound ? 'コース名未記入' : '練習場所未記入'))}</h2>
        </div>
        <div class="card-body">
          ${bodyHtml}
        </div>
      </article>`;

    $('#btn-share-card').onclick = () => openCardShareModal(entry);
    $('#btn-edit-card').onclick = () => editEntryById(entry.id);
    const memoBox = $('#btn-read-memo');
    if (memoBox) {
      memoBox.onclick = () => {
        openModal('📝 メモ全文', `<p style="white-space:pre-wrap;margin:0;line-height:1.6;">${esc(entry.memo)}</p>`);
      };
    }
  }

  function renderEntryForm() {
    const entry = state.editingEntry || GN.model.newEntry('practice');
    state.editingEntry = entry;
    const isRound = entry.kind === 'round';
    const isPre = state.entrySubTab === 'pre';

    // プレー後未完了バナー
    const incomplete = state.entries.find((e) => !e.isSample && e.id !== entry.id && GN.model.isPostIncomplete(e));
    const resumeBanner = $('#entry-resume-banner');
    if (incomplete) {
      resumeBanner.classList.remove('hidden');
      resumeBanner.innerHTML = `
        <span>⏳ 終了後が未入力の記録があります（${esc(incomplete.date)} ${esc(incomplete.place || incomplete.kind)}）</span>
        <button id="btn-resume-entry" class="mini-pill-btn" type="button">続きを入力</button>`;
      $('#btn-resume-entry').onclick = () => editEntryById(incomplete.id);
    } else {
      resumeBanner.classList.add('hidden');
    }

    const learnedPlaces = GN.search.extractPlaces(state.entries, state.favoritePlaces).slice(0, 8);
    const placeChipsHtml = learnedPlaces.map((pl) =>
      `<button type="button" class="tap-chip ${entry.place === pl ? 'state-used' : ''}" data-place="${esc(pl)}">${esc(pl)}</button>`
    ).join('');

    let boardHtml = '';
    if (isPre && !isRound) {
      const rx = GN.insights.buildPracticePrescription(state.entries, state.stageMode);
      boardHtml = `
        <div class="strategy-board is-practice">
          <div class="strategy-head">🎯 ${esc(rx.stage.shortLabel)}作戦ボード（今日の練習処方箋）</div>
          <div class="strategy-main">${esc(rx.leakTitle)}${rx.strokeGainEst ? `（約${rx.strokeGainEst}打縮む見込み）` : ''}</div>
          <div class="strategy-sub">${esc(rx.summary)}</div>
          <div style="font-size:12px;font-weight:700;margin-bottom:6px;">おすすめドリル：${rx.recommendedDrills.map((d) => esc(d)).join(' ／ ')}</div>
          ${rx.topStarCues.length ? `<div style="font-size:12px;margin-bottom:8px;">前回の★お守り意識：${rx.topStarCues.map((c) => `★${esc(c.name)}`).join(' / ')}</div>` : ''}
          <button type="button" id="btn-apply-rx-theme" class="btn btn-gold btn-sm">✨ おすすめ「${esc(rx.recommendedTheme)}」を今日のテーマにセット</button>
        </div>`;
    } else if (isPre && isRound) {
      const br = GN.insights.buildRoundBriefing(state.entries, entry.place, entry.windSpeed, state.clubBag && state.clubBag.courseRules, state.stageMode);
      boardHtml = `
        <div class="strategy-board">
          <div class="strategy-head">⛳ ${esc(br.stage.shortLabel)}作戦ボード（ラウンド前ブリーフィング）</div>
          <div class="strategy-main">${br.courseStats
            ? `${esc(br.courseStats.place)}：全${br.courseStats.count}回（平均 ${br.courseStats.avgScore} ／ ベスト ${br.courseStats.bestScore}🏆）`
            : `コースを選んで「${esc(br.stage.shortLabel)}作戦」をセットしましょう`}</div>
          <div class="strategy-sub">🌬 ${esc(br.windAdvice)}</div>
          <div style="font-size:12px;font-weight:700;margin-bottom:5px;">★ 練習でハマったお守り意識（最大2つ）：${br.topStarCues.length ? br.topStarCues.map((c) => `★${esc(c.name)}`).join(' ／ ') : '「リズム一定で振る」'}</div>
          <div style="font-size:11.5px;color:var(--text-muted);margin-bottom:8px;">鉄則：${br.rules.map((r) => esc(r)).join(' ・ ')}</div>
          <button type="button" id="btn-open-bag-cheatsheet" class="btn btn-gold btn-sm">📏 マイ飛距離カンペを見る</button>
        </div>`;
    }

    let formBody = '';
    if (isPre) {
      formBody = `
        ${boardHtml}
        <div class="panel">
          <div class="grid-2 field-group">
            <div>
              <label class="field-label">日付</label>
              <input id="inp-date" type="date" value="${esc(entry.date)}" />
            </div>
            <div>
              <label class="field-label">開始時刻（例: 0800）</label>
              <input id="inp-start-time" type="text" inputmode="numeric" placeholder="08:00" value="${esc(entry.startTime)}" />
            </div>
          </div>

          <div class="field-group">
            <label class="field-label">${isRound ? 'ゴルフ場名' : '練習場所（一度入れると次回からボタンに出ます）'}</label>
            ${learnedPlaces.length ? `<div class="tap-chips" style="margin-bottom:6px;">${placeChipsHtml}</div>` : ''}
            <input id="inp-place" type="text" placeholder="${isRound ? '例：みどり丘ゴルフクラブ' : '例：サンライズ練習場'}" value="${esc(entry.place)}" />
          </div>

          ${!isRound ? `
            <div class="field-group">
              <label class="field-label">練習の種類</label>
              <div class="tap-chips">
                ${GN.model.PRACTICE_TYPES.map((t) => `<button type="button" class="tap-chip ${entry.practice.type === t ? 'state-used' : ''}" data-ptype="${esc(t)}">${esc(t)}</button>`).join('')}
              </div>
            </div>
            <div class="field-group">
              <label class="field-label">今日のテーマ（1つだけに絞るのが上達のコツ）</label>
              <div class="tap-chips">
                ${GN.model.PRACTICE_THEMES.map((th) => `<button type="button" class="tap-chip ${entry.practice.theme === th ? 'state-used' : ''}" data-ptheme="${esc(th)}">${esc(th)}</button>`).join('')}
              </div>
            </div>
          ` : `
            <div class="grid-2 field-group">
              <div>
                <label class="field-label">ラウンド種別</label>
                <select id="inp-round-type">
                  ${GN.model.ROUND_TYPES.map((rt) => `<option value="${esc(rt)}" ${entry.round.roundType === rt ? 'selected' : ''}>${esc(rt)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="field-label">使用ティー</label>
                <select id="inp-round-tee">
                  ${GN.model.TEE_OPTIONS.map((t) => `<option value="${esc(t)}" ${entry.round.tee === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
                </select>
              </div>
            </div>
          `}
        </div>

        <div class="panel">
          <div class="panel-title">
            <span>🌤 天気・風（風は番手選びに直結）</span>
            <button id="btn-fetch-weather" class="btn btn-soft btn-sm" type="button">📍 現在地から取得</button>
          </div>
          <div class="field-group">
            <div class="tap-chips">
              ${GN.model.WEATHERS.map((w) => `<button type="button" class="tap-chip ${entry.weather === w ? 'state-used' : ''}" data-weather="${esc(w)}">${esc(w)}</button>`).join('')}
            </div>
          </div>
          <div class="grid-3">
            <div>
              <label class="field-label">風向</label>
              <select id="inp-wind-dir">
                <option value="">--</option>
                ${GN.model.WIND_DIRS.map((wd) => `<option value="${esc(wd)}" ${entry.windDir === wd ? 'selected' : ''}>${esc(wd)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="field-label">風速(m/s)</label>
              <input id="inp-wind-speed" type="number" step="0.5" placeholder="3.0" value="${entry.windSpeed ?? ''}" />
            </div>
            <div>
              <label class="field-label">気温(℃)</label>
              <input id="inp-temp" type="number" placeholder="18" value="${entry.temp ?? ''}" />
            </div>
          </div>
        </div>
        <button id="btn-goto-post" class="btn ${isRound ? 'btn-primary' : 'btn-practice'} btn-block" type="button">プレー後・練習後の記録へ進む ▶</button>
      `;
    } else if (!isRound) {
      // 練習後タブ
      const allDrills = Array.from(new Set([...GN.model.DEFAULT_DRILLS, ...state.customDrills, ...entry.practice.drills.map((d) => d.name)]));
      const allCues = Array.from(new Set([...GN.model.DEFAULT_CUES, ...state.customCues, ...entry.practice.cues.map((c) => c.name)]));
      const selectedClubs = entry.practice.clubs.map((c) => c.name);

      formBody = `
        <div class="panel">
          <div class="field-group">
            <label class="field-label">今日のひとこと（カードの見出し）</label>
            <input id="inp-title" type="text" placeholder="例：8割スイングで曲がりが激減！" value="${esc(entry.title)}" />
          </div>
          <div class="grid-2 field-group">
            <div>
              <label class="field-label">球数</label>
              <div class="stepper-row">
                <button type="button" class="step-btn" data-step="balls" data-delta="-10">-</button>
                <input id="inp-balls" type="number" inputmode="numeric" placeholder="100" value="${entry.practice.balls ?? ''}" />
                <button type="button" class="step-btn" data-step="balls" data-delta="10">+</button>
              </div>
            </div>
            <div>
              <label class="field-label">終了時刻（例: 2030）</label>
              <input id="inp-end-time" type="text" inputmode="numeric" placeholder="20:30" value="${esc(entry.endTime)}" />
            </div>
          </div>
          <div class="field-group">
            <label class="field-label">手応え</label>
            <div class="tap-chips">
              ${GN.model.FEELINGS.map((f) => `<button type="button" class="tap-chip ${entry.practice.feeling === f ? 'state-used' : ''}" data-feeling="${esc(f)}">${esc(f)}</button>`).join('')}
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-title"><span>🏌️ 練習した番手・ドリル・意識</span><span style="font-size:11px;color:var(--text-muted);">1回=やった / 2回=★ハマった</span></div>
          <div class="field-group">
            <label class="field-label">番手（タップで やった → ★手応え）</label>
            <div class="tap-chips">
              ${GN.model.CLUB_NAMES.map((cl) => {
                const st = GN.model.getStarState(entry.practice.clubs, cl);
                const cls = st === 2 ? 'state-star' : st === 1 ? 'state-used' : '';
                return `<button type="button" class="tap-chip ${cls}" data-star-club="${esc(cl)}">${st === 2 ? '★' : ''}${esc(cl)}</button>`;
              }).join('')}
            </div>
          </div>

          <div class="field-group">
            <label class="field-label">取り組んだドリル</label>
            <div class="tap-chips">
              ${allDrills.map((dr) => {
                const st = GN.model.getStarState(entry.practice.drills, dr);
                const cls = st === 2 ? 'state-star' : st === 1 ? 'state-used' : '';
                return `<button type="button" class="tap-chip ${cls}" data-star-drill="${esc(dr)}">${st === 2 ? '★' : ''}${esc(dr)}</button>`;
              }).join('')}
            </div>
            <div class="inline-add">
              <input id="inp-new-drill" type="text" placeholder="オリジナルドリルを追加" />
              <button id="btn-add-drill" class="btn btn-soft btn-sm" type="button">追加</button>
            </div>
          </div>

          <div class="field-group">
            <label class="field-label">スイングの意識・教わったこと</label>
            <div class="tap-chips">
              ${allCues.map((cu) => {
                const st = GN.model.getStarState(entry.practice.cues, cu);
                const cls = st === 2 ? 'state-star' : st === 1 ? 'state-used' : '';
                return `<button type="button" class="tap-chip ${cls}" data-star-cue="${esc(cu)}">${st === 2 ? '★' : ''}${esc(cu)}</button>`;
              }).join('')}
            </div>
            <div class="inline-add">
              <input id="inp-new-cue" type="text" placeholder="意識ワードを追加（次回もボタンに出ます）" />
              <button id="btn-add-cue" class="btn btn-soft btn-sm" type="button">追加</button>
            </div>
          </div>

          ${selectedClubs.length ? `
            <div class="field-group">
              <label class="field-label">番手別キャリー実測メモ(yd) ※入れると飛距離表に自動反映</label>
              <div class="grid-3">
                ${selectedClubs.slice(0, 6).map((cl) => `
                  <div>
                    <label class="field-label">${esc(cl)}</label>
                    <input type="number" inputmode="numeric" class="inp-carry-mem" data-club="${esc(cl)}" placeholder="yd" value="${entry.practice.measuredCarries[cl] ?? ''}" />
                  </div>`).join('')}
              </div>
            </div>` : ''}
        </div>
        ${renderMemoPhotoPanel(entry)}
      `;
    } else {
      // ラウンド後タブ（案A：まとめ＋任意18ホール詳細）
      const rd = entry.round;
      const stageShort = getCurrentStageInfo().activeStage.shortLabel;
      formBody = `
        <div class="panel">
          <div class="field-group">
            <label class="field-label">今日のひとこと（カードの見出し）</label>
            <input id="inp-title" type="text" placeholder="例：初100切り達成！アプローチが安定" value="${esc(entry.title)}" />
          </div>
          <div class="grid-3 field-group">
            <div>
              <label class="field-label">前半 (OUT)</label>
              <input id="inp-score-out" type="number" inputmode="numeric" placeholder="50" value="${rd.scoreOut ?? ''}" />
            </div>
            <div>
              <label class="field-label">後半 (IN)</label>
              <input id="inp-score-in" type="number" inputmode="numeric" placeholder="47" value="${rd.scoreIn ?? ''}" />
            </div>
            <div>
              <label class="field-label">合計スコア</label>
              <input id="inp-score-total" type="number" inputmode="numeric" style="font-weight:900;color:var(--round-main);" placeholder="97" value="${rd.scoreTotal ?? ''}" />
            </div>
          </div>
          <div class="grid-2 field-group">
            <div>
              <label class="field-label">合計パット数</label>
              <input id="inp-putts-total" type="number" inputmode="numeric" placeholder="36" value="${rd.puttsTotal ?? ''}" />
            </div>
            <div>
              <label class="field-label">同伴者（任意）</label>
              <input id="inp-companions" type="text" placeholder="会社の先輩など" value="${esc(rd.companions)}" />
            </div>
          </div>

          <button id="btn-toggle-holes" class="btn btn-soft btn-sm hole-toggle-btn" type="button">
            <span>${rd.useHoleDetail ? '▲ 1〜18ホールの詳細を閉じる（自動集計中）' : '▼ 1〜18ホールの内訳を入力する（任意）'}</span>
          </button>
          ${rd.useHoleDetail ? renderHoleDetailTable(rd) : ''}
        </div>

        <div class="panel">
          <div class="panel-title"><span>🔍 ${esc(stageShort)}弱点診断（振り返りの数字）</span></div>
          <div class="grid-2 field-group">
            <div>
              <label class="field-label">OB・ペナルティ回数</label>
              <div class="stepper-row">
                <button type="button" class="step-btn" data-step="obCount" data-delta="-1">-</button>
                <input id="inp-ob" type="number" inputmode="numeric" value="${rd.obCount}" />
                <button type="button" class="step-btn" data-step="obCount" data-delta="1">+</button>
              </div>
            </div>
            <div>
              <label class="field-label">3パット以上の回数</label>
              <div class="stepper-row">
                <button type="button" class="step-btn" data-step="threePutts" data-delta="-1">-</button>
                <input id="inp-3putt" type="number" inputmode="numeric" value="${rd.threePutts}" />
                <button type="button" class="step-btn" data-step="threePutts" data-delta="1">+</button>
              </div>
            </div>
          </div>
          <div class="grid-2 field-group">
            <div>
              <label class="field-label">100yd以内 大ミス(往復等)</label>
              <div class="stepper-row">
                <button type="button" class="step-btn" data-step="approachMiss" data-delta="-1">-</button>
                <input id="inp-app-miss" type="number" inputmode="numeric" value="${rd.approachMiss}" />
                <button type="button" class="step-btn" data-step="approachMiss" data-delta="1">+</button>
              </div>
            </div>
            <div>
              <label class="field-label">寄せワン（1パットパー等）</label>
              <div class="stepper-row">
                <button type="button" class="step-btn" data-step="yoseOne" data-delta="-1">-</button>
                <input id="inp-yoseone" type="number" inputmode="numeric" value="${rd.yoseOne}" />
                <button type="button" class="step-btn" data-step="yoseOne" data-delta="1">+</button>
              </div>
            </div>
          </div>
          <div class="field-group">
            <label class="field-label">パーオン数 (GIR：90切り・80切りに向けて重要)</label>
            <div class="stepper-row">
              <button type="button" class="step-btn" data-step="girCount" data-delta="-1">-</button>
              <input id="inp-gir" type="number" inputmode="numeric" placeholder="例: 4" value="${rd.girCount ?? ''}" />
              <button type="button" class="step-btn" data-step="girCount" data-delta="1">+</button>
            </div>
          </div>

          <div class="grid-2 field-group">
            <div>
              <label class="field-label">ティーショット傾向</label>
              <select id="inp-tee-miss">
                <option value="">--</option>
                ${GN.model.TEE_MISS_OPTIONS.map((o) => `<option value="${esc(o)}" ${rd.teeMiss === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="field-label">アイアン傾向</label>
              <select id="inp-iron-miss">
                <option value="">--</option>
                ${GN.model.IRON_MISS_OPTIONS.map((o) => `<option value="${esc(o)}" ${rd.ironMiss === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="field-group">
            <label class="field-label">今日いちばん打数を損した原因（次の練習に直結！）</label>
            <div class="tap-chips">
              ${GN.model.LEAK_CATEGORIES.map((lk) => `<button type="button" class="tap-chip ${rd.leaks.includes(lk) ? 'state-used' : ''}" data-leak="${esc(lk)}">${esc(lk)}</button>`).join('')}
            </div>
          </div>

          <div class="field-group">
            <label class="field-label">★ 今日一番良かったショット（自信を残す）</label>
            <input id="inp-best-shot" type="text" placeholder="例：18番の50ydをAW9時-3時で寄せてパー！" value="${esc(rd.bestShot)}" />
          </div>
        </div>
        ${renderMemoPhotoPanel(entry)}
      `;
    }

    const container = $('#entry-container');
    container.className = `scroll-pad ${isRound ? 'is-round-form' : 'is-practice-form'}`;
    container.innerHTML = `
      <div class="mode-switch">
        <button id="btn-mode-practice" type="button" class="mode-btn ${!isRound ? 'active practice' : ''}">🏌️ 練習</button>
        <button id="btn-mode-round" type="button" class="mode-btn ${isRound ? 'active round' : ''}">⛳ ラウンド</button>
      </div>
      <div class="save-status-bar">
        <span id="save-status-text">${state.lastSavedTime ? `✓ 自動保存 ${state.lastSavedTime}` : '入力すると自動保存されます'}</span>
        <div style="display:flex;gap:6px;">
          <button id="btn-new-entry-reset" class="btn btn-soft btn-sm" type="button">新規</button>
          <button id="btn-done-view-card" class="btn btn-primary btn-sm" type="button">完了してカードを見る</button>
        </div>
      </div>
      <div class="subtabs">
        <button id="btn-sub-pre" type="button" class="subtab-btn ${isPre ? 'active' : ''}">${isRound ? 'ラウンド前' : '練習前'}</button>
        <button id="btn-sub-post" type="button" class="subtab-btn ${!isPre ? 'active' : ''}">${isRound ? 'ラウンド後' : '練習後'}</button>
      </div>
      ${formBody}
    `;

    bindEntryFormEvents(entry);
  }

  function renderMemoPhotoPanel(entry) {
    const hasSpeech = Boolean(global.SpeechRecognition || global.webkitSpeechRecognition);
    return `
      <div class="panel">
        <div class="panel-title">
          <span>📝 気づきメモ・写真</span>
          ${hasSpeech ? `<button id="btn-voice-memo" class="btn btn-soft btn-sm" type="button">🎤 音声入力</button>` : ''}
        </div>
        <div class="field-group">
          <textarea id="inp-memo" rows="3" placeholder="うまくいった感覚、次回の注意点など">${esc(entry.memo)}</textarea>
        </div>
        <div class="field-group" style="margin-bottom:0;">
          <label class="field-label">写真（スコアカードや弾道測定器の画面など 最大3枚）</label>
          <input id="inp-photo-file" type="file" accept="image/*" />
          ${entry.photos.length ? `
            <div class="photo-thumb-row">
              ${entry.photos.map((p, i) => `
                <div class="photo-thumb-wrap">
                  <img src="${p}" alt="添付写真${i + 1}" />
                  <button type="button" class="photo-del-btn" data-del-photo="${i}">✕</button>
                </div>`).join('')}
            </div>` : ''}
        </div>
      </div>`;
  }

  function renderHoleDetailTable(rd) {
    const renderNine = (startIdx, title) => `
      <div style="font-weight:800;font-size:12px;margin:8px 0 4px;">${title}</div>
      <table class="hole-grid-table">
        <thead><tr><th>H</th><th>Par</th><th>打数</th><th>パット</th><th>1打目</th></tr></thead>
        <tbody>
          ${rd.holes.slice(startIdx, startIdx + 9).map((h, offset) => {
            const idx = startIdx + offset;
            return `
              <tr>
                <td><strong>${h.h}</strong></td>
                <td><select class="hole-par" data-idx="${idx}">${[3, 4, 5].map((p) => `<option value="${p}" ${h.par === p ? 'selected' : ''}>${p}</option>`).join('')}</select></td>
                <td><input type="number" inputmode="numeric" class="hole-score" data-idx="${idx}" value="${h.score ?? ''}" placeholder="-" /></td>
                <td><input type="number" inputmode="numeric" class="hole-putts" data-idx="${idx}" value="${h.putts ?? ''}" placeholder="-" /></td>
                <td><select class="hole-tee" data-idx="${idx}">
                  ${['', '◯', '左', '右', 'OB'].map((t) => `<option value="${t}" ${h.tee === t ? 'selected' : ''}>${t || '-'}</option>`).join('')}
                </select></td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>`;

    return `<div class="hole-table-wrap">${renderNine(0, '前半 OUT (1H〜9H)')}${renderNine(9, '後半 IN (10H〜18H)')}</div>`;
  }

  function bindEntryFormEvents(entry) {
    $('#btn-mode-practice').onclick = () => {
      if (entry.kind !== 'practice') {
        entry.kind = 'practice';
        renderEntryForm();
        persistEditingEntry(true);
      }
    };
    $('#btn-mode-round').onclick = () => {
      if (entry.kind !== 'round') {
        entry.kind = 'round';
        if (entry.startTime === '19:00') entry.startTime = '08:00';
        renderEntryForm();
        persistEditingEntry(true);
      }
    };
    $('#btn-new-entry-reset').onclick = () => {
      startNewEntry(entry.kind);
      renderEntryForm();
    };
    $('#btn-done-view-card').onclick = async () => {
      await persistEditingEntry(false);
      state.cardFilter = 'all';
      state.searchCriteria = null;
      const list = getFilteredCardEntries();
      const idx = list.findIndex((x) => x.id === entry.id);
      state.cardIndex = idx >= 0 ? idx : 0;
      switchTab('cards');
    };
    $('#btn-sub-pre').onclick = () => { state.entrySubTab = 'pre'; renderEntryForm(); };
    $('#btn-sub-post').onclick = () => { state.entrySubTab = 'post'; renderEntryForm(); };

    const gotoPost = $('#btn-goto-post');
    if (gotoPost) gotoPost.onclick = () => { state.entrySubTab = 'post'; renderEntryForm(); };

    const applyRxBtn = $('#btn-apply-rx-theme');
    if (applyRxBtn) {
      applyRxBtn.onclick = () => {
        const rx = GN.insights.buildPracticePrescription(state.entries, state.stageMode);
        entry.practice.theme = rx.recommendedTheme;
        renderEntryForm();
        persistEditingEntry(true);
        showToast(`テーマ「${rx.recommendedTheme}」をセットしました`);
      };
    }

    const cheatsheetBtn = $('#btn-open-bag-cheatsheet');
    if (cheatsheetBtn) {
      cheatsheetBtn.onclick = () => openBagCheatsheetModal();
    }

    // Common Pre inputs
    const dateInp = $('#inp-date');
    if (dateInp) dateInp.onchange = () => { entry.date = dateInp.value || GN.model.todayStr(0); persistEditingEntry(true); };

    const stInp = $('#inp-start-time');
    if (stInp) stInp.onblur = () => {
      entry.startTime = GN.model.normalizeTime(stInp.value);
      stInp.value = entry.startTime;
      persistEditingEntry(true);
    };

    const placeInp = $('#inp-place');
    if (placeInp) placeInp.oninput = () => { entry.place = placeInp.value.trim(); persistEditingEntry(true); };

    $all('[data-place]').forEach((btn) => {
      btn.onclick = () => {
        entry.place = btn.dataset.place;
        renderEntryForm();
        persistEditingEntry(true);
      };
    });

    $all('[data-ptype]').forEach((btn) => {
      btn.onclick = () => { entry.practice.type = btn.dataset.ptype; renderEntryForm(); persistEditingEntry(true); };
    });
    $all('[data-ptheme]').forEach((btn) => {
      btn.onclick = () => { entry.practice.theme = btn.dataset.ptheme; renderEntryForm(); persistEditingEntry(true); };
    });

    const rtSel = $('#inp-round-type');
    if (rtSel) rtSel.onchange = () => { entry.round.roundType = rtSel.value; persistEditingEntry(true); };
    const rTeeSel = $('#inp-round-tee');
    if (rTeeSel) rTeeSel.onchange = () => { entry.round.tee = rTeeSel.value; persistEditingEntry(true); };

    $all('[data-weather]').forEach((btn) => {
      btn.onclick = () => {
        entry.weather = entry.weather === btn.dataset.weather ? '' : btn.dataset.weather;
        renderEntryForm();
        persistEditingEntry(true);
      };
    });

    const windDirSel = $('#inp-wind-dir');
    if (windDirSel) windDirSel.onchange = () => { entry.windDir = windDirSel.value; persistEditingEntry(true); };
    const windSpdInp = $('#inp-wind-speed');
    if (windSpdInp) windSpdInp.oninput = () => { entry.windSpeed = GN.model.safeNum(windSpdInp.value, null); persistEditingEntry(true); };
    const tempInp = $('#inp-temp');
    if (tempInp) tempInp.oninput = () => { entry.temp = GN.model.safeNum(tempInp.value, null); persistEditingEntry(true); };

    const fetchWeatherBtn = $('#btn-fetch-weather');
    if (fetchWeatherBtn) {
      fetchWeatherBtn.onclick = async () => {
        fetchWeatherBtn.disabled = true;
        fetchWeatherBtn.textContent = '取得中...';
        try {
          const pos = await GN.weather.getCurrentPosition();
          const res = await GN.weather.fetchWeather(pos.lat, pos.lon, entry.date, entry.startTime);
          entry.weather = res.weather;
          entry.windDir = res.windDir;
          entry.windSpeed = res.windSpeed;
          entry.temp = res.temp;
          renderEntryForm();
          persistEditingEntry(true);
          showToast('現在地の天気と風を取り込みました');
        } catch (err) {
          showToast(err && err.message ? err.message : '天気を取得できませんでした');
          fetchWeatherBtn.disabled = false;
          fetchWeatherBtn.textContent = '📍 現在地から取得';
        }
      };
    }

    // Post common
    const titleInp = $('#inp-title');
    if (titleInp) titleInp.oninput = () => { entry.title = titleInp.value; persistEditingEntry(true); };
    const memoInp = $('#inp-memo');
    if (memoInp) memoInp.oninput = () => { entry.memo = memoInp.value; persistEditingEntry(true); };

    const voiceBtn = $('#btn-voice-memo');
    if (voiceBtn) {
      voiceBtn.onclick = () => {
        const SR = global.SpeechRecognition || global.webkitSpeechRecognition;
        if (!SR) return;
        const rec = new SR();
        rec.lang = 'ja-JP';
        voiceBtn.textContent = '🎙 聞き取り中...';
        rec.onresult = (ev) => {
          const text = ev.results[0][0].transcript;
          entry.memo = entry.memo ? `${entry.memo}\n${text}` : text;
          renderEntryForm();
          persistEditingEntry(true);
        };
        rec.onerror = () => { voiceBtn.textContent = '🎤 音声入力'; };
        rec.onend = () => { voiceBtn.textContent = '🎤 音声入力'; };
        rec.start();
      };
    }

    const photoInp = $('#inp-photo-file');
    if (photoInp) {
      photoInp.onchange = async () => {
        const file = photoInp.files && photoInp.files[0];
        if (!file) return;
        const resized = await resizeImageFile(file, 800, 0.72);
        if (resized) {
          entry.photos = [...entry.photos, resized].slice(0, 3);
          renderEntryForm();
          persistEditingEntry(true);
        }
      };
    }
    $all('[data-del-photo]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.delPhoto);
        entry.photos.splice(idx, 1);
        renderEntryForm();
        persistEditingEntry(true);
      };
    });

    // Steppers
    $all('[data-step]').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.step;
        const delta = Number(btn.dataset.delta);
        if (key === 'balls') {
          entry.practice.balls = Math.max(0, (entry.practice.balls || 0) + delta);
        } else {
          entry.round[key] = Math.max(0, (entry.round[key] || 0) + delta);
        }
        renderEntryForm();
        persistEditingEntry(true);
      };
    });

    // Practice Post
    const ballsInp = $('#inp-balls');
    if (ballsInp) ballsInp.oninput = () => { entry.practice.balls = GN.model.safeInt(ballsInp.value, null); persistEditingEntry(true); };
    const endTimeInp = $('#inp-end-time');
    if (endTimeInp) endTimeInp.onblur = () => {
      entry.endTime = GN.model.normalizeTime(endTimeInp.value);
      endTimeInp.value = entry.endTime;
      persistEditingEntry(true);
    };
    $all('[data-feeling]').forEach((btn) => {
      btn.onclick = () => {
        entry.practice.feeling = entry.practice.feeling === btn.dataset.feeling ? '' : btn.dataset.feeling;
        renderEntryForm();
        persistEditingEntry(true);
      };
    });
    $all('[data-star-club]').forEach((btn) => {
      btn.onclick = () => {
        entry.practice.clubs = GN.model.toggleStarItem(entry.practice.clubs, btn.dataset.starClub);
        renderEntryForm();
        persistEditingEntry(true);
      };
    });
    $all('[data-star-drill]').forEach((btn) => {
      btn.onclick = () => {
        entry.practice.drills = GN.model.toggleStarItem(entry.practice.drills, btn.dataset.starDrill);
        renderEntryForm();
        persistEditingEntry(true);
      };
    });
    $all('[data-star-cue]').forEach((btn) => {
      btn.onclick = () => {
        entry.practice.cues = GN.model.toggleStarItem(entry.practice.cues, btn.dataset.starCue);
        renderEntryForm();
        persistEditingEntry(true);
      };
    });

    const addDrillBtn = $('#btn-add-drill');
    if (addDrillBtn) {
      addDrillBtn.onclick = async () => {
        const val = ($('#inp-new-drill').value || '').trim();
        if (!val) return;
        if (!state.customDrills.includes(val)) {
          state.customDrills.push(val);
          await GN.db.setKv('customDrills', state.customDrills);
        }
        entry.practice.drills.push({ name: val, star: false });
        renderEntryForm();
        persistEditingEntry(true);
      };
    }

    const addCueBtn = $('#btn-add-cue');
    if (addCueBtn) {
      addCueBtn.onclick = async () => {
        const val = ($('#inp-new-cue').value || '').trim();
        if (!val) return;
        if (!state.customCues.includes(val)) {
          state.customCues.push(val);
          await GN.db.setKv('customCues', state.customCues);
        }
        entry.practice.cues.push({ name: val, star: false });
        renderEntryForm();
        persistEditingEntry(true);
      };
    }

    $all('.inp-carry-mem').forEach((inp) => {
      inp.oninput = () => {
        const cl = inp.dataset.club;
        const val = GN.model.safeInt(inp.value, null);
        if (val && val > 0) entry.practice.measuredCarries[cl] = val;
        else delete entry.practice.measuredCarries[cl];
        persistEditingEntry(true);
      };
    });

    // Round Post
    const outInp = $('#inp-score-out');
    const inInp = $('#inp-score-in');
    const totInp = $('#inp-score-total');
    if (outInp && inInp && totInp) {
      const updateOutIn = () => {
        entry.round.scoreOut = GN.model.safeInt(outInp.value, null);
        entry.round.scoreIn = GN.model.safeInt(inInp.value, null);
        if (entry.round.scoreOut !== null && entry.round.scoreIn !== null) {
          entry.round.scoreTotal = entry.round.scoreOut + entry.round.scoreIn;
          totInp.value = entry.round.scoreTotal;
        }
        persistEditingEntry(true);
      };
      outInp.oninput = updateOutIn;
      inInp.oninput = updateOutIn;
      totInp.oninput = () => {
        entry.round.scoreTotal = GN.model.safeInt(totInp.value, null);
        persistEditingEntry(true);
      };
    }
    const puttsTotInp = $('#inp-putts-total');
    if (puttsTotInp) puttsTotInp.oninput = () => { entry.round.puttsTotal = GN.model.safeInt(puttsTotInp.value, null); persistEditingEntry(true); };
    const compInp = $('#inp-companions');
    if (compInp) compInp.oninput = () => { entry.round.companions = compInp.value; persistEditingEntry(true); };
    const obInp = $('#inp-ob');
    if (obInp) obInp.oninput = () => { entry.round.obCount = Math.max(0, GN.model.safeInt(obInp.value, 0) || 0); persistEditingEntry(true); };
    const p3Inp = $('#inp-3putt');
    if (p3Inp) p3Inp.oninput = () => { entry.round.threePutts = Math.max(0, GN.model.safeInt(p3Inp.value, 0) || 0); persistEditingEntry(true); };
    const appInp = $('#inp-app-miss');
    if (appInp) appInp.oninput = () => { entry.round.approachMiss = Math.max(0, GN.model.safeInt(appInp.value, 0) || 0); persistEditingEntry(true); };
    const yoseInp = $('#inp-yoseone');
    if (yoseInp) yoseInp.oninput = () => { entry.round.yoseOne = Math.max(0, GN.model.safeInt(yoseInp.value, 0) || 0); persistEditingEntry(true); };

    const girInp = $('#inp-gir');
    if (girInp) girInp.oninput = () => { entry.round.girCount = GN.model.safeInt(girInp.value, null); persistEditingEntry(true); };

    const teeMissSel = $('#inp-tee-miss');
    if (teeMissSel) teeMissSel.onchange = () => { entry.round.teeMiss = teeMissSel.value; persistEditingEntry(true); };
    const ironMissSel = $('#inp-iron-miss');
    if (ironMissSel) ironMissSel.onchange = () => { entry.round.ironMiss = ironMissSel.value; persistEditingEntry(true); };
    const bestShotInp = $('#inp-best-shot');
    if (bestShotInp) bestShotInp.oninput = () => { entry.round.bestShot = bestShotInp.value; persistEditingEntry(true); };

    $all('[data-leak]').forEach((btn) => {
      btn.onclick = () => {
        const lk = btn.dataset.leak;
        const idx = entry.round.leaks.indexOf(lk);
        if (idx >= 0) entry.round.leaks.splice(idx, 1);
        else entry.round.leaks.push(lk);
        renderEntryForm();
        persistEditingEntry(true);
      };
    });

    const toggleHolesBtn = $('#btn-toggle-holes');
    if (toggleHolesBtn) {
      toggleHolesBtn.onclick = () => {
        entry.round.useHoleDetail = !entry.round.useHoleDetail;
        entry.round = GN.model.recalcFromHoles(entry.round);
        renderEntryForm();
        persistEditingEntry(true);
      };
    }

    const syncHoleChange = () => {
      entry.round = GN.model.recalcFromHoles(entry.round);
      if ($('#inp-score-out')) $('#inp-score-out').value = entry.round.scoreOut ?? '';
      if ($('#inp-score-in')) $('#inp-score-in').value = entry.round.scoreIn ?? '';
      if ($('#inp-score-total')) $('#inp-score-total').value = entry.round.scoreTotal ?? '';
      if ($('#inp-putts-total')) $('#inp-putts-total').value = entry.round.puttsTotal ?? '';
      if ($('#inp-ob')) $('#inp-ob').value = entry.round.obCount;
      if ($('#inp-3putt')) $('#inp-3putt').value = entry.round.threePutts;
      if ($('#inp-gir')) $('#inp-gir').value = entry.round.girCount ?? '';
      persistEditingEntry(true);
    };

    $all('.hole-par').forEach((sel) => {
      sel.onchange = () => {
        entry.round.holes[Number(sel.dataset.idx)].par = Number(sel.value);
        syncHoleChange();
      };
    });
    $all('.hole-score').forEach((inp) => {
      inp.oninput = () => {
        entry.round.holes[Number(inp.dataset.idx)].score = GN.model.safeInt(inp.value, null);
        syncHoleChange();
      };
    });
    $all('.hole-putts').forEach((inp) => {
      inp.oninput = () => {
        entry.round.holes[Number(inp.dataset.idx)].putts = GN.model.safeInt(inp.value, null);
        syncHoleChange();
      };
    });
    $all('.hole-tee').forEach((sel) => {
      sel.onchange = () => {
        entry.round.holes[Number(sel.dataset.idx)].tee = sel.value;
        syncHoleChange();
      };
    });
  }

  function resizeImageFile(file, maxW, quality) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxW / img.width);
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = () => resolve(null);
        img.src = reader.result;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }

  // ====== 3. マイ飛距離表 ======
  function renderClubs() {
    const bag = GN.clubs.normalizeClubBag(state.clubBag);
    state.clubBag = bag;
    const suggestions = GN.clubs.suggestClubForYardage(state.yardageQuery, bag);

    const container = $('#clubs-container');
    container.innerHTML = `
      <div class="yardage-search-box">
        <div style="font-size:13px;font-weight:800;margin-bottom:6px;">🎯 残り距離 → おすすめ番手・振り幅カンペ</div>
        <div style="display:flex;gap:8px;align-items:center;">
          <input id="inp-yard-query" type="number" inputmode="numeric" placeholder="残り何ヤード？ (例: 60)" value="${esc(state.yardageQuery)}" />
          <span style="font-weight:800;white-space:nowrap;">yd</span>
        </div>
        <div id="yard-suggest-area">
          ${suggestions.length ? suggestions.map((s, idx) => `
            <div class="suggest-card">
              <div><strong>${idx === 0 ? '👑 第一候補：' : '候補：'}${esc(s.label)}</strong>（目安 ${s.carry}yd）</div>
              <div style="font-size:11.5px;opacity:0.9;">${esc(s.tip)}</div>
            </div>`).join('') : '<div style="font-size:12px;opacity:0.85;margin-top:6px;">数字を入れると、あなたの飛距離データから最適な1本を提案します。</div>'}
        </div>
      </div>

      <div class="panel">
        <div class="panel-title"><span>⏱ ウェッジ振り幅（時計の針）基準表</span><span style="font-size:11px;color:var(--text-muted);">キャリー(yd)</span></div>
        <table class="club-table">
          <thead><tr><th>番手</th><th>8時-4時(小)</th><th>9時-3時(半)</th><th>フル</th></tr></thead>
          <tbody>
            ${['PW', 'AW', 'SW'].map((w) => `
              <tr>
                <td><strong>${w}</strong></td>
                <td><input type="number" inputmode="numeric" class="inp-wedge-dist" data-w="${w}" data-sw="small8_4" value="${bag.wedges[w].small8_4}" /></td>
                <td><input type="number" inputmode="numeric" class="inp-wedge-dist" data-w="${w}" data-sw="half9_3" value="${bag.wedges[w].half9_3}" /></td>
                <td><input type="number" inputmode="numeric" class="inp-wedge-dist" data-w="${w}" data-sw="full10_2" value="${bag.wedges[w].full10_2}" /></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>

      <div class="panel">
        <div class="panel-title"><span>🏌️ マイ番手別キャリー（転がり抜き）</span><span style="font-size:11px;color:var(--text-muted);">自動保存</span></div>
        <table class="club-table">
          <thead><tr><th>使用</th><th>番手</th><th>キャリー(yd)</th><th>メモ</th></tr></thead>
          <tbody>
            ${bag.clubs.map((cl, idx) => `
              <tr>
                <td><input type="checkbox" class="inp-club-active" data-idx="${idx}" ${cl.active ? 'checked' : ''} style="width:20px;height:20px;" /></td>
                <td><strong>${esc(cl.name)}</strong></td>
                <td style="width:82px;"><input type="number" inputmode="numeric" class="inp-club-carry" data-idx="${idx}" value="${cl.carry}" /></td>
                <td><input type="text" class="inp-club-note" data-idx="${idx}" value="${esc(cl.note)}" placeholder="メモ" /></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>

      <div class="panel">
        <div class="panel-title"><span>🛡 ${esc(getCurrentStageInfo().activeStage.name)}・コース戦略4つの鉄則</span></div>
        <ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.7;">
          ${getCurrentStageInfo().activeStage.rules.map((r) => `<li>${esc(r)}</li>`).join('')}
        </ul>
      </div>
    `;

    const yq = $('#inp-yard-query');
    yq.oninput = () => {
      state.yardageQuery = yq.value;
      const sugs = GN.clubs.suggestClubForYardage(state.yardageQuery, state.clubBag);
      $('#yard-suggest-area').innerHTML = sugs.length
        ? sugs.map((s, idx) => `
          <div class="suggest-card">
            <div><strong>${idx === 0 ? '👑 第一候補：' : '候補：'}${esc(s.label)}</strong>（目安 ${s.carry}yd）</div>
            <div style="font-size:11.5px;opacity:0.9;">${esc(s.tip)}</div>
          </div>`).join('')
        : '<div style="font-size:12px;opacity:0.85;margin-top:6px;">数字を入れると、あなたの飛距離データから最適な1本を提案します。</div>';
    };

    $all('.inp-wedge-dist').forEach((inp) => {
      inp.oninput = () => {
        const w = inp.dataset.w;
        const sw = inp.dataset.sw;
        state.clubBag.wedges[w][sw] = Math.max(0, GN.model.safeInt(inp.value, 0) || 0);
        if (sw === 'full10_2') {
          const found = state.clubBag.clubs.find((c) => c.name === w);
          if (found) found.carry = state.clubBag.wedges[w][sw];
        }
        GN.clubs.saveClubBag(state.clubBag);
      };
    });

    $all('.inp-club-active').forEach((chk) => {
      chk.onchange = () => {
        state.clubBag.clubs[Number(chk.dataset.idx)].active = chk.checked;
        GN.clubs.saveClubBag(state.clubBag);
      };
    });
    $all('.inp-club-carry').forEach((inp) => {
      inp.oninput = () => {
        const idx = Number(inp.dataset.idx);
        const val = Math.max(0, GN.model.safeInt(inp.value, 0) || 0);
        state.clubBag.clubs[idx].carry = val;
        const name = state.clubBag.clubs[idx].name;
        if (state.clubBag.wedges[name]) state.clubBag.wedges[name].full10_2 = val;
        GN.clubs.saveClubBag(state.clubBag);
      };
    });
    $all('.inp-club-note').forEach((inp) => {
      inp.oninput = () => {
        state.clubBag.clubs[Number(inp.dataset.idx)].note = inp.value;
        GN.clubs.saveClubBag(state.clubBag);
      };
    });
  }

  function openBagCheatsheetModal() {
    const bag = GN.clubs.normalizeClubBag(state.clubBag);
    const activeClubs = bag.clubs.filter((c) => c.active && c.carry > 0);
    openModal('📏 マイ飛距離カンペ', `
      <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:8px;">転がりを含まない「空中キャリー」の目安です</div>
      <div class="grid-3" style="margin-bottom:12px;">
        ${activeClubs.map((c) => `
          <div class="detail-box" style="text-align:center;">
            <div style="font-weight:900;font-size:15px;">${esc(c.name)}</div>
            <div style="font-weight:800;color:var(--round-main);">${c.carry} yd</div>
          </div>`).join('')}
      </div>
      <div style="font-weight:800;font-size:13px;margin-bottom:6px;">⏱ 100yd以内 ウェッジ時計振り幅</div>
      <table class="club-table">
        <thead><tr><th>番手</th><th>8時-4時</th><th>9時-3時</th><th>フル</th></tr></thead>
        <tbody>
          ${['PW', 'AW', 'SW'].map((w) => `<tr><td><strong>${w}</strong></td><td>${bag.wedges[w].small8_4}yd</td><td>${bag.wedges[w].half9_3}yd</td><td>${bag.wedges[w].full10_2}yd</td></tr>`).join('')}
        </tbody>
      </table>
    `);
  }

  // ====== 4. 上達分析 ======
  function renderStats() {
    const years = GN.stats.getAvailableYears(state.entries);
    const stats = GN.stats.computeSummaryStats(state.entries, state.statsYear, state.stageMode);
    const diag = GN.insights.analyzeWeaknesses(state.entries, state.stageMode);
    const stage = diag.stage;
    const rounds = state.entries.filter((e) => !state.statsYear || state.statsYear === 'all' || e.date.startsWith(state.statsYear));

    const container = $('#stats-container');
    container.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">
        <select id="sel-stats-year" style="width:auto;min-width:130px;font-weight:800;">
          <option value="all" ${state.statsYear === 'all' ? 'selected' : ''}>全期間</option>
          ${years.map((y) => `<option value="${esc(y)}" ${state.statsYear === y ? 'selected' : ''}>${esc(y)}年</option>`).join('')}
        </select>
        <div style="display:flex;gap:6px;">
          <button id="btn-share-summary" class="btn btn-gold btn-sm" type="button">📤 まとめ画像</button>
          <button id="btn-export-xlsx" class="btn btn-primary btn-sm" type="button">📊 Excel</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">ベストスコア (18H)</div>
          <div class="kpi-val">${stats.bestScore18 !== null ? stats.bestScore18 : '--'}</div>
          <div class="kpi-sub">100切:${stats.sub100Count} / 90切:${stats.sub90Count} / 80切:${stats.sub80Count}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">平均スコア / パット</div>
          <div class="kpi-val">${stats.avgScore18 !== null ? stats.avgScore18 : '--'}</div>
          <div class="kpi-sub">平均パット ${stats.avgPutts18 ?? '--'} (目安 ${stage.targets.puttsAvgMax}以下)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${esc(stage.shortLabel)}までの距離</div>
          <div class="kpi-val">${stats.gapToTarget !== null ? (stats.gapToTarget === 0 ? '達成圏!' : `あと${stats.gapToTarget}`) : '--'}</div>
          <div class="kpi-sub">目標ライン ${stage.scoreMax}打以下</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">総練習回数・球数</div>
          <div class="kpi-val">${stats.practiceCount}<span style="font-size:13px;font-weight:700;">回</span></div>
          <div class="kpi-sub">累計 ${stats.totalBalls.toLocaleString()}球</div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-title"><span>📈 スコア＆パット推移（${stage.scoreMax}以下が${esc(stage.shortLabel)}）</span></div>
        ${GN.chart.renderScoreTrendSvg(rounds, stage)}
      </div>

      <div class="panel">
        <div class="panel-title"><span>🩺 ${esc(stage.shortLabel)}弱点バランス診断（直近平均）</span></div>
        ${GN.chart.renderLeakBalanceSvg(diag)}
        <div style="margin-top:8px;font-size:12.5px;background:var(--gold-bg);color:var(--gold-text);padding:8px 10px;border-radius:10px;font-weight:700;">
          ▶ 最優先テーマ：${esc(diag.topLeak.title)}
        </div>
      </div>

      <div class="panel">
        <div class="panel-title"><span>★ ハマった意識・ドリル TOP5</span></div>
        ${stats.topCues.length || stats.topDrills.length ? `
          <div style="font-size:12px;font-weight:800;color:var(--text-muted);margin-bottom:4px;">意識ワード</div>
          ${stats.topCues.length ? stats.topCues.map((c, i) => `<div class="rank-row"><span>${i + 1}. ★${esc(c.name)}</span><strong>${c.stars}回</strong></div>`).join('') : '<div style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">まだ★がありません</div>'}
          <div style="font-size:12px;font-weight:800;color:var(--text-muted);margin:10px 0 4px;">練習ドリル</div>
          ${stats.topDrills.length ? stats.topDrills.map((d, i) => `<div class="rank-row"><span>${i + 1}. ★${esc(d.name)}</span><strong>${d.stars}回</strong></div>`).join('') : '<div style="font-size:12px;color:var(--text-muted);">まだ★がありません</div>'}
        ` : '<div class="chart-empty">練習記録で意識やドリルを2回タップして「★」を付けるとランキングになります。</div>'}
      </div>

      ${stats.courseStats.length ? `
        <div class="panel">
          <div class="panel-title"><span>⛳ コース別の成績</span></div>
          ${stats.courseStats.map((cs) => `
            <div class="rank-row">
              <span><strong>${esc(cs.place)}</strong> (${cs.count}回)</span>
              <span>平均 ${cs.avgScore} / ベスト <strong>${cs.bestScore}</strong></span>
            </div>`).join('')}
        </div>` : ''}
    `;

    $('#sel-stats-year').onchange = (ev) => {
      state.statsYear = ev.target.value;
      renderStats();
    };
    $('#btn-export-xlsx').onclick = () => {
      const file = GN.exporter.createExcelFile(state.entries, state.clubBag, state.statsYear, state.stageMode);
      triggerDownload(file.blob, file.filename);
      showToast('Excelファイルを書き出しました');
    };
    $('#btn-share-summary').onclick = () => openSummaryShareModal(stats, diag);
  }

  // ====== 5. 検索・設定 ======
  function renderMore() {
    const places = GN.search.extractPlaces(state.entries, state.favoritePlaces);
    const crit = state.searchCriteria || { kind: 'all', place: '', leakOrTheme: '', query: '', starOnly: false };
    const matched = GN.search.filterEntries(state.entries, crit);

    const container = $('#more-container');
    container.innerHTML = `
      <div class="panel">
        <div class="panel-title"><span>🔍 記録を検索してカードでめくる</span></div>
        <div class="grid-2 field-group">
          <div>
            <label class="field-label">種別</label>
            <select id="src-kind">
              <option value="all" ${crit.kind === 'all' ? 'selected' : ''}>すべて</option>
              <option value="round" ${crit.kind === 'round' ? 'selected' : ''}>⛳ ラウンド</option>
              <option value="practice" ${crit.kind === 'practice' ? 'selected' : ''}>🏌️ 練習</option>
            </select>
          </div>
          <div>
            <label class="field-label">ゴルフ場・練習場</label>
            <select id="src-place">
              <option value="">すべて</option>
              ${places.map((p) => `<option value="${esc(p)}" ${crit.place === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="field-group">
          <label class="field-label">キーワード（意識・ドリル・メモ・ひとこと）</label>
          <input id="src-query" type="text" placeholder="例：9時-3時 / 100切り / 5W" value="${esc(crit.query)}" />
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;margin-bottom:10px;">
          <input id="src-star" type="checkbox" ${crit.starOnly ? 'checked' : ''} style="width:20px;height:20px;" />
          ★（ハマった意識・ナイスショット）がある記録だけ
        </label>
        <div style="display:flex;gap:8px;">
          <button id="btn-apply-search" class="btn btn-primary" style="flex:1;" type="button">この ${matched.length} 件をカードで開く</button>
          <button id="btn-reset-search" class="btn btn-soft" type="button">リセット</button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-title"><span>🎯 ステップアップ目標ステージ</span></div>
        <div style="font-size:13px;font-weight:700;margin-bottom:8px;">
          現在：${esc(getCurrentStageInfo().activeStage.name)}（${getCurrentStageInfo().isManual ? '手動設定中' : '自動ステップアップ中'}）
        </div>
        <button id="btn-open-stage-from-settings" class="btn btn-gold btn-sm btn-block" type="button">🗺 ロードマップ確認・ステージ切替</button>
      </div>

      <div class="panel">
        <div class="panel-title"><span>⚙️ プロフィール・お気に入り場所</span></div>
        <div class="grid-2 field-group">
          <div>
            <label class="field-label">プレーヤー名（共有画像に表示）</label>
            <input id="set-player-name" type="text" placeholder="例：〇〇" value="${esc(state.playerName)}" />
          </div>
          <div>
            <label class="field-label">アプリ名</label>
            <input id="set-app-title" type="text" value="${esc(state.appTitle)}" />
          </div>
        </div>
        <div class="field-group">
          <label class="field-label">よく行く場所のお気に入り管理（タップで削除）</label>
          <div class="tap-chips" style="margin-bottom:6px;">
            ${state.favoritePlaces.length ? state.favoritePlaces.map((pl) => `<button type="button" class="tap-chip" data-rm-fav="${esc(pl)}">${esc(pl)} ✕</button>`).join('') : '<span style="font-size:12px;color:var(--text-muted);">記録を入力すると自動で追加されます</span>'}
          </div>
          <div class="inline-add">
            <input id="set-add-place" type="text" placeholder="練習場やゴルフ場を追加" />
            <button id="btn-add-fav-place" class="btn btn-soft btn-sm" type="button">追加</button>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-title"><span>💾 バックアップ・見本データ（iPhoneデータ保護）</span></div>
        <p style="font-size:12px;color:var(--text-muted);margin:0 0 10px;">
          記録はスマホの中に保存されます。大事な記録を守るため、ときどき「ファイル」アプリや iCloud にバックアップを保存するのがおすすめです。
        </p>
        <div class="grid-2" style="margin-bottom:8px;">
          <button id="btn-backup-export" class="btn btn-primary btn-sm" type="button">📤 バックアップ保存</button>
          <label class="btn btn-soft btn-sm" style="cursor:pointer;">
            📥 足して読み込む
            <input id="inp-backup-import" type="file" accept=".json,application/json" class="hidden" />
          </label>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="btn-reload-samples" class="btn btn-soft btn-sm" type="button">見本データを入れ直す</button>
          <button id="btn-clear-samples" class="btn btn-danger btn-sm" type="button">見本データを消す</button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-title"><span>🗑 記録の整理（1件ずつ削除）</span></div>
        ${state.entries.length ? state.entries.slice(0, 20).map((e) => `
          <div class="rank-row">
            <div style="min-width:0;padding-right:8px;">
              <div style="font-weight:800;font-size:12.5px;">${e.kind === 'round' ? '⛳' : '🏌️'} ${esc(e.date)} ${esc(e.place || '')}</div>
              <div style="font-size:11.5px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${e.kind === 'round' ? `スコア ${e.round.scoreTotal ?? '--'} / ${esc(e.title)}` : `${e.practice.balls ?? 0}球 / ${esc(e.title || e.practice.theme)}`}
              </div>
            </div>
            ${state.deleteConfirmId === e.id
              ? `<button type="button" class="btn btn-danger btn-sm" data-confirm-del="${esc(e.id)}">本当に消す</button>`
              : `<button type="button" class="btn btn-soft btn-sm" data-ask-del="${esc(e.id)}">消す…</button>`}
          </div>`).join('') : '<div style="font-size:12px;color:var(--text-muted);">記録はありません</div>'}
      </div>

      <div style="text-align:center;font-size:11.5px;color:var(--text-muted);padding:8px 0 16px;">
        ゴルフ日記 v1.1.0（完全ローカル保存 / 天気取得は Open-Meteo API）
      </div>
    `;

    const updateSearchPreview = () => {
      state.searchCriteria = {
        kind: $('#src-kind').value,
        place: $('#src-place').value,
        query: $('#src-query').value.trim(),
        starOnly: $('#src-star').checked
      };
      const count = GN.search.filterEntries(state.entries, state.searchCriteria).length;
      $('#btn-apply-search').textContent = `この ${count} 件をカードで開く`;
    };
    $('#src-kind').onchange = updateSearchPreview;
    $('#src-place').onchange = updateSearchPreview;
    $('#src-query').oninput = updateSearchPreview;
    $('#src-star').onchange = updateSearchPreview;

    $('#btn-apply-search').onclick = () => {
      updateSearchPreview();
      state.cardFilter = 'all';
      state.cardIndex = 0;
      switchTab('cards');
    };
    $('#btn-reset-search').onclick = () => {
      state.searchCriteria = null;
      renderMore();
    };

    $('#btn-open-stage-from-settings').onclick = openStageRoadmapModal;
    $('#set-player-name').oninput = (ev) => {
      state.playerName = ev.target.value;
      GN.db.setKv('playerName', state.playerName);
    };
    $('#set-app-title').oninput = (ev) => {
      state.appTitle = ev.target.value || 'ゴルフ日記';
      GN.db.setKv('appTitle', state.appTitle);
      updateHeader();
    };
    $('#btn-add-fav-place').onclick = async () => {
      const val = ($('#set-add-place').value || '').trim();
      if (!val) return;
      if (!state.favoritePlaces.includes(val)) {
        state.favoritePlaces.push(val);
        await GN.db.setKv('favoritePlaces', state.favoritePlaces);
      }
      renderMore();
    };
    $all('[data-rm-fav]').forEach((btn) => {
      btn.onclick = async () => {
        const target = btn.dataset.rmFav;
        state.favoritePlaces = state.favoritePlaces.filter((p) => p !== target);
        await GN.db.setKv('favoritePlaces', state.favoritePlaces);
        renderMore();
      };
    });

    $('#btn-backup-export').onclick = async () => {
      const obj = GN.backup.buildBackupObject(state);
      const jsonStr = JSON.stringify(obj, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const filename = `ゴルフ日記_バックアップ_${GN.model.todayStr(0)}.json`;
      const file = new File([blob], filename, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: filename });
          return;
        } catch (_) {}
      }
      triggerDownload(blob, filename);
      showToast('バックアップJSONを保存しました');
    };

    $('#inp-backup-import').onchange = async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const merged = GN.backup.mergeBackupData(state, parsed);
        state.entries = merged.entries;
        state.favoritePlaces = merged.favoritePlaces;
        state.customDrills = merged.customDrills;
        state.customCues = merged.customCues;
        state.clubBag = merged.clubBag;
        state.playerName = merged.playerName;
        state.stageMode = merged.stageMode || state.stageMode;
        await GN.db.saveManyEntries(state.entries);
        await GN.db.setKv('favoritePlaces', state.favoritePlaces);
        await GN.db.setKv('customDrills', state.customDrills);
        await GN.db.setKv('customCues', state.customCues);
        await GN.clubs.saveClubBag(state.clubBag);
        await GN.db.setKv('playerName', state.playerName);
        await GN.db.setKv('stageMode', state.stageMode);
        updateHeader();
        renderMore();
        showToast(`復元完了：新規 ${merged.added}件 / 更新 ${merged.updated}件を追加しました`);
      } catch (err) {
        showToast(err && err.message ? err.message : 'バックアップを読み込めませんでした');
      }
    };

    $('#btn-clear-samples').onclick = async () => {
      const removed = await GN.db.clearSampleEntries();
      state.entries = await GN.db.getAllEntries();
      updateHeader();
      renderMore();
      showToast(`見本データ ${removed}件を削除しました`);
    };

    $('#btn-reload-samples').onclick = async () => {
      const samples = GN.model.createSampleEntries();
      await GN.db.saveManyEntries(samples);
      state.entries = await GN.db.getAllEntries();
      updateHeader();
      renderMore();
      showToast('見本データ6件を入れ直しました');
    };

    $all('[data-ask-del]').forEach((btn) => {
      btn.onclick = () => {
        state.deleteConfirmId = btn.dataset.askDel;
        renderMore();
      };
    });
    $all('[data-confirm-del]').forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.dataset.confirmDel;
        const target = state.entries.find((e) => e.id === id);
        await GN.db.deleteEntry(id);
        state.entries = state.entries.filter((e) => e.id !== id);
        state.deleteConfirmId = null;
        state.lastDeleted = target;
        renderMore();
        updateHeader();
        if (target) {
          showToast('記録を1件削除しました', '元に戻す', async () => {
            await GN.db.saveEntry(target);
            state.entries = await GN.db.getAllEntries();
            renderMore();
            updateHeader();
          });
        }
      };
    });
  }

  // ====== 共有モーダル・ガイド ======
  async function openShareCanvasModal(title, canvas, filename) {
    const blob = await GN.share.canvasToPngBlob(canvas);
    const url = URL.createObjectURL(blob);
    state.preparedShareUrl = url;
    state.preparedShareFile = new File([blob], filename, { type: 'image/png' });

    const canNativeShare = Boolean(navigator.canShare && navigator.canShare({ files: [state.preparedShareFile] }));

    openModal(title, `
      <img src="${url}" class="share-preview-img" alt="共有カード画像プレビュー" />
      <div style="display:flex;flex-direction:column;gap:8px;">
        <button id="btn-share-native" class="btn btn-primary btn-block" type="button">
          ${canNativeShare ? '📱 LINEなどで送る（iPhone共有）' : '💾 カード画像を保存する'}
        </button>
        ${canNativeShare ? `<button id="btn-share-download" class="btn btn-soft btn-block" type="button">💾 写真/ファイルに保存</button>` : ''}
      </div>
    `, () => {
      $('#btn-share-native').onclick = () => {
        if (canNativeShare && state.preparedShareFile) {
          navigator.share({ files: [state.preparedShareFile], title }).catch(() => {});
        } else {
          triggerDownload(blob, filename);
        }
      };
      const dlBtn = $('#btn-share-download');
      if (dlBtn) dlBtn.onclick = () => triggerDownload(blob, filename);
    });
  }

  function openCardShareModal(entry) {
    const canvas = GN.share.renderCardCanvas(entry, state.entries, state.playerName, state.stageMode);
    const filename = `ゴルフ日記_${entry.date}_${entry.kind}.png`;
    openShareCanvasModal('📤 カードをLINEなどで送る', canvas, filename);
  }

  function openSummaryShareModal(stats, diag) {
    const canvas = GN.share.renderSummaryCanvas(stats, diag, state.playerName, state.statsYear);
    const filename = `ゴルフ日記_まとめ_${GN.model.todayStr(0)}.png`;
    openShareCanvasModal('📤 上達まとめレポートを送る', canvas, filename);
  }

  function openStageRoadmapModal() {
    const info = getCurrentStageInfo();
    const cardsHtml = info.progress.map((p) => {
      const st = GN.model.getStageById(p.id);
      const t = st.targets;
      const badge = p.isCurrent
        ? '🔥 現在挑戦中'
        : p.graduated
          ? '✅ 卒業クリア'
          : '🔒 次のステップ';
      const obTxt = t.obAvgMax === 0 ? 'OB 0回' : `OB ${t.obAvgMax}回以下`;
      return `
        <div class="stage-step-card ${p.isCurrent ? 'is-active' : ''} ${p.graduated ? 'is-cleared' : ''}">
          <div class="stage-step-top">
            <span class="stage-step-name">${esc(st.name)}（${st.scoreMax}打以下）</span>
            <span class="stage-status-pill">${badge}</span>
          </div>
          <div style="font-size:12.5px;font-weight:700;margin-bottom:4px;">${esc(st.tagline)}</div>
          <div class="stage-step-meta">
            達成状況：${p.clearCount} / ${p.neededCount}回クリア ｜ 目安：${obTxt}・パット${t.puttsAvgMax}以下・パーオン${t.girAvgMin}回
          </div>
          ${p.isCurrent
            ? `<div style="font-size:11.5px;font-weight:800;color:var(--gold-text);">現在この基準で作戦ボードとグラフを表示中</div>`
            : `<button type="button" class="btn btn-soft btn-sm" data-set-stage="${esc(st.id)}">このステージに切り替える</button>`}
        </div>`;
    }).join('');

    openModal('🗺 ステップアップ・ロードマップ', `
      <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:10px;">
        18Hラウンドで<strong>2回達成</strong>（または直近3回平均クリア）すると自動で次のステージに昇格します。いつでも手動で先のステージを試すこともできます。
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">
        <span style="font-size:12.5px;font-weight:800;">判定：${info.isManual ? '手動選択中' : '🔄 自動ステップアップ'}</span>
        ${info.isManual ? `<button id="btn-stage-auto" class="btn btn-primary btn-sm" type="button">🔄 自動判定に戻す</button>` : ''}
      </div>
      <div class="stage-roadmap-list">${cardsHtml}</div>
    `, (body) => {
      const applyStageMode = async (newMode, toastText) => {
        state.stageMode = newMode;
        await GN.db.setKv('stageMode', state.stageMode);
        updateHeader();
        closeModal();
        switchTab(state.activeTab);
        showToast(toastText);
      };
      const autoBtn = body.querySelector('#btn-stage-auto');
      if (autoBtn) {
        autoBtn.onclick = () => {
          const autoName = GN.insights.evaluateStageProgress(state.entries, 'auto').autoStage.name;
          applyStageMode('auto', `自動判定に戻しました（現在：${autoName}）`);
        };
      }
      body.querySelectorAll('[data-set-stage]').forEach((btn) => {
        btn.onclick = () => {
          const st = GN.model.getStageById(btn.dataset.setStage);
          applyStageMode(st.id, `目標ステージを「${st.name}」に切り替えました`);
        };
      });
    });
  }

  function openIosGuideModal() {
    openModal('📱 iPhoneでアプリのように使う方法', `
      <ol style="padding-left:20px;line-height:1.7;margin-top:0;">
        <li>このページを iPhone の <strong>Safari</strong> で開きます。（LINEの中で開いた場合は、右下のコンパス等のボタンから Safari で開き直してください）</li>
        <li>画面下の共有ボタン <strong>「□↑」</strong> をタップします。</li>
        <li>少し下にスクロールして <strong>「ホーム画面に追加」</strong> を選びます。</li>
        <li>ホーム画面に ⛳ アイコンが追加され、電波の弱いゴルフ場でもそのまま開けます！</li>
      </ol>
      <div style="background:var(--gold-bg);color:var(--gold-text);padding:10px;border-radius:12px;font-size:12.5px;">
        <strong>💡 データ保護のお願い：</strong><br/>
        iPhone は数週間以上開かないと一時データを整理することがあります。月に1回や100切り達成時に「検索・設定 → バックアップ保存」から iCloud/ファイル に保存しておくと安心です。
      </div>
    `);
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function setupEvents() {
    $all('.nav-tab').forEach((btn) => {
      btn.onclick = () => switchTab(btn.dataset.tab);
    });

    $all('.filter-pill').forEach((btn) => {
      btn.onclick = () => {
        state.cardFilter = btn.dataset.filter;
        state.cardIndex = 0;
        renderCards();
      };
    });

    $('#btn-prev-card').onclick = () => {
      if (state.cardIndex > 0) { state.cardIndex--; renderCards(); }
    };
    $('#btn-next-card').onclick = () => {
      const list = getFilteredCardEntries();
      if (state.cardIndex < list.length - 1) { state.cardIndex++; renderCards(); }
    };

    $('#btn-clear-search-filter').onclick = () => {
      state.searchCriteria = null;
      state.cardIndex = 0;
      renderCards();
    };

    $('#btn-theme-toggle').onclick = () => {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
      GN.db.setKv('theme', state.theme);
    };
    $('#btn-stage-pill').onclick = openStageRoadmapModal;
    $('#btn-ios-guide').onclick = openIosGuideModal;
    $('#btn-modal-close').onclick = closeModal;
    $('#app-modal').onclick = (ev) => {
      if (ev.target.id === 'app-modal') closeModal();
    };

    $('#btn-clear-sample-top').onclick = async () => {
      const removed = await GN.db.clearSampleEntries();
      state.entries = await GN.db.getAllEntries();
      state.cardIndex = 0;
      renderCards();
      showToast(`見本データ ${removed}件を消しました`);
    };

    // 横スワイプ（カードめくり）
    const stage = $('#card-stage');
    let touchStartX = null;
    let touchStartY = null;
    stage.addEventListener('touchstart', (ev) => {
      if (ev.touches.length !== 1) return;
      touchStartX = ev.touches[0].clientX;
      touchStartY = ev.touches[0].clientY;
    }, { passive: true });
    stage.addEventListener('touchend', (ev) => {
      if (touchStartX === null || ev.changedTouches.length !== 1) return;
      const dx = ev.changedTouches[0].clientX - touchStartX;
      const dy = ev.changedTouches[0].clientY - touchStartY;
      touchStartX = null;
      touchStartY = null;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        const list = getFilteredCardEntries();
        if (dx < 0 && state.cardIndex < list.length - 1) {
          state.cardIndex++;
          renderCards();
        } else if (dx > 0 && state.cardIndex > 0) {
          state.cardIndex--;
          renderCards();
        }
      }
    }, { passive: true });

    document.addEventListener('keydown', (ev) => {
      if (state.activeTab !== 'cards' || !$('#app-modal').classList.contains('hidden')) return;
      const list = getFilteredCardEntries();
      if (ev.key === 'ArrowRight' && state.cardIndex < list.length - 1) {
        state.cardIndex++;
        renderCards();
      } else if (ev.key === 'ArrowLeft' && state.cardIndex > 0) {
        state.cardIndex--;
        renderCards();
      }
    });
  }

  async function init() {
    if (global.location && global.location.protocol && global.location.protocol.startsWith('http') && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
    GN.db.requestPersistence();

    applyTheme(await GN.db.getKv('theme', 'light'));
    state.playerName = await GN.db.getKv('playerName', '');
    state.appTitle = await GN.db.getKv('appTitle', 'ゴルフ日記');
    state.stageMode = await GN.db.getKv('stageMode', 'auto');
    state.favoritePlaces = await GN.db.getKv('favoritePlaces', []);
    state.customDrills = await GN.db.getKv('customDrills', []);
    state.customCues = await GN.db.getKv('customCues', []);
    state.clubBag = await GN.clubs.loadClubBag();

    let entries = await GN.db.getAllEntries();
    const seededOnce = await GN.db.getKv('seededSampleOnce', false);
    if (!entries.length && !seededOnce) {
      entries = GN.model.createSampleEntries();
      await GN.db.saveManyEntries(entries);
      await GN.db.setKv('seededSampleOnce', true);
    }
    state.entries = entries;

    setupEvents();
    renderCards();
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
