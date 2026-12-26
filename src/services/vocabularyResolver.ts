import type { Word } from '../types/vocabulary'

export type VocabularyMatch = 'exact' | 'lemma' | 'core'

export interface VocabularyResolution {
    surfaceForm: string
    lemma: string
    word: Word
    match: VocabularyMatch
    contextualMeaning?: string
}

const CORE_WORDS: Word[] = [
    {
        courseId: 'core', lessonId: 'core-vocabulary', word: 'prove', lemma: 'prove', meaning: 'ثابت کردن؛ اثبات کردن؛ نشان دادن؛ معلوم شدن', level: 'core', pos: 'verb', synonyms: [],
        examples: [{ english: 'Patience proved essential during the long and often fruitless negotiations.', persian: 'در جریان مذاکرات طولانی و اغلب بی‌نتیجه، صبر و شکیبایی ضروری بود.' }], miniContext: '',
        contextMeanings: [{ context: 'proved essential', meaning: 'معلوم شد / ثابت شد' }],
    },
    {
        courseId: 'core', lessonId: 'core-vocabulary', word: 'negotiation', lemma: 'negotiation', meaning: 'مذاکره؛ گفت‌وگو برای رسیدن به توافق', level: 'core', pos: 'noun', synonyms: [], examples: [], miniContext: '',
    },
    {
        courseId: 'core', lessonId: 'core-vocabulary', word: 'fruitless', lemma: 'fruitless', meaning: 'بی‌نتیجه؛ بی‌ثمر', level: 'core', pos: 'adjective', synonyms: [], examples: [], miniContext: '',
    },
    {
        courseId: 'core', lessonId: 'core-vocabulary', word: 'wait', lemma: 'wait', meaning: 'منتظر ماندن؛ صبر کردن', level: 'core', pos: 'verb', synonyms: [], examples: [], miniContext: '',
    },
    {
        courseId: 'core', lessonId: 'core-vocabulary', word: 'customer', lemma: 'customer', meaning: 'مشتری', level: 'core', pos: 'noun', synonyms: [], examples: [], miniContext: '',
    },
    { courseId: 'core', lessonId: 'function-words', word: 'the', meaning: 'حرف تعریف معین؛ اشاره به چیزی مشخص', level: 'core', pos: 'article', synonyms: [], examples: [], miniContext: '', usage: 'در فارسی معمولاً معادل مستقل ندارد و مشخص‌بودن اسم را نشان می‌دهد.' },
    { courseId: 'core', lessonId: 'function-words', word: 'a', meaning: 'حرف تعریف نامعین؛ یک', level: 'core', pos: 'article', synonyms: [], examples: [], miniContext: '', usage: 'پیش از اسم مفرد قابل‌شمارش و برای اشاره‌ای غیرمشخص می‌آید.' },
    { courseId: 'core', lessonId: 'function-words', word: 'an', meaning: 'حرف تعریف نامعین؛ یک', level: 'core', pos: 'article', synonyms: [], examples: [], miniContext: '', usage: 'همان نقش a را پیش از صدای واکه دارد.' },
    { courseId: 'core', lessonId: 'function-words', word: 'of', meaning: 'حرف اضافهٔ وابستگی، تعلق یا بخشی از چیزی', level: 'core', pos: 'preposition', synonyms: [], examples: [], miniContext: '', usage: 'ترجمهٔ دقیق آن به رابطهٔ جمله بستگی دارد.' },
    { courseId: 'core', lessonId: 'function-words', word: 'to', meaning: 'به؛ برای؛ نشانهٔ مصدر', level: 'core', pos: 'preposition / infinitive marker', synonyms: [], examples: [], miniContext: '', usage: 'نقش آن در جمله می‌تواند حرف اضافه یا نشانهٔ مصدر باشد.' },
    { courseId: 'core', lessonId: 'function-words', word: 'for', meaning: 'برای؛ به‌مدت', level: 'core', pos: 'preposition', synonyms: [], examples: [], miniContext: '', usage: 'معنی دقیق آن با هدف، گیرنده یا مدت زمان مشخص می‌شود.' },
    { courseId: 'core', lessonId: 'function-words', word: 'with', meaning: 'با؛ همراهِ', level: 'core', pos: 'preposition', synonyms: [], examples: [], miniContext: '', usage: 'برای همراهی، ابزار یا ارتباط به کار می‌رود.' },
    { courseId: 'core', lessonId: 'function-words', word: 'during', meaning: 'در طول؛ هنگامِ', level: 'core', pos: 'preposition', synonyms: [], examples: [], miniContext: '', usage: 'برای اشاره به بازه‌ای از زمان استفاده می‌شود.' },
    { courseId: 'core', lessonId: 'function-words', word: 'although', meaning: 'اگرچه؛ با اینکه', level: 'core', pos: 'conjunction', synonyms: [], examples: [], miniContext: '', usage: 'برای بیان تضاد میان دو بخش جمله به کار می‌رود.' },
    { courseId: 'core', lessonId: 'function-words', word: 'while', meaning: 'درحالی‌که؛ وقتی که', level: 'core', pos: 'conjunction', synonyms: [], examples: [], miniContext: '', usage: 'معنی دقیق آن از رابطهٔ زمانی یا تضاد جمله مشخص می‌شود.' },
]

const IRREGULAR: Record<string, string> = {
    was: 'be', were: 'be', been: 'be', am: 'be', is: 'be', are: 'be',
    had: 'have', has: 'have', did: 'do', done: 'do', went: 'go', gone: 'go',
    came: 'come', come: 'come', saw: 'see', seen: 'see', took: 'take', taken: 'take',
    made: 'make', got: 'get', gotten: 'get', gave: 'give', given: 'give',
    found: 'find', thought: 'think', brought: 'bring', bought: 'buy',
    said: 'say', told: 'tell', wrote: 'write', written: 'write', read: 'read',
    proved: 'prove',
    became: 'become', won: 'win', bit: 'bite', bitten: 'bite',
    stole: 'steal', stolen: 'steal', fought: 'fight',
    overslept: 'oversleep', froze: 'freeze', frozen: 'freeze',
    sank: 'sink', sunk: 'sink', hid: 'hide', hidden: 'hide',
    shook: 'shake', shaken: 'shake', spilt: 'spill', tore: 'tear', torn: 'tear',
    swore: 'swear', sworn: 'swear', overheard: 'overhear',
    undergone: 'undergo', underwent: 'undergo', misled: 'mislead',
    ran: 'run', ate: 'eat', eaten: 'eat', sang: 'sing', sung: 'sing',
    drank: 'drink', drunk: 'drink', swam: 'swim', swum: 'swim',
    drove: 'drive', driven: 'drive', rode: 'ride', ridden: 'ride',
    wore: 'wear', worn: 'wear', chose: 'choose', chosen: 'choose',
    grew: 'grow', grown: 'grow', knew: 'know', known: 'know',
    threw: 'throw', thrown: 'throw', flew: 'fly', flown: 'fly',
    blew: 'blow', blown: 'blow', drew: 'draw', drawn: 'draw',
    fell: 'fall', fallen: 'fall', held: 'hold', kept: 'keep',
    left: 'leave', lost: 'lose', met: 'meet', paid: 'pay',
    sat: 'sit', sold: 'sell', sent: 'send', spent: 'spend',
    stood: 'stand', stuck: 'stick', swept: 'sweep', taught: 'teach',
    understood: 'understand', spoke: 'speak', spoken: 'speak',
    broke: 'break', broken: 'break', began: 'begin',
    begun: 'begin', rang: 'ring', rung: 'ring', rose: 'rise', risen: 'rise',
    mice: 'mouse', men: 'man', women: 'woman', feet: 'foot',
    teeth: 'tooth', geese: 'goose', lives: 'life',
    wives: 'wife', knives: 'knife', people: 'person',
    /* Negation contractions: spelled irregularly, so a generic suffix rule can't derive them. */
    "can't": 'can', "won't": 'will', "don't": 'do', "doesn't": 'does', "didn't": 'did',
    "isn't": 'is', "aren't": 'are', "wasn't": 'was', "weren't": 'were', "amn't": 'am',
    "hasn't": 'has', "haven't": 'have', "hadn't": 'had', "ain't": 'is',
    "shouldn't": 'should', "wouldn't": 'would', "couldn't": 'could',
    "mustn't": 'must', "needn't": 'need', "mightn't": 'might',
    /* Pronoun + auxiliary contractions, and modal spellings absent from the dictionary as headwords. */
    "i'm": 'be', "i've": 'have', "i'd": 'would', "i'll": 'will',
    "he'd": 'would', "he'll": 'will', "she'd": 'would', "she'll": 'will', "it'll": 'will',
    "we're": 'are', "we'd": 'would', "we'll": 'will', "we've": 'have',
    "they're": 'are', "they'd": 'would', "they'll": 'will', "they've": 'have',
    "you're": 'are', "you'd": 'would', "you'll": 'will', "you've": 'have',
    "might've": 'might', "must've": 'must', "should've": 'should', "would've": 'would', "could've": 'could',
    would: 'will', could: 'can',
}

export function normalizeLookupForm(value: string): string {
    return value.normalize('NFC').toLowerCase().trim().replace(/^[^a-z]+|[^a-z]+$/gi, '')
}

/** Candidate lemmas are only accepted when a real vocabulary record exists. */
export function lemmaCandidates(surface: string): string[] {
    const word = normalizeLookupForm(surface)
    if (!word) return []
    const candidates = new Set<string>([word])
    const irregular = IRREGULAR[word]
    if (irregular) {
        candidates.add(irregular)
        /* Chains negation contractions through their target's own irregular form: aren't -> are -> be. */
        const secondHop = IRREGULAR[irregular]
        if (secondHop) candidates.add(secondHop)
    }

    if (word.endsWith('ies') && word.length > 4) candidates.add(`${word.slice(0, -3)}y`)
    if (word.endsWith('ves') && word.length > 4) candidates.add(`${word.slice(0, -3)}f`)
    if (word.endsWith('es') && word.length > 3) candidates.add(word.slice(0, -2))
    if (word.endsWith('s') && !word.endsWith('ss') && word.length > 3) candidates.add(word.slice(0, -1))
    if (word.endsWith('ied') && word.length > 4) candidates.add(`${word.slice(0, -3)}y`)
    if (word.endsWith('ed') && word.length > 4) {
        candidates.add(word.slice(0, -2))
        candidates.add(word.slice(0, -1))
        candidates.add(`${word.slice(0, -2)}e`)
        candidates.add(word.slice(0, -2).replace(/(.)\1$/u, '$1'))
        if (word.endsWith('cked')) candidates.add(word.slice(0, -3))
    }
    if (word.endsWith('ing') && word.length > 5) {
        candidates.add(word.slice(0, -3))
        candidates.add(word.slice(0, -3) + 'e')
        candidates.add(word.slice(0, -3).replace(/(.)\1$/u, '$1'))
    }
    if (word.endsWith('er') && word.length > 4) candidates.add(word.slice(0, -2))
    if (word.endsWith('est') && word.length > 5) candidates.add(word.slice(0, -3))
    if (word.endsWith('ses') && word.length > 5) candidates.add(`${word.slice(0, -3)}sis`)
    if (word.endsWith('ily') && word.length > 5) candidates.add(`${word.slice(0, -3)}y`)
    if (word.endsWith('ly') && word.length > 4) {
        candidates.add(word.slice(0, -2))
        candidates.add(`${word.slice(0, -2)}e`)
    }
    if (word.endsWith("'s") && word.length > 3) candidates.add(word.slice(0, -2))
    if (word.endsWith("s'") && word.length > 3) {
        candidates.add(word.slice(0, -1))
        candidates.add(word.slice(0, -2))
    }
    return [...candidates]
}

function contextMeaning(word: Word, context: string): string | undefined {
    const haystack = context.toLowerCase()
    return word.contextMeanings?.find(item => haystack.includes(item.context.toLowerCase()))?.meaning
}

export function resolveVocabularyWord(surface: string, words: readonly Word[], context = ''): VocabularyResolution | null {
    const normalized = normalizeLookupForm(surface)
    const pool = [...words, ...CORE_WORDS]
    for (const candidate of lemmaCandidates(normalized)) {
        const match = pool.find(word => normalizeLookupForm(word.word) === candidate || normalizeLookupForm(word.lemma ?? '') === candidate)
        if (!match) continue
        const lemma = normalizeLookupForm(match.lemma ?? match.word)
        return {
            surfaceForm: normalized,
            lemma,
            word: match,
            match: match.courseId === 'core' ? 'core' : candidate === normalized ? 'exact' : 'lemma',
            contextualMeaning: contextMeaning(match, context),
        }
    }
    return null
}

export function coreVocabulary(): Word[] {
    return CORE_WORDS.map(word => ({ ...word, examples: [...word.examples], synonyms: [...word.synonyms] }))
}

export function vocabularyTokens(text: string): string[] {
    return text.match(/[A-Za-z]+(?:['’][A-Za-z]+)?/g) ?? []
}
