<script lang="ts">
	import { goto } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import Grip from '#lib/components/Grip.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { parseItems } from '#lib/parse.ts';
	import { createList, sync } from '#lib/api.svelte.ts';
	import { saveRecent } from '#lib/recent.ts';
	import { plural } from '#lib/format.ts';

	type Row = { id: number; name: string; qty: number };
	const ROW = 74;

	let step = $state<1 | 2 | 3>(1);
	let name = $state('');
	let text = $state('');
	let rows = $state<Row[]>([]);
	let openId = $state<number | null>(null);
	let swipe = $state<{ id: number; dx: number } | null>(null);
	let drag = $state<{ id: number; from: number; dy: number } | null>(null);
	let saving = $state(false);
	let code = $state('');
	let copied = $state(false);
	let toast = $state({ msg: '', on: false });
	let g: { type: 'swipe' | 'drag'; id: number; x0: number; y0: number; base: number; from: number } | null = null;
	let tt: ReturnType<typeof setTimeout>;

	const chips = $derived(parseItems(text));
	const active = $derived(rows.filter((r) => r.qty > 0).length);
	const zero = $derived(rows.length - active);
	const dragTo = $derived(drag ? Math.max(0, Math.min(rows.length - 1, drag.from + Math.round(drag.dy / ROW))) : -1);

	function flash(msg: string) {
		clearTimeout(tt);
		toast = { msg, on: true };
		tt = setTimeout(() => (toast.on = false), 1800);
	}

	function next() {
		if (!chips.length) return;
		rows = chips.map((c, i) => ({ id: i + 1, name: c.name, qty: c.qty }));
		openId = null;
		step = 2;
		scrollTo({ top: 0 });
	}

	function shiftOf(k: number, id: number) {
		if (!drag) return 0;
		if (drag.id === id) return drag.dy;
		if (drag.from < k && k <= dragTo) return -ROW;
		if (dragTo <= k && k < drag.from) return ROW;
		return 0;
	}
	function dxOf(id: number) {
		if (swipe && swipe.id === id) return swipe.dx;
		return openId === id ? -96 : 0;
	}
	function setQty(id: number, d: number) {
		rows = rows.map((r) => (r.id === id ? { ...r, qty: Math.max(0, Math.min(999, r.qty + d)) } : r));
	}
	function remove(id: number) {
		rows = rows.filter((r) => r.id !== id);
		openId = null;
	}

	function swDown(e: PointerEvent, id: number) {
		if ((e.target as HTMLElement).closest('button')) return;
		g = { type: 'swipe', id, x0: e.clientX, y0: e.clientY, base: dxOf(id), from: 0 };
		(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
	}
	function dragDown(e: PointerEvent, id: number, k: number) {
		e.stopPropagation();
		g = { type: 'drag', id, x0: e.clientX, y0: e.clientY, base: 0, from: k };
		((e.currentTarget as HTMLElement).parentElement as HTMLElement).setPointerCapture?.(e.pointerId);
		drag = { id, from: k, dy: 0 };
		openId = null;
		navigator.vibrate?.(10);
	}
	function move(e: PointerEvent, id: number) {
		if (!g || g.id !== id) return;
		if (g.type === 'swipe') swipe = { id, dx: Math.max(-220, Math.min(0, g.base + e.clientX - g.x0)) };
		else drag = { id, from: g.from, dy: e.clientY - g.y0 };
	}
	function up() {
		const cur = g;
		g = null;
		if (!cur) return;
		if (cur.type === 'swipe') {
			const dx = swipe?.dx ?? 0;
			swipe = null;
			if (dx < -170) remove(cur.id);
			else openId = dx < -48 ? cur.id : null;
		} else if (drag) {
			const to = dragTo;
			const arr = rows.slice();
			const [it] = arr.splice(drag.from, 1);
			arr.splice(to, 0, it);
			rows = arr;
			drag = null;
		}
	}

	async function finish() {
		if (!active || saving) return;
		if (!sync.online) {
			flash('Sem conexão — conecte-se para criar a lista');
			return;
		}
		saving = true;
		try {
			const items = rows.filter((r) => r.qty > 0).map((r) => ({ name: r.name, qty: r.qty }));
			code = await createList(name.trim(), items);
			saveRecent({ code, name: name.trim() || 'Nova lista', count: items.length, done: 0 });
			step = 3;
		} catch {
			flash(sync.online ? 'Não foi possível criar a lista. Tente de novo.' : 'Sem conexão — tente de novo');
		} finally {
			saving = false;
		}
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(code);
			copied = true;
			flash('Código copiado');
		} catch {
			flash(`Código: ${code}`);
		}
	}
	async function share() {
		const url = `${location.origin}/?codigo=${code}`;
		const t = `Entre na minha lista "${name.trim() || 'Nova lista'}" no Cesta com o código ${code}: ${url}`;
		try {
			if (navigator.share) return await navigator.share({ text: t });
			await navigator.clipboard.writeText(t);
			flash('Convite copiado para compartilhar');
		} catch {}
	}
</script>

<header class="glass head">
	{#if step === 1}
		<a class="ib" href="/" aria-label="Voltar ao início"><Icon name="back" size={22} /></a>
	{:else}
		<button class="ib" onclick={() => (step = 1)} aria-label="Voltar"><Icon name="back" size={22} /></button>
	{/if}
	<div class="ht">
		<h1>{step === 1 ? 'Nova lista' : 'Quantidades'}</h1>
		<div>Passo {step === 1 ? 1 : 2} de 2</div>
	</div>
	<div class="bars"><span></span><span class={{ on: step > 1 }}></span></div>
</header>

{#if step === 1}
	<main class="pg">
		<label class="lbl" for="ln">Nome da lista <span>(opcional)</span></label>
		<input id="ln" class="field" style="height:52px" bind:value={name} maxlength="80" placeholder="Ex.: Compras da semana" />

		<div class="lbl-row">
			<label class="lbl" for="lt" style="margin:0">Itens, um por linha</label>
			{#if text}<button class="link" onclick={() => (text = '')}>Limpar</button>{/if}
		</div>
		<textarea id="lt" class="field ta" bind:value={text} placeholder={'Arroz\nFeijão\n2 café\nLeite x6\n…'}></textarea>
		<div class="hint"><Icon name="bulb" size={15} stroke={2} color="var(--accentText)" style="flex:none;margin-top:1px" />Pode colar do WhatsApp: marcadores (–, •) são ignorados e quantidades como "2 café" ou "leite x6" são reconhecidas.</div>

		<div class="prev-head">
			<h2 class="section-title">Prévia</h2>
			<span class="count">{plural(chips.length, 'item', 'itens')}</span>
		</div>
		{#if chips.length}
			<div class="chips">
				{#each chips as c, i (i)}
					<span class="chip">{c.name}{#if c.qty > 1}<b>×{c.qty}</b>{/if}</span>
				{/each}
			</div>
		{:else}
			<div class="dashed">Os itens aparecem aqui enquanto você digita.</div>
		{/if}
	</main>
	<div class="bottom-bar">
		<button class="btn-primary" onclick={next} disabled={!chips.length}>Continuar <Icon name="arrow" size={18} /></button>
	</div>
{:else}
	<main class="pg">
		<div class="tips">
			<span><Grip /> Segure e arraste para reordenar</span>
			<span><Icon name="left" size={14} color="var(--danger)" /> Deslize para excluir</span>
		</div>
		<div class="rows">
			{#each rows as r, k (r.id)}
				<div class="row" style:transform={`translateY(${shiftOf(k, r.id)}px)`} style:transition={drag?.id === r.id ? 'none' : 'transform .22s ease'} style:z-index={drag?.id === r.id ? 5 : 1}>
					<div class="del" style:opacity={dxOf(r.id) < 0 ? 1 : 0}>
						<button onclick={() => remove(r.id)} aria-label={`Excluir ${r.name}`}><Icon name="trash" size={20} stroke={2} />Excluir</button>
					</div>
					<div
					 class={['rcard', { 'dragging': drag?.id === r.id }]}
						role="group"
						aria-label={r.name}
					
						style:transform={`translateX(${dxOf(r.id)}px) scale(${drag?.id === r.id ? 1.03 : 1})`}
						style:transition={swipe?.id === r.id ? 'none' : 'transform .3s cubic-bezier(.2,.8,.2,1), box-shadow .2s'}
						onpointerdown={(e) => swDown(e, r.id)}
						onpointermove={(e) => move(e, r.id)}
						onpointerup={up}
						onpointercancel={up}
					>
						<span class="grip" onpointerdown={(e) => dragDown(e, r.id, k)} aria-hidden="true"><Grip /></span>
						<div class={['rname', { 'zero': r.qty === 0 }]}>{r.name}</div>
						<div class="stepper">
							<button onclick={() => setQty(r.id, -1)} disabled={r.qty <= 0} aria-label={`Diminuir ${r.name}`}>–</button>
							<span class={{ 'zero': r.qty === 0 }}>{r.qty}</span>
							<button class="plus" onclick={() => setQty(r.id, 1)} aria-label={`Aumentar ${r.name}`}>+</button>
						</div>
					</div>
				</div>
			{/each}
		</div>
		{#if !rows.length}<div class="dashed">Todos os itens foram excluídos. Volte e adicione itens.</div>{/if}
	</main>
	<div class="bottom-bar">
		<div class="sum">{plural(active, 'item', 'itens')}{zero ? ` · ${zero} com 0 não ${zero === 1 ? 'entra' : 'entram'}` : ''}</div>
		<button class="btn-primary" onclick={finish} disabled={!active || saving}>
			{#if saving}<span class="spinner"></span>Criando lista…{:else}Concluir lista{/if}
		</button>
	</div>
{/if}

{#if step === 3}
	<div class="overlay"></div>
	<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">
		<span class="ok"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="var(--accentText)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="30" style="animation:draw .45s .25s ease-out both" /></svg></span>
		<h2 id="mt">Lista criada!</h2>
		<p class="sub">{name.trim() || 'Nova lista'} · {plural(active, 'item', 'itens')}</p>
		<div class="code-lbl">Código da lista</div>
		<div class="tiles" aria-label={`Código ${code}`}>
			{#each code.split('') as ch, i (i)}
				<span class="tile mono" style:animation-delay={0.15 + i * 0.07 + 's'}>{ch}</span>
			{/each}
		</div>
		<p class="note">Quem tiver o código entra na mesma lista e vê as alterações ao vivo.</p>
		<div class="acts">
			<button class="btn-secondary" onclick={copy}><Icon name={copied ? 'check' : 'copy'} size={18} color="var(--accentText)" />{copied ? 'Copiado' : 'Copiar'}</button>
			<button class="btn-secondary" onclick={share}><Icon name="share" size={18} color="var(--accentText)" />Compartilhar</button>
		</div>
		<button class="btn-primary go" onclick={() => goto(`/l/${code}`, { replaceState: true })}>Ir para compras <Icon name="arrow" size={18} /></button>
	</div>
{/if}

<Toast message={toast.msg} on={toast.on} />

<style>
	.head { position: sticky; top: 0; z-index: 10; display: flex; align-items: center; gap: 6px; padding: calc(16px + env(safe-area-inset-top)) 16px 12px; }
	.ib { width: 44px; height: 44px; border-radius: 14px; border: 0; background: none; display: flex; align-items: center; justify-content: center; color: var(--fg); }
	.ht { flex: 1; }
	.ht h1 { margin: 0; font-size: 20px; letter-spacing: -0.02em; }
	.ht div { font-size: 12px; color: var(--muted); margin-top: 1px; }
	.bars { display: flex; gap: 4px; padding-right: 6px; }
	.bars span { width: 22px; height: 5px; border-radius: 999px; background: var(--accent); transition: background 0.3s; }
	.bars span:last-child:not(.on) { background: var(--border); }
	.pg { padding: 20px 20px 150px; animation: fade 0.3s; }
	.lbl { display: block; font-size: 13px; font-weight: 600; color: var(--muted3); margin: 0 4px 8px; }
	.lbl span { font-weight: 400; color: var(--muted); }
	.lbl-row { display: flex; align-items: baseline; justify-content: space-between; margin: 22px 4px 8px; }
	.link { border: 0; background: none; padding: 6px 0; font-size: 13px; font-weight: 500; color: var(--accentText); }
	.ta { height: 236px; resize: none; border-radius: 20px; padding: 14px 16px; line-height: 25px; display: block; }
	.hint { display: flex; gap: 8px; margin: 10px 4px 0; font-size: 12px; line-height: 17px; color: var(--muted); }
	.prev-head { display: flex; align-items: center; justify-content: space-between; margin: 26px 4px 12px; }
	.count { font-size: 13px; font-weight: 600; color: var(--accentText); background: var(--tint); padding: 5px 10px; border-radius: 999px; }
	.chips { display: flex; flex-wrap: wrap; gap: 8px; }
	.chip { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 14px; border-radius: 999px; background: var(--surface); box-shadow: 0 1px 2px rgba(var(--shR), 0.06), 0 0 0 1px rgba(var(--shR), 0.05); font-size: 14px; font-weight: 500; animation: fade 0.25s; }
	.chip b { font-size: 12px; color: var(--accentText); }
	.dashed { border: 1.5px dashed var(--dash); border-radius: 18px; padding: 18px; text-align: center; font-size: 14px; color: var(--muted); }
	.tips { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 0 4px 14px; font-size: 12px; color: var(--muted); }
	.tips span { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); }
	.tips :global(svg) { color: var(--grip); }
	.rows { position: relative; }
	.row { position: relative; height: 64px; margin-bottom: 10px; }
	.del { position: absolute; inset: 0; border-radius: 18px; background: var(--dangerFill); display: flex; justify-content: flex-end; }
	.del button { width: 96px; height: 64px; border: 0; background: none; color: #fff; font-size: 12px; font-weight: 600; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; }
	.rcard { position: absolute; inset: 0; background: var(--surface); border-radius: 18px; display: flex; align-items: center; gap: 4px; padding: 0 10px 0 2px; touch-action: pan-y; user-select: none; box-shadow: 0 1px 2px rgba(var(--shR), 0.04), 0 8px 24px rgba(var(--shR), 0.05); }
	.rcard.dragging { box-shadow: 0 18px 36px rgba(var(--shR), 0.18); }
	.grip { width: 36px; height: 64px; display: flex; align-items: center; justify-content: center; cursor: grab; touch-action: none; flex: none; color: var(--grip); }
	.rname { flex: 1; min-width: 0; font-size: 16px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: opacity 0.25s; }
	.zero { opacity: 0.4; }
	.sum { text-align: center; font-size: 12px; color: var(--muted); margin-bottom: 10px; }
	.spinner { width: 16px; height: 16px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: spin 0.7s linear infinite; }
	.ok { width: 60px; height: 60px; border-radius: 50%; background: var(--tint); display: inline-flex; align-items: center; justify-content: center; animation: pop 0.5s ease-out; }
	.modal h2 { margin: 14px 0 0; font-size: 22px; letter-spacing: -0.02em; }
	.sub { margin: 4px 0 0; font-size: 14px; color: var(--muted); }
	.code-lbl { margin: 22px 0 8px; font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted2); }
	.tiles { display: flex; justify-content: center; gap: 8px; perspective: 400px; }
	.tile { width: 44px; height: 58px; border-radius: 14px; background: var(--tileBg); border: 1.5px solid var(--tileBd); display: flex; align-items: center; justify-content: center; font-size: 28px; font-weight: 700; color: var(--accentText); animation: tile 0.45s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
	@keyframes tile { from { opacity: 0; transform: translateY(12px) rotateX(60deg); } to { opacity: 1; transform: none; } }
	.note { margin: 12px auto 0; max-width: 280px; font-size: 13px; line-height: 19px; color: var(--muted); }
	.acts { display: flex; gap: 10px; margin-top: 20px; }
	.go { margin-top: 10px; }
</style>
