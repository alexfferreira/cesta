<script lang="ts">
	let { message = '', on = false }: { message?: string; on?: boolean } = $props();
</script>

<div class={['toast', { 'on': on }]} role="status" aria-live="polite">{message}</div>
