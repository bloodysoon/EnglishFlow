import type { SupabaseClient } from "@supabase/supabase-js";

import type { TimelineDay } from "@/features/achievements/timeline";
import { CEFR_LEVELS, drawLevels, levelWeights, withoutLevel, type CefrLevel } from "@/features/dictionary/cefr";
import { learnerLevel, type LearnerLevel } from "@/features/leitner/xp";
import { splitTranslationCell } from "@/features/dictionary/dictionary-translations";
import { logSupabaseError } from "@/lib/supabase/log-error";
import { fetchWiktionaryDraft } from "./lookup";
import type { Statistics } from "./statistics";
import { dueForecast, learningStats, streakDays, utcDay, type LearningStats, type UserWordRow } from "./stats";
import { PRACTICE_COLUMNS, toPracticeEntry } from "@/features/writing/history";
import { withPractice, wordTimeline, type TimelineStep } from "./timeline";

type Row = Record<string, unknown>;

// ---------------------------------------------------------------------
// Dashboard summary
// ---------------------------------------------------------------------

export type LearningOverview = LearningStats & {
  xpTotal: number;
  level: LearnerLevel;
  streak: number;
  // Missed days filled by streak freezes; they count for streaks only.
  frozenDays: string[];
  today: string;
  // Words due on each of the next 7 days, today (with overdue) first.
  dueByDay: number[];
};

// Spends earned streak freezes on days missed since the last practice and
// returns every frozen day. Empty when the database is not ready for it.
async function spendStreakFreezes(supabase: SupabaseClient): Promise<string[]> {
  const { data, error } = await supabase.rpc("use_streak_freezes");
  if (error) {
    logSupabaseError("[Learn] Streak freezes failed", error);
    return [];
  }
  return ((data as string[] | null) ?? []).map(String);
}

export async function getLearningOverview(supabase: SupabaseClient): Promise<LearningOverview> {
  const [{ data, error }, frozenDays] = await Promise.all([
    supabase.rpc("my_learning_summary"),
    spendStreakFreezes(supabase),
  ]);
  if (error) throw error;

  const summary = (data ?? {}) as { words?: UserWordRow[]; xp_total?: number; active_days?: string[]; today?: string };
  const today = summary.today ?? utcDay();
  const xpTotal = Number(summary.xp_total ?? 0);

  return {
    ...learningStats(summary.words ?? [], today),
    xpTotal,
    level: learnerLevel(xpTotal),
    streak: streakDays([...(summary.active_days ?? []), ...frozenDays], today),
    frozenDays,
    today,
    dueByDay: dueForecast(summary.words ?? [], today),
  };
}

// ---------------------------------------------------------------------
// Hard words: the ones the learner forgets most (ranked in SQL)
// ---------------------------------------------------------------------

export type HardWord = {
  wordId: string;
  lemma: string;
  box: number;
  forgot: number;
  reviews: number;
};

export async function getHardWords(supabase: SupabaseClient, limit = 5, offset = 0): Promise<HardWord[]> {
  const { data, error } = await supabase.rpc("my_hard_words", { p_limit: limit, p_offset: offset });
  if (error) throw error;

  return ((data ?? []) as Row[]).map((row) => ({
    wordId: String(row.word_id),
    lemma: String(row.lemma),
    box: Number(row.box),
    forgot: Number(row.forgot),
    reviews: Number(row.reviews),
  }));
}

export type ReviewEvent = { wordId: string; remembered: boolean; at: string };

// Every review since a UTC day, newest first.
// shortcut: at most 10 pages of the 1000-row API cap (10 000 reviews); aggregate in SQL if learners get past that.
export async function getReviewsSince(supabase: SupabaseClient, userId: string, day: string): Promise<ReviewEvent[]> {
  const PAGE = 1000;
  const events: ReviewEvent[] = [];
  for (let page = 0; page < 10; page++) {
    const { data, error } = await supabase
      .from("xp_events")
      .select("word_id, reason, created_at")
      .eq("user_id", userId)
      .in("reason", ["review_remembered", "review_forgot"])
      .not("word_id", "is", null)
      .gte("created_at", `${day}T00:00:00Z`)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(page * PAGE, (page + 1) * PAGE - 1);
    if (error) throw error;
    const rows = data as Row[];
    events.push(
      ...rows.map((row) => ({
        wordId: String(row.word_id),
        remembered: row.reason === "review_remembered",
        at: String(row.created_at),
      })),
    );
    if (rows.length < PAGE) break;
  }
  return events;
}

// ---------------------------------------------------------------------
// Statistics page (aggregated in SQL by my_statistics)
// ---------------------------------------------------------------------

export async function getStatistics(supabase: SupabaseClient): Promise<Statistics> {
  const { data, error } = await supabase.rpc("my_statistics");
  if (error) throw error;

  const raw = (data ?? {}) as {
    today?: string;
    days?: Row[];
    hours?: Row[];
    levels?: Row[];
    mastery?: { count?: number; avg_days?: number | string | null };
  };

  const hoursUtc = Array<number>(24).fill(0);
  for (const row of raw.hours ?? []) hoursUtc[Number(row.hour)] = Number(row.reviews);

  return {
    today: raw.today ?? utcDay(),
    days: (raw.days ?? []).map((row) => ({
      day: String(row.day),
      remembered: Number(row.remembered),
      forgot: Number(row.forgot),
      xp: Number(row.xp),
    })),
    hoursUtc,
    levels: (raw.levels ?? []).map((row) => ({
      level: String(row.level),
      remembered: Number(row.remembered),
      forgot: Number(row.forgot),
    })),
    mastery: {
      count: Number(raw.mastery?.count ?? 0),
      // numeric arrives as a number or a string; null when nothing was mastered.
      avgDays: raw.mastery?.avg_days == null ? null : Number(raw.mastery.avg_days),
    },
  };
}

// My words per CEFR level, next to the dictionary's size for that level.
export type LevelWords = { level: string; dictionary: number; known: number; mastered: number; learning: number };

// Empty when the database is not ready for it: the section just hides.
export async function getWordsByLevel(supabase: SupabaseClient): Promise<LevelWords[]> {
  const { data, error } = await supabase.rpc("my_words_by_level");
  if (error) {
    logSupabaseError("[Statistics] Words by level failed", error);
    return [];
  }
  return ((data as Row[] | null) ?? []).map((row) => ({
    level: String(row.level),
    dictionary: Number(row.dictionary ?? 0),
    known: Number(row.known ?? 0),
    mastered: Number(row.mastered ?? 0),
    learning: Number(row.learning ?? 0),
  }));
}

// My words per part of speech ("" = not sure), most words first.
export type TypeWords = { type: string; dictionary: number; known: number; mastered: number; learning: number };

export async function getWordsByType(supabase: SupabaseClient): Promise<TypeWords[]> {
  const { data, error } = await supabase.rpc("my_words_by_type");
  if (error) {
    logSupabaseError("[Statistics] Words by type failed", error);
    return [];
  }
  return ((data as Row[] | null) ?? []).map((row) => ({
    type: String(row.type ?? ""),
    dictionary: Number(row.dictionary ?? 0),
    known: Number(row.known ?? 0),
    mastered: Number(row.mastered ?? 0),
    learning: Number(row.learning ?? 0),
  }));
}

// My words per topic, most words first (a word may count in several).
export type TopicWords = { topic: string; dictionary: number; known: number; mastered: number; learning: number };

export async function getWordsByTopic(supabase: SupabaseClient): Promise<TopicWords[]> {
  const { data, error } = await supabase.rpc("my_words_by_topic");
  if (error) {
    logSupabaseError("[Statistics] Words by topic failed", error);
    return [];
  }
  return ((data as Row[] | null) ?? []).map((row) => ({
    topic: String(row.topic),
    dictionary: Number(row.dictionary ?? 0),
    known: Number(row.known ?? 0),
    mastered: Number(row.mastered ?? 0),
    learning: Number(row.learning ?? 0),
  }));
}

// ---------------------------------------------------------------------
// Timeline page (one row per day, from my_timeline)
// ---------------------------------------------------------------------

export async function getTimeline(supabase: SupabaseClient): Promise<TimelineDay[]> {
  const { data, error } = await supabase.rpc("my_timeline");
  if (error) throw error;

  const words = (list: unknown) =>
    ((list as Row[] | null) ?? []).map((w) => ({ id: String(w.id), lemma: String(w.lemma), known: w.known === true }));
  return ((data as Row[] | null) ?? []).map((row) => ({
    day: String(row.day),
    active: row.active === true,
    remembered: Number(row.remembered),
    forgot: Number(row.forgot),
    xp: Number(row.xp),
    mastered: Number(row.mastered),
    levels: (row.levels ?? {}) as Record<string, number>,
    added: Number(row.added),
    known: Number(row.known),
    words: words(row.words),
    boxes: Object.fromEntries(
      Object.entries((row.boxes ?? {}) as Record<string, Row>).map(([box, b]) => [
        Number(box),
        { count: Number(b.count), words: words(b.words) },
      ]),
    ),
    practice: {
      count: Number((row.practice as Row | null)?.count ?? 0),
      clean: Number((row.practice as Row | null)?.clean ?? 0),
      words: words((row.practice as Row | null)?.words),
    },
  }));
}

// One event of a timeline day, for the day's detail view.
export type DayStep = TimelineStep & {
  wordId: string;
  lemma: string;
  level: string | null;
  translation: string | null;
  // Where the word is now, not on that day; no box while it is known or waits in the queue.
  box: number | null;
  known: boolean;
};

// Everything that happened on one UTC day, oldest first. Each touched word's
// whole log is replayed so box moves are right, then cut to the day.
// shortcut: words removed since drop out (no added_at to replay from); reads up to 1000 log rows.
export async function getDaySteps(
  supabase: SupabaseClient,
  userId: string,
  day: string,
  language: "ru" | "ro" | "id",
): Promise<DayStep[]> {
  const from = `${day}T00:00:00Z`;
  const to = new Date(Date.parse(from) + 86_400_000).toISOString();
  const [events, added, practice] = await Promise.all([
    supabase.from("xp_events").select("word_id").eq("user_id", userId).gte("created_at", from).lt("created_at", to),
    supabase.from("user_words").select("word_id").eq("user_id", userId).gte("added_at", from).lt("added_at", to),
    supabase
      .from("practice_sentences")
      .select(`word_id, ${PRACTICE_COLUMNS}`)
      .eq("user_id", userId)
      .gte("created_at", from)
      .lt("created_at", to),
  ]);
  for (const r of [events, added, practice]) if (r.error) throw r.error;

  const ids = [
    ...new Set(
      [events.data, added.data, practice.data].flatMap((rows) =>
        ((rows as Row[] | null) ?? []).flatMap((r) => (r.word_id ? [String(r.word_id)] : [])),
      ),
    ),
  ];
  if (ids.length === 0) return [];

  const [mine, log] = await Promise.all([
    supabase
      .from("user_words")
      .select("word_id, added_at, box, due_on, known, words(lemma, cefr_level, word_translations(language, translation))")
      .eq("user_id", userId)
      .in("word_id", ids)
      .eq("words.word_translations.language", language),
    supabase
      .from("xp_events")
      .select("word_id, reason, amount, created_at")
      .eq("user_id", userId)
      .in("word_id", ids)
      .lt("created_at", to)
      .order("created_at", { ascending: true })
      .limit(1000),
  ]);
  if (mine.error) throw mine.error;
  if (log.error) throw log.error;

  const logRows = (log.data as Row[] | null) ?? [];
  const practiceRows = (practice.data as Row[] | null) ?? [];
  const inDay = (at: string) => Date.parse(at) >= Date.parse(from) && Date.parse(at) < Date.parse(to);
  return ((mine.data as Row[] | null) ?? [])
    .flatMap((w) => {
      const wordId = String(w.word_id);
      const lemma = String((w.words as Row | null)?.lemma ?? "");
      const level = ((w.words as Row | null)?.cefr_level as string | null) ?? null;
      const translation = (((w.words as Row | null)?.word_translations as Row[] | undefined)?.[0]?.translation as string | undefined) ?? null;
      const known = w.known === true;
      const box = known || w.due_on === null ? null : Number(w.box);
      const steps = withPractice(
        wordTimeline(
          String(w.added_at),
          logRows
            .filter((e) => e.word_id === w.word_id)
            .map((e) => ({ reason: String(e.reason), amount: Number(e.amount), at: String(e.created_at) })),
        ),
        practiceRows.filter((p) => p.word_id === w.word_id).map(toPracticeEntry),
      );
      return steps.filter((s) => inDay(s.at)).map((s) => ({ ...s, wordId, lemma, level, translation, box, known }));
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

// ---------------------------------------------------------------------
// Today's reviews
// ---------------------------------------------------------------------

export type WordCard = {
  wordId: string;
  lemma: string;
  partOfSpeech: string;
  ipa: string | null;
  example: string | null;
  level: CefrLevel | null;
  translation: string | null;
  alternatives: string[];
  definition: string | null;
  // Straight from Wiktionary, not checked by a person.
  autoTranslation: boolean;
};

// Both translations and definitions, so the review card can switch language like the Learn card.
export type ReviewCard = Omit<TriageCard, "wordId"> & { wordId: string; box: number };

// A words row (with its one translation in the learner's language) as a card.
function toCard(word: Row): WordCard {
  const translation = ((word.word_translations as Row[] | null) ?? [])[0];
  return {
    wordId: String(word.id),
    lemma: String(word.lemma),
    partOfSpeech: String(word.part_of_speech ?? ""),
    ipa: (word.ipa as string | null) ?? null,
    example: (word.example as string | null) ?? null,
    level: (word.cefr_level as CefrLevel | null) ?? null,
    translation: translation ? String(translation.translation) : null,
    alternatives: translation ? ((translation.alternatives as string[] | null) ?? []) : [],
    definition: (word.definition as string | null) ?? null,
    autoTranslation: translation ? translation.reviewed === false : false,
  };
}

const CARD_COLUMNS =
  "id, lemma, part_of_speech, ipa, example, definition, cefr_level, word_translations(language, translation, alternatives, reviewed)";

// Words due today with their translations. RLS hides words of unpublished
// sets and unreviewed translations, so those drop out here (a word without
// a translation still shows, with a note).
export async function getReviewQueue(
  supabase: SupabaseClient,
  userId: string,
  today: string = utcDay(),
): Promise<ReviewCard[]> {
  const { data, error } = await supabase
    .from("user_words")
    .select(`word_id, box, due_on, words(${CARD_COLUMNS})`)
    .eq("user_id", userId)
    .lte("due_on", today)
    .order("due_on", { ascending: true })
    .order("box", { ascending: true })
    .limit(200);

  if (error) throw error;

  const cards = ((data as Row[] | null) ?? [])
    .filter((row) => row.words)
    .map((row) => ({ ...sharedTriageCard(row.words as Row), wordId: String(row.word_id), box: Number(row.box) }));

  return fillFromDictionary(supabase, cards);
}

// A saved word carries one language; the dictionary fills the other and the definitions.
async function fillFromDictionary<T extends Pick<TriageCard, "lemma" | "translations" | "definitions">>(
  supabase: SupabaseClient,
  cards: T[],
): Promise<T[]> {
  const lemmas = cards.map((card) => card.lemma);
  const [ru, ro, id, definitions] = await Promise.all([
    filledTranslations(supabase, lemmas, "ru"),
    filledTranslations(supabase, lemmas, "ro"),
    filledTranslations(supabase, lemmas, "id"),
    filledDefinitions(supabase, lemmas),
  ]);
  const filled = { ru, ro, id };
  const pick = (card: T, language: "ru" | "ro" | "id"): CardTranslation | null => {
    const t = filled[language].get(card.lemma);
    return card.translations[language] ?? (t ? { ...t, auto: true } : null);
  };
  return cards.map((card) => ({
    ...card,
    translations: { ru: pick(card, "ru"), ro: pick(card, "ro"), id: pick(card, "id") },
    definitions: definitions.get(card.lemma) ?? card.definitions,
  }));
}

// One of my words with its whole story (the word page). Null when it is not in my words.
export type WordHistory = {
  card: ReviewCard;
  known: boolean;
  dueOn: string | null;
  reviewCount: number;
  steps: TimelineStep[];
};

export async function getWordHistory(
  supabase: SupabaseClient,
  userId: string,
  wordId: string,
): Promise<WordHistory | null> {
  const [mine, log] = await Promise.all([
    supabase
      .from("user_words")
      .select(`box, due_on, known, added_at, review_count, words(${CARD_COLUMNS})`)
      .eq("user_id", userId)
      .eq("word_id", wordId)
      .maybeSingle(),
    supabase
      .from("xp_events")
      .select("reason, amount, created_at")
      .eq("user_id", userId)
      .eq("word_id", wordId)
      .order("created_at", { ascending: true })
      .limit(500),
  ]);
  if (mine.error) throw mine.error;
  if (log.error) throw log.error;
  const row = mine.data as Row | null;
  if (!row?.words) return null;

  const [card] = await fillFromDictionary(supabase, [
    { ...sharedTriageCard(row.words as Row), wordId, box: Number(row.box) },
  ]);
  const events = ((log.data as Row[] | null) ?? []).map((e) => ({
    reason: String(e.reason),
    amount: Number(e.amount),
    at: String(e.created_at),
  }));
  return {
    card,
    known: row.known === true,
    dueOn: (row.due_on as string | null) ?? null,
    reviewCount: Number(row.review_count),
    steps: wordTimeline(String(row.added_at), events),
  };
}

// ---------------------------------------------------------------------
// Word triage ("I know it" / "Learn it") and the known-words quiz
// ---------------------------------------------------------------------

// Cards for word ids from pick_known_words, in the order given.
async function cardsFor(supabase: SupabaseClient, rpc: string, count: number, language: "ru" | "ro" | "id") {
  const picked = await supabase.rpc(rpc, { p_count: count });
  if (picked.error) throw picked.error;
  const ids = ((picked.data as string[] | null) ?? []).map(String);
  if (ids.length === 0) return [];

  const { data, error } = await supabase
    .from("words")
    .select(CARD_COLUMNS)
    .in("id", ids)
    .eq("word_translations.language", language);
  if (error) throw error;

  const byId = new Map(((data as Row[] | null) ?? []).map((w) => [String(w.id), toCard(w)]));
  return ids.map((id) => byId.get(id)).filter((card): card is WordCard => card !== undefined);
}

// Topics that have words, for the card's filter. Empty until topics are filled in.
export async function getTopicsInUse(supabase: SupabaseClient): Promise<string[]> {
  const { data, error } = await supabase.rpc("dictionary_topics");
  if (error) throw error;
  return ((data as { topic: string }[] | null) ?? []).map((row) => row.topic);
}

// A word card for sorting. wordId is null for a dictionary word nobody has
// saved yet: it is saved (as the learner's own copy) when they sort it.
// It carries both translations, so the card can switch language on the spot.
export type CardTranslation = { translation: string; alternatives: string[]; auto: boolean };
export type TriageCard = Omit<WordCard, "wordId" | "translation" | "alternatives" | "autoTranslation"> & {
  wordId: string | null;
  translations: Record<"ru" | "ro" | "id", CardTranslation | null>;
  // Hand-filled definitions from translations.csv; the English one is shown when missing.
  definitions: Record<"ru" | "ro" | "id", string | null>;
};

// Definitions in Russian, Romanian and Indonesian, by lemma. Empty if the columns are missing (migration not applied).
async function filledDefinitions(supabase: SupabaseClient, lemmas: string[]) {
  const { data } = await supabase
    .from("dictionary_entries")
    .select("lemma, definition_ru, definition_ro, definition_id")
    .in("lemma", lemmas);
  return new Map(
    ((data as Row[] | null) ?? []).map((row) => [
      String(row.lemma),
      {
        ru: (row.definition_ru as string | null) || null,
        ro: (row.definition_ro as string | null) || null,
        id: (row.definition_id as string | null) || null,
      },
    ]),
  );
}

function sharedTriageCard(word: Row): TriageCard {
  const rows = (word.word_translations as Row[] | null) ?? [];
  const pick = (language: "ru" | "ro" | "id"): CardTranslation | null => {
    const row = rows.find((r) => r.language === language);
    return row
      ? {
          translation: String(row.translation),
          alternatives: (row.alternatives as string[] | null) ?? [],
          auto: row.reviewed === false,
        }
      : null;
  };
  return {
    wordId: String(word.id),
    lemma: String(word.lemma),
    partOfSpeech: String(word.part_of_speech ?? ""),
    ipa: (word.ipa as string | null) ?? null,
    example: (word.example as string | null) ?? null,
    level: (word.cefr_level as CefrLevel | null) ?? null,
    definition: (word.definition as string | null) ?? null,
    translations: { ru: pick("ru"), ro: pick("ro"), id: pick("id") },
    definitions: { ru: null, ro: null, id: null },
  };
}

// Hand-filled translations (content/dictionary/translations.csv) for these
// words, by lemma. Empty if the column is missing (migration not applied).
export async function filledTranslations(supabase: SupabaseClient, lemmas: string[], language: "ru" | "ro" | "id") {
  const column = `translation_${language}` as const;
  const { data } = await supabase.from("dictionary_entries").select(`lemma, ${column}`).in("lemma", lemmas);
  return new Map(
    ((data as Row[] | null) ?? []).flatMap((row) => {
      const cell = splitTranslationCell(row[column] as string | null);
      return cell ? [[String(row.lemma), cell] as const] : [];
    }),
  );
}

// Random dictionary words I have not sorted yet. A word that is also in a
// published set uses that checked entry; the rest come from Wiktionary.
export type CardFilters = { topics: string[]; partsOfSpeech: string[]; levels: string[] };
type PickedEntry = { lemma: string; part_of_speech: string; cefr_level: CefrLevel };

// Random dictionary words at one CEFR level that I have not saved yet, with the
// other filters applied as pick_dictionary_words does (that RPC always serves the
// easiest open level and takes no level).
// shortcut: random offset + a few retries, not a true random sample; move into
// pick_dictionary_words as a p_levels argument once a migration is approved.
async function pickAtLevel(supabase: SupabaseClient, filters: CardFilters, count: number, level: string = filters.levels[0]): Promise<PickedEntry[]> {
  const pos = filters.partsOfSpeech;
  const query = () => {
    let q = supabase
      .from("dictionary_entries")
      .select("lemma, part_of_speech, parts_of_speech, cefr_level", { count: "exact" })
      .eq("cefr_level", level);
    if (filters.topics.length) q = q.overlaps("topics", filters.topics);
    if (pos.length) q = q.or(`parts_of_speech.ov.{${pos.join(",")}},part_of_speech.in.(${pos.join(",")})`);
    return q;
  };
  const BATCH = 60;
  const { count: total, error } = await query().range(0, 0);
  if (error) throw error;
  if (!total) return [];

  const found = new Map<string, PickedEntry>();
  for (let attempt = 0; attempt < 4 && found.size < count; attempt++) {
    const from = Math.floor(Math.random() * Math.max(total - BATCH, 0) + 0.5);
    const { data, error: batchError } = await query().order("lemma").range(from, from + BATCH - 1);
    if (batchError) throw batchError;
    const rows = (data ?? []) as (PickedEntry & { parts_of_speech: string[] | null })[];
    // Which of these I already have (RLS: user_words holds only my rows).
    const { data: mine, error: mineError } = await supabase
      .from("user_words")
      .select("words!inner(lemma)")
      .in("words.lemma", rows.map((r) => r.lemma));
    if (mineError) throw mineError;
    const owned = new Set(((mine ?? []) as unknown as { words: { lemma: string } }[]).map((m) => m.words.lemma));
    for (const r of rows.filter((r) => !owned.has(r.lemma)).sort(() => Math.random() - 0.5)) {
      if (found.size >= count) break;
      const part = pos.find((p) => r.parts_of_speech?.includes(p) || r.part_of_speech === p) ?? r.part_of_speech;
      found.set(r.lemma, { lemma: r.lemma, part_of_speech: part, cefr_level: r.cefr_level });
    }
    if (total <= BATCH) break; // one batch already covered everything
  }
  return [...found.values()];
}

// "All levels": a level per card from the learner's weights (LEVEL_WEIGHTS, by
// profiles.english_level; null = the beginner mix). A level with too few open words leaves the
// mix and its share goes to the others; once every weighted level is used up, any level still
// open is drawn evenly, so the pile is empty only when nothing at all is left. (pick_dictionary_words
// would serve only the easiest open level.) Same strategy as the mobile app.
async function pickAcrossLevels(supabase: SupabaseClient, filters: CardFilters, count: number, englishLevel: CefrLevel | null): Promise<PickedEntry[]> {
  let weights = levelWeights(englishLevel);
  const emptied = new Set<CefrLevel>();
  const out: PickedEntry[] = [];
  for (let round = 0; round < CEFR_LEVELS.length + 1 && out.length < count; round++) {
    let draws = drawLevels(weights, count - out.length);
    if (draws.size === 0) {
      weights = Object.fromEntries(CEFR_LEVELS.filter((l) => !emptied.has(l)).map((l) => [l, 1]));
      draws = drawLevels(weights, count - out.length);
      if (draws.size === 0) break;
    }
    const taken = new Set(out.map((e) => e.lemma));
    const results = await Promise.all(
      [...draws].map(async ([level, n]) => ({ level, n, got: (await pickAtLevel(supabase, filters, n + taken.size, level)).filter((e) => !taken.has(e.lemma)).slice(0, n) })),
    );
    for (const { level, n, got } of results) {
      out.push(...got);
      if (got.length < n) {
        emptied.add(level);
        weights = withoutLevel(weights, level);
      }
    }
  }
  // Levels came back grouped; mix them.
  return out.slice(0, count).sort(() => Math.random() - 0.5);
}

export async function pickDictionaryCards(
  supabase: SupabaseClient,
  filters: CardFilters = { topics: [], partsOfSpeech: [], levels: [] },
  count = 3,
  englishLevel: CefrLevel | null = null,
): Promise<TriageCard[]> {
  const entries = filters.levels.length ? await pickAtLevel(supabase, filters, count) : await pickAcrossLevels(supabase, filters, count, englishLevel);
  if (entries.length === 0) return [];

  const lemmas = entries.map((e) => e.lemma);
  // All five lookups need only the lemmas, so they run together (one round
  // trip instead of five in a row).
  const [{ data: shared, error }, ru, ro, id, definitions] = await Promise.all([
    // RLS returns shared words only when they sit in a published set.
    supabase.from("words").select(CARD_COLUMNS).in("lemma", lemmas).is("owner_id", null),
    filledTranslations(supabase, lemmas, "ru"),
    filledTranslations(supabase, lemmas, "ro"),
    filledTranslations(supabase, lemmas, "id"),
    filledDefinitions(supabase, lemmas),
  ]);
  if (error) throw error;
  const checked = new Map(((shared as Row[] | null) ?? []).map((w) => [String(w.lemma), sharedTriageCard(w)]));
  const filled = { ru, ro, id };
  const noDefinitions = { ru: null, ro: null, id: null };

  return Promise.all(
    entries.map(async (entry): Promise<TriageCard> => {
      const known = checked.get(entry.lemma);
      if (known) return { ...known, definitions: definitions.get(entry.lemma) ?? noDefinitions };

      const draft = await fetchWiktionaryDraft(entry.lemma, entry.part_of_speech);
      // The hand-filled translation wins; Wiktionary fills the gaps.
      const pick = (language: "ru" | "ro" | "id"): CardTranslation | null => {
        const t = filled[language].get(entry.lemma) ?? draft?.translations[language] ?? null;
        return t ? { translation: t.translation, alternatives: t.alternatives, auto: true } : null;
      };
      return {
        wordId: null,
        lemma: entry.lemma,
        partOfSpeech: draft?.pos || entry.part_of_speech,
        ipa: draft?.ipa ?? null,
        example: draft?.example ?? null,
        level: entry.cefr_level,
        definition: draft?.definition ?? null,
        translations: { ru: pick("ru"), ro: pick("ro"), id: pick("id") },
        definitions: definitions.get(entry.lemma) ?? noDefinitions,
      };
    }),
  );
}

// Random words I marked as known, for a quiz.
export function pickKnownWords(supabase: SupabaseClient, language: "ru" | "ro" | "id", count = 10) {
  return cardsFor(supabase, "pick_known_words", count, language);
}

// Words the learner marked "I already know" on `day` (UTC, like the rest of "today"): their word_known events.
// null when it couldn't be read (shown as unknown, never as 0).
export async function getKnownOnDay(supabase: SupabaseClient, day: string): Promise<number | null> {
  const from = `${day}T00:00:00Z`;
  const to = new Date(Date.parse(from) + 86_400_000).toISOString();
  const { count, error } = await supabase
    .from("xp_events")
    .select("word_id", { count: "exact", head: true })
    .eq("reason", "word_known")
    .gte("created_at", from)
    .lt("created_at", to);
  if (error) {
    logSupabaseError("[Learn] Known today failed", error);
    return null;
  }
  return count ?? 0;
}
