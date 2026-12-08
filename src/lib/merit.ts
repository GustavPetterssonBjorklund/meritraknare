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
	requirements: MeritRequirements;
};

export type MeritRequirementSubject = 'matematik' | 'engelska' | 'moderna_sprak';
export type MeritRequirements = Record<MeritRequirementSubject, number | null>;

export const defaultMeritRequirements: MeritRequirements = {
	matematik: null,
	engelska: null,
	moderna_sprak: null
};

export const meritRequirementSubjects: Array<{
	id: MeritRequirementSubject;
	label: string;
	levels: Array<{ value: number; label: string }>;
}> = [
	{ id: 'matematik', label: 'Matematik', levels: [{ value: 1, label: '1c' }, { value: 2, label: '2c' }, { value: 3, label: '3c' }, { value: 4, label: '4' }, { value: 5, label: '5' }, { value: 6, label: 'S' }] },
	{ id: 'engelska', label: 'Engelska', levels: [{ value: 5, label: '5' }, { value: 6, label: '6' }, { value: 7, label: '7' }] },
	{ id: 'moderna_sprak', label: 'Moderna språk', levels: [{ value: 3, label: '3' }, { value: 4, label: '4' }] }
];

export type Score = {
	comparison: number;
	meritPoints: number;
	total: number;
	countedPoints: number;
};

export type DiplomaStatus = {
	ready: boolean;
	issues: string[];
	passedPoints: number;
	gradedPoints: number;
};

export function isRequirementMet(state: StudentState, subject: MeritRequirementSubject): boolean | null {
	const requiredLevel = state.requirements?.[subject];
	if (requiredLevel === null || requiredLevel === undefined) return null;
	return courseData.kurser.some((course) => {
		const courseLevel = getRequirementCourseLevel(course);
		const grade = state.grades[course.id];
		return courseLevel?.subject === subject && courseLevel.level >= requiredLevel && Boolean(grade) && grade !== 'F';
	});
}

function getRequirementCourseLevel(course: MeritCourse): { subject: MeritRequirementSubject; level: number } | null {
	if (course.meritgrupp === 'matematik' && course.matematikniva !== undefined) {
		return { subject: 'matematik', level: course.matematikniva };
	}
	const matches: Array<[MeritRequirementSubject, RegExp]> = [
		['matematik', /^matematik\s+(\d+)/i],
		['engelska', /^engelska\s+(\d+)/i],
		['moderna_sprak', /^moderna språk\s+(\d+)/i]
	];
	for (const [subject, pattern] of matches) {
		const match = course.namn.match(pattern);
		if (match) return { subject, level: Number(match[1]) };
	}
	return null;
}

export function getDiplomaStatus(state: StudentState): DiplomaStatus {
	const selected = new Set(state.selected);
	const diplomaCourses = courseData.kurser.filter((course) => !course.valbar || selected.has(course.id));
	const electivePoints = courseData.kurser
		.filter((course) => course.valbar && selected.has(course.id))
		.reduce((sum, course) => sum + course.gymnasiepoang, 0);
	const countedCourses = diplomaCourses.filter((course) => course.typ !== 'gymnasiearbete');
	const gradedPoints = countedCourses
		.filter((course) => Boolean(state.grades[course.id]))
		.reduce((sum, course) => sum + course.gymnasiepoang, 0);
	const passedPoints = countedCourses
		.filter((course) => state.grades[course.id] && state.grades[course.id] !== 'F')
		.reduce((sum, course) => sum + course.gymnasiepoang, 0);
	const issues: string[] = [];

	if (electivePoints < courseData.individuellt_val_poang) {
		issues.push(`Välj ytterligare ${courseData.individuellt_val_poang - electivePoints} poäng individuellt val.`);
	} else if (electivePoints > courseData.individuellt_val_poang) {
		issues.push('Individuellt val får vara högst 200 poäng.');
	}

	const missingGrades = diplomaCourses.filter((course) => !state.grades[course.id]);
	if (missingGrades.length) {
		issues.push(`Betyg saknas i ${missingGrades.length} kurs${missingGrades.length === 1 ? '' : 'er'} i examensunderlaget.`);
	}

	const project = courseData.kurser.find((course) => course.typ === 'gymnasiearbete');
	if (project && state.grades[project.id] !== 'E') {
		issues.push('Gymnasiearbete behöver betyget E för examen.');
	}

	const basicEligibilityCodes = ['SVESVE01', 'SVESVE02', 'SVESVE03', 'ENGENG05', 'ENGENG06', 'MATMAT01c'];
	const failedBasics = basicEligibilityCodes.filter((code) => {
		const course = courseData.kurser.find((item) => item.kurskod === code);
		return course && state.grades[course.id] === 'F';
	});
	if (failedBasics.length) {
		issues.push('Godkänt betyg saknas i en kurs som krävs för grundläggande behörighet.');
	}

	if (!missingGrades.length && electivePoints === courseData.individuellt_val_poang && passedPoints < 2250) {
		issues.push(`Minst 2 250 godkända poäng krävs; just nu har du ${passedPoints}.`);
	}

	return { ready: issues.length === 0, issues, passedPoints, gradedPoints };
}

export function scoreCourses(state: StudentState): Score {
	const selected = new Set([...state.selected, ...state.extended]);
	const extensionCourses = new Set(state.extended);
	let value = 0;
	let points = 0;
	for (const course of courseData.kurser) {
		if (course.typ === 'gymnasiearbete') continue;
		if (course.valbar && !selected.has(course.id)) continue;
		const grade = state.grades[course.id];
		if (!grade) continue;
		if (course.valbar && extensionCourses.has(course.id) && !state.selected.includes(course.id) &&
			!countsExtendedCourse(course, grade)) continue;
		value += gradeValue[grade] * course.gymnasiepoang;
		points += course.gymnasiepoang;
	}
	const comparison = points ? Math.round((value / points) * 100) / 100 : 0;
	let math = 0;
	let english = 0;
	let language = 0;
	for (const course of courseData.kurser) {
		if ((course.valbar && !selected.has(course.id)) || !course.meritgrupp || !course.mojlig_meritpoang) continue;
		const grade = state.grades[course.id];
		if (!grade || grade === 'F') continue;
		const requirementSubject = meritRequirementSubjects.find((subject) => subject.id === course.meritgrupp)?.id;
		const requiredLevel = requirementSubject ? state.requirements?.[requirementSubject] : null;
		const courseLevel = getRequirementCourseLevel(course);
		if (requiredLevel !== null && requiredLevel !== undefined && courseLevel?.level !== undefined && courseLevel.level <= requiredLevel) continue;
		if (course.meritgrupp === 'matematik') {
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

/** Assign graded elective courses to the 200p individual choice or to extended studies. */
export function optimizeElectives(
	gradesByCourse: Record<string, Grade>,
	requirements: MeritRequirements
): Pick<StudentState, 'selected' | 'extended'> {
	const electives = courseData.kurser.filter((course) => course.valbar && Boolean(gradesByCourse[course.id]));
	const target = courseData.individuellt_val_poang;
	let candidates: string[][] = [[]];
	for (const course of electives) {
		candidates = candidates.flatMap((ids) => {
			const points = ids.reduce((sum, id) => sum + (courseData.kurser.find((item) => item.id === id)?.gymnasiepoang ?? 0), 0);
			return points + course.gymnasiepoang <= target ? [ids, [...ids, course.id]] : [ids];
		});
	}
	const candidatePoints = (ids: string[]) => ids.reduce((sum, id) => sum + (courseData.kurser.find((course) => course.id === id)?.gymnasiepoang ?? 0), 0);
	const maxPoints = Math.max(0, ...candidates.map(candidatePoints));
	const bestCandidates = candidates.filter((ids) => candidatePoints(ids) === maxPoints);
	let best = bestCandidates[0] ?? [];
	let bestScore = -Infinity;
	let bestExtendedPriority: number[] = [];
	for (const selected of bestCandidates) {
		const selectedSet = new Set(selected);
		const extendedCourses = electives.filter((course) => !selectedSet.has(course.id));
		const extended = extendedCourses.map((course) => course.id);
		const score = scoreCourses({ grades: gradesByCourse, selected, extended, requirements }).total;
		const extendedPriority = extendedCourses
			.map((course) => getRequirementCourseLevel(course)?.level ?? 0)
			.sort((a, b) => b - a);
		const sameScore = score === bestScore;
		const priorityComparison = comparePriorities(extendedPriority, bestExtendedPriority);
		if (score > bestScore || (sameScore && priorityComparison > 0)) {
			best = selected;
			bestScore = score;
			bestExtendedPriority = extendedPriority;
		}
	}
	const selectedSet = new Set(best);
	return { selected: best, extended: electives.filter((course) => !selectedSet.has(course.id)).map((course) => course.id) };
}

function comparePriorities(left: number[], right: number[]): number {
	for (let index = 0; index < Math.max(left.length, right.length); index++) {
		const difference = (left[index] ?? 0) - (right[index] ?? 0);
		if (difference !== 0) return difference;
	}
	return 0;
}

function countsExtendedCourse(course: MeritCourse, grade: Grade): boolean {
	return grade !== 'F' && Boolean(course.meritgrupp) && course.mojlig_meritpoang > 0;
}

