import type { List } from './api.svelte.ts';

/** Lista já buscada na tela inicial, para abrir a compra sem esperar de novo. */
export const cache = new Map<string, List>();
