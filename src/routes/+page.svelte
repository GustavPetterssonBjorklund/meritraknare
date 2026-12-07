<script lang="ts">
	import { onMount } from 'svelte';
	import {
		checkEligibility,
		catalogCategoryOrder,
		catalogCompleteness,
		catalogPrograms,
		courseData,
		getDiplomaStatus,
		grades,
		matchedProgramRequirement,
		optimizeCourses,
		scoreCourses,
		type Grade,
		type Program,
		type StudentState
	} from '../lib/merit.js';

	const storageKey = 'merit-raknare-gy11-v1';
	const groupLabels: Record<string, string> = {
		gymnasiegemensam: 'Gymnasiegemensamma ämnen',
		programgemensam: 'Programgemensamma ämnen',
		teknikspets: 'Teknikspets',
		gymnasiearbete: 'Gymnasiearbete',
		individuellt_val: 'Individuellt val'
	};
	const groups = [...new Set(courseData.kurser.map((course) => course.kursgrupp))];
	let state: StudentState = { grades: {}, selected: [], extended: [] };
	let programs: Program[] = catalogPrograms;
	let programsLoading = true;
	let programError = '';
	let search = '';
	let activeTab: 'courses' | 'programs' = 'courses';
	let showUnclear = false;
	$: diplomaStatus = getDiplomaStatus(state);
	$: extendedOptionalPoints = courseData.kurser
		.filter((course) => course.valbar && state.extended.includes(course.id))
		.reduce((sum, course) => sum + course.gymnasiepoang, 0);
	$: totalSelectedPoints = courseData.obligatoriska_poang + selectedOptionalPoints + extendedOptionalPoints;
	$: selectedOptionalPoints =
		courseData.kurser
			.filter((course) => course.valbar && state.selected.includes(course.id))
			.reduce((sum, course) => sum + course.gymnasiepoang, 0);
	$: programResults = diplomaStatus.ready
		? programs
			.map((program) => {
				const eligibility = checkEligibility(program, state);
				const match = matchedProgramRequirement(program, state);
				const scoredProgram = match
					? { ...program, mathRequirement: match.matematik_kravniva ?? program.mathRequirement, requiredCourseCodes: match.matchedCourseCodes }
					: program;
				return { program, eligibility, scoredProgram };
			})
			.filter(({ eligibility }) => eligibility === 'eligible' || (showUnclear && eligibility === 'unclear'))
			.map(({ program, eligibility, scoredProgram }) => ({
				program,
				eligibility,
				score: scoreCourses(state, scoredProgram),
				recommendation: program.recordType === 'profile' || program.recordType === 'example'
					? null
					: optimizeCourses(state, scoredProgram)
			}))
			.sort((a, b) => (b.recommendation?.score.total ?? b.score.total) - (a.recommendation?.score.total ?? a.score.total) || a.program.name.localeCompare(b.program.name, 'sv'))
		: [];
	$: visiblePrograms = programResults.filter((item) =>
		`${item.program.name} ${item.program.provider} ${item.program.location} ${item.program.category ?? ''}`.toLowerCase().includes(search.toLowerCase())
	);
	$: programMeritValues = programResults
		.filter((item) => item.eligibility === 'eligible' && ['university', 'live'].includes(item.program.recordType ?? '') && item.recommendation)
		.map((item) => item.recommendation!.score.total);
	$: programMeritRange = programMeritValues.length
		? { min: Math.min(...programMeritValues), max: Math.max(...programMeritValues), count: programMeritValues.length }
		: null;
	$: programGroups = groupProgramResults(visiblePrograms);

	function groupProgramResults(items: typeof visiblePrograms) {
		const groups = new Map<string, typeof visiblePrograms>();
		for (const item of items) {
			const name = item.program.category || 'Övriga universitetsprogram';
			const group = groups.get(name) ?? [];
			group.push(item);
			groups.set(name, group);
		}
		const order = new Map(catalogCategoryOrder.map((name, index) => [name, index]));
		return [...groups.entries()]
			.map(([name, programs]) => ({ name, programs }))
			.sort((a, b) => (order.get(a.name) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.name) ?? Number.MAX_SAFE_INTEGER));
	}

	onMount(() => {
		try {
			const saved = localStorage.getItem(storageKey);
			if (saved) {
				const parsed = JSON.parse(saved) as StudentState;
				const savedGrades = parsed.grades ?? {};
				const projectGrade = savedGrades['kurs_23'];
				if (projectGrade && projectGrade !== 'E' && projectGrade !== 'F') delete savedGrades['kurs_23'];
				const electiveSelection = classifyElectives(savedGrades, Array.isArray(parsed.extended) ? parsed.extended : []);
				state = {
					grades: savedGrades,
					...electiveSelection
				};
			}
		} catch {
			localStorage.removeItem(storageKey);
		}
		void loadPrograms();
	});

	function saveState() {
		localStorage.setItem(storageKey, JSON.stringify(state));
	}

	async function loadPrograms() {
		programsLoading = true;
		programError = '';
		try {
			const response = await fetch('/api/programs');
			const payload = await response.json();
			if (!response.ok) throw new Error(payload.error ?? 'Programlistan kunde inte hämtas.');
			const livePrograms = payload as Program[];
			const merged = new Map<string, Program>();
			for (const program of [...catalogPrograms, ...livePrograms]) merged.set(program.id, program);
			programs = [...merged.values()];
			if (livePrograms.length === 0) programError = 'Den aktuella listan saknar program; visar det inbyggda GY11-underlaget.';
		} catch (error) {
			programs = catalogPrograms;
			programError = `Den aktuella programlistan kunde inte hämtas. Visar det inbyggda GY11-underlaget${error instanceof Error ? ` (${error.message})` : ''}.`;
		} finally {
			programsLoading = false;
		}
	}

	function setGrade(courseId: string, value: string) {
		const nextGrades = { ...state.grades, [courseId]: value as Grade };
		const course = courseData.kurser.find((item) => item.id === courseId);
		const electiveSelection = course?.valbar ? classifyElectives(nextGrades, state.extended) : {};
		state = { ...state, grades: nextGrades, ...electiveSelection };
		saveState();
	}

	function classifyElectives(gradesByCourse: Record<string, Grade>, requestedExtended: string[]) {
		const selected: string[] = [];
		const extended = new Set<string>();
		let selectedPoints = 0;
		for (const course of courseData.kurser.filter((item) => item.valbar && gradesByCourse[item.id])) {
			if (requestedExtended.includes(course.id) || selectedPoints + course.gymnasiepoang > courseData.individuellt_val_poang) {
				extended.add(course.id);
			} else {
				selected.push(course.id);
				selectedPoints += course.gymnasiepoang;
			}
		}
		return { selected, extended: [...extended] };
	}

	function reset() {
		state = { grades: {}, selected: [], extended: [] };
		localStorage.removeItem(storageKey);
	}

	function gradeLabel(grade: Grade) {
		return grade || 'Ej angivet';
	}
	function formatNumber(value: number) {
		return new Intl.NumberFormat('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
	}
</script>

<svelte:head>
	<title>Meriträknare GY11 · Teknikspets</title>
	<meta name="description" content="Räkna ut ditt meritvärde från GY11 och hitta högskoleprogram där du uppfyller behörighetskraven." />
</svelte:head>

<div class="app-shell">
	<header class="topbar">
		<a class="brand" href="#top" aria-label="Meriträknare startsida">
			<span class="brand-mark">m.</span>
			<span>MERIT<span class="brand-light">RÄKNARE</span></span>
		</a>
		<div class="top-meta"><span class="live-dot"></span> GY11 <span class="meta-divider">/</span> TEKNIKSPETS</div>
	</header>

	<main id="top">
		<section class="hero">
			<div class="hero-copy">
				<div class="eyebrow"><span>HITACHIGYMNASIET</span><span class="eyebrow-line"></span><span>VÄSTERÅS</span></div>
				<h1>Din väg till<br /><em>nästa steg.</em></h1>
				<p class="hero-intro">Fyll i hela examensunderlaget. När du har en gymnasieexamen visas ditt meritvärde och vilka högskoleprogram du är behörig till.</p>
				<div class="hero-footnote">Teknikprogrammet <span>·</span> Teknikspets <span>·</span> Gy11</div>
			</div>
			<div class="score-card" aria-live="polite">
				{#if diplomaStatus.ready && programsLoading}
					<div class="score-card-top"><span>PROGRAMMERITVÄRDE</span><span class="score-symbol">…</span></div>
					<h2 class="score-unavailable-title">Beräknar programspann</h2>
					<p class="score-unavailable-copy">Meritvärdet räknas ut separat för varje program du är behörig till.</p>
				{:else if diplomaStatus.ready && programMeritRange}
					<div class="score-card-top"><span>OPTIMERAT MERITVÄRDE · BEHÖRIGA PROGRAM</span><span class="score-symbol">↗</span></div>
					<div class="big-score">{formatNumber(programMeritRange.min)}–{formatNumber(programMeritRange.max)}<span>/ 22,50</span></div>
					<div class="score-rule"></div>
					<div class="score-context">Spann över {programMeritRange.count} specifika program, med optimal kursplan för varje.</div>
					<div class="score-progress"><span style={`width:${Math.min(100, programMeritRange.max / 22.5 * 100)}%`}></span></div>
					<div class="score-card-foot"><span>Lägsta–högsta optimerade meritvärde</span><span>MAX 22,50</span></div>
				{:else if diplomaStatus.ready}
					<div class="score-card-top"><span>PROGRAMMERITVÄRDE</span><span class="score-symbol">—</span></div>
					<h2 class="score-unavailable-title">Inget programspann ännu</h2>
					<p class="score-unavailable-copy">Ingen matchad specifik universitetsutbildning finns att sammanställa meritvärden från.</p>
				{:else}
					<div class="score-card-top"><span>GYMNASIEEXAMEN SAKNAS</span><span class="score-symbol">—</span></div>
					<h2 class="score-unavailable-title">Meritvärde visas efter examen</h2>
					<p class="score-unavailable-copy">Komplettera examensunderlaget för att räkna meritvärde eller kontrollera behörighet.</p>
					<ul class="score-issues">{#each diplomaStatus.issues.slice(0, 3) as issue}<li>{issue}</li>{/each}</ul>
					<div class="score-card-foot"><span>{diplomaStatus.gradedPoints} av 2 400 poäng betygsatta</span><span>KRÄVS FÖR BERÄKNING</span></div>
				{/if}
			</div>
			<div class="hero-index">01 <span>/</span> 02</div>
		</section>

		<section class="workspace">
			<div class="section-heading">
				<div><div class="section-kicker">DIN ÖVERSIKT <span>—</span> 2026</div><h2>Bygg din profil</h2></div>
				<button class="reset-button" onclick={reset}>Rensa alla betyg <span>↺</span></button>
			</div>
			<div class="tabs" role="tablist" aria-label="Räknarens vyer">
				<button class:active={activeTab === 'courses'} role="tab" aria-selected={activeTab === 'courses'} onclick={() => (activeTab = 'courses')}><span class="tab-number">01</span> Mina kurser <span class="tab-count">{Object.values(state.grades).filter(Boolean).length}</span></button>
				<button class:active={activeTab === 'programs'} role="tab" aria-selected={activeTab === 'programs'} onclick={() => (activeTab = 'programs')}><span class="tab-number">02</span> Programmatchning <span class="tab-count">{visiblePrograms.filter((item) => item.eligibility === 'eligible').length}</span></button>
			</div>

			{#if activeTab === 'courses'}
				<div class="course-layout">
					<div class="course-main">
						<div class="course-intro"><div><h3>Dina kurser & betyg</h3><p>Välj betyg från ditt betygsdokument. Lämna tomt om kursen inte är betygsatt ännu.</p></div><div class="grade-key"><span>A</span><span>20</span><i>—</i><span>F</span><span>0</span></div></div>
						{#each groups as group}
							{@const courses = courseData.kurser.filter((course) => course.kursgrupp === group)}
							<section class="course-group">
								<div class="group-heading"><h4>{groupLabels[group] ?? group}</h4><span>{courses.reduce((sum, course) => sum + course.gymnasiepoang, 0)} POÄNG I KURSPLANEN</span></div>
								{#each courses as course}
									<div class="course-row" class:optional={course.valbar} class:excluded={course.typ === 'gymnasiearbete'}>
										<div class="course-check">
											{#if course.valbar}<span class="course-selected-mark" class:included={Boolean(state.grades[course.id])} aria-label={state.grades[course.id] ? 'Kursen ingår' : 'Ange betyg för att ta med kursen'}>{state.grades[course.id] ? '✓' : ''}</span>
											{:else if course.typ === 'gymnasiearbete'}<span class="excluded-mark">—</span>{:else}<span class="required-mark">•</span>{/if}
										</div>
										<div class="course-name"><strong>{course.namn}</strong><span>{course.kurskod}{course.valbar ? ' · VALBAR · BETYG = INKLUDERAD' : ''}{course.typ === 'gymnasiearbete' ? ' · ENDAST E/F · RÄKNAS EJ I JÄMFÖRELSETAL' : ''}</span></div>
										<span class="course-points">{course.gymnasiepoang} <small>p</small></span>
										{#if course.mojlig_meritpoang > 0}<span class="merit-badge">+{formatNumber(course.mojlig_meritpoang)} mp</span>{:else}<span class="merit-empty">—</span>{/if}
										{#if course.valbar}<span class="course-inclusion-type">{state.extended.includes(course.id) ? 'UTÖKAD' : state.selected.includes(course.id) ? 'INDIVIDUELLT VAL' : ''}</span>{:else}<span></span>{/if}
										<fieldset class="grade-radios" aria-label={`Betyg i ${course.namn}`}>
											{#each (course.typ === 'gymnasiearbete' ? ['E', 'F'] : grades.slice(1)) as grade}
												<label class:chosen={state.grades[course.id] === grade}>
													<input type="radio" name={`grade-${course.id}`} value={grade} checked={state.grades[course.id] === grade} onchange={() => setGrade(course.id, grade)} />
													<span>{grade}</span>
												</label>
											{/each}
										</fieldset>
									</div>
								{/each}
							</section>
						{/each}
					</div>
					<aside class="course-aside">
						<div class="aside-sticky">
							<div class="mini-card">
								<div class="mini-card-label">INDIVIDUELLT VAL</div><div class="elective-total">{selectedOptionalPoints}<span> / {courseData.individuellt_val_poang} p</span></div>
								<div class="elective-bar"><span style={`width:${Math.min(100, selectedOptionalPoints / courseData.individuellt_val_poang * 100)}%`}></span></div>
								<p>En valbar kurs tas med när du anger betyg. De första 200 poängen räknas som individuellt val; kurser därutöver räknas som utökade.</p>
								<div class="extended-points"><span>UTÖKADE KURSER</span><strong>{extendedOptionalPoints} p</strong></div>
								<div class="total-course-points"><span>Totalt kursunderlag</span><strong>{totalSelectedPoints} p</strong></div>
							</div>
							<div class="aside-note"><span class="note-icon">i</span><p><strong>Så räknas det</strong><br />Gymnasiearbete påverkar inte jämförelsetalet. Utökade kurser räknas bara när de krävs för behörighet eller ger meritpoäng.</p><a href="https://www.antagning.se/sv/betyg-och-behorighet/gymnasieskolan/gymnasieexamen-2014-och-framat/rakna-ut-ditt-meritvarde/" target="_blank" rel="noreferrer">Läs om beräkningen ↗</a></div>
							<div class="privacy-note"><span>⌑</span> Dina betyg sparas bara i den här webbläsaren.</div>
						</div>
					</aside>
				</div>
			{:else}
				<div class="program-view">
					<div class="program-toolbar">
						<div><h3>Program för dig</h3><p>Jämför aktuella program och nationella behörighetsprofiler mot dina godkända kurser.</p></div>
						<div class="program-actions"><label class="search-box"><span>⌕</span><input bind:value={search} placeholder="Sök program eller lärosäte" /></label><button class="refresh-button" onclick={loadPrograms} aria-label="Uppdatera programlista">↻</button></div>
					</div>
					{#if !diplomaStatus.ready}<div class="api-notice diploma-notice"><span>!</span><div><strong>Behörighet kan inte bedömas ännu</strong><p>Fyll i betyg för en fullständig gymnasieexamen och godkänt betyg i grundläggande behörighetskurser.</p><ul>{#each diplomaStatus.issues as issue}<li>{issue}</li>{/each}</ul></div></div>{/if}
					{#if diplomaStatus.ready && programError}<div class="api-notice"><span>!</span><div><strong>Programlistan är inte tillgänglig</strong><p>{programError} Du kan fortfarande räkna ditt meritvärde under Mina kurser.</p></div></div>{/if}
					{#if diplomaStatus.ready && programsLoading}<div class="loading-state"><span class="spinner"></span>Hämtar aktuella utbildningar från Skolverket …</div>{/if}
					{#if diplomaStatus.ready && !programsLoading && programs.length > 0}
						<label class="unclear-toggle"><input type="checkbox" bind:checked={showUnclear} /> Visa även program där vissa behörighetskrav behöver kontrolleras</label>
						{#if visiblePrograms.length === 0}<div class="empty-state"><span>↗</span><h4>Inga matchningar ännu</h4><p>Fyll i dina betyg under Mina kurser för att se program du uppfyller behörigheten för.</p><button onclick={() => (activeTab = 'courses')}>Fyll i betyg</button></div>{/if}
						{#each programGroups as group (group.name)}
							<section class="program-category-section">
								<div class="program-category-heading"><h4>{group.name}</h4><span>{group.programs.length} MATCHNINGAR</span></div>
								<div class="program-list">
									{#each group.programs as item (item.program.id)}
									<article class="program-card">
									<div class="program-card-main">
										<div class="program-card-top"><span class="eligibility-pill" class:unclear={item.eligibility === 'unclear'}>{item.eligibility === 'unclear' ? '? KONTROLLERA KRAV' : item.program.recordType === 'profile' ? '✓ MATCHAD PROFIL' : '✓ BEHÖRIG'}</span><span>{item.program.location || item.program.category}</span></div>
										<h4>{item.program.name}</h4><p class="provider">{item.program.provider}</p>
										{#if item.program.requirementText}<p class="requirement-summary">{item.program.requirementText}</p>{/if}
										{#if item.program.antagningspoang?.BI}<p class="admission-score">BI {item.program.antagningspoang.termin} {item.program.antagningspoang.ar}: {formatNumber(item.program.antagningspoang.BI)}</p>{/if}
										{#if item.program.note}<p class="program-note">{item.program.note}</p>{/if}
										{#if item.eligibility === 'unclear'}<p class="unclear-reason">Krav som inte kunde matchas: {item.program.unknownRequirements.join(' · ')}</p>{/if}
									</div>
					<div class="program-score"><span>{item.recommendation ? 'OPTIMERAT MERITVÄRDE' : item.program.recordType === 'profile' ? 'PROFILENS MERITVÄRDE' : 'MERITVÄRDE'}</span><strong>{formatNumber(item.recommendation?.score.total ?? item.score.total)}</strong><small>{item.recommendation ? 'Bästa kursplan för programmet' : `${formatNumber(item.score.comparison)} + ${formatNumber(item.score.meritPoints)} mp`}</small></div>
									{#if item.recommendation}<details class="optimization">
						<summary><span>Optimerade kurser</span><span class="optimal-value">{formatNumber(item.recommendation.score.total)} <i>↗</i></span></summary>
						<div class="optimization-body"><p>Optimal kurskombination. Tomma kursbetyg antas vara E.</p>
							<ul>{#each item.recommendation.selected as id}<li><span>{courseData.kurser.find((course) => course.id === id)?.namn}</span><b>{gradeLabel(state.grades[id] || 'E')}</b></li>{/each}{#each item.recommendation.extended as id}<li><span>{courseData.kurser.find((course) => course.id === id)?.namn}</span><b>{gradeLabel(state.grades[id] || 'E')}</b></li>{/each}</ul></div>
										</details>{/if}
									</article>
									{/each}
								</div>
							</section>
						{/each}
					{/if}
					<div class="data-source">UNDERLAG <a href="https://www.skolverket.se/om-skolverket/oppna-data/api-for-utbildningstillfallen-susa-navet" target="_blank" rel="noreferrer">SKOLVERKET · SUSA-NAVET ↗</a><span>{catalogCompleteness ? 'Lokalt GY11-underlag och aktuella utbildningstillfällen.' : 'Lokalt GY11-underlag är inte komplett: fem enskilda program och nationella behörighetsprofiler; kontrollera alltid utbildningens exakta krav.'} Behörighetsmatchningen är vägledande.</span></div>
				</div>
			{/if}
		</section>
	</main>
	<footer><a class="brand footer-brand" href="#top"><span class="brand-mark">m.</span><span>MERIT<span class="brand-light">RÄKNARE</span></span></a><span>GY11 · TEKNIKSPETS</span><span>BYGGD FÖR NÄSTA STEG <b>↗</b></span></footer>
</div>
