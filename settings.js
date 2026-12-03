const api = window.api;
let S = null;
const FX = [
  { id: 'snow', e: '❄️', n: 'Снег', c: [['range', 'amount', 'Сколько', 5, 100], ['range', 'speed', 'Скорость', 10, 100], ['range', 'size', 'Размер', 20, 100], ['range', 'wind', 'Ветер', -30, 30], ['check', 'pile', 'Копится на иконках']] },
  { id: 'rain', e: '🌧️', n: 'Дождь', c: [['range', 'amount', 'Сильнее', 5, 100], ['range', 'wind', 'Ветер', -20, 20], ['range', 'gloom', 'Пасмурность', 0, 40]] },
  { id: 'leaves', e: '🍂', n: 'Листопад', c: [['range', 'amount', 'Сколько', 5, 100], ['range', 'size', 'Размер', 30, 100], ['check', 'gusts', 'Порывы ветра']] },
  { id: 'fireflies', e: '✨', n: 'Светлячки и звёзды', c: [['check', 'fireflies', 'Светлячки'], ['check', 'stars', 'Звёзды и метеориты'], ['range', 'amount', 'Сколько', 5, 100]] },
  { id: 'confetti', e: '🎉', n: 'Конфетти', c: [['range', 'amount', 'Сколько', 5, 100], ['check', 'bursts', 'Хлопушки (залпами)']] },
  { id: 'neon', e: '💡', n: 'Неон', c: [['select', 'color', 'Цвет', [['rainbow', 'Радуга'], ['cyan', 'Голубой'], ['purple', 'Фиолетовый'], ['pink', 'Розовый'], ['green', 'Зелёный'], ['orange', 'Оранжевый'], ['blue', 'Синий']]], ['range', 'speed', 'Скорость радуги', 10, 100], ['range', 'glow', 'Свечение', 0, 100]] }
];
const $ = (s) => document.querySelector(s);
const el = (h) => { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; };
const sw = (id, on) => `<label class="sw"><input type="checkbox" data-k="${id}" ${on ? 'checked' : ''}><i></i></label>`;
let tmr = null, pending = {};
function patch(p) {
  pending = UKR.merge(pending, p);
  clearTimeout(tmr); tmr = setTimeout(() => { const x = pending; pending = {}; api.setSettings(x); }, 60);
}
function build() {
  $('#pause').textContent = S.paused ? '▶ Включить' : '⏸ Пауза';
  $('#pause').classList.toggle('paused', S.paused);
  const pr = $('#presets'); pr.innerHTML = '';
  for (const [id, p] of Object.entries(UKR.PRESETS)) {
    const b = el(`<button class="preset"><span>${p.emoji}</span>${p.name}</button>`); b.onclick = () => api.applyPreset(id); pr.appendChild(b);
  }
  const fx = $('#fx'); fx.innerHTML = '';
  for (const f of FX) {
    const cfg = S.fx[f.id];
    const card = el(`<div class="card ${cfg.on ? 'on' : ''}"><div class="head"><span class="e">${f.e}</span>${f.n}${sw('on', cfg.on)}</div><div class="body"></div></div>`);
    card.querySelector('input[data-k=on]').onchange = (ev) => patch({ fx: { [f.id]: { on: ev.target.checked } } });
    const body = card.querySelector('.body');
    for (const c of f.c) {
      const [type, key, label] = c;
      if (type === 'range') {
        const row = el(`<div class="row"><span>${label}</span><input type="range" min="${c[3]}" max="${c[4]}" value="${cfg[key]}"><output>${cfg[key]}</output></div>`);
        const inp = row.querySelector('input'), out = row.querySelector('output');
        inp.oninput = () => { out.textContent = inp.value; patch({ fx: { [f.id]: { [key]: +inp.value } } }); };
        body.appendChild(row);
      } else if (type === 'check') {
        const row = el(`<div class="row"><span style="width:auto;flex:1">${label}</span>${sw(key, cfg[key])}</div>`);
        row.querySelector('input').onchange = (ev) => patch({ fx: { [f.id]: { [key]: ev.target.checked } } });
        body.appendChild(row);
      } else {
        const row = el(`<div class="row"><span>${label}</span><select>${c[3].map(([v, t]) => `<option value="${v}" ${cfg[key] === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`);
        row.querySelector('select').onchange = (ev) => patch({ fx: { [f.id]: { [key]: ev.target.value } } });
        body.appendChild(row);
      }
    }
    fx.appendChild(card);
  }
  const g = $('#general'); g.innerHTML = '';
  const rowC = (label, key, on) => { const r = el(`<div class="row"><span style="width:auto;flex:1">${label}</span>${sw(key, on)}</div>`); r.querySelector('input').onchange = (e) => patch({ [key]: e.target.checked }); g.appendChild(r); };
  const m = el(`<div class="row"><span>Где рисовать</span><select><option value="desktop" ${S.mode === 'desktop' ? 'selected' : ''}>На рабочем столе (под окнами)</option><option value="top" ${S.mode === 'top' ? 'selected' : ''}>Поверх всех окон</option></select></div>`);
  m.querySelector('select').onchange = (e) => patch({ mode: e.target.value }); g.appendChild(m);
  const fp = el(`<div class="row"><span>Частота кадров</span><select>${[30, 60, 90, 120].map((v) => `<option value="${v}" ${S.fps === v ? 'selected' : ''}>${v} FPS${v === 30 ? ' (экономно)' : ''}</option>`).join('')}</select></div>`);
  fp.querySelector('select').onchange = (e) => patch({ fps: +e.target.value }); g.appendChild(fp);
  const gl = el(`<div class="row"><span>Затемнение</span><input type="range" min="0" max="40" value="${S.gloom}"><output>${S.gloom}</output></div>`);
  gl.querySelector('input').oninput = (e) => { gl.querySelector('output').textContent = e.target.value; patch({ gloom: +e.target.value }); }; g.appendChild(gl);
  rowC('Не мешать играм и видео на весь экран', 'pauseFullscreen', S.pauseFullscreen);
  rowC('Запускать вместе с Windows', 'autostart', S.autostart);
}
$('#pause').onclick = () => api.setSettings({ paused: !S.paused });
$('#quit').onclick = () => api.quit();
api.onChanged((s) => { S = s; const active = document.activeElement; if (active && active.type === 'range') { $('#pause').textContent = S.paused ? '▶ Включить' : '⏸ Пауза'; return; } build(); });
api.getSettings().then((s) => { S = s; build(); });
api.info().then((i) => { $('#ver').textContent = 'Украшалка v' + i.version; });
