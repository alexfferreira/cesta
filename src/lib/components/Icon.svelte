<script lang="ts">
	const P: Record<string, string> = {
		basket: 'M4 9h16l-1.6 9.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8L4 9zM8.5 9 12 4l3.5 5',
		basketCheck: 'M4 9h16l-1.6 9.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8L4 9zM8.5 9 12 4l3.5 5M9.5 14l1.8 1.8 3.4-3.6',
		plus: 'M12 5v14M5 12h14',
		arrow: 'M5 12h14M13 6l6 6-6 6',
		back: 'M15 6l-6 6 6 6',
		chev: 'm9 6 6 6-6 6',
		check: 'M5 12.5l4.5 4.5L19 7.5',
		copy: 'M9 9h11v11H9zM5 15V6a2 2 0 0 1 2-2h8',
		share: 'M12 3v13M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5',
		dollar: 'M12 3v18M16.5 7.5c-.8-1.3-2.4-2-4.5-2-2.6 0-4 1.3-4 3 0 4 9 2.2 9 6.5 0 1.8-1.7 3.2-4.6 3.2-2.3 0-4-.9-4.9-2.4',
		alert: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5V13M12 16.5h.01',
		trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3',
		wifiOff: 'M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5.2-2.8M19 13a10 10 0 0 0-2-1.6M2 8.8a15 15 0 0 1 4.2-2.7M12 20h.01',
		bulb: 'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.1V17h6v-.2c0-.8.4-1.6 1-2.1A7 7 0 0 0 12 2z',
		left: 'M19 12H5M11 6l-6 6 6 6',
		sun: 'M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
		moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'
	};
	let { name, size = 20, stroke = 2.2, color = 'currentColor', style = '' }: { name: string; size?: number; stroke?: number; color?: string; style?: string } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} stroke-width={stroke} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" {style}><path d={P[name]} /></svg>
