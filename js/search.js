(function (global) {
  'use strict';
  const GN = (global.GolfNikki = global.GolfNikki || {});

  function filterEntries(entries, criteria) {
    const c = criteria || {};
    const kind = c.kind || 'all';
    const place = GN.model.safeStr(c.place);
    const leakOrTheme = GN.model.safeStr(c.leakOrTheme);
    const query = GN.model.safeStr(c.query).toLowerCase();
    const starOnly = Boolean(c.starOnly);
    const year = GN.model.safeStr(c.year);

    return GN.model.sortEntriesDesc(entries).filter((e) => {
      if (kind !== 'all' && e.kind !== kind) return false;
      if (year && !e.date.startsWith(year)) return false;
      if (place && e.place !== place) return false;

      if (leakOrTheme) {
        if (e.kind === 'practice' && e.practice.theme !== leakOrTheme) return false;
        if (e.kind === 'round' && !(e.round.leaks || []).includes(leakOrTheme)) return false;
      }

      if (starOnly) {
        const hasStar = e.kind === 'practice'
          ? (e.practice.drills.some((d) => d.star) || e.practice.cues.some((q) => q.star) || e.practice.clubs.some((cl) => cl.star))
          : Boolean(e.round.bestShot);
        if (!hasStar) return false;
      }

      if (query) {
        const haystack = [
          e.date,
          e.place,
          e.title,
          e.memo,
          e.practice.theme,
          e.practice.type,
          e.round.bestShot,
          ...(e.practice.drills || []).map((x) => x.name),
          ...(e.practice.cues || []).map((x) => x.name),
          ...(e.practice.clubs || []).map((x) => x.name),
          ...(e.round.leaks || [])
        ].join(' ').toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });
  }

  function extractPlaces(entries, favoritePlaces) {
    const counts = new Map();
    for (const f of (Array.isArray(favoritePlaces) ? favoritePlaces : [])) {
      const name = typeof f === 'string' ? f : (f && f.name);
      if (name) counts.set(name, counts.get(name) || 1);
    }
    for (const e of (Array.isArray(entries) ? entries : [])) {
      if (e.place) counts.set(e.place, (counts.get(e.place) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name);
  }

  GN.search = {
    filterEntries,
    extractPlaces
  };
})(window);
