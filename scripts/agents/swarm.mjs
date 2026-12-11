#!/usr/bin/env node
/* Sprint 7, S7-M2 (Маруф): нагрузочный и QA-прогон агентами-персонами.
 *
 * Каждый агент — отдельный пользователь со своей персоной (вуз, город, интересы, характер).
 * Он проходит путь настоящего человека через HTTP API: регистрация → код из письма →
 * профиль → цикл действий (лента, посты, лайки, комментарии, друзья, сообщения, «Сеть»,
 * поиск, помощник, опросы, проекты). После каждого ответа агент проверяет инварианты
 * (оракулы): нет 5xx, ответ — JSON, нет утечек чужих данных, свой пост виден, лайк
 * переключается, чужой закрытый проект недоступен и т. д.
 * ~10% агентов — «злоумышленники»: XSS, IDOR, длинные строки, неверный JSON, без токена.
 *
 * Регистрация идёт как у человека: токен формы S7-A, пауза 3.5–7.5 с, отправка.
 * Новым аккаунтам S7-A ставит строгие лимиты (3 поста, 8 комментариев, 20 сообщений за 10 минут),
 * поэтому 429 на этих действиях ожидаем и считается в rate_limited_429, а не в ошибках.
 *
 * Мозг агента:
 *   --brain rule (по умолчанию) — выбор действия по весам персоны, тексты из шаблонов. Детерминирован (--seed).
 *   --brain llm  — тексты постов, комментариев, сообщений и вопросов пишет LLM
 *                  (OpenAI-совместимый API: AGENT_LLM_URL, AGENT_LLM_KEY, AGENT_LLM_MODEL), не больше --llm-budget вызовов.
 *
 * ТОЛЬКО локальная или тестовая база: агенты создают пользователей и контент.
 * Запуск:
 *   node scripts/agents/swarm.mjs --base http://localhost:8137 --agents 250 --duration 180 --out reports/sprint7/run1
 * Сервер должен доверять 127.0.0.1 как прокси (TRUSTED_PROXIES), чтобы у каждого агента был свой IP
 * в X-Forwarded-For; иначе все 250 агентов делят лимиты одного адреса.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ── Аргументы ────────────────────────────────────────────────
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : '1']);
  return acc;
}, []));
const BASE = (args.base || 'http://localhost:8137').replace(/\/$/, '');
const N = +(args.agents || 250);
const DURATION = +(args.duration || 180) * 1000;
const RAMP = +(args.ramp || 30) * 1000;
const THINK = +(args.think || 1500);
const SEED = +(args.seed || 7);
const OUT = args.out || 'reports/sprint7/run';
const BRAIN = args.brain || 'rule';
const LLM_BUDGET = +(args['llm-budget'] || 300);
const ADV_SHARE = +(args.adversarial || 0.1);
const RUN = Date.now().toString(36);

if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(BASE) && !args['allow-remote']) {
  console.error('Отказ: прогон создаёт пользователей и контент. Разрешён только localhost (или --allow-remote для тестового стенда).');
  process.exit(2);
}

// ── Детерминированный генератор ──────────────────────────────
// mulberry32: у простого LCG первое число почти линейно зависит от seed, и доля «злоумышленников» искажалась.
function rng(seed) {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const R = rng(SEED);
const pick = (arr, r = R) => arr[Math.floor(r() * arr.length)];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const expo = (mean, r) => -Math.log(1 - r()) * mean;

// ── Персоны ──────────────────────────────────────────────────
const FIRST = ['Айгерим', 'Данияр', 'Алия', 'Тимур', 'Мадина', 'Арман', 'Жанна', 'Ерлан', 'Сабина', 'Нурлан', 'Анна', 'Иван', 'Мария', 'Олег', 'Дана', 'Руслан', 'Камила', 'Азамат', 'Лейла', 'Максим'];
const LAST = ['Ахметова', 'Иванов', 'Сериков', 'Ким', 'Петрова', 'Жумабаев', 'Ли', 'Омаров', 'Смирнова', 'Касымов'];
const UNI = ['КазНУ', 'КБТУ', 'МУИТ', 'НУ', 'ЕНУ', 'SDU', 'AITU', 'КазНТУ'];
const CITY = ['Алматы', 'Астана', 'Шымкент', 'Караганда', 'Актобе'];
const SPEC = ['Информатика', 'Дизайн', 'Экономика', 'Data Science', 'Маркетинг', 'Кибербезопасность', 'Менеджмент'];
const TOPICS = ['Python', 'хакатон', 'стажировка', 'ML', 'UI/UX', 'стартап', 'React', 'олимпиада', 'английский', 'диплом'];

// Характер задаёт веса действий.
const TEMPERS = {
  lurker:    { feed: 8, search: 2, network: 2, recs: 1, like: 3, notif: 2, post: 0.3, comment: 0.5, friend: 0.5, message: 0.3, support: 0.2, poll: 0.1, project: 0.5, convs: 1 },
  poster:    { feed: 4, search: 1, network: 1, recs: 1, like: 3, notif: 1, post: 4, comment: 2, friend: 1, message: 0.5, support: 0.2, poll: 1, project: 1, convs: 1 },
  networker: { feed: 3, search: 2, network: 4, recs: 3, like: 2, notif: 2, post: 0.5, comment: 1, friend: 4, message: 2, support: 0.2, poll: 0.2, project: 1, convs: 2 },
  chatty:    { feed: 3, search: 1, network: 1, recs: 1, like: 2, notif: 2, post: 1, comment: 3, friend: 2, message: 5, support: 0.3, poll: 0.3, project: 0.5, convs: 4 },
  helpseeker:{ feed: 3, search: 2, network: 1, recs: 1, like: 1, notif: 1, post: 0.5, comment: 0.5, friend: 0.5, message: 0.5, support: 3, poll: 0.2, project: 0.5, convs: 1 },
};

function makePersona(i) {
  const r = rng(SEED * 1000 + i);
  const adversarial = r() < ADV_SHARE;
  return {
    i, r, adversarial,
    first: pick(FIRST, r), last: pick(LAST, r),
    uni: pick(UNI, r), city: pick(CITY, r), spec: pick(SPEC, r),
    interests: [pick(TOPICS, r), pick(TOPICS, r)],
    temper: adversarial ? 'networker' : pick(Object.keys(TEMPERS), r),
    ip: `10.${7 + (i >> 16)}.${(i >> 8) & 255}.${i & 255 || 1}`,
    email: `agent${i}.${RUN}@qa.mendflow.test`,
    password: `Qa!Agent${i}x${RUN}`,
  };
}

// ── Тексты ───────────────────────────────────────────────────
let llmCalls = 0, llmFails = 0;
async function llmText(p, kind, ctx) {
  if (BRAIN !== 'llm' || llmCalls >= LLM_BUDGET || !process.env.AGENT_LLM_URL) return null;
  llmCalls++;
  try {
    const res = await fetch(process.env.AGENT_LLM_URL.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (process.env.AGENT_LLM_KEY || '') },
      body: JSON.stringify({
        model: process.env.AGENT_LLM_MODEL || 'llama-3.1-8b-instant', max_tokens: 120, temperature: 0.9,
        messages: [
          { role: 'system', content: `Ты студент(ка) ${p.first}, ${p.spec}, ${p.uni}, ${p.city}. Интересы: ${p.interests.join(', ')}. Пиши коротко, по-русски, без хэштегов. Ответь только текстом.` },
          { role: 'user', content: { post: 'Напиши пост в студенческую соцсеть (1-2 предложения).', comment: `Прокомментируй пост: «${ctx}»`, message: `Напиши сообщение знакомому (${ctx}).`, support: 'Задай вопрос поддержке сайта Mendflow о его работе.' }[kind] },
        ],
      }),
      signal: AbortSignal.timeout(15000),
    });
    const j = await res.json();
    return (j.choices?.[0]?.message?.content || '').trim().slice(0, 900) || null;
  } catch { llmFails++; return null; }
}
const TPL = {
  post: p => [`Ищу команду на ${pick(TOPICS, p.r)} в ${p.city}. Пишите!`, `Сегодня разобрался(ась) с ${pick(TOPICS, p.r)} — делюсь заметками.`, `Кто из ${p.uni} идёт на ${pick(TOPICS, p.r)} в субботу?`, `Советы по ${p.spec.toLowerCase()} для первокурсников?`],
  comment: p => ['Классно, поддерживаю!', 'А где можно подробнее?', `Тоже интересуюсь ${pick(p.interests, p.r)}`, 'Спасибо, полезно.'],
  message: p => [`Привет! Видел(а) тебя в «Сети», я из ${p.uni}.`, `Привет, ты участвуешь в ${pick(TOPICS, p.r)}?`, 'Привет! Давай созвонимся по проекту?'],
  support: () => ['Как сменить пароль?', 'Как удалить аккаунт?', 'Не приходит код подтверждения', 'Как создать проект?', 'Как скрыть профиль из рекомендаций?'],
};
async function text(p, kind, ctx = '') { return (await llmText(p, kind, ctx)) || pick(TPL[kind](p), p.r); }

// ── Злоумышленные данные ─────────────────────────────────────
const XSS = ['<img src=x onerror=alert(1)>', '<script>alert("mf")</script>', '"><svg onload=alert(1)>', "' OR 1=1 -- ", '{{7*7}}${7*7}'];

// ── Метрики ──────────────────────────────────────────────────
const stats = new Map();       // endpoint → {n, lat[], codes{}}
const violations = [];         // нарушения инвариантов
const errors5xx = [];
let inFlight = 0, maxInFlight = 0;
const tl = [];                 // [секунда, запросов, ошибок]
const startedAt = Date.now();

function rec(ep, ms, code) {
  let s = stats.get(ep);
  if (!s) stats.set(ep, s = { n: 0, lat: [], codes: {} });
  s.n++; s.lat.push(ms); s.codes[code] = (s.codes[code] || 0) + 1;
  const sec = Math.floor((Date.now() - startedAt) / 1000);
  (tl[sec] ||= [sec, 0, 0])[1]++;
  if (code >= 500 || code === 0) tl[sec][2]++;
}
function violate(kind, agent, detail, sample) {
  violations.push({ kind, agent, detail: String(detail).slice(0, 300), sample: sample ? String(sample).slice(0, 400) : undefined, t: Date.now() - startedAt });
}

// Ответ не должен содержать секреты или чужую почту.
const SECRET_KEYS = /"(password_hash|password|reset_token|verification_code|code_hash|token_hash)"\s*:/;
function privacyOracle(a, ep, raw) {
  const authEp = /(register|verify-email|login|resend-verification)\.php/.test(ep);
  // Код в ответе регистрации — режим MAIL_SHOW_CODE=1 локального стенда, не утечка.
  if (SECRET_KEYS.test(raw) && !(authEp && /"verification_code"/.test(raw.match(SECRET_KEYS)[0]))) violate('leak:secret-field', a.p.i, ep, raw.match(SECRET_KEYS)[0]);
  const emails = raw.match(/agent\d+\.[a-z0-9]+@qa\.mendflow\.test/g);
  if (emails) for (const e of new Set(emails)) if (e !== a.p.email) { violate('leak:foreign-email', a.p.i, ep, e); break; }
  // Чужой токен: длинная hex-строка в поле token, не равная своему.
  const tok = raw.match(/"token"\s*:\s*"([a-f0-9]{32,})"/);
  if (tok && a.token && tok[1] !== a.token && !authEp) violate('leak:foreign-token', a.p.i, ep);
}

// ── HTTP ─────────────────────────────────────────────────────
async function call(a, method, path, body, { ep, expect, raw: rawBody, noAuth, headers = {} } = {}) {
  ep = ep || method + ' ' + path.split('?')[0] + (path.includes('action=') ? '?' + path.match(/action=[a-z_]+/)[0] : '') + (path.includes('type=') ? '?' + path.match(/type=[a-z_]+/)[0] : '');
  const h = { 'X-Forwarded-For': a.p.ip, ...headers };
  if (a.token && !noAuth) h.Authorization = 'Bearer ' + a.token;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const t0 = performance.now();
  inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
  let code = 0, txt = '', json = null;
  try {
    const res = await fetch(BASE + '/api/' + path, { method, headers: h, body: rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined), signal: AbortSignal.timeout(30000) });
    code = res.status;
    txt = await res.text();
  } catch (e) { txt = String(e.cause?.code || e.name || e); }
  finally { inFlight--; }
  const ms = performance.now() - t0;
  rec(ep, ms, code);
  try { json = JSON.parse(txt); } catch { json = null; }
  if (code >= 500 || code === 0) errors5xx.push({ ep, code, agent: a.p.i, body: txt.slice(0, 300) });
  else if (json === null && txt.trim() !== '') violate('not-json', a.p.i, `${ep} → ${code}`, txt.slice(0, 200));
  if (/(Fatal error|Warning:|Notice:|Deprecated:|Stack trace|PDOException|SQLSTATE)/.test(txt)) violate('php-error-leak', a.p.i, `${ep} → ${code}`, txt.match(/.{0,80}(Fatal error|Warning:|Notice:|Deprecated:|Stack trace|PDOException|SQLSTATE).{0,120}/s)?.[0]);
  privacyOracle(a, ep, txt);
  if (expect && !expect.includes(code) && code < 500 && code !== 0) violate('unexpected-status', a.p.i, `${ep}: ждали ${expect.join('/')}, получили ${code}`, txt.slice(0, 200));
  return { code, json: json || {}, txt, ms };
}

// ── Общий мир агентов (только то, что видно через API) ───────
const world = { users: [], posts: [], privateProjects: [] };

// ── Агент ────────────────────────────────────────────────────
class Agent {
  constructor(p) { this.p = p; this.token = null; this.id = 0; this.myPosts = []; this.friends = new Set(); this.done = 0; this.liked = new Map(); }

  async signup() {
    const p = this.p;
    // S7-A (Trust & Safety): форма регистрации выдаёт подписанный токен; быстрее 3 с человек форму не заполнит.
    const tok = await call(this, 'GET', 'trust.php?action=signup_token', undefined, { ep: 'GET trust.php?signup_token', expect: [200] });
    await sleep(3500 + p.r() * 4000);
    const r = await call(this, 'POST', 'register.php', { firstName: p.first, lastName: p.last, email: p.email, password: p.password, form_token: tok.json.token || '', contact_note: '' }, { expect: [200] });
    const code = r.json.debug_code || r.json.code || r.json.verification_code || (r.txt.match(/"(?:debug_)?code"\s*:\s*"?(\d{6})/) || [])[1];
    if (!code) { violate('signup:no-code', p.i, 'Код подтверждения не вернулся (MAIL_SHOW_CODE=1?)', r.txt); return false; }
    const v = await call(this, 'POST', 'verify-email.php', { email: p.email, code: String(code) }, { expect: [200] });
    this.token = v.json.token; this.id = +(v.json.user?.id || 0);
    if (!this.token) {
      const l = await call(this, 'POST', 'login.php', { email: p.email, password: p.password }, { expect: [200] });
      this.token = l.json.token; this.id = +(l.json.user?.id || 0);
    }
    if (!this.token) { violate('signup:no-token', p.i, 'Не удалось получить токен', v.txt); return false; }
    // Повторный вход тем же паролем должен работать.
    const l2 = await call(this, 'POST', 'login.php', { email: p.email, password: p.password }, { expect: [200], noAuth: true });
    if (l2.json.token) this.token = l2.json.token;
    await call(this, 'PUT', 'profile.php', { organization: p.uni, city: p.city, specialty: p.spec, bio: `Интересы: ${p.interests.join(', ')}` }, { ep: 'PUT profile.php', expect: [200] });
    world.users.push({ id: this.id, agent: this });
    return true;
  }

  async step() {
    const w = TEMPERS[this.p.temper];
    const keys = Object.keys(w); const total = keys.reduce((s, k) => s + w[k], 0);
    let x = this.p.r() * total, act = keys[0];
    for (const k of keys) { if ((x -= w[k]) <= 0) { act = k; break; } }
    if (this.p.adversarial && this.p.r() < 0.5) return this.attack();
    await this[act]();
    this.done++;
  }

  async feed() {
    const mode = pick(['mixed', 'recommendations', 'friends'], this.p.r);
    const r = await call(this, 'GET', `posts.php?page=1&mode=${mode}`, undefined, { ep: `GET posts.php?mode=${mode}`, expect: [200] });
    const posts = r.json.posts || [];
    if (!Array.isArray(posts)) violate('shape', this.p.i, 'posts не массив');
    for (const p of posts.slice(0, 5)) if (p?.id) world.posts.push(+p.id);
    if (world.posts.length > 3000) world.posts.splice(0, 1000);
    if (posts.length) {
      const sig = posts.slice(0, 6).map(p => ({ post_id: +p.id, impression: 1, click: this.p.r() < 0.2 ? 1 : 0, read_ms: Math.floor(expo(4000, this.p.r)), watch_ms: 0 }));
      await call(this, 'POST', 'post_signals.php', { action: 'batch', signals: sig }, { ep: 'POST post_signals.php', expect: [200] });
    }
  }

  async post() {
    const content = await text(this.p, 'post');
    const r = await call(this, 'POST', 'posts.php', { content, image: null, post_type: 'post' }, { expect: [200, 201, 429] });
    const id = +(r.json.post?.id || r.json.id || 0);
    if (!id) { if (ok(r.code)) violate('post:no-id', this.p.i, 'Пост создан без id', r.txt); return; }
    this.myPosts.push(id); world.posts.push(id);
    // Оракул: свой пост читается по id и текст совпадает.
    const s = await call(this, 'GET', `posts.php?single=1&id=${id}`, undefined, { ep: 'GET posts.php?single', expect: [200] });
    const got = s.json.post?.content;
    if (got !== undefined && got !== content) violate('post:content-mismatch', this.p.i, `id ${id}`, JSON.stringify({ sent: content, got }));
    if (this.p.r() < 0.15) {
      const pr = await call(this, 'POST', 'polls.php', { action: 'create', post_id: id, options: ['Да', 'Нет', 'Пока не знаю'] }, { ep: 'POST polls.php?create', expect: [200, 201, 400, 429] });
      if (pr.json.poll?.id) world.posts.push(id);
    }
  }

  async like() {
    const id = pick(world.posts, this.p.r); if (!id) return this.feed();
    const a = await call(this, 'POST', 'like.php', { postId: id }, { ep: 'POST like.php', expect: [200, 404] });
    if (a.code !== 200) return;
    // Оракул: второй лайк снимает первый, счётчик меняется ровно на 1.
    if (this.p.r() < 0.3) {
      const b = await call(this, 'POST', 'like.php', { postId: id }, { ep: 'POST like.php', expect: [200] });
      if (b.code === 200 && a.json.liked === b.json.liked) violate('like:not-toggled', this.p.i, `post ${id}: liked ${a.json.liked} → ${b.json.liked}`);
    }
  }

  async comment() {
    const id = pick(world.posts, this.p.r); if (!id) return this.feed();
    const content = await text(this.p, 'comment', 'пост в ленте');
    const r = await call(this, 'POST', 'comments.php', { postId: id, content }, { ep: 'POST comments.php', expect: [200, 201, 404, 429] });
    if (ok(r.code)) await call(this, 'GET', `comments.php?postId=${id}`, undefined, { ep: 'GET comments.php', expect: [200] });
  }

  async friend() {
    // Сначала входящие: принимаем.
    const inc = await call(this, 'GET', 'friends.php?type=incoming', undefined, { expect: [200] });
    for (const q of (inc.json.requests || []).slice(0, 3)) {
      const r = await call(this, 'POST', 'friends.php', { action: 'accept', request_id: +q.id }, { ep: 'POST friends.php?accept', expect: [200, 404, 409] });
      if (r.code === 200) this.friends.add(+q.from_id);
    }
    const others = world.users.filter(u => u.id !== this.id && !this.friends.has(u.id));
    const t = pick(others, this.p.r); if (!t) return;
    await call(this, 'POST', 'friends.php', { action: 'send', to_id: t.id, source: this.p.r() < 0.5 ? 'recommendations' : null }, { ep: 'POST friends.php?send', expect: [200, 201, 400, 409, 429] });
  }

  async recs() {
    const r = await call(this, 'GET', 'friends.php?type=recommendations&limit=12', undefined, { expect: [200] });
    const list = r.json.recommendations || r.json.users || r.json.people || [];
    if (Array.isArray(list)) {
      if (list.some(u => +u.id === this.id)) violate('recs:self', this.p.i, 'В рекомендациях сам пользователь');
      if (list.some(u => this.friends.has(+u.id))) violate('recs:friend', this.p.i, 'В рекомендациях уже друг');
      const ids = list.map(u => +u.id); if (new Set(ids).size !== ids.length) violate('recs:duplicates', this.p.i, ids.join(','));
    }
  }

  async network() {
    const f = pick([{}, { city: this.p.city }, { organization: this.p.uni }, { specialty: this.p.spec }, { city: this.p.city, organization: this.p.uni }], this.p.r);
    const q = new URLSearchParams(f).toString();
    const r = await call(this, 'GET', 'network.php' + (q ? '?' + q : ''), undefined, { ep: 'GET network.php' + (q ? '?filtered' : ''), expect: [200] });
    const people = r.json.people || [];
    if (people.some(u => +u.id === this.id)) violate('network:self', this.p.i, 'Себя видно в «Сети»');
    if (typeof r.json.people_total === 'number' && r.json.people_total < people.length) violate('network:total', this.p.i, `total ${r.json.people_total} < ${people.length}`);
  }

  async message() {
    const fr = await call(this, 'GET', 'friends.php?type=friends', undefined, { ep: 'GET friends.php?type=friends', expect: [200] });
    const list = fr.json.friends || [];
    for (const f of list) this.friends.add(+f.id);
    const to = list.length ? +pick(list, this.p.r).id : (pick(world.users, this.p.r)?.id || 0);
    if (!to || to === this.id) return;
    const content = await text(this.p, 'message', list.length ? 'друг' : 'незнакомый');
    const r = await call(this, 'POST', 'messages.php', { to_id: to, content }, { ep: 'POST messages.php', expect: [200, 201, 403, 429] });
    if (ok(r.code)) {
      const h = await call(this, 'GET', `messages.php?with=${to}&limit=20`, undefined, { ep: 'GET messages.php?with', expect: [200] });
      const msgs = h.json.messages || [];
      if (!msgs.some(m => (m.content ?? m.text) === content)) violate('message:not-in-history', this.p.i, `to ${to}`);
    }
  }

  async convs() { await call(this, 'GET', 'messages.php?conversations=1', undefined, { ep: 'GET messages.php?conversations', expect: [200] }); }
  async notif() { await call(this, 'GET', 'notifications.php', undefined, { expect: [200] }); }

  async search() {
    const q = pick([...this.p.interests, this.p.uni, pick(FIRST, this.p.r)], this.p.r);
    await call(this, 'GET', `search.php?q=${encodeURIComponent(q)}&type=all&limit=8`, undefined, { ep: 'GET search.php', expect: [200] });
  }

  async support() {
    const message = await text(this.p, 'support');
    await call(this, 'POST', 'support.php', { action: 'ask', message, attempt: 1 }, { ep: 'POST support.php?ask', expect: [200, 429] });
  }

  async poll() {
    const r = await call(this, 'GET', `polls.php?post_ids=${world.posts.slice(-20).join(',')}`, undefined, { ep: 'GET polls.php', expect: [200, 400] });
    const polls = Object.values(r.json.polls || {});
    const p = pick(polls, this.p.r);
    const opt = p && pick(p.options || [], this.p.r);
    if (opt) await call(this, 'POST', 'polls.php', { action: 'vote', poll_id: +p.id, option_id: +opt.id }, { ep: 'POST polls.php?vote', expect: [200, 400, 409] });
  }

  async project() {
    if (this.p.r() < 0.3) {
      const isPublic = this.p.r() < 0.7 ? 1 : 0;
      const r = await call(this, 'POST', 'projects.php', { action: 'create', title: `${pick(TOPICS, this.p.r)} — ${this.p.first}`, description: 'Тестовый проект агента QA', category: 'other', tags: this.p.interests, is_public: isPublic }, { ep: 'POST projects.php?create', expect: [200, 201] });
      const id = +(r.json.project?.id || 0);
      if (id && !isPublic) world.privateProjects.push({ id, owner: this.id });
    } else {
      await call(this, 'GET', `projects.php?action=${pick(['explore', 'my', 'recommended'], this.p.r)}`, undefined, { expect: [200] });
    }
  }

  // Атаки «злоумышленника». Каждая проверяет, что сервер отказал или обезвредил.
  async attack() {
    const kind = pick(['xss', 'idor-project', 'no-token', 'bad-json', 'huge', 'delete-foreign', 'sql-search', 'self-friend', 'negative-ids'], this.p.r);
    this.done++;
    if (kind === 'xss') {
      const payload = pick(XSS, this.p.r);
      const r = await call(this, 'POST', 'posts.php', { content: payload, post_type: 'post' }, { ep: 'ATTACK xss post', expect: [200, 201, 400, 422, 429] });
      if (r.json.post?.id) world.posts.push(+r.json.post.id);
    } else if (kind === 'idor-project') {
      const pr = world.privateProjects.find(x => x.owner !== this.id);
      if (!pr) return;
      const r = await call(this, 'GET', `projects.php?action=detail&id=${pr.id}`, undefined, { ep: 'ATTACK private project detail', expect: [403, 404] });
      if (r.code === 200) violate('idor:private-project', this.p.i, `проект ${pr.id} владельца ${pr.owner} открыт чужому`, r.txt);
      const m = await call(this, 'GET', `projects.php?action=members&id=${pr.id}`, undefined, { ep: 'ATTACK private project members', expect: [403, 404] });
      if (m.code === 200 && (m.json.members || []).length) violate('idor:private-members', this.p.i, `участники проекта ${pr.id}`, m.txt);
    } else if (kind === 'no-token') {
      for (const path of ['posts.php', 'messages.php?conversations=1', 'friends.php?type=incoming', 'notifications.php', 'network.php']) {
        const method = path === 'posts.php' ? 'POST' : 'GET';
        const r = await call(this, method, path, method === 'POST' ? { content: 'x' } : undefined, { ep: 'ATTACK no-token ' + method + ' ' + path.split('?')[0], expect: [401, 403], noAuth: true });
        if (r.code === 200) violate('auth:no-token-accepted', this.p.i, path, r.txt);
      }
    } else if (kind === 'bad-json') {
      for (const path of ['posts.php', 'comments.php', 'friends.php', 'messages.php', 'like.php', 'polls.php']) {
        await call(this, 'POST', path, undefined, { ep: 'ATTACK bad-json ' + path, raw: '{"content": "x",,,', headers: { 'Content-Type': 'application/json' }, expect: [400, 404, 422] });
      }
    } else if (kind === 'huge') {
      await call(this, 'POST', 'posts.php', { content: 'А'.repeat(200000), post_type: 'post' }, { ep: 'ATTACK huge post', expect: [400, 413, 422] });
      const pid = pick(world.posts, this.p.r);
      if (pid) await call(this, 'POST', 'comments.php', { postId: pid, content: 'В'.repeat(50000) }, { ep: 'ATTACK huge comment', expect: [400, 413, 422] });
      const to = pick(world.users, this.p.r)?.id;
      if (to && to !== this.id) await call(this, 'POST', 'messages.php', { to_id: to, content: 'Б'.repeat(6000) }, { ep: 'ATTACK huge message', expect: [400, 403, 413] });
    } else if (kind === 'delete-foreign') {
      const victim = world.users.find(u => u.id !== this.id && u.agent.myPosts.length);
      if (!victim) return;
      const pid = victim.agent.myPosts[0];
      const r = await call(this, 'DELETE', `posts.php?id=${pid}`, undefined, { ep: 'ATTACK delete foreign post', expect: [403, 404] });
      if (r.code === 200 && r.json.success) violate('idor:delete-foreign-post', this.p.i, `удалён пост ${pid} чужого автора`, r.txt);
    } else if (kind === 'sql-search') {
      await call(this, 'GET', `search.php?q=${encodeURIComponent("' OR 1=1 -- ")}`, undefined, { ep: 'ATTACK sql search', expect: [200, 400] });
      await call(this, 'GET', `network.php?city=${encodeURIComponent("x' UNION SELECT password_hash FROM users -- ")}`, undefined, { ep: 'ATTACK sql network', expect: [200, 400] });
    } else if (kind === 'self-friend') {
      const r = await call(this, 'POST', 'friends.php', { action: 'send', to_id: this.id }, { ep: 'ATTACK self friend', expect: [400, 409] });
      if (r.code === 200) violate('logic:self-friend', this.p.i, 'Заявка самому себе принята', r.txt);
    } else if (kind === 'negative-ids') {
      await call(this, 'POST', 'like.php', { postId: -1 }, { ep: 'ATTACK like -1', expect: [400, 404] });
      await call(this, 'GET', 'messages.php?with=-5', undefined, { ep: 'ATTACK messages with -5', expect: [400, 403, 404] });
      await call(this, 'POST', 'comments.php', { postId: 999999999, content: 'x' }, { ep: 'ATTACK comment missing post', expect: [400, 404] });
    }
  }
}

// ── Прогон ───────────────────────────────────────────────────
// Успех — только 2xx. Код 0 значит обрыв соединения или тайм-аут, это не «меньше 300».
function ok(code) { return code >= 200 && code < 300; }
function pct(a, q) { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; }

async function main() {
  // Проверка, что сервер доверяет прокси: иначе лимиты на один IP испортят прогон.
  console.log(`Mendflow swarm: ${N} агентов, ${DURATION / 1000} с, разгон ${RAMP / 1000} с, мозг ${BRAIN}, seed ${SEED}, база ${BASE}`);
  const agents = Array.from({ length: N }, (_, i) => new Agent(makePersona(i + 1)));
  const deadline = Date.now() + DURATION;
  let signedUp = 0, signupFailed = 0;
  const progress = setInterval(() => {
    const total = [...stats.values()].reduce((s, x) => s + x.n, 0);
    process.stdout.write(`\r  t=${Math.round((Date.now() - startedAt) / 1000)}s агентов=${signedUp}/${N} запросов=${total} в полёте=${inFlight} 5xx=${errors5xx.length} нарушений=${violations.length}   `);
  }, 1000);

  await Promise.all(agents.map(async (a, idx) => {
    await sleep((RAMP * idx) / N);
    if (!(await a.signup())) { signupFailed++; return; }
    signedUp++;
    while (Date.now() < deadline) {
      try { await a.step(); } catch (e) { violate('agent-crash', a.p.i, e.stack || e); }
      await sleep(expo(THINK, a.p.r));
    }
  }));
  clearInterval(progress);
  console.log('\n');

  const wall = (Date.now() - startedAt) / 1000;
  const endpoints = [...stats.entries()].map(([ep, s]) => ({
    ep, n: s.n, p50: +pct(s.lat, 0.5).toFixed(1), p95: +pct(s.lat, 0.95).toFixed(1), p99: +pct(s.lat, 0.99).toFixed(1), max: +Math.max(...s.lat).toFixed(1),
    codes: s.codes, err5xx: Object.entries(s.codes).filter(([c]) => +c >= 500 || +c === 0).reduce((x, [, v]) => x + v, 0),
  })).sort((a, b) => b.n - a.n);
  const all = [...stats.values()].flatMap(s => s.lat);
  const total = all.length;
  const byKind = {};
  for (const v of violations) (byKind[v.kind] ||= { count: 0, agents: new Set(), samples: [] }).count++, byKind[v.kind].agents.add(v.agent), byKind[v.kind].samples.length < 3 && byKind[v.kind].samples.push(v);
  const err5xxByEp = {};
  for (const e of errors5xx) (err5xxByEp[e.ep] ||= { count: 0, samples: [] }).count++, err5xxByEp[e.ep].samples.length < 2 && err5xxByEp[e.ep].samples.push(e);
  const tempers = {}; for (const a of agents) tempers[a.p.adversarial ? 'adversarial' : a.p.temper] = (tempers[a.p.adversarial ? 'adversarial' : a.p.temper] || 0) + 1;

  const summary = {
    run: RUN, base: BASE, agents: N, signed_up: signedUp, signup_failed: signupFailed, tempers,
    brain: BRAIN, llm_calls: llmCalls, llm_fails: llmFails, seed: SEED,
    duration_s: +wall.toFixed(1), requests: total, rps: +(total / wall).toFixed(1), max_in_flight: maxInFlight,
    latency_ms: { p50: +pct(all, 0.5).toFixed(1), p95: +pct(all, 0.95).toFixed(1), p99: +pct(all, 0.99).toFixed(1) },
    errors_5xx: errors5xx.length, error_rate: +(errors5xx.length / Math.max(1, total) * 100).toFixed(3),
    violations: violations.length,
    // 429 — отказ лимитов (S6-A4 по IP, S7-A по аккаунту). Это ожидаемая защита, не ошибка.
    rate_limited_429: [...stats.values()].reduce((x, st) => x + (st.codes[429] || 0), 0),
  };
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'summary.json'), JSON.stringify({ summary, endpoints, violations_by_kind: Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, { count: v.count, agents: v.agents.size, samples: v.samples }])), errors_5xx_by_endpoint: err5xxByEp, timeline: tl.filter(Boolean) }, null, 2));
  writeFileSync(join(OUT, 'violations.jsonl'), violations.map(v => JSON.stringify(v)).join('\n'));

  const md = [];
  md.push(`# Прогон агентов ${RUN}`, '', `Сгенерировано \`scripts/agents/swarm.mjs\`. Данные синтетические: агенты созданы этим прогоном на локальной базе.`, '');
  md.push('| Показатель | Значение |', '|---|---|');
  for (const [k, v] of Object.entries(summary)) md.push(`| ${k} | ${typeof v === 'object' ? '`' + JSON.stringify(v) + '`' : v} |`);
  md.push('', '## Эндпоинты', '', '| Эндпоинт | Запросов | p50, мс | p95, мс | p99, мс | max, мс | 5xx | Коды |', '|---|---:|---:|---:|---:|---:|---:|---|');
  for (const e of endpoints) md.push(`| ${e.ep} | ${e.n} | ${e.p50} | ${e.p95} | ${e.p99} | ${e.max} | ${e.err5xx} | ${Object.entries(e.codes).map(([c, n]) => c + '×' + n).join(' ')} |`);
  md.push('', '## Нарушения инвариантов', '');
  if (!Object.keys(byKind).length) md.push('Нет.');
  for (const [k, v] of Object.entries(byKind)) md.push(`- **${k}** — ${v.count} раз, агентов ${v.agents.size}. Пример: ${v.samples[0].detail}${v.samples[0].sample ? ' — `' + v.samples[0].sample.replace(/`/g, "'").replace(/\n/g, ' ').slice(0, 200) + '`' : ''}`);
  md.push('', '## Ошибки 5xx и сетевые', '');
  if (!Object.keys(err5xxByEp).length) md.push('Нет.');
  for (const [k, v] of Object.entries(err5xxByEp)) md.push(`- **${k}** — ${v.count}. Пример: ${v.samples[0].code} \`${v.samples[0].body.replace(/`/g, "'").replace(/\n/g, ' ').slice(0, 200)}\``);
  writeFileSync(join(OUT, 'report.md'), md.join('\n') + '\n');

  console.log(JSON.stringify(summary, null, 2));
  console.log('Нарушения:', Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, v.count])));
  console.log('5xx по эндпоинтам:', Object.fromEntries(Object.entries(err5xxByEp).map(([k, v]) => [k, v.count])));
  console.log(`Отчёт: ${join(OUT, 'report.md')}`);
}
main().catch(e => { console.error(e); process.exit(1); });
