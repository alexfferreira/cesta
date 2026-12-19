import { supabase } from './supabase.ts';

export type Item = { id: string; name: string; qty: number; price: number | null; done: boolean; position: number };
export type List = { code: string; name: string; updated_at: string; items: Item[] };

type Op =
	| { fn: 'add_item'; code: string; tmp: string; name: string; qty: number }
	| { fn: 'update_item'; code: string; id: string; patch: Partial<Pick<Item, 'name' | 'qty' | 'price' | 'done'>> }
	| { fn: 'delete_item'; code: string; id: string };

/** Estado global de conexão/sincronização, usado pelo indicador discreto do header. */
export const sync = $state({ online: true, busy: 0, pending: 0 });

const QKEY = 'cesta:queue';
const loadQ = (): Op[] => {
	try {
		return JSON.parse(localStorage.getItem(QKEY) || '[]');
	} catch {
		return [];
	}
};
const saveQ = (q: Op[]) => {
	try {
		localStorage.setItem(QKEY, JSON.stringify(q));
	} catch {}
	sync.pending = q.length;
};

export class NotFound extends Error {}
const isNetwork = (e: unknown) =>
	e instanceof TypeError || /fetch|network|failed to fetch|load failed/i.test(String((e as Error)?.message ?? e));

function client() {
	if (!supabase) throw new Error('Supabase não configurado');
	return supabase;
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
	sync.busy++;
	try {
		const { data, error } = await client().rpc(fn, args);
		if (error) {
			if (/não encontrad/i.test(error.message)) throw new NotFound(error.message);
			if (isNetwork(error) || !error.code) throw new TypeError(error.message);
			throw new Error(error.message);
		}
		return data as T;
	} finally {
		sync.busy--;
	}
}

export async function getList(code: string): Promise<List | null> {
	return rpc<List | null>('get_list', { p_code: code });
}

export async function createList(name: string, items: { name: string; qty: number }[]): Promise<string> {
	return rpc<string>('create_list', { p_name: name, p_items: items });
}

async function run(op: Op, remap: Map<string, string>): Promise<Item | void> {
	if (op.fn === 'add_item') {
		const it = await rpc<Item>('add_item', { p_code: op.code, p_name: op.name, p_qty: op.qty });
		remap.set(op.tmp, it.id);
		return it;
	}
	const id = remap.get(op.id) ?? op.id;
	if (id.startsWith('tmp-')) return; // item local que nunca chegou ao servidor
	if (op.fn === 'update_item') return rpc<Item>('update_item', { p_code: op.code, p_id: id, p_patch: op.patch });
	await rpc('delete_item', { p_code: op.code, p_id: id });
}

const remap = new Map<string, string>();
export const idFor = (id: string) => remap.get(id) ?? id;

/** Executa já ou guarda na fila se estiver sem conexão. Resolve com o item salvo, quando houver. */
export async function mutate(op: Op): Promise<Item | void> {
	const q = loadQ();
	if (!sync.online || q.length) {
		saveQ([...q, op]);
		if (sync.online) void flush();
		return;
	}
	try {
		return await run(op, remap);
	} catch (e) {
		if (isNetwork(e)) {
			sync.online = false;
			saveQ([...loadQ(), op]);
			return;
		}
		throw e;
	}
}

let flushing = false;
export async function flush() {
	if (flushing || !supabase) return;
	flushing = true;
	try {
		let q = loadQ();
		while (q.length) {
			try {
				await run(q[0], remap);
			} catch (e) {
				if (isNetwork(e)) {
					sync.online = false;
					break;
				}
				// erro definitivo (ex.: item apagado por outra pessoa): descarta a operação
			}
			q = loadQ().slice(1);
			saveQ(q);
		}
	} finally {
		flushing = false;
	}
}

export function initConnectivity() {
	sync.online = navigator.onLine;
	sync.pending = loadQ().length;
	const on = () => {
		sync.online = true;
		void flush();
	};
	const off = () => (sync.online = false);
	window.addEventListener('online', on);
	window.addEventListener('offline', off);
	if (sync.online) void flush();
	return () => {
		window.removeEventListener('online', on);
		window.removeEventListener('offline', off);
	};
}

/** Avisa quem está com a mesma lista aberta para recarregar. */
export function listChannel(code: string, onChange: () => void) {
	if (!supabase) return { notify() {}, close() {} };
	const ch = supabase.channel(`lista:${code}`, { config: { broadcast: { self: false } } });
	ch.on('broadcast', { event: 'changed' }, () => onChange()).subscribe();
	return {
		notify() {
			void ch.send({ type: 'broadcast', event: 'changed', payload: { at: Date.now() } });
		},
		close() {
			void supabase!.removeChannel(ch);
		}
	};
}
