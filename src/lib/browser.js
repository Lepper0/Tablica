// Rozpoznawanie przeglądarki, zwykła nowa karta przeglądarki i skrót klawiszowy do Tablicy.

const brands = () => (navigator.userAgentData?.brands || []).map((b) => b.brand);
export const isBrave = () => !!navigator.brave;
export const isEdge = () => brands().includes('Microsoft Edge') || / Edg\//.test(navigator.userAgent);
export const isOpera = () => brands().includes('Opera') || / OPR\//.test(navigator.userAgent);
/** Prawdziwy Google Chrome (nie Brave, Edge, Opera, Vivaldi). */
export const isChrome = () => brands().includes('Google Chrome') && !isBrave();

/** Tylko Chrome pozwala otworzyć własną stronę nowej karty, gdy rozszerzenie ją przejęło. */
export const canUseBrowserNewTab = () => isChrome();
const BROWSER_NTP = 'chrome://new-tab-page/';

/** Zwykła nowa karta: przekierowuje, chyba że Tablicę otwarto celowo (ikona, skrót: ?tablica=1). */
export async function maybeBrowserNewTab(global) {
  if (global?.newTabPage !== 'browser' || !canUseBrowserNewTab()) return false;
  if (new URLSearchParams(location.search).has('tablica')) return false;
  try {
    const tab = await chrome.tabs.getCurrent();
    if (!tab) return false;
    await chrome.tabs.update(tab.id, { url: BROWSER_NTP });
    return true;
  } catch {
    return false;
  }
}

const settingsPage = () => (isEdge() ? 'edge' : isBrave() ? 'brave' : isOpera() ? 'opera' : 'chrome');

/** Aktualny skrót „Otwórz Tablicę” ('' gdy nieustawiony). */
export async function boardShortcut() {
  try {
    return (await chrome.commands.getAll()).find((c) => c.name === 'open-tablica')?.shortcut || '';
  } catch {
    return '';
  }
}

export function openShortcutSettings() {
  return chrome.tabs.create({ url: `${settingsPage()}://extensions/shortcuts` }).catch(() => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));
}
