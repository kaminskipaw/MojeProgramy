import { addDays } from './core.js';

export const defaultWeatherCity = {
  id: 765876, name: 'Lublin', region: 'województwo lubelskie', country: 'Polska',
  latitude: 51.25, longitude: 22.57, timezone: 'Europe/Warsaw'
};

export const cityLabel = city => [city.name, city.district, city.region, city.country].filter(Boolean).join(', ');
export const weatherDay = (timezone, now = new Date()) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'
}).format(now);

async function weatherJSON(endpoint, params, controller = new AbortController()) {
  const url = new URL(endpoint);
  url.search = new URLSearchParams(params);
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {
      signal: controller.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer'
    });
    if (!response.ok) throw Error('Pogoda chwilowo niedostępna');
    return await response.json();
  } finally { clearTimeout(timeout); }
}

export async function searchWeatherCities(name, controller) {
  const data = await weatherJSON('https://geocoding-api.open-meteo.com/v1/search', {
    name, count: '8', language: 'pl', format: 'json'
  }, controller);
  return (data.results ?? []).filter(city => city.name && city.timezone &&
    Number.isFinite(city.latitude) && Number.isFinite(city.longitude)).map(city => ({
    id: city.id, name: city.name, region: city.admin1, district: city.admin2, country: city.country,
    latitude: city.latitude, longitude: city.longitude, timezone: city.timezone
  }));
}

const fields = ['temperature_2m', 'precipitation_probability', 'rain', 'snowfall',
  'wind_speed_10m', 'wind_gusts_10m'];
const temperature = value => Math.round(value) + '°C';

export function summarizeWeather(hourly, day) {
  if (!Array.isArray(hourly?.time) || fields.some(field => !Array.isArray(hourly[field]))) return null;
  const period = (from, to) => {
    const indices = hourly.time.flatMap((time, index) => {
      const hour = Number(time.slice(11, 13));
      return time.slice(0, 10) === day && hour >= from && hour < to ? [index] : [];
    });
    // Prefer a complete hourly record instead of treating absent rain or wind as zero.
    const valid = indices.filter(index => fields.every(field => Number.isFinite(hourly[field][index])));
    if (!valid.length) return null;
    const temperatures = valid.map(index => hourly.temperature_2m[index]);
    const snow = valid.some(index => hourly.snowfall[index] > 0);
    const rain = valid.some(index => hourly.rain[index] > 0);
    const possible = valid.some(index => hourly.precipitation_probability[index] >= 40);
    return {
      low: Math.min(...temperatures), high: Math.max(...temperatures),
      wet: snow || rain || possible, snow,
      windy: valid.some(index => hourly.wind_speed_10m[index] >= 35 || hourly.wind_gusts_10m[index] >= 45),
      precipitation: snow && rain ? 'możliwy deszcz i śnieg' : snow ? 'możliwy śnieg' :
        rain ? 'możliwy deszcz' : possible ? 'możliwy opad' : ''
    };
  };
  const morning = period(6, 11);
  const afternoon = period(12, 18);
  if (!morning || !afternoon) return null;
  const describe = ({ low, high, precipitation, windy }) => {
    const start = temperature(low);
    const end = temperature(high);
    return [start === end ? start : 'od ' + Math.round(low) + ' do ' + end, precipitation, windy ? 'silny wiatr' : '']
      .filter(Boolean).join(', ');
  };
  const warm = Math.min(morning.low, afternoon.low);
  const windy = morning.windy || afternoon.windy;
  const wet = morning.wet || afternoon.wet;
  const snow = morning.snow || afternoon.snow;
  const jacket = warm <= 5 ? (windy ? 'ciepłą kurtkę chroniącą przed wiatrem' : 'ciepłą kurtkę') :
    warm <= 13 ? (windy ? 'kurtkę przeciwwiatrową' : 'lżejszą kurtkę') :
      windy ? 'wiatrówkę' : warm <= 20 ? 'bluzę na rano' : 'lekkie ubranie';
  const extra = snow ? (warm <= 2 ? 'ciepłe, nieprzemakalne buty i rękawiczki' : 'nieprzemakalne buty') :
    wet ? (windy ? 'coś z kapturem' : 'coś z kapturem lub parasol') : '';
  return `Rano: ${describe(morning)}.\nPo południu: ${describe(afternoon)}.\nZałóż ${jacket}${extra ? ' i weź ' + extra : ''}.`;
}

export async function fetchWeather(city, controller) {
  const data = await weatherJSON('https://api.open-meteo.com/v1/forecast', {
    latitude: city.latitude, longitude: city.longitude, timezone: city.timezone,
    hourly: fields.join(','), forecast_days: '2'
  }, controller);
  const now = new Date();
  const day = weatherDay(city.timezone, now);
  const updatedAt = now.toISOString();
  const forecasts = [day, addDays(day, 1)].flatMap(date => {
    const text = summarizeWeather(data.hourly, date);
    return text ? [{ day: date, text, updatedAt }] : [];
  });
  if (!forecasts.length) throw Error('Brak prognozy');
  return { cityId: city.id, forecasts };
}
