// Tło: przypomnienia, minutniki, codzienna kopia, czyszczenie kosza.

const DAY = 864e5;

async function getAll(keys) {
  return chrome.storage.local.get(keys);
}

function notify(id, title, message, buttons) {
  return chrome.notifications.create(id, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon128.png'),
    title,
    message: message || ' ',
    priority: 2,
    requireInteraction: true,
    ...(buttons ? { buttons } : {}),
  });
}

function nextRepeat(when, repeat) {
  const d = new Date(when);
  const now = Date.now();
  do {
    if (repeat === 'daily') d.setDate(d.getDate() + 1);
    else if (repeat === 'weekly') d.setDate(d.getDate() + 7);
    else if (repeat === 'monthly') d.setMonth(d.getMonth() + 1);
    else return null;
  } while (d.getTime() <= now);
  return d.getTime();
}

async function fireReminder(id) {
  const { reminders = [], global = {} } = await getAll(['reminders', 'global']);
  const r = reminders.find((x) => x.id === id);
  if (!r || r.done) return;
  r.firedAt = Date.now();
  if (r.repeat && r.repeat !== 'none') {
    const n = nextRepeat(r.when, r.repeat);
    if (n) {
      r.when = n;
      chrome.alarms.create('rem:' + r.id, { when: n });
    }
  } else {
    r.done = true;
  }
  await chrome.storage.local.set({ reminders });
  if (global.notifications !== false) {
    notify('rem:' + r.id, 'Przypomnienie', r.title + (r.url ? '\n' + r.url : ''), [
      { title: 'Odłóż o 10 min' },
      { title: r.url ? 'Otwórz link' : 'OK' },
    ]);
  }
}

async function fireTimer(name) {
  // timer:<wsId>:<widgetId>
  const [, wsId, wid] = name.split(':');
  const { workspaces = [], global = {} } = await getAll(['workspaces', 'global']);
  const w = workspaces.find((x) => x.id === wsId)?.widgets?.find((x) => x.id === wid);
  if (!w) return;
  w.running = false;
  w.finishedAt = Date.now();
  w.remaining = 0;
  await chrome.storage.local.set({ workspaces });
  if (global.notifications !== false) {
    if (w.mode === 'pomodoro') notify(name, 'Pomodoro', w.phase === 'break' ? 'Koniec przerwy – wracamy do pracy' : 'Czas na przerwę!');
    else notify(name, 'Minutnik', (w.label || 'Czas minął') + ' ⏰');
  }
}

async function dailyJobs() {
  const data = await chrome.storage.local.get(null);
  const g = data.global || {};
  // czyszczenie kosza
  if (Array.isArray(data.trash)) {
    const days = g.trash?.days ?? 7;
    const max = g.trash?.max ?? 50;
    const trash = data.trash.filter((e) => e.at >= Date.now() - days * DAY).slice(0, max);
    if (trash.length !== data.trash.length) await chrome.storage.local.set({ trash });
  }
  // codzienny zrzut ustawień
  if (g.backup?.daily !== false) {
    const snaps = data.snapshots || [];
    if (!snaps[0] || Date.now() - snaps[0].at > DAY * 0.9) {
      const copy = {};
      // bez obrazków tła (duże i rzadko zmieniane) i bez znacznika zapisu
      for (const [k, v] of Object.entries(data)) if (k !== 'snapshots' && k !== 'images' && k !== 'calendars' && k !== '__writer') copy[k] = v;
      snaps.unshift({ at: Date.now(), data: copy });
      await chrome.storage.local.set({ snapshots: snaps.slice(0, 7) });
    }
  }
}

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name.startsWith('rem:')) fireReminder(a.name.slice(4));
  else if (a.name.startsWith('timer:')) fireTimer(a.name);
  else if (a.name === 'daily') dailyJobs();
});

chrome.notifications.onButtonClicked.addListener(async (nid, btn) => {
  if (!nid.startsWith('rem:')) return;
  const id = nid.slice(4);
  const { reminders = [] } = await getAll('reminders');
  const r = reminders.find((x) => x.id === id);
  if (r) {
    if (btn === 0) {
      r.when = Date.now() + 10 * 60e3;
      r.done = false;
      chrome.alarms.create('rem:' + r.id, { when: r.when });
      await chrome.storage.local.set({ reminders });
    } else if (r.url) {
      chrome.tabs.create({ url: r.url });
    }
  }
  chrome.notifications.clear(nid);
});

chrome.notifications.onClicked.addListener(async (nid) => {
  if (nid.startsWith('rem:')) {
    const { reminders = [] } = await getAll('reminders');
    const r = reminders.find((x) => x.id === nid.slice(4));
    if (r?.url) chrome.tabs.create({ url: r.url });
  }
  chrome.notifications.clear(nid);
});

async function setup() {
  chrome.alarms.create('daily', { delayInMinutes: 1, periodInMinutes: 60 * 6 });
  const { reminders = [] } = await getAll('reminders');
  const now = Date.now();
  for (const r of reminders) {
    if (r.done) continue;
    const existing = await chrome.alarms.get('rem:' + r.id);
    if (!existing) chrome.alarms.create('rem:' + r.id, { when: Math.max(r.when, now + 1000) });
  }
}

chrome.runtime.onInstalled.addListener(async (details) => {
  await setup();
  // po aktualizacji z Ustawień przeładowanie zamyka karty Tablicy – otwórz nową z okienkiem „Co nowego”
  if (details.reason === 'update') {
    const { justUpdated } = await getAll('justUpdated');
    if (justUpdated && Date.now() - justUpdated.at < 2 * 60e3) chrome.tabs.create({});
  }
});
chrome.runtime.onStartup.addListener(setup);

/** Tablica w nowej karcie – także wtedy, gdy nową kartą jest zwykła strona przeglądarki. */
const openBoard = () => chrome.tabs.create({ url: chrome.runtime.getURL('newtab.html?tablica=1') });

chrome.action.onClicked.addListener(openBoard);  // gdy okienko pod ikoną jest wyłączone
chrome.commands?.onCommand.addListener((cmd) => { if (cmd === 'open-tablica') openBoard(); });
