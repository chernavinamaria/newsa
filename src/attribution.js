// Откуда пришёл посетитель.
//
// Источник определяется при загрузке страницы по меткам utm_* в адресе и по адресу сайта,
// с которого человек перешёл. Он хранится во вкладке
// (sessionStorage) до её закрытия, поэтому не теряется при переходах по сайту и при
// возврате со страницы оплаты банка. Первый источник запоминается на 90 дней
// (localStorage): если человек нашёл сайт в поиске, а через неделю вернулся напрямую
// и оставил заявку, в заявке будет видно и то, и другое.
//
// Ничего личного не хранится: только название источника и страница входа.

const VISIT_KEY = 'sa_came';
const FIRST_KEY = 'sa_came_first';
const FIRST_TTL_DAYS = 90;
const DIRECT = 'Прямой заход';

// Порядок важен: частные случаи (почта, ИИ-ассистенты) стоят раньше общих (поиск).
const RULES = [
  [/(^|\.)(linksecurepayment\.com|tbank\.ru|tinkoff\.ru)$/, null], // возврат со страницы оплаты: не источник
  [/^(mail\.google\.com|mail\.yandex\.[a-z.]+|e\.mail\.ru|mail\.rambler\.ru|outlook\.live\.com)$/, 'Письмо (почта)'],
  [/(^|\.)(chatgpt\.com|openai\.com)$/, 'ИИ-ассистент ChatGPT'],
  [/(^|\.)perplexity\.ai$/, 'ИИ-ассистент Perplexity'],
  [/^gemini\.google\.com$/, 'ИИ-ассистент Gemini'],
  [/^copilot\.microsoft\.com$/, 'ИИ-ассистент Copilot'],
  [/^(alice\.yandex\.ru|giga\.chat|chat\.deepseek\.com|claude\.ai)$/, 'ИИ-ассистент'],
  [/(^|\.)google\.[a-z.]+$/, 'Поиск Google'],
  [/(^|\.)(yandex\.[a-z.]+|ya\.ru)$/, 'Поиск Яндекса'],
  [/(^|\.)bing\.com$/, 'Поиск Bing'],
  [/(^|\.)duckduckgo\.com$/, 'Поиск DuckDuckGo'],
  [/^go\.mail\.ru$/, 'Поиск Mail.ru'],
  [/(^|\.)(t\.me|telegram\.org|telegram\.me)$|telegram/, 'Telegram'],
  [/(^|\.)(vk\.com|vk\.ru)$/, 'ВКонтакте'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'LinkedIn'],
  [/(^|\.)(instagram\.com|facebook\.com|fb\.com)$/, 'Instagram / Facebook'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'],
  [/(^|\.)dzen\.ru$/, 'Дзен'],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, 'WhatsApp']
];

const tidy = (s, max) => String(s || '').replace(/[^\p{L}\p{N} ._\-/]/gu, '').trim().slice(0, max);

function fromReferrer(referrer) {
  if (!referrer) return DIRECT;
  let host = '';
  try {
    host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return DIRECT;
  }
  if (!host || host === window.location.hostname.replace(/^www\./, '')) return DIRECT;
  for (const [re, label] of RULES) {
    if (re.test(host)) return label;
  }
  return `Сайт ${tidy(host, 60)}`;
}

function detect() {
  const q = new URLSearchParams(window.location.search);
  const utm = ['utm_source', 'utm_medium', 'utm_campaign'].map((k) => tidy(q.get(k), 40)).filter(Boolean);
  let source;
  if (utm.length) source = `Метка: ${utm.join(' / ')}`;
  else if (q.get('yclid')) source = 'Реклама Яндекс Директ';
  else if (q.get('gclid')) source = 'Реклама Google';
  else source = fromReferrer(document.referrer);
  return source;
}

const today = () => {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
};

// Вызывается один раз при загрузке сайта (src/main.jsx).
export function captureSource() {
  if (typeof window === 'undefined') return;
  try {
    const source = detect() || DIRECT;
    // Записываем, если визит только начался или человек снова пришёл извне (по ссылке, из поиска,
    // с меткой). Переходы внутри сайта и возврат со страницы оплаты источник не меняют.
    if (!sessionStorage.getItem(VISIT_KEY) || source !== DIRECT) {
      const visit = { s: source, p: tidy(window.location.pathname, 60) || '/' };
      sessionStorage.setItem(VISIT_KEY, JSON.stringify(visit));
      const saved = JSON.parse(localStorage.getItem(FIRST_KEY) || 'null');
      const fresh = saved && Date.now() - saved.t < FIRST_TTL_DAYS * 864e5;
      if (!fresh) localStorage.setItem(FIRST_KEY, JSON.stringify({ s: visit.s, d: today(), t: Date.now() }));
    }
  } catch {
    // Хранилище недоступно (частный режим, запрет): источник просто не запишется
  }
}

// Короткая строка для заявки: «Поиск Google, вход /gallup-test».
export function cameFrom() {
  if (typeof window === 'undefined') return '';
  try {
    const visit = JSON.parse(sessionStorage.getItem(VISIT_KEY) || 'null');
    if (!visit) return '';
    const first = JSON.parse(localStorage.getItem(FIRST_KEY) || 'null');
    const earlier = first && first.s && first.s !== visit.s && first.s !== DIRECT ?` (впервые: ${first.s}, ${first.d})` : '';
    return `${visit.s}${earlier}, вход ${visit.p}`.slice(0, 140);
  } catch {
    return '';
  }
}

// Номер счётчика Яндекс Метрики. Тот же номер стоит в index.html (код счётчика).
export const METRIKA_ID = 114799156;

// Цель в Яндекс Метрике. Цели с такими названиями должны быть созданы в счётчике
// (тип «JavaScript-событие»), иначе Метрика их не покажет.
export function goal(name, params) {
  try {
    if (typeof window !== 'undefined' && typeof window.ym === 'function') window.ym(METRIKA_ID, 'reachGoal', name, params);
  } catch {
    // аналитика не должна ломать форму
  }
}

// Событие сразу в обе системы (заявка, начало оплаты, оплата):
// в Google Analytics и одноимённая цель в Метрике.
export function track(name, params) {
  try {
    if (typeof window !== 'undefined' && typeof window.gtag === 'function') window.gtag('event', name, params || {});
  } catch {
    // аналитика не должна ломать форму
  }
  goal(name);
}
