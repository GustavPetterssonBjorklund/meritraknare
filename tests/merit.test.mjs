import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

let vite;
let engine;

before(async () => {
	vite = await createServer({
		configFile: 'vite.config.ts',
		server: { middlewareMode: true, hmr: false },
		appType: 'custom',
		logLevel: 'silent'
	});
	engine = await vite.ssrLoadModule('/src/lib/merit.ts');
});

after(async () => {
	await vite?.close();
});

function student(
	grades = {},
	selected = [],
	extended = [],
	requirements = engine.defaultMeritRequirements
) {
	return { grades, selected, extended, requirements };
}

function courseId(code) {
	const course = engine.courseData.kurser.find((item) => item.kurskod === code);
	assert.ok(course, `Expected course ${code} in curriculum`);
	return course.id;
}

function pointsFor(ids) {
	return ids.reduce(
		(sum, id) => sum + engine.courseData.kurser.find((course) => course.id === id).gymnasiepoang,
		0
	);
}

test('computes a known weighted average from course credits', () => {
	const score = engine.scoreCourses(
		student({ [courseId('ENGENG05')]: 'A', [courseId('MATMAT01c')]: 'C' })
	);

	assert.deepEqual(score, { comparison: 17.5, meritPoints: 0, total: 17.5, countedPoints: 200 });
});

test('includes F in the comparison denominator as zero points', () => {
	const score = engine.scoreCourses(
		student({ [courseId('ENGENG05')]: 'A', [courseId('MATMAT01c')]: 'F' })
	);

	assert.equal(score.comparison, 10);
	assert.equal(score.countedPoints, 200);
});

test('does not count Gymnasiearbete in the comparison value', () => {
	const score = engine.scoreCourses(student({ [courseId('GYARTE')]: 'E' }));

	assert.equal(score.comparison, 0);
	assert.equal(score.countedPoints, 0);
});

test('includes a passing extended merit course in comparison and merit points', () => {
	const english7 = courseId('ENGENG07');
	const score = engine.scoreCourses(
		student({ [courseId('ENGENG05')]: 'C', [english7]: 'A' }, [], [english7])
	);

	assert.equal(score.comparison, 17.5);
	assert.equal(score.meritPoints, 1);
	assert.equal(score.countedPoints, 200);
});

test('does not count a failed extended merit course in either score', () => {
	const english7 = courseId('ENGENG07');
	const score = engine.scoreCourses(student({ [english7]: 'F' }, [], [english7]));

	assert.equal(score.comparison, 0);
	assert.equal(score.meritPoints, 0);
	assert.equal(score.countedPoints, 0);
});

test('counts merit points from compulsory Mathematics 2 and 3', () => {
	const score = engine.scoreCourses(
		student({ [courseId('MATMAT02c')]: 'A', [courseId('MATMAT03c')]: 'B' })
	);

	assert.equal(score.meritPoints, 1);
});

test('excludes mathematics courses at or below the selected eligibility requirement', () => {
	const mathCourses = ['MATMAT02c', 'MATMAT03c', 'MATMAT04', 'MATMAT05', 'MATMAT00S'].map(courseId);
	const grades = Object.fromEntries(mathCourses.map((id) => [id, 'A']));
	const requirements = { ...engine.defaultMeritRequirements, matematik: 5 };
	const score = engine.scoreCourses(
		student(
			grades,
			mathCourses.filter((id) => id !== courseId('MATMAT02c') && id !== courseId('MATMAT03c')),
			[],
			requirements
		)
	);

	assert.equal(score.meritPoints, 0.5);
});

test('caps merit points by subject and in total', () => {
	const meritCourses = [
		'ENGENG07',
		'MATMAT02c',
		'MATMAT03c',
		'MATMAT04',
		'MATMAT05',
		'MATMAT00S',
		'MODXXX03',
		'MODXXX04'
	];
	const ids = meritCourses.map(courseId);
	const grades = Object.fromEntries(ids.map((id) => [id, 'A']));
	const score = engine.scoreCourses(
		student(
			grades,
			ids.filter((id) => engine.courseData.kurser.find((course) => course.id === id).valbar)
		)
	);

	assert.equal(score.meritPoints, 2.5);
});

test('caps accumulated mathematics merit points at 1.5', () => {
	const mathCourses = ['MATMAT02c', 'MATMAT03c', 'MATMAT04', 'MATMAT05', 'MATMAT00S'].map(courseId);
	const grades = Object.fromEntries(mathCourses.map((id) => [id, 'A']));
	const selected = mathCourses.filter(
		(id) => engine.courseData.kurser.find((course) => course.id === id).valbar
	);

	assert.equal(engine.scoreCourses(student(grades, selected)).meritPoints, 1.5);
});

test('optimizes elective selection to avoid lowering the average and fills 200 points', () => {
	const electiveCourses = engine.courseData.kurser.filter((course) => course.valbar);
	const grades = Object.fromEntries([
		...engine.courseData.kurser
			.filter((course) => !course.valbar && course.typ !== 'gymnasiearbete')
			.map((course) => [course.id, 'A']),
		...electiveCourses.map((course) => [course.id, course.meritgrupp ? 'A' : 'E'])
	]);
	const optimized = engine.optimizeElectives(grades, engine.defaultMeritRequirements);
	const score = engine.scoreCourses(student(grades, optimized.selected, optimized.extended));

	assert.equal(pointsFor(optimized.selected), 200);
	assert.ok(
		optimized.selected.every(
			(id) => engine.courseData.kurser.find((course) => course.id === id).meritgrupp
		)
	);
	assert.equal(score.comparison, 20);
	assert.equal(score.meritPoints, 2.5);
	assert.equal(score.total, 22.5);
});

test('selects all available elective points when fewer than 200 points have grades', () => {
	const physics2 = courseId('FYSFYS02');
	const optimized = engine.optimizeElectives({ [physics2]: 'B' }, engine.defaultMeritRequirements);

	assert.deepEqual(optimized, { selected: [physics2], extended: [] });
});

test('accepts Gymnasiearbete E for a complete diploma and rejects F', () => {
	const selected = [courseId('FYSFYS02'), courseId('FÖRFÖR01')];
	const grades = Object.fromEntries(engine.courseData.kurser.map((course) => [course.id, 'A']));
	grades[courseId('GYARTE')] = 'E';
	const passed = engine.getDiplomaStatus(student(grades, selected));
	grades[courseId('GYARTE')] = 'F';
	const failed = engine.getDiplomaStatus(student(grades, selected));

	assert.equal(passed.ready, true);
	assert.equal(passed.passedPoints, 2400);
	assert.equal(failed.ready, false);
	assert.ok(failed.issues.some((issue) => issue.includes('Gymnasiearbete')));
});
