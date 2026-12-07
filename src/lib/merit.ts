import curriculum from '../../static/hitachigymnasiet_teknikspets_gy11.json';

export type Grade = '' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export type MeritCourse = (typeof curriculum.kurser)[number];

export const courseData = curriculum;
export const grades: Grade[] = ['', 'A', 'B', 'C', 'D', 'E', 'F'];

const gradeValue: Record<Exclude<Grade, ''>, number> = {
	A: 20,
	B: 17.5,
	C: 15,
	D: 12.5,
	E: 10,
	F: 0
};

export type StudentState = {
	grades: Record<string, Grade>;
	selected: string[];
	extended: string[];
};

export type Program = {
	id: string;
	name: string;
	provider: string;
	location: string;
	url?: string;
	requirementText: string;
	requirementCodes: string[];
	mathRequirement: number | null;
	unknownRequirements: string[];
};

export type Score = {
	comparison: number;
	meritPoints: number;
	total: number;
	countedPoints: number;
};

export function scoreCourses(
	state: StudentState,
	program?: Program,
	extended: string[] = []
): Score {
	const selected = new Set([...state.selected, ...state.extended, ...extended]);
	let value = 0;
	let points = 0;
	for (const course of courseData.kurser) {
		if (course.typ === 'gymnasiearbete') continue;
		if (course.valbar && !selected.has(course.id)) continue;
		const grade = state.grades[course.id];
		if (!grade) continue;
		value += gradeValue[grade] * course.gymnasiepoang;
		points += course.gymnasiepoang;
	}
	const comparison = points ? Math.round((value / points) * 100) / 100 : 0;
	let math = 0;
	let english = 0;
	let language = 0;
	for (const course of courseData.kurser) {
		if (!selected.has(course.id) || !course.meritgrupp || !course.mojlig_meritpoang) continue;
		const grade = state.grades[course.id];
		if (!grade || grade === 'F') continue;
		if (course.meritgrupp === 'matematik') {
			if (program?.mathRequirement !== null && program?.mathRequirement !== undefined &&
				(course.matematikniva ?? 0) <= program.mathRequirement) continue;
			math += course.mojlig_meritpoang;
		} else if (course.meritgrupp === 'engelska') {
			english += course.mojlig_meritpoang;
		} else if (course.meritgrupp === 'moderna_sprak') {
			language += course.mojlig_meritpoang;
		}
	}
	const meritPoints = Math.min(
		courseData.meritregler.max_totalt,
		Math.min(math, courseData.meritregler.max_per_grupp.matematik) +
			Math.min(english, courseData.meritregler.max_per_grupp.engelska) +
			Math.min(language, courseData.meritregler.max_per_grupp.moderna_sprak)
	);
	return {
		comparison,
		meritPoints,
		total: Math.min(22.5, Math.round((comparison + meritPoints) * 100) / 100),
		countedPoints: points
	};
}

function estimateGrade(state: StudentState, courseId: string): Grade {
	return state.grades[courseId] || 'E';
}

export type Recommendation = {
	selected: string[];
	extended: string[];
	gradeAssumptions: string[];
	score: Score;
};

/** Enumerates feasible ordinary electives, then merit-bearing extension courses. */
export function optimizeCourses(state: StudentState, program?: Program): Recommendation {
	const options = courseData.kurser.filter((course) => course.valbar);
	const existing = new Set(state.selected);
	let best: Recommendation = {
		selected: [...state.selected],
		extended: [...state.extended],
		gradeAssumptions: [],
		score: scoreCourses(state, program)
	};
	const selectedNowPoints = options
		.filter((course) => existing.has(course.id))
		.reduce((sum, course) => sum + course.gymnasiepoang, 0);
	const remaining = options.filter((course) => !existing.has(course.id) && !state.extended.includes(course.id));
	const meritCandidates = remaining.filter((course) => course.mojlig_meritpoang > 0);
	const subsets: string[][] = [];
	function collect(index: number, picked: string[], points: number) {
		if (index === remaining.length) {
			subsets.push([...picked]);
			return;
		}
		collect(index + 1, picked, points);
		const course = remaining[index];
		if (selectedNowPoints + points + course.gymnasiepoang <= courseData.individuellt_val_poang) {
			picked.push(course.id);
			collect(index + 1, picked, points + course.gymnasiepoang);
			picked.pop();
		}
	}
	collect(0, [], 0);
	for (const subset of subsets) {
		const chosen = new Set([...state.selected, ...state.extended, ...subset]);
		const extensionOptions = meritCandidates.filter((course) => !chosen.has(course.id));
		for (let mask = 0; mask < 1 << extensionOptions.length; mask++) {
			const extended = extensionOptions.filter((_, i) => mask & (1 << i)).map((c) => c.id);
			const proposed: StudentState = {
				grades: { ...state.grades },
				selected: [...state.selected, ...subset],
				extended: [...state.extended]
			};
			for (const id of [...subset, ...extended]) proposed.grades[id] = estimateGrade(state, id);
			const score = scoreCourses(proposed, program, extended);
			const currentExtendedPoints = best.extended.reduce((sum, id) =>
				state.extended.includes(id) ? sum : sum + (courseData.kurser.find((c) => c.id === id)?.gymnasiepoang ?? 0), 0);
			const newExtendedPoints = extended.reduce((sum, id) =>
				sum + (courseData.kurser.find((c) => c.id === id)?.gymnasiepoang ?? 0), 0);
			if (score.total > best.score.total ||
				(score.total === best.score.total && newExtendedPoints < currentExtendedPoints)) {
				best = {
					selected: proposed.selected,
						extended: [...state.extended, ...extended],
					gradeAssumptions: [...subset, ...extended].filter((id) => !state.grades[id]),
					score
				};
			}
		}
	}
	return best;
}

const knownCoursePatterns: Array<[RegExp, string]> = [
	[/\bsvenska\s*3\b|\bsvesve03\b/i, 'SVESVE03'],
	[/\bsvenska\s*2\b|\bsvesve02\b/i, 'SVESVE02'],
	[/\bsvenska\s*1\b|\bsvesve01\b/i, 'SVESVE01'],
	[/\bengelska\s*7\b|\bengeng07\b/i, 'ENGENG07'],
	[/\bengelska\s*6\b|\bengeng06\b/i, 'ENGENG06'],
	[/\bengelska\s*5\b|\bengeng05\b/i, 'ENGENG05'],
	[/\bmatematik\s*5\b|\bmatmat05\b/i, 'MATMAT05'],
	[/\bmatematik\s*4\b|\bmatmat04\b/i, 'MATMAT04'],
	[/\bmatematik\s*3[abc]?\b|\bmatmat03[abc]?\b/i, 'MATMAT03c'],
	[/\bmatematik\s*2[abc]?\b|\bmatmat02[abc]?\b/i, 'MATMAT02c'],
	[/\bmatematik\s*1[abc]?\b|\bmatmat01[abc]?\b/i, 'MATMAT01c'],
	[/\bfysik\s*2\b|\bfysfys02\b/i, 'FYSFYS02'],
	[/\bfysik\s*1\b|\bfysfys01\b/i, 'FYSFYS01a'],
	[/\bkemi\s*2\b|\bkemkem02\b/i, 'KEMKEM02'],
	[/\bkemi\s*1\b|\bkemkem01\b/i, 'KEMKEM01'],
	[/\bsamhällskunskap\s*1b\b|\bsamsam01b\b/i, 'SAMSAM01b'],
	[/\bhistoria\s*1a1\b|\bhishis01a1\b/i, 'HISHIS01a1'],
	[/\bidrott\s*(?:och\s*)?hälsa\s*1\b|\bidridr01\b/i, 'IDRIDR01']
];

export function normalizeProgram(raw: Record<string, unknown>, index: number): Program | null {
	const allStrings: string[] = [];
	function walk(value: unknown, keyPath = ''): void {
		if (typeof value === 'string') {
			if (/require|eligib|behör|förkun|admission|entry/i.test(keyPath)) allStrings.push(value);
		} else if (Array.isArray(value)) value.forEach((v) => walk(v, keyPath));
		else if (value && typeof value === 'object') {
			for (const [key, nested] of Object.entries(value)) walk(nested, `${keyPath}.${key}`);
		}
	}
	walk(raw);
	const requirementText = [...new Set(allStrings)].join(' · ');
	const name = firstString(raw, ['name', 'title', 'educationName', 'nameSv', 'rubrik']) ?? '';
	const educationType = firstString(raw, ['educationType', 'educationTypeName', 'educationForm', 'studyForm', 'qualificationType', 'type']) ?? '';
	if (!name || !/program/i.test(name) && !/program/i.test(educationType)) return null;
	const provider = firstString(raw, ['providerName', 'provider', 'organizerName', 'university', 'educationProvider']) ?? '';
	const location = firstString(raw, ['municipality', 'location', 'city', 'place']) ?? '';
	const url = firstString(raw, ['url', 'web', 'webAddress', 'homepage']);
	const requirementCodes = new Set<string>();
	const unknownRequirements: string[] = [];
	for (const clause of requirementText.split(/[.;\n]/).map((part) => part.trim()).filter(Boolean)) {
		let matched = false;
		for (const [pattern, code] of knownCoursePatterns) {
			if (pattern.test(clause)) {
				requirementCodes.add(code);
				matched = true;
			}
		}
		if (!matched && /require|behör|förkun|admission/i.test(clause)) unknownRequirements.push(clause);
	}
	if (!requirementText.trim()) unknownRequirements.push('Behörighetskrav saknas i utbildningsdata.');
	const mathMatch = requirementText.match(/matematik\s*([1-5])/i);
	return {
		id: firstString(raw, ['id', 'eventId', 'educationEventId', 'uri']) ?? `program-${index}`,
		name,
		provider,
		location,
		url,
		requirementText,
		requirementCodes: [...requirementCodes],
		mathRequirement: mathMatch ? Number(mathMatch[1]) : null,
		unknownRequirements
	};
}

function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
	for (const [key, value] of Object.entries(record)) {
		if (keys.includes(key)) {
			const found = stringValue(value);
			if (found) return found;
		}
		if (value && typeof value === 'object' && !Array.isArray(value)) {
			const found = firstString(value as Record<string, unknown>, keys);
			if (found) return found;
		}
	}
	return undefined;
}

function stringValue(value: unknown): string | undefined {
	if (typeof value === 'string') return value;
	if (!value || typeof value !== 'object') return undefined;
	const object = value as Record<string, unknown>;
	for (const key of ['value', 'text', 'content', 'sv', 'name']) {
		if (typeof object[key] === 'string') return object[key] as string;
	}
	return undefined;
}

export function checkEligibility(program: Program, state: StudentState): 'eligible' | 'ineligible' | 'unclear' {
	if (program.unknownRequirements.length) return 'unclear';
	const passedCodes = new Set<string>();
	for (const course of courseData.kurser) {
		if (course.valbar && !state.selected.includes(course.id) && !state.extended.includes(course.id)) continue;
		const grade = state.grades[course.id];
		if (grade && grade !== 'F') passedCodes.add(course.kurskod);
	}
	const hierarchy: Record<string, string[]> = {
		MATMAT05: ['MATMAT04', 'MATMAT03c', 'MATMAT02c', 'MATMAT01c'],
		MATMAT04: ['MATMAT03c', 'MATMAT02c', 'MATMAT01c'],
		MATMAT03c: ['MATMAT02c', 'MATMAT01c'],
		MATMAT02c: ['MATMAT01c'],
		FYSFYS02: ['FYSFYS01a']
	};
	for (const code of [...passedCodes]) (hierarchy[code] ?? []).forEach((lower) => passedCodes.add(lower));
	return program.requirementCodes.every((code) => passedCodes.has(code)) ? 'eligible' : 'ineligible';
}
