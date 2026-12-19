export type Recent = { code: string; name: string; count: number; done: number; at: number };
const KEY = 'cesta:recent';

export function loadRecent(): Recent[] {
	try {
		const v = JSON.parse(localStorage.getItem(KEY) || '[]');
		return Array.isArray(v) ? v : [];
	} catch {
		return [];
	}
}

export function saveRecent(r: Omit<Recent, 'at'>) {
	const list = loadRecent().filter((x) => x.code !== r.code);
	list.unshift({ ...r, at: Date.now() });
	try {
		localStorage.setItem(KEY, JSON.stringify(list.slice(0, 20)));
	} catch {}
}

export function clearRecent() {
	try {
		localStorage.removeItem(KEY);
	} catch {}
}
