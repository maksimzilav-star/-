// Общие настройки по умолчанию + слияние. Работает и в Node (main), и в браузере (overlay/settings).
(function (g) {
  const DEFAULTS = {
    paused: false,
    mode: 'desktop',        // 'desktop' — поверх обоев и иконок, под окнами; 'top' — поверх всех окон
    fps: 60,
    pauseFullscreen: true,  // не мешать играм и видео на весь экран
    autostart: false,
    gloom: 0,               // затемнение экрана 0..40 (%)
    fx: {
      snow:      { on: true,  amount: 50, speed: 50, size: 50, wind: 0, pile: true },
      rain:      { on: false, amount: 50, wind: 10, gloom: 10 },
      leaves:    { on: false, amount: 40, size: 50, gusts: true },
      fireflies: { on: false, fireflies: true, stars: true, amount: 50 },
      confetti:  { on: false, amount: 40, bursts: true },
      neon:      { on: false, color: 'rainbow', speed: 50, glow: 60 }
    }
  };
  const PRESETS = {
    winter:  { name: 'Зима',            emoji: '❄️', fx: { snow: { on: true }, rain: { on: false }, leaves: { on: false }, fireflies: { on: true, fireflies: false, stars: true, amount: 30 }, confetti: { on: false }, neon: { on: false } } },
    rain:    { name: 'Дождливый вечер', emoji: '🌧️', fx: { snow: { on: false }, rain: { on: true }, leaves: { on: false }, fireflies: { on: false }, confetti: { on: false }, neon: { on: true, color: 'cyan', glow: 40 } } },
    autumn:  { name: 'Осень',           emoji: '🍂', fx: { snow: { on: false }, rain: { on: false }, leaves: { on: true }, fireflies: { on: true, fireflies: true, stars: false, amount: 25 }, confetti: { on: false }, neon: { on: false } } },
    magic:   { name: 'Волшебная ночь',  emoji: '✨', fx: { snow: { on: false }, rain: { on: false }, leaves: { on: false }, fireflies: { on: true, fireflies: true, stars: true, amount: 60 }, confetti: { on: false }, neon: { on: true, color: 'purple', glow: 60 } } },
    party:   { name: 'Вечеринка',       emoji: '🎉', fx: { snow: { on: false }, rain: { on: false }, leaves: { on: false }, fireflies: { on: false }, confetti: { on: true }, neon: { on: true, color: 'rainbow', glow: 80 } } },
    off:     { name: 'Выключить всё',   emoji: '🚫', fx: { snow: { on: false }, rain: { on: false }, leaves: { on: false }, fireflies: { on: false }, confetti: { on: false }, neon: { on: false } } }
  };
  function isObj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
  function merge(base, patch) {
    const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
    if (!isObj(patch)) return out;
    for (const k of Object.keys(patch)) {
      if (isObj(base[k]) && isObj(patch[k])) out[k] = merge(base[k], patch[k]);
      else if (k in base || !isObj(base)) out[k] = patch[k];
    }
    return out;
  }
  const api = { DEFAULTS, PRESETS, merge };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else g.UKR = api;
})(typeof window !== 'undefined' ? window : globalThis);
