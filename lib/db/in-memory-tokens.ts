import type { TokenRepo } from './contracts';

type TokenEntry = { email: string; expiresAt: number };

const tokenStore = new Map<string, TokenEntry>();

export const inMemoryTokens: TokenRepo = {
	async store(token, email, ttlMs = 15 * 60 * 1000) {
		tokenStore.set(token, { email, expiresAt: Date.now() + ttlMs });
	},
	async consume(token) {
		const entry = tokenStore.get(token);
		if (!entry) return null;
		tokenStore.delete(token); // One-time use
		return Date.now() <= entry.expiresAt ? entry.email : null;
	},
};