// Czytanie kalendarzy iCalendar (.ics) – eksport z Google Calendar, Apple Kalendarza, Outlooka i innych.
// Obsługuje: zawijane linie, strefy czasowe (TZID, także nazwy z Windows), wydarzenia całodniowe i wielodniowe,
// powtarzanie (RRULE: DAILY/WEEKLY/MONTHLY/YEARLY, INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY, BYMONTH),
// wyjątki (EXDATE) i zmienione pojedyncze wystąpienia (RECURRENCE-ID). Plus rozpakowanie ZIP-a z eksportu Google.

const DAY = 864e5;

/* ---------------- Strefy czasowe ---------------- */

// najczęstsze nazwy stref z Outlooka/Windows → nazwy IANA
const WINDOWS_TZ = {
  'Central European Standard Time': 'Europe/Warsaw',
  'Central Europe Standard Time': 'Europe/Budapest',
  'W. Europe Standard Time': 'Europe/Berlin',
  'Romance Standard Time': 'Europe/Paris',
  'GMT Standard Time': 'Europe/London',
  'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'E. Europe Standard Time': 'Europe/Chisinau',
  'FLE Standard Time': 'Europe/Kyiv',
  'GTB Standard Time': 'Europe/Bucharest',
  'Russian Standard Time': 'Europe/Moscow',
  'Eastern Standard Time': 'America/New_York',
  'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver',
  'Pacific Standard Time': 'America/Los_Angeles',
  'Tokyo Standard Time': 'Asia/Tokyo',
  'China Standard Time': 'Asia/Shanghai',
  'India Standard Time': 'Asia/Kolkata',
  'AUS Eastern Standard Time': 'Australia/Sydney',
  UTC: 'UTC',
  'Coordinated Universal Time': 'UTC',
};

const fmtCache = new Map();
function tzFormatter(tz) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    fmtCache.set(tz, f);
  }
  return f;
}

/** Przesunięcie strefy (ms) w danej chwili. */
function tzOffset(t, tz) {
  const p = {};
  for (const x of tzFormatter(tz).formatToParts(new Date(t))) p[x.type] = x.value;
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return asUtc - Math.floor(t / 1000) * 1000;
}

function normalizeTz(tzid) {
  if (!tzid) return null;
  let tz = tzid.replace(/^"|"$/g, '').trim();
  if (WINDOWS_TZ[tz]) return WINDOWS_TZ[tz];
  // np. "/mozilla.org/20050126_1/Europe/Warsaw" albo "(UTC+01:00) Amsterdam…" – spróbuj wyłuskać nazwę IANA
  const m = tz.match(/([A-Za-z]+\/[A-Za-z_+\-]+(?:\/[A-Za-z_+\-]+)?)$/);
  if (m) tz = m[1];
  try {
    tzFormatter(tz);
    return tz;
  } catch {
    return null;
  }
}

/** Czas „ścienny” w strefie tz → znacznik czasu UTC. */
function zonedToUtc(y, mo, d, h, mi, s, tz) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  const o1 = tzOffset(guess, tz);
  let utc = guess - o1;
  const o2 = tzOffset(utc, tz);
  if (o2 !== o1) utc = guess - o2;
  return utc;
}

/* ---------------- Daty i czasy trwania ---------------- */

/** Wartość DTSTART/DTEND/EXDATE → { t, allDay }. */
export function parseIcsDate(value, params = {}, calTz = null) {
  const v = String(value || '').trim();
  const dm = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (dm || params.VALUE === 'DATE') {
    const [, y, mo, d] = dm || /^(\d{4})(\d{2})(\d{2})/.exec(v) || [];
    return { t: new Date(+y, +mo - 1, +d).getTime(), allDay: true };
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(v);
  if (!m) {
    const t = Date.parse(v);
    return Number.isFinite(t) ? { t, allDay: false } : null;
  }
  const [, y, mo, d, hh, mi, ss = '0', z] = m;
  if (z) return { t: Date.UTC(+y, +mo - 1, +d, +hh, +mi, +ss), allDay: false };
  const tz = normalizeTz(params.TZID) || normalizeTz(calTz);
  if (tz) {
    try {
      return { t: zonedToUtc(+y, +mo, +d, +hh, +mi, +ss, tz), allDay: false };
    } catch {
      /* nieznana strefa – czas lokalny */
    }
  }
  return { t: new Date(+y, +mo - 1, +d, +hh, +mi, +ss).getTime(), allDay: false };
}

function parseDuration(v) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v || '').trim());
  if (!m) return null;
  const ms = ((+m[2] || 0) * 7 * DAY) + ((+m[3] || 0) * DAY) + ((+m[4] || 0) * 36e5) + ((+m[5] || 0) * 6e4) + ((+m[6] || 0) * 1e3);
  return m[1] === '-' ? -ms : ms;
}

function unescapeText(v) {
  return String(v || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
}

/* ---------------- Parsowanie ---------------- */

function unfold(text) {
  return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}

/** „NAZWA;PARAM=…:wartość” → { name, params, value } (dwukropek w cudzysłowie nie dzieli). */
function parseLine(line) {
  let inQ = false;
  let cut = -1;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQ = !inQ;
    else if (c === ':' && !inQ) { cut = i; break; }
  }
  if (cut < 0) return null;
  const head = line.slice(0, cut);
  const value = line.slice(cut + 1);
  const parts = head.split(';');
  const params = {};
  for (const p of parts.slice(1)) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: parts[0].toUpperCase(), params, value };
}

function parseRRule(v) {
  const r = {};
  for (const part of String(v).split(';')) {
    const [k, val] = part.split('=');
    if (k && val != null) r[k.toUpperCase()] = val;
  }
  if (!r.FREQ) return null;
  return {
    freq: r.FREQ.toUpperCase(),
    interval: Math.max(1, +r.INTERVAL || 1),
    count: r.COUNT ? +r.COUNT : null,
    until: r.UNTIL ? parseIcsDate(r.UNTIL)?.t ?? null : null,
    byday: r.BYDAY ? r.BYDAY.toUpperCase().split(',').filter(Boolean) : null,
    bymonthday: r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number).filter((n) => n) : null,
    bymonth: r.BYMONTH ? r.BYMONTH.split(',').map(Number).filter((n) => n) : null,
  };
}

/**
 * Zwraca { name, events }. Każde wydarzenie:
 * { uid, title, start, end, allDay, location, desc, url, rrule, exdates, recurrenceId }
 */
export function parseICS(text) {
  const lines = unfold(text);
  let name = '';
  let calTz = null;
  const events = [];
  let cur = null;
  let depth = 0; // zagnieżdżenie wewnątrz VEVENT (np. VALARM)
  for (const raw of lines) {
    if (!raw) continue;
    const p = parseLine(raw);
    if (!p) continue;
    if (p.name === 'BEGIN') {
      if (p.value.toUpperCase() === 'VEVENT' && !cur) { cur = { exdates: [] }; depth = 0; }
      else if (cur) depth++;
      continue;
    }
    if (p.name === 'END') {
      if (cur && depth > 0) { depth--; continue; }
      if (cur && p.value.toUpperCase() === 'VEVENT') {
        events.push(cur);
        cur = null;
      }
      continue;
    }
    if (!cur) {
      if (p.name === 'X-WR-CALNAME') name = unescapeText(p.value);
      else if (p.name === 'X-WR-TIMEZONE') calTz = p.value.trim();
      continue;
    }
    if (depth > 0) continue; // właściwości alarmu itp.
    switch (p.name) {
      case 'UID': cur.uid = p.value.trim(); break;
      case 'SUMMARY': cur.title = unescapeText(p.value); break;
      case 'LOCATION': cur.location = unescapeText(p.value); break;
      case 'DESCRIPTION': cur.desc = unescapeText(p.value).slice(0, 600); break;
      case 'URL': cur.url = p.value.trim(); break;
      case 'STATUS': cur.status = p.value.trim().toUpperCase(); break;
      case 'DTSTART': cur._start = [p.value, p.params]; break;
      case 'DTEND': cur._end = [p.value, p.params]; break;
      case 'DURATION': cur._dur = p.value; break;
      case 'RRULE': cur.rrule = parseRRule(p.value); break;
      case 'EXDATE':
        for (const v of p.value.split(',')) {
          const d = parseIcsDate(v, p.params, calTz);
          if (d) cur.exdates.push(d.t);
        }
        break;
      case 'RECURRENCE-ID': cur._rid = [p.value, p.params]; break;
      default: break;
    }
  }

  const out = [];
  for (const e of events) {
    if (e.status === 'CANCELLED' || !e._start) continue;
    const s = parseIcsDate(e._start[0], e._start[1], calTz);
    if (!s) continue;
    let end = e._end ? parseIcsDate(e._end[0], e._end[1], calTz)?.t : null;
    if (end == null && e._dur) {
      const d = parseDuration(e._dur);
      if (d != null) end = s.t + d;
    }
    if (end == null || end < s.t) end = s.allDay ? s.t + DAY : s.t;
    const ev = {
      uid: e.uid || 'ev-' + Math.random().toString(36).slice(2),
      title: e.title || '(bez tytułu)',
      start: s.t,
      end,
      allDay: s.allDay,
    };
    if (e.location) ev.location = e.location;
    if (e.desc) ev.desc = e.desc;
    if (e.url) ev.url = e.url;
    if (e.rrule) ev.rrule = e.rrule;
    if (e.exdates.length) ev.exdates = e.exdates;
    if (e._rid) ev.recurrenceId = parseIcsDate(e._rid[0], e._rid[1], calTz)?.t ?? null;
    out.push(ev);
  }
  // zmienione pojedyncze wystąpienia: wyłącz je z serii (zostają jako osobne wydarzenia)
  const masters = new Map(out.filter((e) => e.rrule).map((e) => [e.uid, e]));
  for (const e of out) {
    if (e.recurrenceId != null && masters.has(e.uid)) {
      const m = masters.get(e.uid);
      (m.exdates ||= []).push(e.recurrenceId);
    }
  }
  return { name, events: out };
}

/* ---------------- Powtarzanie ---------------- */

const WD = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

function nthWeekday(year, month, wd, n) {
  if (n > 0) {
    const first = new Date(year, month, 1).getDay();
    const day = 1 + ((wd - first + 7) % 7) + (n - 1) * 7;
    return day <= new Date(year, month + 1, 0).getDate() ? day : null;
  }
  const lastDate = new Date(year, month + 1, 0).getDate();
  const last = new Date(year, month, lastDate).getDay();
  const day = lastDate - ((last - wd + 7) % 7) + (n + 1) * 7;
  return day >= 1 ? day : null;
}

/** Dni miesiąca (1–31) wynikające z BYDAY / BYMONTHDAY dla danego miesiąca. */
function monthDays(r, year, month, startDate) {
  const len = new Date(year, month + 1, 0).getDate();
  const days = new Set();
  if (r.bymonthday) {
    for (const d of r.bymonthday) {
      const day = d > 0 ? d : len + d + 1;
      if (day >= 1 && day <= len) days.add(day);
    }
  }
  if (r.byday) {
    for (const b of r.byday) {
      const m = /^([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)$/.exec(b);
      if (!m) continue;
      const wd = WD[m[2]];
      if (m[1]) {
        const d = nthWeekday(year, month, wd, +m[1]);
        if (d) days.add(d);
      } else {
        for (let d = 1; d <= len; d++) if (new Date(year, month, d).getDay() === wd) days.add(d);
      }
    }
  }
  if (!r.bymonthday && !r.byday) {
    const d = startDate.getDate();
    if (d <= len) days.add(d);
  }
  return [...days].sort((a, b) => a - b);
}

/**
 * Wystąpienia wydarzenia nachodzące na przedział [from, to).
 * Zwraca tablicę { start, end }.
 */
export function occurrences(ev, from, to) {
  const dur = Math.max(0, ev.end - ev.start);
  if (!ev.rrule) return ev.start < to && Math.max(ev.end, ev.start + 1) > from ? [{ start: ev.start, end: ev.end }] : [];
  const r = ev.rrule;
  const s0 = new Date(ev.start);
  const hh = s0.getHours();
  const mm = s0.getMinutes();
  const ss = s0.getSeconds();
  const ex = new Set((ev.exdates || []).map((t) => (ev.allDay ? new Date(t).toDateString() : t)));
  const until = r.until != null ? (ev.allDay ? r.until + DAY - 1 : r.until) : Infinity;
  const out = [];
  let n = 0;
  let guard = 0;
  const emit = (t) => {
    if (t < ev.start) return true;
    if (t > until || (r.count && n >= r.count)) return false;
    n++;
    const key = ev.allDay ? new Date(t).toDateString() : t;
    if (!ex.has(key) && t < to && t + Math.max(dur, 1) > from) out.push({ start: t, end: t + dur });
    return t < to;
  };
  const at = (y, mo, d) => new Date(y, mo, d, hh, mm, ss).getTime();

  if (r.freq === 'DAILY') {
    for (let k = 0; guard++ < 20000; k += r.interval) {
      const t = at(s0.getFullYear(), s0.getMonth(), s0.getDate() + k);
      if (r.bymonth && !r.bymonth.includes(new Date(t).getMonth() + 1)) { if (t > to) break; continue; }
      if (!emit(t)) break;
    }
  } else if (r.freq === 'WEEKLY') {
    const days = (r.byday || [Object.keys(WD).find((k) => WD[k] === s0.getDay())])
      .map((b) => WD[b.replace(/^[+-]?\d+/, '')])
      .filter((x) => x != null)
      .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)); // tydzień od poniedziałku
    const monday = new Date(s0.getFullYear(), s0.getMonth(), s0.getDate() - ((s0.getDay() + 6) % 7));
    outer: for (let w = 0; guard++ < 20000; w += r.interval) {
      for (const wd of days) {
        const t = at(monday.getFullYear(), monday.getMonth(), monday.getDate() + w * 7 + ((wd + 6) % 7));
        if (!emit(t)) break outer;
      }
    }
  } else if (r.freq === 'MONTHLY') {
    outer: for (let k = 0; guard++ < 5000; k += r.interval) {
      const y = s0.getFullYear() + Math.floor((s0.getMonth() + k) / 12);
      const mo = (s0.getMonth() + k) % 12;
      if (r.bymonth && !r.bymonth.includes(mo + 1)) continue;
      for (const d of monthDays(r, y, mo, s0)) if (!emit(at(y, mo, d))) break outer;
      if (at(y, mo, 1) > to || at(y, mo, 1) > until) break;
    }
  } else if (r.freq === 'YEARLY') {
    outer: for (let k = 0; guard++ < 500; k += r.interval) {
      const y = s0.getFullYear() + k;
      const months = r.bymonth ? r.bymonth.map((m) => m - 1) : [s0.getMonth()];
      for (const mo of months) {
        const days = r.byday || r.bymonthday ? monthDays(r, y, mo, s0) : [s0.getDate()].filter((d) => d <= new Date(y, mo + 1, 0).getDate());
        for (const d of days) if (!emit(at(y, mo, d))) break outer;
      }
    }
  } else if (ev.start < to && ev.end > from) {
    out.push({ start: ev.start, end: ev.end });
  }
  return out;
}

/* ---------------- ZIP (eksport z Google Calendar) ---------------- */

/** Wyciąga pliki .ics z archiwum ZIP (bez bibliotek – DecompressionStream). Zwraca [{ name, text }]. */
export async function unzipIcs(buffer) {
  const u8 = new Uint8Array(buffer);
  const dv = new DataView(buffer);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('To nie wygląda na plik ZIP.');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const files = [];
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true);
    const elen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + elen + clen;
    if (!/\.ics$/i.test(name)) continue;
    const lnlen = dv.getUint16(off + 26, true);
    const lelen = dv.getUint16(off + 28, true);
    const data = u8.subarray(off + 30 + lnlen + lelen, off + 30 + lnlen + lelen + csize);
    let text;
    if (method === 0) text = dec.decode(data);
    else if (method === 8) {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      text = await new Response(stream).text();
    } else continue;
    files.push({ name: name.split('/').pop(), text });
  }
  return files;
}
