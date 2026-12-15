(function (global) {
  'use strict';
  const GN = (global.GolfNikki = global.GolfNikki || {});

  const APP_ID = 'golf-nikki';

  function normalizeSwingSafe(s) {
    return (GN.swing && GN.swing.normalizeSwing) ? GN.swing.normalizeSwing(s) : s;
  }

  function sortSwingsSafe(list) {
    return (GN.swing && GN.swing.sortSwingsDesc) ? GN.swing.sortSwingsDesc(list) : list;
  }

  function buildBackupObject(state) {
    return {
      app: APP_ID,
      version: 2,
      exportedAt: new Date().toISOString(),
      profile: {
        playerName: GN.model.safeStr(state.playerName, ''),
        appTitle: GN.model.safeStr(state.appTitle, 'ゴルフ日記'),
        stageMode: GN.model.safeStr(state.stageMode, 'auto')
      },
      clubBag: GN.clubs.normalizeClubBag(state.clubBag),
      favoritePlaces: Array.isArray(state.favoritePlaces) ? state.favoritePlaces : [],
      placeSpots: GN.places ? GN.places.normalizeSpots(state.placeSpots) : [],
      customDrills: Array.isArray(state.customDrills) ? state.customDrills : [],
      customCues: Array.isArray(state.customCues) ? state.customCues : [],
      entries: (Array.isArray(state.entries) ? state.entries : []).map(GN.model.normalizeEntry),
      swings: (Array.isArray(state.swings) ? state.swings : []).map(normalizeSwingSafe)
    };
  }

  function mergeBackupData(currentState, rawJson) {
    if (!rawJson || typeof rawJson !== 'object') {
      throw new Error('バックアップファイルの中身を読み取れませんでした。');
    }
    if (rawJson.app !== APP_ID) {
      const other = rawJson.app ? `（別のアプリ「${rawJson.app}」のデータです）` : '';
      throw new Error(`ゴルフ日記のバックアップではないため読み込めません${other}`);
    }

    const currentMap = new Map(
      (Array.isArray(currentState.entries) ? currentState.entries : []).map((e) => [e.id, GN.model.normalizeEntry(e)])
    );

    const incoming = Array.isArray(rawJson.entries) ? rawJson.entries : [];
    let added = 0;
    let updated = 0;

    for (const rawItem of incoming) {
      const item = GN.model.normalizeEntry(rawItem);
      const prev = currentMap.get(item.id);
      if (!prev) {
        currentMap.set(item.id, item);
        added++;
      } else if ((item.updatedAt || '') > (prev.updatedAt || '')) {
        currentMap.set(item.id, item);
        updated++;
      }
    }

    const swingMap = new Map(
      (Array.isArray(currentState.swings) ? currentState.swings : []).map((s) => {
        const ns = normalizeSwingSafe(s);
        return [ns.id, ns];
      })
    );
    const incomingSwings = Array.isArray(rawJson.swings) ? rawJson.swings : [];
    let swingsAdded = 0;
    let swingsUpdated = 0;
    for (const rawSw of incomingSwings) {
      const sw = normalizeSwingSafe(rawSw);
      const prev = swingMap.get(sw.id);
      if (!prev) {
        swingMap.set(sw.id, sw);
        swingsAdded++;
      } else if ((sw.updatedAt || '') > (prev.updatedAt || '')) {
        swingMap.set(sw.id, sw);
        swingsUpdated++;
      }
    }

    const mergedPlaces = Array.from(new Set([
      ...(Array.isArray(currentState.favoritePlaces) ? currentState.favoritePlaces : []),
      ...(Array.isArray(rawJson.favoritePlaces) ? rawJson.favoritePlaces : [])
    ].filter(Boolean)));

    const mergedDrills = Array.from(new Set([
      ...(Array.isArray(currentState.customDrills) ? currentState.customDrills : []),
      ...(Array.isArray(rawJson.customDrills) ? rawJson.customDrills : [])
    ].filter(Boolean)));

    const mergedCues = Array.from(new Set([
      ...(Array.isArray(currentState.customCues) ? currentState.customCues : []),
      ...(Array.isArray(rawJson.customCues) ? rawJson.customCues : [])
    ].filter(Boolean)));

    return {
      added,
      updated,
      swingsAdded,
      swingsUpdated,
      entries: GN.model.sortEntriesDesc(Array.from(currentMap.values())),
      swings: sortSwingsSafe(Array.from(swingMap.values())),
      favoritePlaces: mergedPlaces,
      placeSpots: GN.places ? GN.places.mergeSpots(currentState.placeSpots, rawJson.placeSpots) : [],
      customDrills: mergedDrills,
      customCues: mergedCues,
      clubBag: rawJson.clubBag && !(currentState.entries && currentState.entries.length)
        ? GN.clubs.normalizeClubBag(rawJson.clubBag)
        : GN.clubs.normalizeClubBag(currentState.clubBag),
      playerName: GN.model.safeStr(currentState.playerName) || GN.model.safeStr(rawJson.profile && rawJson.profile.playerName, ''),
      appTitle: GN.model.safeStr(currentState.appTitle, 'ゴルフ日記'),
      stageMode: (currentState.stageMode && currentState.stageMode !== 'auto')
        ? currentState.stageMode
        : GN.model.safeStr(rawJson.profile && rawJson.profile.stageMode, 'auto')
    };
  }

  GN.backup = {
    APP_ID,
    buildBackupObject,
    mergeBackupData
  };
})(window);
