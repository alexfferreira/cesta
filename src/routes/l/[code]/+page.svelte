<script lang="ts">
	import { onMount } from 'svelte';
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { getList, mutate, flush, listChannel, sync, idFor, type Item, type List } from '#lib/api.svelte.ts';
	import { cache } from '#lib/cache.ts';
	import { saveRecent } from '#lib/recent.ts';
	import { brl, parsePrice, priceText, prettyCode, plural } from '#lib/format.ts';

	const code = $derived((page.params.code ?? '').toUpperCase());
	const SNAP = (c: string) => `cesta:list:${c}`;

	let list = $state<List | null>(null);
	let loading = $state(true);
	let notFound = $state(false);
	let showPrices = $state(false);
	let drafts = $state<Record<string, string>>({});
	let sheet = $state(false);
	let newName = $state('');
	let newQty = $state(1);
	let celebrate = $state(false);
	let celebrated = false;
	let toast = $state({ msg: '', on: false });

	const touched = new Map<string, number>();
	const timers = new Map<string, ReturnType<typeof setTimeout>>();
	let channel: { notify(): void; close(): void } | null = null;
	let tt: ReturnType<typeof setTimeout>;
	let refreshT: ReturnType<typeof setTimeout>;

	const items = $derived(list?.items ?? []);
	const pending = $derived(items.filter((i) => !i.done));
	const done = $derived(items.filter((i) => i.done));
	const sub = (i: Item) => i.qty * (i.price ?? 0);
	const total = $derived(items.reduce((a, i) => a + sub(i), 0));
	const cart = $derived(done.reduce((a, i) => a + sub(i), 0));
	const units = $derived(items.reduce((a, i) => a + i.qty, 0));
	const unpriced = $derived(items.filter((i) => i.price == null || i.price === 0).length);
	const tTotal = new Tween(0, { duration: 480, easing: cubicOut });
	const tCart = new Tween(0, { duration: 480, easing: cubicOut });
	$effect(() => {
		tTotal.target = total;
		tCart.target = cart;
	});

	const status = $derived(!sync.online ? 'off' : sync.busy > 0 || sync.pending > 0 ? 'sync' : 'ok');

	const confetti = Array.from({ length: 22 }, (_, i) => ({
		x: (i * 37) % 100,
		w: 6 + (i % 3) * 2,
		h: i % 2 ? 10 : 6,
		r: i % 4 === 0 ? '50%' : '2px',
		c: ['var(--accent)', '#F2B35A', 'var(--tileBd)', '#7FC8F8', 'var(--accentText)'][i % 5],
		d: 2.4 + (i % 5) * 0.3,
		dl: (i % 7) * 0.12
	}));

	function flash(msg: string) {
		clearTimeout(tt);
		toast = { msg, on: true };
		tt = setTimeout(() => (toast.on = false), 1800);
	}

	function snapshot() {
		if (!list) return;
		try {
			localStorage.setItem(SNAP(list.code), JSON.stringify($state.snapshot(list)));
		} catch {}
		saveRecent({ code: list.code, name: list.name, count: list.items.length, done: list.items.filter((i) => i.done).length });
	}

	function merge(server: List) {
		const now = Date.now();
		const local = new Map((list?.items ?? []).map((i) => [i.id, i]));
		const merged = server.items.map((s) => {
			const l = local.get(s.id);
			return l && now - (touched.get(s.id) ?? 0) < 3000 ? l : s;
		});
		// itens criados aqui que ainda não chegaram ao servidor
		for (const l of list?.items ?? []) if (l.id.startsWith('tmp-') && idFor(l.id) === l.id) merged.push(l);
		list = { ...server, items: merged };
	}

	async function refresh() {
		if (!sync.online) return;
		try {
			const s = await getList(code);
			if (!s) {
				if (!list) notFound = true;
				return;
			}
			notFound = false;
			if (sync.pending === 0) merge(s);
			snapshot();
		} catch {}
	}
	function scheduleRefresh(ms = 250) {
		clearTimeout(refreshT);
		refreshT = setTimeout(refresh, ms);
	}

	onMount(() => {
		try {
			showPrices = localStorage.getItem('cesta:prices') === '1';
		} catch {}
		const c = code;
		const cached = cache.get(c);
		const start = async () => {
			if (cached) {
				list = cached;
				loading = false;
				cache.delete(c);
			} else {
				try {
					const s = await getList(c);
					if (!s) notFound = true;
					else list = s;
				} catch {
					try {
						const snap = localStorage.getItem(SNAP(c));
						if (snap) list = JSON.parse(snap);
						else notFound = true;
					} catch {
						notFound = true;
					}
				}
				loading = false;
			}
			if (list) snapshot();
		};
		void start();
		channel = listChannel(c, () => scheduleRefresh());
		const poll = setInterval(() => document.visibilityState === 'visible' && refresh(), 20000);
		const vis = () => document.visibilityState === 'visible' && scheduleRefresh(0);
		document.addEventListener('visibilitychange', vis);
		return () => {
			channel?.close();
			clearInterval(poll);
			document.removeEventListener('visibilitychange', vis);
			clearTimeout(refreshT);
			timers.forEach(clearTimeout);
		};
	});

	// Voltou a conexão: envia a fila, recarrega e avisa os outros
	let wasOnline = true;
	$effect(() => {
		const on = sync.online;
		if (on && !wasOnline) {
			flash('De volta online · sincronizando');
			void flush().then(() => {
				channel?.notify();
				scheduleRefresh(0);
			});
		} else if (!on && wasOnline) flash('Sem conexão — continue usando normalmente');
		wasOnline = on;
	});

	// Celebração ao marcar todos
	let celT: ReturnType<typeof setTimeout>;
	$effect(() => {
		const all = items.length > 0 && items.every((i) => i.done);
		if (all && !celebrated) {
			celebrated = true;
			clearTimeout(celT);
			celT = setTimeout(() => (celebrate = true), 500);
		} else if (!all && celebrated) {
			celebrated = false;
			clearTimeout(celT);
			celebrate = false;
		}
	});

	function patchLocal(id: string, patch: Partial<Item>) {
		if (!list) return;
		touched.set(id, Date.now());
		list.items = list.items.map((i) => (i.id === id ? { ...i, ...patch } : i));
		snapshot();
	}
	async function send(id: string, patch: Partial<Pick<Item, 'qty' | 'price' | 'done' | 'name'>>) {
		try {
			const r = await mutate({ fn: 'update_item', code, id, patch });
			if (r) channel?.notify();
		} catch (e) {
			flash('Não foi possível salvar. Recarregando…');
			scheduleRefresh(0);
		}
	}
	function debounced(key: string, ms: number, fn: () => void) {
		clearTimeout(timers.get(key));
		timers.set(key, setTimeout(fn, ms));
	}

	function toggle(i: Item) {
		patchLocal(i.id, { done: !i.done });
		navigator.vibrate?.(8);
		void send(i.id, { done: !i.done });
	}
	function step(i: Item, d: number) {
		const qty = Math.max(1, Math.min(999, i.qty + d));
		patchLocal(i.id, { qty });
		debounced('q' + i.id, 400, () => send(i.id, { qty }));
	}
	function priceInput(i: Item, v: string) {
		const clean = v.replace(/[^\d.,]/g, '');
		drafts[i.id] = clean;
		const price = parsePrice(clean);
		patchLocal(i.id, { price });
		debounced('p' + i.id, 700, () => send(i.id, { price }));
	}
	async function addItem() {
		if (!list) return;
		const name = newName.trim() || 'Item avulso';
		const tmp = 'tmp-' + Date.now();
		const local: Item = { id: tmp, name, qty: newQty, price: null, done: false, position: list.items.length };
		list.items = [...list.items, local];
		touched.set(tmp, Date.now());
		sheet = false;
		snapshot();
		try {
			const saved = await mutate({ fn: 'add_item', code, tmp, name, qty: newQty });
			if (saved && list) {
				list.items = list.items.map((i) => (i.id === tmp ? saved : i));
				touched.set(saved.id, Date.now());
				channel?.notify();
			}
		} catch {
			flash('Não foi possível adicionar o item');
		}
	}
	async function copyCode() {
		try {
			await navigator.clipboard.writeText(code);
			flash('Código copiado');
		} catch {
			flash(`Código: ${code}`);
		}
	}
	function togglePrices() {
		showPrices = !showPrices;
		try {
			localStorage.setItem('cesta:prices', showPrices ? '1' : '0');
		} catch {}
	}
</script>

<svelte:head><title>{list?.name ?? 'Lista'} · Cesta</title></svelte:head>

{#if notFound && !loading}
	<main class="nf">
		<span class="nf-ico"><Icon name="alert" size={40} stroke={1.8} color="var(--danger)" /></span>
		<h1>Lista não encontrada</h1>
		<p>Não existe lista com o código <b class="mono">{code}</b>. Confira com quem compartilhou ou peça um novo código.</p>
		<a class="btn-primary" href="/">Voltar ao início</a>
	</main>
{:else}
	<header class="glass head">
		<div class="row1">
			<div class="title">
				<div class={['sync', { 'off': status === 'off' }]} role="status">
					{#if loading}<span class="spin"></span>Entrando na lista…
					{:else if status === 'off'}<Icon name="wifiOff" size={13} />Offline · salvo no aparelho
					{:else if status === 'sync'}<span class="spin"></span>Sincronizando…
					{:else}<span class="dot"></span>Sincronizado{/if}
				</div>
				{#if loading}<div class="sk" style="width:200px;height:24px;border-radius:8px;margin-top:5px"></div>
				{:else}<h1>{list?.name}</h1>{/if}
			</div>
			<button class={['tg', { 'on': showPrices }]} onclick={togglePrices} aria-pressed={showPrices} aria-label="Mostrar valores">
				<Icon name="dollar" size={18} stroke={2} />Valores
			</button>
		</div>
		<div class="row2">
			<button class="code" onclick={copyCode} aria-label="Copiar código da lista">
				<span class="mono">{prettyCode(code)}</span><Icon name="copy" size={15} stroke={2} color="var(--accentText)" />
			</button>
			<div class="prog">
				{#if loading}
					<div class="sk" style="width:70px;height:12px;border-radius:6px;margin-bottom:8px"></div>
					<div class="sk" style="height:6px;border-radius:999px"></div>
				{:else}
					<div class="prog-t"><b>{done.length} de {items.length}</b><span>no carrinho</span></div>
					<div class="track"><div style:width={(items.length ? (done.length / items.length) * 100 : 0) + '%'}></div></div>
				{/if}
			</div>
		</div>
	</header>

	<main class="pg">
		{#if loading}
			<div class="sk" style="width:96px;height:14px;border-radius:6px;margin:0 4px 16px"></div>
			<div class="list">
				{#each [52, 38, 60, 44, 34, 56, 40] as w, i (i)}
					<div class="card skrow">
						<div class="sk" style="width:28px;height:28px;border-radius:9px"></div>
						<div class="sk" style="height:14px;border-radius:7px;width:{w}%"></div>
						<div style="flex:1"></div>
						<div class="sk" style="width:96px;height:36px;border-radius:999px"></div>
					</div>
				{/each}
			</div>
		{:else}
			<div class="sec"><h2 class="section-title">A comprar</h2><span>{plural(pending.length, 'item', 'itens')}</span></div>
			{#if !pending.length}<div class="dashed">Tudo no carrinho. Bom trabalho!</div>{/if}
			<div class="list">
				{#each pending as i (i.id)}
					<div class="card item">
						<div class="item-row">
							<button class="cbx" onclick={() => toggle(i)} aria-label={`Marcar ${i.name}`}><span class="box"></span></button>
							<div class="name">{i.name}</div>
							<div class="stepper">
								<button onclick={() => step(i, -1)} disabled={i.qty <= 1} aria-label={`Diminuir ${i.name}`}>–</button>
								<span>{i.qty}</span>
								<button class="plus" onclick={() => step(i, 1)} aria-label={`Aumentar ${i.name}`}>+</button>
							</div>
						</div>
						<div class={['price', { 'open': showPrices }]}>
							<div class="price-in">
								<label>
									Preço un.
									<span class="pbox">R$
										<input
											value={drafts[i.id] ?? priceText(i.price)}
											oninput={(e) => priceInput(i, e.currentTarget.value)}
											onblur={() => delete drafts[i.id]}
											inputmode="decimal"
											placeholder="0,00"
											aria-label={`Preço de ${i.name}`}
											tabindex={showPrices ? 0 : -1}
										/>
									</span>
								</label>
								<div class="subt"><small>Subtotal</small><b>{brl(sub(i))}</b></div>
							</div>
						</div>
					</div>
				{/each}
			</div>

			<div class="sec" style="margin-top:28px"><h2 class="section-title" style="color:var(--accentText)">No carrinho</h2><span>{plural(done.length, 'item', 'itens')}</span></div>
			<div class="list tight">
				{#each done as i (i.id)}
					<div class="doneit">
						<button class="cbx" onclick={() => toggle(i)} aria-label={`Desmarcar ${i.name}`}>
							<span class="box on"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" stroke="var(--onAccent)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="30" style="animation:draw .35s .08s ease-out both" /></svg></span>
						</button>
						<div class="dn"><div>{i.name}</div><small>Qtd. {i.qty}</small></div>
						<div class={['ds', { 'show': showPrices }]}>{brl(sub(i))}</div>
					</div>
				{/each}
			</div>
		{/if}
	</main>

	{#if !loading}
		<button class="fab" onclick={() => { newName = ''; newQty = 1; sheet = true; }} aria-label="Adicionar item avulso"><Icon name="plus" size={24} stroke={2.4} /></button>
	{/if}

	<footer class="foot">
		<div>
			<small>Total geral</small>
			{#if loading}<div class="sk" style="width:150px;height:28px;border-radius:8px;margin:6px 0 4px"></div>
			{:else}<div class="big">{brl(tTotal.current)}</div>{/if}
		</div>
		<div class="r">
			<small>Total no carrinho</small>
			{#if loading}<div class="sk" style="width:84px;height:16px;border-radius:6px;margin:6px 0 4px auto"></div>
			{:else}<div class="cart">{brl(tCart.current)}</div>{/if}
		</div>
	</footer>
{/if}

{#if sheet}
	<button class="overlay" onclick={() => (sheet = false)} aria-label="Fechar"></button>
	<form class="sheet" onsubmit={(e) => { e.preventDefault(); void addItem(); }}>
		<div class="handle"></div>
		<h3>Item avulso</h3>
		<label for="nn">Nome do item</label>
		<!-- svelte-ignore a11y_autofocus -->
		<input id="nn" class="field" style="height:48px" bind:value={newName} maxlength="120" placeholder="Ex.: Queijo muçarela" autofocus />
		<div class="qrow">
			<span>Quantidade</span>
			<div class="stepper">
				<button type="button" onclick={() => (newQty = Math.max(1, newQty - 1))} aria-label="Diminuir">–</button>
				<span>{newQty}</span>
				<button type="button" class="plus" onclick={() => (newQty = Math.min(999, newQty + 1))} aria-label="Aumentar">+</button>
			</div>
		</div>
		<button class="btn-primary" type="submit" style="box-shadow:none">Adicionar à lista</button>
	</form>
{/if}

{#if celebrate}
	<div class="overlay soft"></div>
	<div class="confetti" aria-hidden="true">
		{#each confetti as c, i (i)}
			<span style="left:{c.x}%;width:{c.w}px;height:{c.h}px;border-radius:{c.r};background:{c.c};animation-duration:{c.d}s;animation-delay:{c.dl}s"></span>
		{/each}
	</div>
	<div class="modal" role="dialog" aria-modal="true" aria-labelledby="cel">
		<span class="cel-ico"><Icon name="basketCheck" size={32} stroke={2} color="var(--accentText)" /></span>
		<h2 id="cel">Compra concluída!</h2>
		<p class="msub">Todos os {items.length} itens estão no carrinho.</p>
		<div class="tg-lbl">Total gasto</div>
		<div class="spent">{brl(cart)}</div>
		<div class="stats">
			<div><b>{items.length}</b><small>itens</small></div>
			<div><b>{units}</b><small>unidades</small></div>
			<div><b>{brl(items.length ? cart / items.length : 0)}</b><small>por item</small></div>
		</div>
		{#if unpriced}<p class="warn">{unpriced === 1 ? '1 item sem preço não entrou no total.' : `${unpriced} itens sem preço não entraram no total.`}</p>{/if}
		<button class="btn-primary" style="margin-top:20px" onclick={() => goto('/')}>Finalizar compra</button>
		<button class="ghost" onclick={() => (celebrate = false)}>Voltar à lista</button>
	</div>
{/if}

<Toast message={toast.msg} on={toast.on} />

<style>
	.head { position: sticky; top: 0; z-index: 10; padding: calc(20px + env(safe-area-inset-top)) 20px 16px; }
	.row1 { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
	.title { min-width: 0; }
	.title h1 { margin: 2px 0 0; font-size: 22px; font-weight: 700; letter-spacing: -0.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.sync { display: flex; align-items: center; gap: 6px; height: 18px; font-size: 12px; font-weight: 500; color: var(--muted); }
	.sync.off { color: var(--warn); }
	.dot { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 3px rgba(var(--acR), 0.18); }
	.spin { width: 10px; height: 10px; border-radius: 50%; border: 1.6px solid currentColor; border-right-color: transparent; animation: spin 0.7s linear infinite; }
	.tg { display: flex; align-items: center; gap: 6px; height: 40px; padding: 0 14px 0 10px; border-radius: 999px; border: 1px solid var(--border); background: var(--surface); font-size: 13px; font-weight: 600; white-space: nowrap; flex: none; transition: all 0.25s; }
	.tg.on { background: var(--accent); border-color: var(--accent); color: var(--onAccent); }
	.row2 { display: flex; align-items: center; gap: 12px; margin-top: 14px; }
	.code { display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 12px; border-radius: 12px; border: 0; background: var(--surface); box-shadow: 0 1px 2px rgba(var(--shR), 0.06); }
	.code .mono { font-size: 14px; font-weight: 600; letter-spacing: 0.12em; }
	.prog { flex: 1; }
	.prog-t { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 6px; }
	.prog-t span { color: var(--muted); }
	.track { height: 6px; border-radius: 999px; background: var(--track); overflow: hidden; }
	.track div { height: 100%; background: var(--accent); border-radius: 999px; transition: width 0.5s cubic-bezier(0.2, 0.8, 0.2, 1); }
	.pg { padding: 20px 20px 190px; }
	.sec { display: flex; align-items: baseline; justify-content: space-between; margin: 0 4px 12px; font-size: 13px; color: var(--muted2); }
	.list { display: flex; flex-direction: column; gap: 10px; }
	.list.tight { gap: 8px; }
	.skrow { height: 64px; display: flex; align-items: center; gap: 14px; padding: 0 14px; }
	.dashed { border: 1.5px dashed var(--dash); border-radius: 20px; padding: 18px; text-align: center; font-size: 14px; color: var(--muted); margin-bottom: 10px; }
	.item { padding: 10px 12px 10px 6px; animation: rise 0.4s cubic-bezier(0.2, 0.8, 0.2, 1); }
	.item-row { display: flex; align-items: center; gap: 6px; }
	.cbx { width: 44px; height: 44px; border: 0; background: none; padding: 0; display: flex; align-items: center; justify-content: center; flex: none; }
	.box { width: 28px; height: 28px; border-radius: 9px; border: 2px solid var(--cb); display: flex; align-items: center; justify-content: center; }
	.box.on { border: 0; background: var(--accent); animation: pop 0.35s ease-out; }
	.name { flex: 1; min-width: 0; font-size: 16px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.price { max-height: 0; opacity: 0; overflow: hidden; transition: max-height 0.38s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.3s; }
	.price.open { max-height: 80px; opacity: 1; }
	.price-in { display: flex; align-items: center; justify-content: space-between; margin: 8px 0 2px 50px; padding-top: 10px; border-top: 1px solid var(--hair); }
	.price-in label { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--muted); }
	.pbox { display: flex; align-items: center; gap: 4px; background: var(--bg); border-radius: 10px; padding: 0 10px; height: 34px; font-size: 13px; }
	.pbox input { width: 64px; border: 0; background: none; font-size: 16px; font-weight: 600; padding: 4px 2px; }
	.pbox input:focus { outline: none; }
	.pbox:focus-within { box-shadow: 0 0 0 2px var(--accentText); }
	.subt { text-align: right; }
	.subt small { display: block; font-size: 11px; color: var(--muted); }
	.subt b { font-size: 15px; }
	.doneit { background: rgba(var(--sfR), 0.6); border-radius: 20px; padding: 8px 12px 8px 6px; display: flex; align-items: center; gap: 6px; animation: rise 0.4s cubic-bezier(0.2, 0.8, 0.2, 1); }
	.dn { flex: 1; min-width: 0; opacity: 0.55; }
	.dn div { font-size: 16px; font-weight: 500; text-decoration: line-through; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.dn small { font-size: 13px; color: var(--muted3); }
	.ds { font-size: 14px; font-weight: 600; color: var(--muted2); opacity: 0; transition: opacity 0.3s; padding-right: 4px; }
	.ds.show { opacity: 1; }
	.fab { position: fixed; z-index: 21; right: max(20px, calc(50% - 220px)); bottom: calc(132px + env(safe-area-inset-bottom)); width: 58px; height: 58px; border-radius: 20px; border: 0; background: var(--accent); color: var(--onAccent); box-shadow: 0 10px 24px rgba(var(--acR), 0.35); display: flex; align-items: center; justify-content: center; animation: pop 0.35s ease-out; }
	.foot { position: fixed; z-index: 20; left: 0; right: 0; bottom: 0; max-width: 480px; margin: 0 auto; padding: 18px 24px calc(22px + env(safe-area-inset-bottom)); background: var(--surface); border-radius: 28px 28px 0 0; box-shadow: 0 -10px 30px rgba(var(--shR), 0.07); display: flex; align-items: flex-end; justify-content: space-between; }
	.foot small { font-size: 12px; font-weight: 500; color: var(--muted); }
	.big { font-size: 32px; font-weight: 700; letter-spacing: -0.02em; line-height: 38px; }
	.r { text-align: right; }
	.cart { font-size: 17px; font-weight: 600; color: var(--accentText); line-height: 26px; }
	.sheet { position: fixed; z-index: 41; left: 0; right: 0; bottom: 0; max-width: 480px; margin: 0 auto; background: var(--surface); border-radius: 28px 28px 0 0; padding: 12px 20px calc(24px + env(safe-area-inset-bottom)); animation: sheet 0.35s cubic-bezier(0.2, 0.8, 0.2, 1); }
	@keyframes sheet { from { transform: translateY(100%); } to { transform: none; } }
	.handle { width: 40px; height: 5px; border-radius: 999px; background: var(--border); margin: 0 auto 16px; }
	.sheet h3 { margin: 0 0 14px; font-size: 18px; }
	.sheet label { display: block; font-size: 12px; color: var(--muted); margin-bottom: 6px; }
	.qrow { display: flex; align-items: center; justify-content: space-between; margin: 16px 0 20px; font-size: 15px; font-weight: 500; }
	.overlay.soft { background: rgba(var(--bgR), 0.55); }
	.confetti { position: fixed; z-index: 42; inset: 0 0 auto 0; height: 600px; overflow: hidden; pointer-events: none; }
	.confetti span { position: absolute; top: 0; opacity: 0; animation-name: fall; animation-timing-function: cubic-bezier(0.25, 0.6, 0.4, 1); animation-fill-mode: forwards; }
	@keyframes fall { 0% { opacity: 0; transform: translateY(-30px) rotate(0); } 10% { opacity: 1; } 100% { opacity: 0; transform: translateY(560px) rotate(540deg); } }
	.cel-ico { width: 64px; height: 64px; border-radius: 50%; background: var(--tint); display: inline-flex; align-items: center; justify-content: center; animation: pop 0.5s ease-out; }
	.modal h2 { margin: 14px 0 0; font-size: 22px; letter-spacing: -0.02em; }
	.msub { margin: 4px 0 0; font-size: 14px; color: var(--muted); }
	.tg-lbl { margin-top: 22px; font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted2); }
	.spent { font-size: 42px; font-weight: 700; letter-spacing: -0.03em; line-height: 50px; }
	.stats { display: flex; margin-top: 16px; border-top: 1px solid var(--hair); padding-top: 14px; }
	.stats div { flex: 1; }
	.stats div + div { border-left: 1px solid var(--hair); }
	.stats b { display: block; font-size: 18px; }
	.stats small { font-size: 12px; color: var(--muted); }
	.warn { margin: 12px 0 0; font-size: 12px; color: var(--warn); }
	.ghost { margin-top: 6px; width: 100%; height: 48px; border: 0; background: none; color: var(--accentText); font-size: 15px; font-weight: 600; }
	.nf { min-height: 100dvh; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 24px; gap: 4px; }
	.nf-ico { width: 88px; height: 88px; border-radius: 50%; background: var(--dangerTint); display: inline-flex; align-items: center; justify-content: center; margin-bottom: 12px; }
	.nf h1 { margin: 0; font-size: 22px; }
	.nf p { margin: 6px 0 24px; max-width: 300px; font-size: 14px; line-height: 21px; color: var(--muted); }
	.nf .mono { letter-spacing: 0.08em; }
</style>
