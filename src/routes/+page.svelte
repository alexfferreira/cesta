<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import { getList, sync } from '#lib/api.svelte.ts';
	import { configured } from '#lib/supabase.ts';
	import { loadRecent, clearRecent, saveRecent, type Recent } from '#lib/recent.ts';
	import { cleanCode, CODE_RE, relDay, plural } from '#lib/format.ts';
	import { currentTheme, setTheme } from '#lib/theme.ts';
	import { cache } from '#lib/cache.ts';

	let code = $state('');
	let focused = $state(false);
	let checking = $state(false);
	let error = $state<'' | 'notfound' | 'offline' | 'invalid'>('');
	let recent = $state<Recent[]>([]);
	let theme = $state<'light' | 'dark'>('light');

	const h = new Date().getHours();
	const greeting = h < 12 ? 'Bom dia!' : h < 18 ? 'Boa tarde!' : 'Boa noite!';

	onMount(() => {
		recent = loadRecent();
		theme = currentTheme();
		const q = new URLSearchParams(location.search).get('codigo');
		if (q) {
			code = cleanCode(q);
			if (code.length === 6) void enter();
		}
	});

	const boxes = $derived(
		Array.from({ length: 6 }, (_, i) => ({
			ch: code[i] ?? '',
			active: focused && (i === code.length || (code.length === 6 && i === 5)),
			caret: focused && i === code.length
		}))
	);

	function onInput(e: Event) {
		const el = e.currentTarget as HTMLInputElement;
		code = cleanCode(el.value);
		el.value = code;
		error = '';
	}

	async function enter() {
		if (code.length < 6 || checking) return;
		if (!CODE_RE.test(code)) {
			error = 'invalid';
			return;
		}
		if (!sync.online) {
			error = 'offline';
			return;
		}
		checking = true;
		error = '';
		try {
			const list = await getList(code);
			if (!list) {
				error = 'notfound';
				return;
			}
			cache.set(list.code, list);
			saveRecent({ code: list.code, name: list.name, count: list.items.length, done: list.items.filter((i) => i.done).length });
			await goto(`/l/${list.code}`);
		} catch {
			error = sync.online ? 'notfound' : 'offline';
		} finally {
			checking = false;
		}
	}

	function toggleTheme() {
		theme = theme === 'dark' ? 'light' : 'dark';
		setTheme(theme);
	}
</script>

<main class="home">
	<div class="top">
		<div class="brand">
			<span class="logo"><Icon name="basketCheck" size={20} color="var(--onAccent)" /></span>
			<span>Cesta</span>
		</div>
		<button class="icon-btn" onclick={toggleTheme} aria-label={theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}>
			<Icon name={theme === 'dark' ? 'sun' : 'moon'} size={20} />
		</button>
	</div>

	<h1>{greeting}</h1>
	<p class="lead">O que vamos comprar hoje?</p>

	{#if !configured}
		<div class="setup" role="alert">
			Configure <b>VITE_SUPABASE_URL</b> e <b>VITE_SUPABASE_ANON_KEY</b> nas variáveis de ambiente para o app funcionar.
		</div>
	{/if}

	<section class="card join">
		<h2>Entrar em uma lista</h2>
		<p>Digite o código de 6 caracteres que compartilharam com você.</p>
		<form
			onsubmit={(e) => {
				e.preventDefault();
				void enter();
			}}
		>
			<div class={['boxes', { 'shake': !!error }]}>
				{#each boxes as b, i (i)}
					<div class={['box', { 'filled': !!b.ch, 'active': b.active && !error, 'err': !!error }]}>
						{#if b.ch}<span class="ch">{b.ch}</span>{/if}
						{#if b.caret}<span class="caret"></span>{/if}
					</div>
				{/each}
				<input
					value={code}
					oninput={onInput}
					onfocus={() => (focused = true)}
					onblur={() => (focused = false)}
					maxlength="6"
					autocomplete="one-time-code"
					autocapitalize="characters"
					spellcheck="false"
					enterkeyhint="go"
					aria-label="Código da lista, 6 caracteres"
					aria-invalid={!!error}
				/>
			</div>

			{#if error}
				<div class="err-box" role="alert">
					<Icon name="alert" size={18} color="var(--danger)" style="flex:none;margin-top:1px" />
					<div>
						{#if error === 'offline'}
							<b class="et">Sem conexão</b>
							<span>Conecte-se à internet para entrar em uma lista nova.</span>
						{:else if error === 'invalid'}
							<b class="et">Código inválido</b>
							<span>Os códigos usam letras e números, sem I, L, O, 0 e 1.</span>
						{:else}
							<b class="et">Lista não encontrada</b>
							<span>Não existe lista com o código <b class="mono">{code}</b>. Confira com quem compartilhou ou peça um novo código.</span>
						{/if}
					</div>
				</div>
			{/if}

			<button class="btn-primary enter" type="submit" disabled={code.length < 6 || checking || !configured}>
				{#if checking}<span class="spinner"></span>Procurando lista…{:else if error}Tentar novamente{:else}Entrar <Icon name="arrow" size={18} />{/if}
			</button>
		</form>
	</section>

	<div class="rec-head">
		<h2 class="section-title">Listas recentes</h2>
		{#if recent.length}
			<button class="link" onclick={() => { clearRecent(); recent = []; }}>Limpar</button>
		{/if}
	</div>

	{#if recent.length}
		<div class="recents">
			{#each recent as r (r.code)}
				<a class="card rc" href={`/l/${r.code}`}>
					<div class="rc-top">
						<div class="rc-main">
							<div class="rc-name">{r.name}</div>
							<div class="rc-meta">{relDay(r.at)} · {plural(r.count, 'item', 'itens')}</div>
						</div>
						<span class="code-chip mono">{r.code}</span>
						<Icon name="chev" size={18} color="var(--faint)" />
					</div>
					<div class="rc-prog">
						<div class="track"><div style:width={(r.count ? (r.done / r.count) * 100 : 0) + '%'}></div></div>
						<span>{r.done} de {r.count}</span>
					</div>
				</a>
			{/each}
		</div>
	{:else}
		<div class="empty">
			<span class="empty-ico"><Icon name="basket" size={42} stroke={1.6} color="var(--accentText)" /></span>
			<h3>Nenhuma lista por aqui ainda</h3>
			<p>Crie sua primeira lista ou entre com o código que alguém compartilhou com você.</p>
		</div>
	{/if}
</main>

<div class="bottom-bar">
	<a class="btn-primary" href="/nova"><Icon name="plus" size={22} stroke={2.4} /> Criar nova lista</a>
</div>

<style>
	.home { padding: calc(22px + env(safe-area-inset-top)) 20px 130px; }
	.top { display: flex; align-items: center; justify-content: space-between; }
	.brand { display: flex; align-items: center; gap: 10px; font-size: 19px; font-weight: 700; letter-spacing: -0.02em; }
	.logo { width: 36px; height: 36px; border-radius: 11px; background: var(--accent); display: flex; align-items: center; justify-content: center; }
	.icon-btn { width: 44px; height: 44px; border-radius: 14px; border: 0; background: none; display: flex; align-items: center; justify-content: center; color: var(--muted); }
	h1 { margin: 28px 0 0; font-size: 30px; line-height: 36px; font-weight: 700; letter-spacing: -0.03em; }
	.lead { margin: 6px 0 0; font-size: 16px; color: var(--muted); }
	.setup { margin-top: 18px; padding: 12px 14px; border-radius: 14px; background: var(--dangerTint); color: var(--danger); font-size: 13px; line-height: 19px; }
	.join { margin-top: 24px; border-radius: 24px; padding: 20px 18px; }
	.join h2 { margin: 0; font-size: 17px; }
	.join > p { margin: 4px 0 16px; font-size: 14px; line-height: 20px; color: var(--muted); }
	.boxes { position: relative; display: flex; justify-content: space-between; gap: 8px; }
	.boxes.shake { animation: shake 0.42s ease; }
	.box { flex: 1; max-width: 52px; height: 56px; border-radius: 14px; border: 1.5px solid var(--border); background: var(--boxBg); display: flex; align-items: center; justify-content: center; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 22px; font-weight: 700; transition: border-color 0.2s, background 0.2s, box-shadow 0.2s; }
	.box.filled { border-color: var(--tileBd); background: var(--tileBg); }
	.box.active { border: 2px solid var(--accentText); box-shadow: 0 0 0 4px rgba(var(--acR), 0.12); }
	.box.err { border: 2px solid var(--danger); background: var(--dangerTint); }
	.ch { animation: pop 0.25s ease-out; }
	.caret { width: 2px; height: 24px; border-radius: 2px; background: var(--accentText); animation: blink 1s step-end infinite; }
	@keyframes blink { 50% { opacity: 0; } }
	.boxes input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; border: 0; font-size: 16px; cursor: text; }
	.err-box { display: flex; gap: 10px; margin-top: 14px; padding: 12px 14px; border-radius: 14px; background: var(--dangerTint); font-size: 13px; line-height: 19px; color: var(--muted3); animation: rise 0.3s ease-out; }
	.err-box .et { display: block; font-size: 14px; color: var(--danger); margin-bottom: 2px; }
	.err-box .mono { letter-spacing: 0.08em; }
	.enter { margin-top: 16px; height: 52px; border-radius: 16px; font-size: 16px; box-shadow: none; }
	.spinner { width: 16px; height: 16px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: spin 0.7s linear infinite; }
	.rec-head { display: flex; align-items: baseline; justify-content: space-between; margin: 30px 4px 12px; }
	.link { border: 0; background: none; padding: 8px 0; font-size: 13px; font-weight: 500; color: var(--accentText); }
	.recents { display: flex; flex-direction: column; gap: 10px; }
	.rc { display: block; padding: 16px; color: var(--fg); animation: rise 0.4s cubic-bezier(0.2, 0.8, 0.2, 1); }
	.rc-top { display: flex; align-items: center; gap: 12px; }
	.rc-main { flex: 1; min-width: 0; }
	.rc-name { font-size: 16px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.rc-meta { font-size: 13px; color: var(--muted); margin-top: 3px; }
	.code-chip { font-size: 12px; font-weight: 600; letter-spacing: 0.1em; color: var(--accentText); background: var(--tint); padding: 5px 8px; border-radius: 8px; }
	.rc-prog { display: flex; align-items: center; gap: 10px; margin-top: 12px; font-size: 12px; color: var(--muted); }
	.track { flex: 1; height: 5px; border-radius: 999px; background: var(--track); overflow: hidden; }
	.track div { height: 100%; background: var(--accent); border-radius: 999px; }
	.empty { text-align: center; padding: 28px 24px 8px; animation: rise 0.4s ease-out; }
	.empty-ico { width: 88px; height: 88px; border-radius: 50%; background: var(--tint); display: inline-flex; align-items: center; justify-content: center; }
	.empty h3 { margin: 16px 0 0; font-size: 17px; }
	.empty p { margin: 6px auto 0; max-width: 280px; font-size: 14px; line-height: 21px; color: var(--muted); }
</style>
