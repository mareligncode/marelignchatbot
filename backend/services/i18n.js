/**
 * Multilingual helper for English (en), Amharic (am), and Afaan Oromo (om).
 * Phase 1: Language selection, auto-detection, localized Telegram menus,
 * 4-step Contact form prompts, rate-limit, unsure, and error replies.
 */

// Distinct Afaan Oromo (Qubee) words unlikely to collide with English text
const OROMO_KEYWORDS = new Set([
  'akkam',
  'akkami',
  'nagaa',
  'nagaan',
  'fayyaa',
  'galatoomi',
  'galatoomaa',
  'maaloo',
  'eeyyee',
  'lakki',
  'gatii',
  'gatiin',
  'gatiiwwan',
  'meeqa',
  'hangam',
  'tajaajila',
  'tajaajiloota',
  'hojii',
  'hojiin',
  'qunnamuu',
  'quunnamuu',
  'qunnamuuf',
  'qunnamaa',
  'bilbila',
  'barbaada',
  'barbaanna',
  'beeksisaa',
  'beeksisa',
  'weebsaayitii',
  'marsariitii',
  'odeeffannoo',
  'gargaarsa',
  'haaraa',
  'waaee',
  'maal',
  'eessa',
  'yoom',
  'akkaataa',
  'afaan',
  'oromoo',
  'oromo',
  'amharic',
  'jira',
  'jirta',
  'jirtu',
  'qaba',
  'qabda',
  'ani',
  'isin',
  'nuti',
  'isaan',
  'kankee',
  'koo',
  'keenya',
  'yeroo',
  'guyyaa',
  'daldala',
  'suuqii',
  'daldaala',
  'haqi',
  'dhiisi',
  'gaaffii',
  'deebii',
  'deebi',
  'hunda',
  'dhugaa',
  'baayee',
  'baayyee',
  'tolaa',
  'gaarii',
  'midhaa',
  'sin',
  'na',
  'nu',
  'hin',
  'kana',
  'sana',
  'keessan',
  'keessa',
  'dandeessa',
  'dandaa',
  'nuuf',
  'naaf',
  'siif',
])

// Afaan Oromo multi-word clues (very high confidence)
const OROMO_PHRASES = [
  /waa['’]ee\s+koo/i,
  /na\s+qunnamaa/i,
  /akkam\s+jirt/i,
  /galatoom(i|aa)/i,
  /gatii(n|wwan)?\s+meeqa/i,
  /maali\s+kun/i,
  /afaan\s+oromoo/i,
  /hojii\s+koo/i,
]

/**
 * Resolves the response language ('en' | 'am' | 'om').
 * - If user explicitly selected a language ('en' | 'am' | 'om'), always respect it.
 * - If 'auto', detect from Ethiopic script (Amharic) or Qubee words (Afaan Oromo).
 */
export function detectLanguage(text, preferredLang = 'auto') {
  if (preferredLang === 'en' || preferredLang === 'am' || preferredLang === 'om') {
    return preferredLang
  }

  const sample = String(text || '').trim()
  if (!sample) return 'en'

  // Ethiopic Unicode block -> Amharic
  if (/[\u1200-\u137F]/.test(sample)) {
    return 'am'
  }

  // High-confidence Afaan Oromo phrases
  if (OROMO_PHRASES.some((rx) => rx.test(sample))) {
    return 'om'
  }

  // Word-level Qubee check (normalized without apostrophes)
  const words = sample
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z]+/)
    .filter(Boolean)

  let oromoHits = 0
  for (const w of words) {
    if (OROMO_KEYWORDS.has(w)) {
      oromoHits += 1
      if (oromoHits >= 2) return 'om'
    }
  }

  // Single strong Oromo word on short messages (1–3 words)
  if (oromoHits === 1 && words.length <= 3) {
    return 'om'
  }

  return 'en'
}

export function getLanguageLabel(code) {
  if (code === 'am') return 'አማርኛ (Amharic)'
  if (code === 'om') return 'Afaan Oromoo'
  if (code === 'en') return 'English'
  return 'Auto (Detect)'
}

export const MENU_BUTTONS = {
  en: {
    about: 'About me',
    services: 'Services',
    work: 'My work',
    prices: 'Prices',
    contact: 'Contact me',
    language: 'Language',
    cancel: 'Cancel',
    back: 'Back',
  },
  am: {
    about: 'ስለ እኔ',
    services: 'አገልግሎቶች',
    work: 'ስራዎቼ',
    prices: 'ዋጋዎች',
    contact: 'አግኙኝ',
    language: 'ቋንቋ',
    cancel: 'ሰርዝ',
    back: 'ተመለስ',
  },
  om: {
    about: "Waa'ee koo",
    services: 'Tajaajiloota',
    work: 'Hojii koo',
    prices: 'Gatiiwwan',
    contact: 'Na qunnamaa',
    language: 'Afaan',
    cancel: 'Haqi',
    back: 'Deebi’i',
  },
}

export function getMainMenuRows(lang = 'en') {
  const b = MENU_BUTTONS[lang] || MENU_BUTTONS.en
  return [
    [b.about, b.services],
    [b.work, b.prices],
    [b.contact, b.language],
  ]
}

export function getLanguagePickerRows() {
  return [
    ['English', 'አማርኛ'],
    ['Afaan Oromoo', 'Auto'],
  ]
}

// Regex matchers so tapping buttons works in ANY of the 3 languages
export const BUTTON_REGEX = {
  about: /^(about me|ስለ እኔ|waa['’]?ee koo)$/i,
  services: /^(services|አገልግሎቶች|tajaajiloota)$/i,
  work: /^(my work|ስራዎቼ|hojii koo)$/i,
  prices: /^(prices|ዋጋዎች|gatiiwwan)$/i,
  contact: /^(contact me|አግኙኝ|na qunnamaa)$/i,
  language: /^(language|ቋንቋ|afaan)$/i,
  cancel: /^(cancel|ሰርዝ|haqi|dhiisi)$/i,
}

export function getContactSteps(lang = 'en') {
  if (lang === 'am') {
    return [
      { key: 'name', question: '1/4) ስምዎ ማን ነው?' },
      { key: 'business', question: '2/4) የድርጅትዎ ወይም የገጽዎ ስም ምንድን ነው?' },
      { key: 'need', question: '3/4) በምን ልርዳዎ? (ምሳሌ፡ Facebook Ads፣ Telegram ቦት፣ ድረ-ገጽ፣ ሶሻል ሚዲያ)' },
      { key: 'contact', question: '4/4) እኔ እርስዎን ማግኘት የምችልበት ስልክ ቁጥር ወይም የTelegram @username ይጻፉልኝ?' },
    ]
  }
  if (lang === 'om') {
    return [
      { key: 'name', question: '1/4) Maqaan keessan eenyu?' },
      { key: 'business', question: '2/4) Maqaan daldalaa ykn fuula keessanii maal jedhama?' },
      { key: 'need', question: '3/4) Maal irratti gargaarsa barbaaddu? (fkn. Facebook Ads, Telegram bot, weebsaayitii, sooshaal miidiyaa)' },
      { key: 'contact', question: '4/4) Akkan isin qunnamuuf lakkoofsa bilbilaa ykn Telegram @username keessan naaf barreessaa?' },
    ]
  }
  return [
    { key: 'name', question: '1/4) What is your name?' },
    { key: 'business', question: '2/4) What is your business or page name?' },
    {
      key: 'need',
      question: '3/4) What do you need help with? (e.g., Facebook Ads, Telegram bot, website, social media)',
    },
    {
      key: 'contact',
      question: '4/4) What is your phone number or Telegram @username so I can reach you?',
    },
  ]
}

export const STRINGS = {
  en: {
    welcome: (visitor, persona) =>
      `Selam ${visitor}! 👋\nI'm ${persona.displayName} — ${persona.headline} based in ${persona.location}.\n\nTap a button below or ask me anything in English, አማርኛ, or Afaan Oromoo!`,
    help: (displayName) =>
      [
        `👇 Tap a button below or type any message and I'll reply as ${displayName}!`,
        ``,
        `Quick Commands:`,
        `• /about — About me`,
        `• /services — Services I offer`,
        `• /work — My work & projects`,
        `• /prices — Starting prices`,
        `• /contact — Send a request (4 steps)`,
        `• /lang — Change language (English / አማርኛ / Afaan Oromoo)`,
      ].join('\n'),
    aboutHeader: (p) => `👋 About Me — ${p.displayName}\n${p.headline} · ${p.location}\n\n${p.bio}`,
    servicesHeader: (p) =>
      `🛠️ Services I Offer:\n\n${p.services}\n\nTap "Prices" for packages or "Contact me" to start!`,
    workHeader: (p) =>
      `💼 My Work & Projects:\n\n${p.myWork}\n\nWant something similar? Tap "Contact me"!`,
    pricesHeader: (p) => `💰 Prices & Packages:\n\n${p.prices}`,
    contactIntro: (p, q1) =>
      `📩 Let's get in touch — ${p.displayName}\n\n${p.contactInfo}\n\nPlease answer 4 short questions (tap Cancel anytime):\n\n${q1}`,
    cancelNothing: 'Nothing to cancel right now. Choose an option below!',
    cancelDone: 'Request cancelled. No problem—tap any button below or ask me anything!',
    contactConfirmed: (name, summary, displayName) =>
      `✅ Thank you, ${name}! I received your request:\n\n${summary}\n\nI (${displayName}) will review it and reach out to you soon!`,
    langPrompt: (currentLabel) =>
      `🌐 Choose your language:\nCurrent setting: ${currentLabel}\n\nTap one of the buttons below:`,
    langUpdated: (label) => `✅ Language updated to: ${label}`,
    rateLimit: (sec) =>
      `⏳ You're sending messages a bit fast. Please wait ${sec}s and try again, or tap "Contact me" to reach me directly.`,
    unsure: (name) =>
      `I don't have that exact detail in my info right now, and I never want to guess. Please tap "Contact me" (or send /contact) and I (${name}) will get back to you personally!`,
    apiError: (name) =>
      `Sorry, I'm having a temporary issue generating a reply right now. Please try again in a moment, or tap "Contact me" to reach me (${name}) directly.`,
    unknownCmd: 'Unknown command. Send /help to see available commands.',
    voiceHeard: (text) => `🎤 I heard: "${text}"`,
    voiceTooLong: (sec) => `⏳ Please keep voice messages under ${sec} seconds so I can reply fast.`,
    voiceDisabled: 'Voice messages are turned off right now. Please type your message instead!',
    voiceNotClear: 'I could not clearly hear that voice message. Please try speaking a little closer to your mic or type your question!',
    voiceFailed: (name) => `Sorry, I had trouble processing that voice note. Please try again, type your question, or tap "Contact me" to reach me (${name}).`,
    voiceToggleOn: '🔊 Voice replies turned ON. Send me a voice note anytime!',
    voiceToggleOff: '🔇 Voice replies turned OFF. I will reply with text only.',
    summaryLabels: { name: 'Name', business: 'Business', need: 'Need', contact: 'Contact' },
  },
  am: {
    welcome: (visitor, persona) =>
      `ሰላም ${visitor}! 👋\nእኔ ${persona.displayName} ነኝ — ${persona.headline} (${persona.location})።\n\nከታች ያሉትን ቁልፎች ይጫኑ ወይም በአማርኛ፣ በEnglish ወይም በAfaan Oromoo ማንኛውንም ጥያቄ ይጠይቁኝ!`,
    help: (displayName) =>
      [
        `👇 ከታች ያሉትን ቁልፎች ይጫኑ ወይም መልዕክት ይጻፉ — እኔ (${displayName}) እመልስልዎታለሁ!`,
        ``,
        `ፈጣን ትዕዛዞች:`,
        `• /about — ስለ እኔ`,
        `• /services — የምሰጣቸው አገልግሎቶች`,
        `• /work — ስራዎቼ`,
        `• /prices — ዋጋዎች`,
        `• /contact — ጥያቄ ለመላክ (4 ደረጃዎች)`,
        `• /lang — ቋንቋ ለመቀየር (English / አማርኛ / Afaan Oromoo)`,
      ].join('\n'),
    aboutHeader: (p) => `👋 ስለ እኔ — ${p.displayName}\n${p.headline} · ${p.location}\n\n${p.bio}`,
    servicesHeader: (p) =>
      `🛠️ የምሰጣቸው አገልግሎቶች:\n\n${p.services}\n\nዋጋ ለማየት «ዋጋዎች» ወይም ለመጀመር «አግኙኝ» ይጫኑ!`,
    workHeader: (p) =>
      `💼 ስራዎቼ እና ፕሮጀክቶቼ:\n\n${p.myWork}\n\nተመሳሳይ ስራ ይፈልጋሉ? «አግኙኝ» ይጫኑ!`,
    pricesHeader: (p) => `💰 ዋጋዎች እና ፓኬጆች:\n\n${p.prices}`,
    contactIntro: (p, q1) =>
      `📩 እንገናኝ — ${p.displayName}\n\n${p.contactInfo}\n\nእባክዎ 4 አጭር ጥያቄዎችን ይመልሱ (በማንኛውም ጊዜ «ሰርዝ» መጫን ይችላሉ):\n\n${q1}`,
    cancelNothing: 'አሁን የሚሰረዝ ነገር የለም። ከታች ያለውን አማራጭ ይምረጡ!',
    cancelDone: 'ጥያቄው ተሰርዟል። ችግር የለም — ከታች ያሉትን ቁልፎች ይጠቀሙ ወይም ጥያቄ ይጻፉ!',
    contactConfirmed: (name, summary, displayName) =>
      `✅ እናመሰግናለን ${name}! ጥያቄዎ ደርሶኛል:\n\n${summary}\n\nእኔ (${displayName}) አይቼ በቅርቡ እመልስልዎታለሁ!`,
    langPrompt: (currentLabel) =>
      `🌐 ቋንቋዎን ይምረጡ:\nአሁን ያለው ምርጫ: ${currentLabel}\n\nከታች ካሉት አንዱን ይጫኑ:`,
    langUpdated: (label) => `✅ ቋንቋዎ ወደዚህ ተቀይሯል: ${label}`,
    rateLimit: (sec) =>
      `⏳ ብዙ መልዕክቶችን በፍጥነት ልከዋል። እባክዎ ${sec} ሰከንድ ቆይተው እንደገና ይሞክሩ ወይም «አግኙኝ» የሚለውን ቁልፍ ይጫኑ።`,
    unsure: (name) =>
      `ስለዚህ ጉዳይ በመረጃ ቋቴ ውስጥ የተረጋገጠ ዝርዝር መረጃ ስለሌለኝ መገመት አልፈልግም። እባክዎ «አግኙኝ» የሚለውን ቁልፍ ይጫኑ እና እኔ (${name}) በግሌ እመልስልዎታለሁ!`,
    apiError: (name) =>
      `ይቅርታ፣ አሁን መልስ ለማዘጋጀት ጊዜያዊ ችግር አጋጥሞኛል። እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ ወይም «አግኙኝ» የሚለውን ቁልፍ ይጫኑ እና እኔ (${name}) በግሌ እመልስልዎታለሁ።`,
    unknownCmd: 'ያልታወቀ ትዕዛዝ ነው። ሁሉንም ትዕዛዞች ለማየት /help ይላኩ።',
    voiceHeard: (text) => `🎤 የሰማሁት: "${text}"`,
    voiceTooLong: (sec) => `⏳ እባክዎ የድምጽ መልዕክትዎ ከ${sec} ሰከንድ አያስበልጡ።`,
    voiceDisabled: 'የድምጽ መልዕክቶች አሁን ተዘግተዋል። እባክዎ በጽሑፍ ይላኩ!',
    voiceNotClear: 'ድምጽዎን በግልጽ መስማት አልቻልኩም። እባክዎ እንደገና በግልጽ ይናገሩ ወይም በጽሑፍ ይላኩ!',
    voiceFailed: (name) => `ይቅርታ፣ የድምጽ መልዕክቱን ለመረዳት ችግር አጋጥሞኛል። እባክዎ እንደገና ይሞክሩ ወይም «አግኙኝ» ይጫኑ (${name})።`,
    voiceToggleOn: '🔊 የድምጽ መልስ በርቷል። በማንኛውም ጊዜ የድምጽ መልዕክት መላክ ይችላሉ!',
    voiceToggleOff: '🔇 የድምጽ መልስ ጠፍቷል። በጽሑፍ ብቻ እመልስልዎታለሁ።',
    summaryLabels: { name: 'ስም', business: 'ድርጅት', need: 'ፍላጎት', contact: 'መገኛ' },
  },
  om: {
    welcome: (visitor, persona) =>
      `Akkam ${visitor}! 👋\nAni ${persona.displayName} dha — ${persona.headline} (${persona.location}).\n\nQubeelee armaan gadii tuqaa ykn Afaan Oromoo, አማርኛ ykn English'n gaaffii barbaaddan na gaafadhaa!`,
    help: (displayName) =>
      [
        `👇 Qubeelee armaan gadii tuqaa ykn ergaa barreessaa — ani (${displayName}) isiniif deebisa!`,
        ``,
        `Ajajaalee Saffisoo:`,
        `• /about — Waa'ee koo`,
        `• /services — Tajaajiloota ani kennu`,
        `• /work — Hojiiwwan koo`,
        `• /prices — Gatiiwwan`,
        `• /contact — Gaaffii erguuf (sadarkaa 4)`,
        `• /lang — Afaan jijjiiruuf (English / አማርኛ / Afaan Oromoo)`,
      ].join('\n'),
    aboutHeader: (p) => `👋 Waa'ee koo — ${p.displayName}\n${p.headline} · ${p.location}\n\n${p.bio}`,
    servicesHeader: (p) =>
      `🛠️ Tajaajiloota ani kennu:\n\n${p.services}\n\nGatii ilaaluuf "Gatiiwwan" ykn jalqabuuf "Na qunnamaa" tuqaa!`,
    workHeader: (p) =>
      `💼 Hojii koo fi Pirojektota:\n\n${p.myWork}\n\nHojii akkasii barbaadduu? "Na qunnamaa" tuqaa!`,
    pricesHeader: (p) => `💰 Gatiiwwan fi Paakeejota:\n\n${p.prices}`,
    contactIntro: (p, q1) =>
      `📩 Haa wal qunnamnu — ${p.displayName}\n\n${p.contactInfo}\n\nMaaloo gaaffilee gaggabaaboo 4 deebisaa (yeroo kamuu "Haqi" tuquu dandeessu):\n\n${q1}`,
    cancelNothing: 'Wanti amma haqamu hin jiru. Filannoo armaan gadii keessaa filadhaa!',
    cancelDone: 'Gaaffiin haqameera. Rakkoo hin qabu — qubeelee armaan gadii tuqaa ykn waan barbaaddan na gaafadhaa!',
    contactConfirmed: (name, summary, displayName) =>
      `✅ Galatoomaa ${name}! Gaaffiin keessan na gaheera:\n\n${summary}\n\nAni (${displayName}) ilaalee dhiyootti isiniif deebisa!`,
    langPrompt: (currentLabel) =>
      `🌐 Afaan keessan filadhaa:\nFilannoon ammaa: ${currentLabel}\n\nQubeelee armaan gadii keessaa tokko tuqaa:`,
    langUpdated: (label) => `✅ Afaan keessan gara kanaatti jijjiirameera: ${label}`,
    rateLimit: (sec) =>
      `⏳ Ergaawwan baay'ee saffisaan ergitan. Maaloo sekondii ${sec} eegaa irra deebi'aa yaalaa ykn kallattiin na qunnamuuf "Na qunnamaa" tuqaa.`,
    unsure: (name) =>
      `Waa'ee dhimma kanaa odeeffannoon mirkanaa'e daataabeezii koo keessa waan hin jirreef tilmaamuu hin barbaadu. Maaloo "Na qunnamaa" (ykn /contact) tuqaa; ani (${name}) dhuunfaan isiniif deebisa!`,
    apiError: (name) =>
      `Dhiifama, amma deebii qopheessuu irratti rakkoon yeroof na mudateera. Maaloo yeroo muraasa booda yaalaa ykn "Na qunnamaa" tuqaa; ani (${name}) dhuunfaan isiniif deebisa.`,
    unknownCmd: 'Ajajni kun hin beekamu. Ajajaalee hunda ilaaluuf /help ergaa.',
    voiceHeard: (text) => `🎤 Waanan dhaga'e: "${text}"`,
    voiceTooLong: (sec) => `⏳ Maaloo ergaan sagalee keessanii sekondii ${sec} hin caaliin.`,
    voiceDisabled: 'Ergaan sagalee amma cufameera. Maaloo barreeffamaan naaf ergaa!',
    voiceNotClear: 'Sagalee keessan ifatti dhaga\'uu hin dandeenye. Maaloo irra deebi\'aa dubbadhaa ykn barreeffamaan ergaa!',
    voiceFailed: (name) => `Dhiifama, ergaa sagalee sana hubachuu irratti rakkoon mudateera. Maaloo irra deebi'aa yaalaa ykn "Na qunnamaa" tuqaa (${name}).`,
    voiceToggleOn: '🔊 Deebiin sagalee banameera. Yeroo kamuu ergaa sagalee naaf erguu dandeessu!',
    voiceToggleOff: '🔇 Deebiin sagalee cufameera. Barreeffamaan qofa isiniif deebisa.',
    summaryLabels: { name: 'Maqaa', business: 'Daldala', need: 'Barbaachisummaa', contact: 'Qunnamtii' },
  },
}

export function t(lang) {
  return STRINGS[lang] || STRINGS.en
}
