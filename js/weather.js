(function (global) {
  'use strict';
  const GN = (global.GolfNikki = global.GolfNikki || {});

  function mapWeatherCode(code) {
    const c = Number(code);
    if (c === 0) return '晴れ';
    if (c === 1 || c === 2) return '薄曇り';
    if (c === 3 || c === 45 || c === 48) return '曇り';
    if ((c >= 51 && c <= 63) || c === 80) return '小雨';
    return '雨';
  }

  function mapWindDir(deg) {
    if (deg === null || deg === undefined || !Number.isFinite(Number(deg))) return '';
    const dirs = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
    const idx = Math.round(((Number(deg) % 360) / 45)) % 8;
    return dirs[idx];
  }

  function getCurrentPosition() {
    return new Promise((resolve, reject) => {
      if (!global.navigator || !global.navigator.geolocation) {
        reject(new Error('位置情報が使えないブラウザです'));
        return;
      }
      global.navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
        (err) => reject(err || new Error('位置情報の取得が許可されませんでした')),
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 }
      );
    });
  }

  async function fetchWeather(lat, lon, dateStr, startTime) {
    if (global.navigator && global.navigator.onLine === false) {
      throw new Error('オフラインのため天気を取得できません（手入力できます）');
    }
    const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(dateStr || '') ? dateStr : GN.model.todayStr(0);
    const hourNum = startTime && /^\d{2}:\d{2}$/.test(startTime) ? Number(startTime.slice(0, 2)) : 9;

    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&hourly=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&timezone=Asia%2FTokyo&start_date=${targetDate}&end_date=${targetDate}`;

    const ctrl = global.AbortController ? new global.AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 7000) : null;

    try {
      const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
      if (res.status === 429) {
        throw new Error('予報サーバーが混み合っています（少し待つか手入力してください）');
      }
      if (!res.ok) {
        throw new Error(`天気取得エラー (${res.status})。過去すぎる日付は手入力できます`);
      }
      const data = await res.json();
      const hourly = data && data.hourly;
      if (!hourly || !Array.isArray(hourly.time) || !hourly.time.length) {
        throw new Error('該当日の予報データがありません');
      }

      const targetPrefix = `${targetDate}T${String(Math.min(23, Math.max(0, hourNum))).padStart(2, '0')}`;
      let idx = hourly.time.findIndex((t) => t.startsWith(targetPrefix));
      if (idx === -1) idx = Math.min(9, hourly.time.length - 1);

      const code = hourly.weather_code ? hourly.weather_code[idx] : 0;
      const tempVal = hourly.temperature_2m ? hourly.temperature_2m[idx] : null;
      const windSpd = hourly.wind_speed_10m ? hourly.wind_speed_10m[idx] : null;
      const windDeg = hourly.wind_direction_10m ? hourly.wind_direction_10m[idx] : null;

      return {
        weather: mapWeatherCode(code),
        temp: tempVal !== null ? Math.round(tempVal) : null,
        windSpeed: windSpd !== null ? +Number(windSpd).toFixed(1) : null,
        windDir: windSpd !== null && Number(windSpd) < 0.8 ? '無風' : mapWindDir(windDeg)
      };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('通信がタイムアウトしました（手入力できます）');
      }
      if (err && err.name === 'TypeError') {
        // fetch 自体の失敗（電波なし・つながらない）。ブラウザの英語のメッセージは見せない
        throw new Error('天気を取得できませんでした（電波を確かめるか、手入力してください）');
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  GN.weather = {
    mapWeatherCode,
    mapWindDir,
    getCurrentPosition,
    fetchWeather
  };
})(window);
