// Calendar, seasons and weather (data-driven). The Environment owns the in-game date, picks the season from
// it (or a pause-menu override), runs season-weighted weather transitions and blends one set of parameters
// that the look (sky, fog, rain/snow, wet streets, snow cover, foliage), vehicles (grip) and the crowd
// (density, clothes, umbrellas) read. Add a season or weather state by adding a row below.
import * as THREE from 'three';
import { clamp, rand } from '../core/util.js';

export const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
// story calendar: the date each era opens on (1975 = the long hot summer before the '77 blackout)
export const ERA_DATES = { 1975: { month: 7, day: 12 }, 1985: { month: 10, day: 24 }, 1995: { month: 1, day: 18 } };

export const SEASONS = {
  winter: { months: [12, 1, 2], tempC: -1, leaf: [0.36, 0.3, 0.26], leafAmt: 0.92, grass: [0.55, 0.52, 0.42], grassAmt: 0.75, sun: 0.75, haze: 0, ped: 0.75, clothes: 'coat', fogAdd: 0.0004,
    weather: { clear: 3, overcast: 4, snow: 3.5, fog: 1, rain: 0.7 } },
  spring: { months: [3, 4, 5], tempC: 14, leaf: [0.4, 0.68, 0.24], leafAmt: 0.35, grass: [0.42, 0.7, 0.3], grassAmt: 0.3, sun: 0.95, haze: 0, ped: 1, clothes: 'jacket', fogAdd: 0,
    weather: { clear: 4, overcast: 2, rain: 3, storm: 0.6, fog: 1 } },
  summer: { months: [6, 7, 8], tempC: 31, leaf: [0.3, 0.5, 0.18], leafAmt: 0.15, grass: [0.5, 0.58, 0.28], grassAmt: 0.25, sun: 1.12, haze: 1, ped: 1.15, clothes: 'light', fogAdd: 0.0003,
    weather: { clear: 6, overcast: 1, rain: 1, storm: 1.3, fog: 0.3 } },
  fall: { months: [9, 10, 11], tempC: 12, leaf: [0.86, 0.42, 0.1], leafAmt: 0.8, grass: [0.6, 0.55, 0.3], grassAmt: 0.45, sun: 0.9, haze: 0, ped: 0.95, clothes: 'jacket', fogAdd: 0.0002,
    weather: { clear: 3, overcast: 3, rain: 2.6, storm: 0.6, fog: 1.6 } },
};
// per weather state: precipitation, cloud cover, sunlight scale, extra fog, wind, thunder, crowd scale
export const WEATHER = {
  clear: { rain: 0, snow: 0, cloud: 0, sun: 1, fog: 0, wind: 0.15, thunder: 0, ped: 1 },
  overcast: { rain: 0, snow: 0, cloud: 0.75, sun: 0.45, fog: 0.35, wind: 0.3, thunder: 0, ped: 0.95 },
  rain: { rain: 0.75, snow: 0, cloud: 0.9, sun: 0.3, fog: 0.5, wind: 0.4, thunder: 0, ped: 0.6 },
  storm: { rain: 1, snow: 0, cloud: 1, sun: 0.16, fog: 0.7, wind: 1, thunder: 1, ped: 0.3 },
  fog: { rain: 0, snow: 0, cloud: 0.6, sun: 0.4, fog: 1.7, wind: 0, thunder: 0, ped: 0.85 },
  snow: { rain: 0, snow: 1, cloud: 0.85, sun: 0.35, fog: 0.8, wind: 0.35, thunder: 0, ped: 0.55 },
};
export const TOD_PRESETS = { dawn: 6.1, day: 12.5, sunset: 18.7, night: 22.3 };
const KEYS = ['rain', 'snow', 'cloud', 'sun', 'fog', 'wind', 'thunder', 'ped'];

export function seasonOf(month) { for (const [k, s] of Object.entries(SEASONS)) if (s.months.includes(month)) return k; return 'summer'; }

export class Environment {
  constructor(game) {
    this.g = game;
    const d = ERA_DATES[game.era] || ERA_DATES[1985];
    this.month = d.month; this.day = d.day; this.lastHour = null;
    this.season = seasonOf(this.month);
    this.weather = 'clear'; this.weatherT = 0; // game hours left in this weather
    this.cur = { ...WEATHER.clear }; this.snowCover = 0; this.wet = 0; this.flash = 0; this.thunderT = 5;
    this.leaf = new THREE.Color(); this.grass = new THREE.Color(); this.leafAmt = 0; this.grassAmt = 0;
    this.pick(true);
    this.snapNext = true;
  }
  setEra(era) { const d = ERA_DATES[era] || ERA_DATES[1985]; this.month = d.month; this.day = d.day; this.pick(true); this.snapNext = true; }
  get S() { return SEASONS[this.season]; }
  dateString(era) { return `${MONTHS[this.month - 1]} ${this.day} ${era}`; }
  // season-weighted roll; rain is likelier after dark (the hero look), snow only when it's cold
  pick(first = false) {
    const s = this.g.settings, night = this.g.sky?.night ?? 0;
    this.season = s.season && s.season !== 'auto' ? s.season : seasonOf(this.month);
    if (s.weather && s.weather !== 'auto') { this.weather = s.weather; this.weatherT = 1e9; return; }
    const w = { ...SEASONS[this.season].weather };
    if (w.rain) w.rain *= 1 + night * 1.2; if (w.storm) w.storm *= 1 + night * 0.6;
    if (first && this.g.era === 1985) { this.weather = 'rain'; this.weatherT = rand(3, 6); return; } // the concept night: wet '85
    let tot = 0; for (const k in w) tot += w[k];
    let r = Math.random() * tot; for (const k in w) { r -= w[k]; if (r <= 0) { this.weather = k; break; } }
    this.weatherT = rand(1.5, 5);
  }
  // tod preset → sky hour; 'auto' lets the clock run (24 real minutes per day at the default time speed)
  applyTod() { const t = this.g.settings.tod; if (t && t !== 'auto' && TOD_PRESETS[t] != null) this.g.sky.hour = TOD_PRESETS[t]; }
  timeScale() { const t = this.g.settings.tod; return t && t !== 'auto' ? 0 : this.g.settings.timeScale; }
  update(dt) {
    const g = this.g, sky = g.sky, s = g.settings;
    // calendar: a new day at midnight
    if (this.lastHour != null && sky.hour < this.lastHour - 12) { this.day++; if (this.day > 30) { this.day = 1; this.month = this.month % 12 + 1; } if (!s.season || s.season === 'auto') this.season = seasonOf(this.month); }
    this.lastHour = sky.hour;
    const want = s.season && s.season !== 'auto' ? s.season : seasonOf(this.month);
    if (want !== this.season) { this.season = want; if (this.weather === 'snow' && want !== 'winter') this.weather = 'rain'; }
    if (s.weather && s.weather !== 'auto' && s.weather !== this.weather) { this.weather = s.weather; this.weatherT = 1e9; }
    if (s.weather === 'auto' && this.weatherT > 1e8) this.weatherT = 0;
    this.weatherT -= dt * this.timeScale() / 3600;
    if (this.weatherT <= 0) this.pick();
    // snow falls as rain above freezing (except in the winter season itself)
    let W = WEATHER[this.weather] || WEATHER.clear;
    if (this.weather === 'snow' && this.season !== 'winter') W = WEATHER.rain;
    const k = this.snapNext ? 1 : Math.min(1, dt * 0.12); this.snapNext = false;
    for (const key of KEYS) this.cur[key] += (W[key] - this.cur[key]) * k;
    const S = this.S;
    // ground state: wet while raining (dries slowly), snow cover builds while snowing in winter and melts otherwise
    const wetWant = Math.max(this.cur.rain, this.cur.snow * 0.5 * (1 - this.snowCover), sky.night * 0.35 * (this.season === 'summer' ? 0.4 : 1));
    this.wet += (wetWant - this.wet) * Math.min(1, dt * (wetWant > this.wet ? 0.25 : 0.04) + (k === 1 ? 1 : 0));
    const snowWant = this.season === 'winter' ? Math.max(this.cur.snow, s.weather === 'snow' ? 1 : 0.55) : 0;
    this.snowCover += (snowWant - this.snowCover) * Math.min(1, dt * 0.05 + (k === 1 ? 1 : 0));
    this.leaf.setRGB(...S.leaf); this.leafAmt = S.leafAmt; this.grass.setRGB(...S.grass); this.grassAmt = S.grassAmt;
    // thunder: lightning flash, then the clap a moment later
    this.flash = Math.max(0, this.flash - dt * 3.5);
    if (this.cur.thunder > 0.5) {
      this.thunderT -= dt;
      if (this.thunderT <= 0) { this.thunderT = rand(6, 22); this.flash = 1; const d = rand(0.4, 2.5); setTimeout(() => g.audio?.thunder?.(0.5 + Math.random() * 0.5), d * 1000); }
    }
  }
  // car grip multiplier (wet asphalt, slush, packed snow)
  get grip() { return clamp(1 - this.wet * 0.22 - this.snowCover * 0.42, 0.4, 1); }
  get pedScale() { return this.S.ped * this.cur.ped; }
  // clothes for a new pedestrian look (palette colours on the character models)
  dress(look) {
    const c = this.S.clothes, r = Math.random;
    if (c === 'coat') { look.top = ['#2b2b30', '#3e3428', '#1f2a3a', '#4a2c22', '#55504a'][Math.floor(r() * 5)]; look.jacket = true; look.bottom = ['#25262c', '#3a3a40', '#2c3445'][Math.floor(r() * 3)]; if (r() < 0.35 && !look.hat) look.hat = 'cap'; }
    else if (c === 'light') { look.top = ['#f2efe6', '#e8c23a', '#d24a3a', '#5aa0d8', '#f0a0b0', '#e6e0c8', '#4ab070'][Math.floor(r() * 7)]; look.jacket = false; look.shirt = null; if (r() < 0.5) look.bottom = ['#3a5a8a', '#c8b898', '#e8e4da'][Math.floor(r() * 3)]; }
    else if (c === 'jacket' && r() < 0.6) { look.top = ['#5a3a22', '#2a2a2e', '#4a5038', '#6a2a22', '#33405a'][Math.floor(r() * 5)]; look.jacket = true; }
    look.umbrella = (this.cur.rain > 0.35 || this.cur.snow > 0.5) && r() < 0.55;
    return look;
  }
}
