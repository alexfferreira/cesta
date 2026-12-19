const brlFmt = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const brl = (n: number) => 'R$ ' + brlFmt.format(n || 0);

/** "1.234,56" | "12,9" | "12.90" -> number | null */
export function parsePrice(s: string): number | null {
	const t = String(s ?? '').trim();
	if (!t) return null;
	const norm = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
	const v = Number.parseFloat(norm);
	return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null;
}

export const priceText = (p: number | null) => (p == null ? '' : brlFmt.format(p).replace(/\./g, ''));

export const prettyCode = (c: string) => c.slice(0, 3) + '·' + c.slice(3);

export const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

export function relDay(ts: number) {
	const d = new Date(ts), now = new Date();
	const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
	const diff = Math.round((day(now) - day(d)) / 86400000);
	if (diff <= 0) return 'Hoje';
	if (diff === 1) return 'Ontem';
	return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
