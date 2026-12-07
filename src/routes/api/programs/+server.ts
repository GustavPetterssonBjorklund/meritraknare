import { json } from '@sveltejs/kit';
import { normalizeProgram, type Program } from '../../../lib/merit.js';
import type { RequestHandler } from './$types';

const endpoint =
	process.env.SUSA_NAVET_API_URL ?? 'https://api.skolverket.se/susa-navet/v3/education-events';

function collectRecords(value: unknown): Record<string, unknown>[] {
	if (Array.isArray(value)) return value.flatMap(collectRecords);
	if (!value || typeof value !== 'object') return [];
	const object = value as Record<string, unknown>;
	const records: Record<string, unknown>[] = [];
	if (Object.keys(object).some((key) => /education.?event/i.test(key)) && Array.isArray(object.educationEvents)) {
		records.push(...(object.educationEvents as Record<string, unknown>[]));
	}
	if (object.name || object.title || object.educationName || object.nameSv) records.push(object);
	for (const [key, nested] of Object.entries(object)) {
		if (key === 'educationEvents') continue;
		if (nested && typeof nested === 'object') records.push(...collectRecords(nested));
	}
	return records;
}

export const GET: RequestHandler = async () => {
	try {
		const response = await fetch(endpoint, {
			headers: { accept: 'application/json' },
			signal: AbortSignal.timeout(12_000)
		});
		if (!response.ok) throw new Error(`Susa-navet svarade ${response.status}`);
		const payload: unknown = await response.json();
		const records = collectRecords(payload);
		const unique = new Map<string, Program>();
		for (const [index, raw] of records.entries()) {
			const program = normalizeProgram(raw, index);
			if (program && !unique.has(program.id)) unique.set(program.id, program);
		}
		return json([...unique.values()], {
			headers: { 'cache-control': 'public, max-age=3600, stale-while-revalidate=86400' }
		});
	} catch (error) {
		console.error('Kunde inte hämta program från Susa-navet', error);
		return json(
			{ error: 'Programlistan kunde inte hämtas just nu.' },
			{ status: 503, headers: { 'cache-control': 'no-store' } }
		);
	}
};
