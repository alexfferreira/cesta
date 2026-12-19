export type Parsed = { name: string; qty: number };

/** Reconhece listas digitadas ou coladas (ex.: WhatsApp): marcadores, numeração e quantidades. */
export function parseItems(text: string): Parsed[] {
	const out: Parsed[] = [];
	for (const line of String(text || '').split(/\r?\n/)) {
		let s = line.trim();
		s = s.replace(/^\[[^\]]*\]\s*[^:]{1,40}:\s*/, ''); // "[18/12 08:10] Fulano: "
		s = s.replace(/^(?:[-–—•*·>]+|\[\s?[xX✓]?\s?\]|☐|✅|✔️?|\d{1,2}[.)])\s*/u, '').trim();
		if (!s || /:$/.test(s)) continue;
		let qty = 1;
		let m = s.match(/^(\d{1,3})\s*(?:x|un\.?|unid\.?)?\s+(.+)$/i);
		if (m) {
			qty = +m[1];
			s = m[2];
		} else {
			m = s.match(/^(.+?)\s*(?:x\s*(\d{1,3})|\((\d{1,3})\))$/i);
			if (m) {
				qty = +(m[2] || m[3]);
				s = m[1];
			}
		}
		s = s.replace(/\s+/g, ' ').trim().slice(0, 120);
		if (!s) continue;
		out.push({ name: s.charAt(0).toUpperCase() + s.slice(1), qty: Math.max(1, Math.min(qty, 999)) });
	}
	return out.slice(0, 300);
}
