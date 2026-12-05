import { getD1Database } from "./d1";

/**
 * The app runs on D1 inside the Cloudflare Workers runtime (the binding is
 * present on the request scope). Everywhere else — plain `next dev`/build and
 * the test suite — it uses the in-memory mock store, which also backs the
 * magic-link session cookie.
 */
export function useInMemoryDb(): boolean {
	return getD1Database() === null;
}