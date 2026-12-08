<script lang="ts">
	import { onMount } from 'svelte';
	import {
		courseData,
		defaultMeritRequirements,
		getDiplomaStatus,
		grades,
		isRequirementMet,
		meritRequirementSubjects,
		optimizeElectives,
		scoreCourses,
		type Grade,
		type MeritRequirementSubject,
		type MeritRequirements,
		type StudentState
	} from '../lib/merit.js';

	const storageKey = 'merit-raknare-gy11-v1';
	const subjectOrder = [...new Set(courseData.kurser.map((course) => courseSubject(course.namn)))];
	const orderedCourses = subjectOrder.flatMap((subject) =>
		courseData.kurser.filter((course) => courseSubject(course.namn) === subject)
	);
	let state: StudentState = { grades: {}, selected: [], extended: [], requirements: { ...defaultMeritRequirements } };
	$: diplomaStatus = getDiplomaStatus(state);
	$: meritScore = scoreCourses(state);

	onMount(() => {
		try {
			const saved = localStorage.getItem(storageKey);
			if (saved) {
				const parsed = JSON.parse(saved) as Partial<StudentState>;
				const savedGrades = parsed.grades ?? {};
				const projectGrade = savedGrades['kurs_23'];
				if (projectGrade && projectGrade !== 'E' && projectGrade !== 'F') delete savedGrades['kurs_23'];
				const requirements = normalizeRequirements(parsed.requirements);
				state = {
					grades: savedGrades,
					...optimizeElectives(savedGrades, requirements),
					requirements
				};
			}
		} catch {
			localStorage.removeItem(storageKey);
		}
	});

	function saveState() {
		localStorage.setItem(storageKey, JSON.stringify(state));
	}

	function setGrade(courseId: string, value: string) {
		const nextGrades = { ...state.grades, [courseId]: value as Grade };
		const course = courseData.kurser.find((item) => item.id === courseId);
		const electiveSelection = course?.valbar ? optimizeElectives(nextGrades, state.requirements) : {};
		state = { ...state, grades: nextGrades, ...electiveSelection };
		saveState();
	}

	function clearChosenElectiveGrade(courseId: string, grade: string) {
		const course = courseData.kurser.find((item) => item.id === courseId);
		if (course?.valbar && state.grades[courseId] === grade) setGrade(courseId, '');
	}

	function normalizeRequirements(saved?: Partial<MeritRequirements>): MeritRequirements {
		return Object.fromEntries(meritRequirementSubjects.map(({ id, levels }) => {
			const value = saved?.[id];
			return [id, typeof value === 'number' && levels.some((level) => level.value === value) ? value : null];
		})) as MeritRequirements;
	}

	function requirementSliderValue(subject: MeritRequirementSubject, selected: number | null) {
		if (selected === null) return 0;
		return (meritRequirementSubjects.find((item) => item.id === subject)?.levels.findIndex((level) => level.value === selected) ?? -1) + 1;
	}

	function requirementLabel(subject: MeritRequirementSubject, selected: number | null) {
		if (selected === null) return 'Inget krav';
		const config = meritRequirementSubjects.find((item) => item.id === subject);
		return `${config?.label} ${config?.levels.find((level) => level.value === selected)?.label ?? selected}`;
	}

	function setRequirement(subject: MeritRequirementSubject, sliderValue: string) {
		const config = meritRequirementSubjects.find((item) => item.id === subject);
		const selectedIndex = Number(sliderValue);
		const level = selectedIndex === 0 ? null : config?.levels[selectedIndex - 1]?.value ?? null;
		const requirements = { ...state.requirements, [subject]: level };
		state = { ...state, requirements, ...optimizeElectives(state.grades, requirements) };
		saveState();
	}

	function reset() {
		state = { grades: {}, selected: [], extended: [], requirements: state.requirements };
		saveState();
	}

	function formatNumber(value: number) {
		return new Intl.NumberFormat('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
	}

	function courseSubject(name: string) {
		if (/^matematik\s*[–-]\s*specialisering/i.test(name)) return 'Matematik';
		if (/^teknik\s*[–-]\s*specialisering/i.test(name)) return 'Teknik';
		if (/^tillämpad programmering/i.test(name)) return 'Programmering';
		const levelStart = name.search(/\s+\d/);
		return levelStart > 0 ? name.slice(0, levelStart).trim() : name.trim();
	}
</script>

<svelte:head>
	<title>Meriträknare GY11 · Teknikspets</title>
	<meta name="description" content="Räkna ut ditt meritvärde från GY11 genom att fylla i dina gymnasiebetyg." />
</svelte:head>

<div class="mx-auto min-h-screen max-w-[1920px] bg-[#f5f6f1] text-[#14251e]">
	<main class="px-5 pb-14 pt-9 sm:px-[6%] lg:px-[8%] lg:pb-[86px] lg:pt-[55px]">
		<div class="mb-7 flex items-end justify-between gap-4 border-b border-[#dfe5df] pb-4">
			<h1 class="m-0 text-[25px] font-medium tracking-tight sm:text-[28px] lg:text-[38px]">Kurser och betyg</h1>
			<button class="border-0 bg-transparent py-2 text-sm text-[#718078] hover:text-[#20553e]" onclick={reset}>Rensa alla betyg <span class="ml-1 text-lg">↺</span></button>
		</div>

		<div class="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_270px] lg:gap-[46px] 2xl:grid-cols-[220px_minmax(0,1fr)_270px] 2xl:gap-8">
			<aside class="order-1 min-w-0 rounded-sm border border-[#e2e8e1] bg-white p-4 lg:col-span-2 lg:row-start-1 lg:p-5 2xl:sticky 2xl:top-6 2xl:col-span-1 2xl:col-start-1 2xl:row-start-1 2xl:self-start">
				<h2 class="m-0 text-base font-semibold tracking-tight text-[#31443a]">Krav för meritpoäng</h2>
				<p class="mb-4 mt-1 text-xs leading-relaxed text-[#859189]">Välj högsta kursnivån som krävs. Den och lägre nivåer ger inga meritpoäng.</p>
				<div class="grid gap-4 lg:grid-cols-3 2xl:grid-cols-1">
					{#each meritRequirementSubjects as subject}
						{@const requirementMet = isRequirementMet(state, subject.id)}
						<section class="min-w-0 rounded-sm bg-[#f5f6f1] p-3">
							<div class="flex items-start justify-between gap-2">
								<label for={`requirement-${subject.id}`} class="text-sm font-semibold text-[#34473c]">{subject.label}</label>
								<span class="shrink-0 text-right text-xs font-medium text-[#20553e]">{requirementLabel(subject.id, state.requirements[subject.id])}</span>
							</div>
							<input id={`requirement-${subject.id}`} type="range" min="0" max={subject.levels.length} step="1" value={requirementSliderValue(subject.id, state.requirements[subject.id])} oninput={(event) => setRequirement(subject.id, event.currentTarget.value)} aria-label={`Kravsnivå i ${subject.label}`} class="mt-3 w-full cursor-pointer accent-[#20553e]" />
							<div class="grid px-2 text-center font-mono text-[9px] text-[#89958d]" style={`grid-template-columns: repeat(${subject.levels.length + 1}, minmax(0, 1fr))`}><span>—</span>{#each subject.levels as level}<span>{level.label}</span>{/each}</div>
							<div class={`mt-2 text-xs ${requirementMet === null ? 'text-[#879189]' : requirementMet ? 'text-[#38664d]' : 'text-[#9a564d]'}`}>
								{requirementMet === null ? 'Inget krav valt' : requirementMet ? 'Krav uppfyllt' : 'Krav saknas'}
							</div>
						</section>
					{/each}
				</div>
			</aside>

			<div class="order-3 min-w-0 lg:order-2 lg:col-start-1 lg:row-start-2 2xl:col-start-2 2xl:row-start-1">
				<div class="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
					<div>
						<h2 class="m-0 text-lg font-semibold tracking-tight sm:text-xl lg:text-[22px]">Dina kurser & betyg</h2>
						<p class="mb-0 mt-1.5 max-w-[520px] text-xs leading-relaxed text-[#859189] sm:text-sm lg:text-[15px]">Välj betyg från ditt betygsdokument. Klicka på valt betyg igen för att ta bort en valbar kurs.</p>
					</div>
					<div class="flex items-center gap-1.5 pb-0.5 font-mono text-[10px] text-[#748078] sm:text-[11px]" aria-label="Betygspoäng från A 20 till F 0"><span class="font-medium text-[#20553e]">A</span><span>20</span><i class="px-1 not-italic text-[#bbc3bc]">—</i><span>F</span><span>0</span></div>
				</div>

				<div class="overflow-hidden">
					{#each orderedCourses as course}
							<div class={`grid min-h-[88px] grid-cols-[18px_minmax(0,1fr)_45px] grid-rows-[auto_auto_auto] items-center gap-x-2 gap-y-1.5 border-b border-[#e9ede8] py-2 sm:min-h-[68px] sm:grid-cols-[20px_minmax(0,1fr)_46px_62px_max-content] sm:grid-rows-1 sm:gap-[7px] sm:py-0 lg:min-h-[78px] lg:grid-cols-[24px_minmax(0,1fr)_52px_60px_max-content] lg:gap-3 xl:grid-cols-[24px_minmax(0,1fr)_62px_82px_max-content] ${course.valbar ? `-mx-1 px-1 sm:-mx-[9px] sm:px-[9px] ${state.grades[course.id] ? 'bg-[#f0f3ed]' : 'bg-[#e9ebe7]'}` : ''}`}>
								<div class="col-start-1 row-span-3 flex items-center justify-center sm:row-span-1">
									{#if course.valbar}<span class="sr-only">Valbar kurs</span>
									{:else if course.typ === 'gymnasiearbete'}<span class="font-mono text-xs text-[#a8b1aa]">—</span>{:else}<span class="text-base text-[#86a28f]">•</span>{/if}
								</div>
								<div class={`relative col-start-2 row-start-1 min-w-0 ${course.valbar && state.extended.includes(course.id) ? 'pr-8' : ''} sm:row-auto`}>
									<div class="flex min-w-0 items-center gap-2">
										<strong class={`block min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-xs font-medium sm:text-sm lg:text-[clamp(16px,1vw,19px)] ${course.valbar && !state.grades[course.id] ? 'text-[#7f8981]' : 'text-[#34473c]'}`}>{course.namn}</strong>
									</div>
								<span class={`mt-1 block font-mono text-[7px] tracking-tight sm:text-[9px] lg:text-[11px] ${course.valbar && !state.grades[course.id] ? 'text-[#aab1ab]' : 'text-[#9ba59d]'}`}>{course.kurskod}{course.valbar ? ' · VALBAR' : ''}{course.typ === 'gymnasiearbete' ? ' · ENDAST E/F · RÄKNAS EJ I JÄMFÖRELSETAL' : ''}</span>
									{#if course.valbar && state.extended.includes(course.id)}<span aria-label="Utökad kurs" title="Utökad kurs" class="absolute right-0 top-1/2 grid -translate-y-1/2 place-items-center rounded-sm bg-[#e2edda] px-1.5 py-1 font-mono text-[9px] font-semibold leading-none text-[#38664d] lg:text-[10px]">U</span>{/if}
								</div>
								<span class="col-start-3 row-start-1 text-right font-mono text-[11px] text-[#65756b] sm:row-auto sm:text-xs lg:text-sm">{course.gymnasiepoang} <small class="text-[9px] text-[#a4ada6] lg:text-[11px]">p</small></span>
								{#if course.mojlig_meritpoang > 0}<span class="col-start-2 row-start-3 justify-self-start rounded-sm bg-[#e2edda] px-1.5 py-1 font-mono text-[9px] text-[#38664d] sm:col-start-4 sm:row-auto sm:justify-self-center sm:text-[10px] lg:px-2 lg:py-[7px] lg:text-[11px]">+{formatNumber(course.mojlig_meritpoang)} mp</span>{:else}<span class="col-start-2 row-start-3 justify-self-start font-mono text-xs text-[#c3cbc4] sm:col-start-4 sm:row-auto sm:justify-self-center">—</span>{/if}
								<fieldset class="col-start-2 row-start-2 flex min-w-0 justify-start gap-1 border-0 p-0 sm:col-start-5 sm:row-auto sm:justify-end sm:gap-1 lg:gap-1 xl:gap-3" aria-label={`Betyg i ${course.namn}`}>
									{#each (course.typ === 'gymnasiearbete' ? ['E', 'F'] : grades.slice(1)) as grade}
										<label class="relative cursor-pointer">
												<input class="absolute inset-0 m-0 size-full cursor-pointer opacity-0 peer" type="radio" name={`grade-${course.id}`} value={grade} checked={state.grades[course.id] === grade} onclick={() => clearChosenElectiveGrade(course.id, grade)} onchange={() => setGrade(course.id, grade)} />
											<span class={`grid size-[27px] place-items-center rounded-sm border font-mono text-xs transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#98b356] sm:size-6 sm:text-[11px] lg:size-8 lg:text-sm xl:size-11 xl:text-base ${state.grades[course.id] === grade ? 'border-[#20553e] bg-[#20553e] text-white' : 'border-[#dfe5df] bg-white text-[#637168]'}`}>{grade}</span>
										</label>
									{/each}
								</fieldset>
							</div>
					{/each}
				</div>
			</div>

			<aside class="order-2 min-w-0 lg:order-3 lg:col-start-2 lg:row-start-2 lg:border-l lg:border-[#e0e6df] lg:pl-6 2xl:col-start-3 2xl:row-start-1">
				<div class="flex flex-col gap-3 lg:sticky lg:top-6">
					<div class="w-full rounded-sm bg-white p-5 text-[#14251e] shadow-[0_6px_22px_#10271d12] sm:p-7 lg:p-5">
						<div class="flex items-center justify-between font-mono text-[10px] tracking-wide text-[#718079] sm:text-[11px]">MERITVÄRDE <span class="text-base text-[#20553e]">{diplomaStatus.ready ? '↗' : '—'}</span></div>
						{#if diplomaStatus.ready}
							<div class="my-3 whitespace-nowrap text-[clamp(40px,6vw,60px)] font-medium tracking-[-.06em]">{formatNumber(meritScore.total)}<span class="ml-1.5 font-mono text-xs tracking-normal text-[#9aa39d] sm:text-[13px]">/ 22,50</span></div>
							<div class="my-3 h-px bg-[#e4e9e3]"></div>
							<div class="flex justify-between text-sm text-[#69756f]"><span>Jämförelsetal</span><strong class="font-mono text-[#14251e]">{formatNumber(meritScore.comparison)}</strong></div>
							<div class="mt-2 flex justify-between text-sm text-[#69756f]"><span>Meritpoäng</span><strong class="font-mono text-[#14251e]">+{formatNumber(meritScore.meritPoints)}</strong></div>
							<div class="mt-4 h-1 bg-[#edf0e9]"><span class="block h-full bg-[#20553e] transition-[width]" style={`width:${Math.min(100, meritScore.total / 22.5 * 100)}%`}></span></div>
							<div class="mt-2 flex justify-between font-mono text-[9px] tracking-wide text-[#849087]"><span>MERITVÄRDE</span><span>MAX 22,50</span></div>
						{:else}
							<h2 class="mb-2 mt-5 text-xl font-semibold leading-tight tracking-tight">Meritvärde visas efter examen</h2>
							<p class="m-0 text-xs leading-relaxed text-[#748078]">Komplettera examensunderlaget för att räkna meritvärde.</p>
							<ul class="mb-4 mt-3 space-y-1.5 pl-4 text-xs leading-relaxed text-[#52665a]">{#each diplomaStatus.issues.slice(0, 3) as issue}<li>{issue}</li>{/each}</ul>
							<div class="mt-4 flex justify-between gap-2 font-mono text-[9px] tracking-wide text-[#849087]"><span>{diplomaStatus.gradedPoints} av 2 400 poäng betygsatta</span><span>KRÄVS FÖR BERÄKNING</span></div>
						{/if}
					</div>
					<div class="relative border-b border-[#e2e8e1] py-5 pl-7 text-xs leading-relaxed text-[#7a877f] lg:text-[13px]">
						<span class="absolute left-0 top-5 grid size-4 place-items-center rounded-full border border-[#aeb9af] font-serif text-[10px] text-[#718178]">i</span>
						<p class="m-0"><strong class="text-[#34473b]">Så räknas det</strong><br />Gymnasiearbete påverkar inte jämförelsetalet. Utökade kurser räknas bara när de ger meritpoäng.</p>
						<p class="mb-0 mt-2 text-[11px] leading-relaxed text-[#8b968e]">Markeringen av utökade kurser är ett försök att optimera meritvärdet. Vilka kurser som bör markeras kan variera beroende på dina planer.</p>
						<a class="mt-2 inline-block text-[11px] font-semibold text-[#42664e] no-underline hover:underline" href="https://www.antagning.se/sv/betyg-och-behorighet/gymnasieskolan/gymnasieexamen-2014-och-framat/rakna-ut-ditt-meritvarde/" target="_blank" rel="noreferrer">Läs om beräkningen ↗</a>
					</div>
					<div class="text-[10px] leading-relaxed text-[#98a29a] sm:text-[11px]">⌑ Dina betyg sparas bara i den här webbläsaren.</div>
				</div>
			</aside>
		</div>
	</main>
</div>
