// Kitchen timers that keep running while you move on to the next step.
export type Timer = { id: string; label: string; endsAt: number; done: boolean };

class Timers {
	list = $state<Timer[]>([]);
	now = $state(Date.now());
	#tick: ReturnType<typeof setInterval> | undefined;

	start(id: string, label: string, minutes: number) {
		this.list = [
			...this.list.filter((t) => t.id !== id),
			{ id, label, endsAt: Date.now() + minutes * 60_000, done: false }
		];
		this.#ensureTicking();
	}

	stop(id: string) {
		this.list = this.list.filter((t) => t.id !== id);
		if (!this.list.length) this.#halt();
	}

	running(id: string) {
		return this.list.some((t) => t.id === id);
	}

	remaining(t: Timer) {
		return Math.max(0, Math.ceil((t.endsAt - this.now) / 1000));
	}

	#ensureTicking() {
		this.now = Date.now();
		this.#tick ??= setInterval(() => {
			this.now = Date.now();
			for (const t of this.list) {
				if (!t.done && t.endsAt <= this.now) {
					t.done = true;
					alarm();
				}
			}
		}, 1000);
	}

	#halt() {
		clearInterval(this.#tick);
		this.#tick = undefined;
	}
}

function alarm() {
	navigator.vibrate?.([200, 100, 200]);
	try {
		const ctx = new AudioContext();
		for (let i = 0; i < 3; i++) {
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.frequency.value = 880;
			gain.gain.setValueAtTime(0.2, ctx.currentTime + i * 0.35);
			gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.35 + 0.25);
			osc.connect(gain).connect(ctx.destination);
			osc.start(ctx.currentTime + i * 0.35);
			osc.stop(ctx.currentTime + i * 0.35 + 0.3);
		}
		setTimeout(() => ctx.close(), 1500);
	} catch {
		// Audio unavailable; vibration and the visual state remain.
	}
}

export const timers = new Timers();

export function clock(seconds: number) {
	const m = Math.floor(seconds / 60);
	return `${m}:${String(seconds % 60).padStart(2, '0')}`;
}
