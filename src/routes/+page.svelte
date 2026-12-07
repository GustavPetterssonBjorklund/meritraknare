<script lang="ts">
	import { onMount } from 'svelte';
	import {
		checkEligibility,
		courseData,
		grades,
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
	let programs: Program[] = [];
	let programsLoading = true;
	let programError = '';
	let search = '';
	let activeTab: 'courses' | 'programs' = 'courses';
	let showUnclear = false;
	$: overallScore = scoreCourses(state);
	$: selectedOptionalPoints =
		courseData.kurser
			.filter((course) => course.valbar && state.selected.includes(course.id))
			.reduce((sum, course) => sum + course.gymnasiepoang, 0);
	$: visiblePrograms =
		programs
			.map((program) => ({
				program,
				eligibility: checkEligibility(program, state),
				score: scoreCourses(state, program),
				recommendation: optimizeCourses(state, program)
			}))
			.filter(({ program, eligibility }) =>
				(eligibility === 'eligible' || (showUnclear && eligibility === 'unclear')) &&
				`${program.name} ${program.provider} ${program.location}`.toLowerCase().includes(search.toLowerCase())
			)
			.sort((a, b) => b.score.total - a.score.total || a.program.name.localeCompare(b.program.name, 'sv'));

	onMount(() => {
		try {
			const saved = localStorage.getItem(storageKey);
			if (saved) {
				const parsed = JSON.parse(saved) as StudentState;
				state = {
					grades: parsed.grades ?? {},
					selected: Array.isArray(parsed.selected) ? parsed.selected : [],
					extended: Array.isArray(parsed.extended) ? parsed.extended : []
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
			programs = payload as Program[];
			if (programs.length === 0) programError = 'Inga program hittades i utbildningskällan.';
		} catch (error) {
			programError = error instanceof Error ? error.message : 'Programlistan kunde inte hämtas just nu.';
		} finally {
			programsLoading = false;
		}
	}

	function setGrade(courseId: string, value: string) {
		state = { ...state, grades: { ...state.grades, [courseId]: value as Grade } };
		saveState();
	}

	function toggleCourse(courseId: string) {
		const selected = new Set(state.selected);
		if (selected.has(courseId)) selected.delete(courseId);
		else {
			const course = courseData.kurser.find((item) => item.id === courseId);
			if (!course || selectedOptionalPoints + course.gymnasiepoang > courseData.individuellt_val_poang) return;
			selected.add(courseId);
		}
		state = { ...state, selected: [...selected] };
		saveState();
	}

	function toggleExtended(courseId: string) {
		if (state.selected.includes(courseId)) return;
		const extended = new Set(state.extended);
		if (extended.has(courseId)) extended.delete(courseId);
		else extended.add(courseId);
		state = { ...state, extended: [...extended] };
		saveState();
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
				<p class="hero-intro">Fyll i dina gymnasiebetyg. Se ditt meritvärde och vilka högskoleprogram du kan söka.</p>
				<div class="hero-footnote">Teknikprogrammet <span>·</span> Teknikspets <span>·</span> Gy11</div>
			</div>
			<div class="score-card" aria-live="polite">
				<div class="score-card-top"><span>PRELIMINÄRT MERITVÄRDE</span><span class="score-symbol">↗</span></div>
				<div class="big-score">{formatNumber(overallScore.total)}<span>/ 22,50</span></div>
				<div class="score-rule"></div>
				<div class="score-breakdown"><span>Jämförelsetal</span><strong>{formatNumber(overallScore.comparison)}</strong></div>
				<div class="score-breakdown"><span>Meritpoäng</span><strong>+ {formatNumber(overallScore.meritPoints)}</strong></div>
				<div class="score-context">Programkrav kan påverka dina meritpoäng.</div>
				<div class="score-progress"><span style={`width:${Math.min(100, overallScore.total / 22.5 * 100)}%`}></span></div>
				<div class="score-card-foot"><span>{overallScore.countedPoints} av 2 400 betygsatta poäng</span><span>MAX 22,50</span></div>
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
											{#if course.valbar}
												<input type="checkbox" checked={state.selected.includes(course.id)} disabled={state.extended.includes(course.id) || (!state.selected.includes(course.id) && selectedOptionalPoints + course.gymnasiepoang > courseData.individuellt_val_poang)} onchange={() => toggleCourse(course.id)} aria-label={`Ta med ${course.namn} i individuellt val`} />
											{:else if course.typ === 'gymnasiearbete'}<span class="excluded-mark">—</span>{:else}<span class="required-mark">•</span>{/if}
										</div>
										<div class="course-name"><strong>{course.namn}</strong><span>{course.kurskod}{course.valbar ? ' · VALBAR' : ''}{course.typ === 'gymnasiearbete' ? ' · RÄKNAS EJ I JÄMFÖRELSETAL' : ''}</span></div>
										<span class="course-points">{course.gymnasiepoang} <small>p</small></span>
										{#if course.mojlig_meritpoang > 0}<span class="merit-badge">+{formatNumber(course.mojlig_meritpoang)} mp</span>{:else}<span class="merit-empty">—</span>{/if}
										{#if course.valbar}<label class="extended-toggle"><input type="checkbox" checked={state.extended.includes(course.id)} disabled={state.selected.includes(course.id)} onchange={() => toggleExtended(course.id)} /><span>Utökad</span></label>{:else}<span></span>{/if}
										<label class="grade-select-label"><span class="sr-only">Betyg i {course.namn}</span><select value={state.grades[course.id] ?? ''} onchange={(event) => setGrade(course.id, event.currentTarget.value)}><option value="">Betyg</option>{#each grades.slice(1) as grade}<option value={grade}>{grade}</option>{/each}</select></label>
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
								<p>Markera ordinarie val eller kryssa i Utökad för en utökad kurs. Tomma kursplatser räknas inte.</p>
							</div>
							<div class="aside-note"><span class="note-icon">i</span><p><strong>Så räknas det</strong><br />Gymnasiearbete påverkar inte jämförelsetalet. Utökade kurser räknas bara när de krävs för behörighet eller ger meritpoäng.</p><a href="https://www.antagning.se/sv/betyg-och-behorighet/gymnasieskolan/gymnasieexamen-2014-och-framat/rakna-ut-ditt-meritvarde/" target="_blank" rel="noreferrer">Läs om beräkningen ↗</a></div>
							<div class="privacy-note"><span>⌑</span> Dina betyg sparas bara i den här webbläsaren.</div>
						</div>
					</aside>
				</div>
			{:else}
				<div class="program-view">
					<div class="program-toolbar">
						<div><h3>Program för dig</h3><p>Meritvärdet räknas om för varje programs särskilda behörighetskrav.</p></div>
						<div class="program-actions"><label class="search-box"><span>⌕</span><input bind:value={search} placeholder="Sök program eller lärosäte" /></label><button class="refresh-button" onclick={loadPrograms} aria-label="Uppdatera programlista">↻</button></div>
					</div>
					{#if programError}<div class="api-notice"><span>!</span><div><strong>Programlistan är inte tillgänglig</strong><p>{programError} Du kan fortfarande räkna ditt meritvärde under Mina kurser.</p></div></div>{/if}
					{#if programsLoading}<div class="loading-state"><span class="spinner"></span>Hämtar aktuella utbildningar från Skolverket …</div>{/if}
					{#if !programsLoading && programs.length > 0}
						<label class="unclear-toggle"><input type="checkbox" bind:checked={showUnclear} /> Visa även program där vissa behörighetskrav behöver kontrolleras</label>
						{#if visiblePrograms.length === 0}<div class="empty-state"><span>↗</span><h4>Inga matchningar ännu</h4><p>Fyll i dina betyg under Mina kurser för att se program du uppfyller behörigheten för.</p><button onclick={() => (activeTab = 'courses')}>Fyll i betyg</button></div>{/if}
						<div class="program-list">
							{#each visiblePrograms as item (item.program.id)}
								<article class="program-card">
									<div class="program-card-main">
										<div class="program-card-top"><span class="eligibility-pill" class:unclear={item.eligibility === 'unclear'}>{item.eligibility === 'eligible' ? '✓ BEHÖRIG' : '? KONTROLLERA KRAV'}</span><span>{item.program.location}</span></div>
										<h4>{item.program.name}</h4><p class="provider">{item.program.provider}</p>
										{#if item.program.requirementText}<p class="requirement-summary">{item.program.requirementText}</p>{/if}
										{#if item.eligibility === 'unclear'}<p class="unclear-reason">Krav som inte kunde matchas: {item.program.unknownRequirements.join(' · ')}</p>{/if}
									</div>
									<div class="program-score"><span>DITT MERITVÄRDE</span><strong>{formatNumber(item.score.total)}</strong><small>{formatNumber(item.score.comparison)} + {formatNumber(item.score.meritPoints)} mp</small></div>
									<details class="optimization">
										<summary><span>Optimal kursplan</span><span class="optimal-value">{formatNumber(item.recommendation.score.total)} <i>↗</i></span></summary>
										<div class="optimization-body"><p>Beräknad förbättring <strong>+{formatNumber(item.recommendation.score.total - item.score.total)}</strong>. Tomma rekommenderade betyg antas vara E.</p>
										{#if item.recommendation.selected.length === state.selected.length && item.recommendation.extended.length === state.extended.length}<p>Din nuvarande kursplan ger redan högst beräknat meritvärde bland alternativen i kursunderlaget.</p>{:else}
											<ul>{#each item.recommendation.selected.filter((id) => !state.selected.includes(id)) as id}<li><span>{courseData.kurser.find((course) => course.id === id)?.namn}</span><b>Individuellt val · {gradeLabel(state.grades[id] || 'E')}</b></li>{/each}{#each item.recommendation.extended.filter((id) => !state.extended.includes(id)) as id}<li><span>{courseData.kurser.find((course) => course.id === id)?.namn}</span><b>Utökad kurs · {gradeLabel(state.grades[id] || 'E')}</b></li>{/each}</ul>{/if}</div>
										</details>
								</article>
							{/each}
						</div>
					{/if}
					<div class="data-source">UTBILDNINGSDATA FRÅN <a href="https://www.skolverket.se/om-skolverket/oppna-data/api-for-utbildningstillfallen-susa-navet" target="_blank" rel="noreferrer">SKOLVERKET · SUSA-NAVET ↗</a><span>Behörighet kontrolleras mot angivna GY11-kurser och är vägledande.</span></div>
				</div>
			{/if}
		</section>
	</main>
	<footer><a class="brand footer-brand" href="#top"><span class="brand-mark">m.</span><span>MERIT<span class="brand-light">RÄKNARE</span></span></a><span>GY11 · TEKNIKSPETS</span><span>BYGGD FÖR NÄSTA STEG <b>↗</b></span></footer>
</div>
