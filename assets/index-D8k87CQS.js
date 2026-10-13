(function(){let e=document.createElement(`link`).relList;if(e&&e.supports&&e.supports(`modulepreload`))return;for(let e of document.querySelectorAll(`link[rel="modulepreload"]`))n(e);new MutationObserver(e=>{for(let t of e)if(t.type===`childList`)for(let e of t.addedNodes)e.tagName===`LINK`&&e.rel===`modulepreload`&&n(e)}).observe(document,{childList:!0,subtree:!0});function t(e){let t={};return e.integrity&&(t.integrity=e.integrity),e.referrerPolicy&&(t.referrerPolicy=e.referrerPolicy),t.credentials=e.crossOrigin===`use-credentials`?`include`:e.crossOrigin===`anonymous`?`omit`:`same-origin`,t}function n(e){if(e.ep)return;e.ep=!0;let n=t(e);fetch(e.href,n)}})();var e=typeof window<`u`&&window.API_BASE||`/api`,t=class extends Error{constructor(e,t,n){super(e),this.status=t,this.payload=n}};async function n(n,r={}){let i=`${e}${n.startsWith(`/`)?n:`/${n}`}`,a={method:r.method||`GET`,credentials:`same-origin`,headers:{Accept:`application/json`,...r.headers||{}}};r.body!=null&&(a.headers[`Content-Type`]=`application/json`,a.body=typeof r.body==`string`?r.body:JSON.stringify(r.body));let o=await fetch(i,a),s=o.headers.get(`content-type`)||``,c=await o.text();if(!s.includes(`json`)||c.trim().startsWith(`<!`))throw new t(`API недоступен (Cloudflare / сеть)`,o.status||503,null);let l;try{l=JSON.parse(c)}catch{throw new t(`Некорректный ответ API`,o.status,null)}if(!o.ok)throw new t(l?.error||l?.message||`HTTP ${o.status}`,o.status,l);return l}function r(){return n(`/users.php?count=1`)}function i({page:e=1,mode:t=`mixed`,section:r=`feed`,q:i=``}={}){let a=new URLSearchParams({page:String(e),mode:t,section:r});return i.trim()&&a.set(`q`,i.trim()),n(`/posts.php?${a}`)}function a(e=`new`){return n(`/discussions.php?action=list&tab=${encodeURIComponent(e)}`)}function o(e=`popular`){return n(`/articles.php?action=list&tab=${encodeURIComponent(e)}`)}function s(e=12){return n(`/friends.php?type=recommendations&limit=${e}`)}function c({limit:e=30,recommended:t=!1}={}){return n(t?`/events.php?recommended=1&limit=${e}`:`/events.php?q=&city=&category=&format=&limit=${e}`)}function l({content:e,image:t=null,post_type:r=`post`}){return n(`/posts.php`,{method:`POST`,body:{content:e,image:t,post_type:r}})}function ee({postId:e,post_type:t=`user`}){return n(`/like.php`,{method:`POST`,body:{postId:e,post_type:t}})}function te(e){return n(`/comments.php?postId=${encodeURIComponent(e)}`)}var u=[{id:`feed`,label:`Лента`,icon:`feed`},{id:`career`,label:`Карьера`,icon:`briefcase`},{id:`projects`,label:`Проекты`,icon:`grid`},{id:`courses`,label:`Курсы`,icon:`book`},{id:`network`,label:`Сеть`,icon:`people`},{id:`messages`,label:`Чаты`,icon:`message`},{id:`events`,label:`События`,icon:`calendar`},{id:`ideas`,label:`Идеи`,icon:`bulb`},{id:`growth`,label:`Развитие`,icon:`spark`},{id:`search`,label:`Поиск`,icon:`search`},{id:`profile`,label:`Профиль`,icon:`user`}],d=new Set([`discussions`,`articles`,`notifications`,`settings`]),f=[`feed`,`discussions`,`articles`],p=`mendflow_theme`,m=`feed`,h=null,g=null,_=`loading`,v=[],y=`idle`,b=``,x=[],S=`idle`,C=[],w=`idle`,T=[],E=`idle`,D=[],O=``;function k(e){return String(e??``).replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`)}function ne(e){if(!e)return``;let t=new Date(e);return Number.isNaN(t.getTime())?String(e):t.toLocaleDateString(`ru-RU`,{day:`numeric`,month:`long`})}function A(e){return e.author_name||e.user_name||[e.first_name,e.last_name].filter(Boolean).join(` `)||e.name||`Пользователь`}var re={feed:`<path d="M4 6h16M4 12h16M4 18h10"/>`,briefcase:`<path d="M4 8h16v11H4zM9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M4 13h16"/>`,grid:`<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>`,book:`<path d="M5 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H5zM19 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/>`,people:`<path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16.5 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"/><path d="M3 19c0-2.8 2.5-5 6-5s6 2.2 6 5M15 14.2c1.7.4 3 1.8 3 3.8"/>`,message:`<path d="M4 5h16v11H8l-4 3z"/>`,calendar:`<path d="M5 6h14v14H5zM5 10h14M9 4v4M15 4v4"/>`,bulb:`<path d="M9 18h6M10 21h4M12 3a5 5 0 0 1 3 9c-.8.6-1.2 1.4-1.3 2.3H10.3C10.2 13.4 9.8 12.6 9 12a5 5 0 0 1 3-9z"/>`,spark:`<path d="M12 3l1.2 4.2L17 8.5l-3.8 1.3L12 14l-1.2-4.2L7 8.5l3.8-1.3zM18 13l.7 2.4L21 16l-2.3.8L18 19l-.7-2.2L15 16l2.3-.6z"/>`,search:`<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>`,user:`<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1.5-3.5 4-5 7-5s5.5 1.5 7 5"/>`,sun:`<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>`,moon:`<path d="M21 14.5A8.5 8.5 0 1 1 9.5 3 7 7 0 0 0 21 14.5z"/>`},ie={career:{title:`Карьера`,sub:`Вакансии и стажировки`},projects:{title:`Проекты`,sub:`Команды и публичные страницы`},courses:{title:`Курсы`,sub:`Обучение внутри сети`},network:{title:`Сеть`,sub:`Друзья и связи`},messages:{title:`Чаты`,sub:`Личные и групповые переписки`},events:{title:`События`,sub:`Встречи, хакатоны, демо-дни`},ideas:{title:`Идеи`,sub:`Черновики и запросы на команду`},growth:{title:`Развитие`,sub:`PDA · навыки и траектория`},search:{title:`Поиск`,sub:`Люди, проекты, события`},profile:{title:`Профиль`,sub:`Публичная страница в сети`}};function j(e,t=`nav__svg`){return`<svg class="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${re[e]||``}</svg>`}function M(){let e=new Date,t=[`ВОСКРЕСЕНЬЕ`,`ПОНЕДЕЛЬНИК`,`ВТОРНИК`,`СРЕДА`,`ЧЕТВЕРГ`,`ПЯТНИЦА`,`СУББОТА`],n=[`ЯНВАРЯ`,`ФЕВРАЛЯ`,`МАРТА`,`АПРЕЛЯ`,`МАЯ`,`ИЮНЯ`,`ИЮЛЯ`,`АВГУСТА`,`СЕНТЯБРЯ`,`ОКТЯБРЯ`,`НОЯБРЯ`,`ДЕКАБРЯ`],r=e.getDate(),i=r===1||r===21||r===31?`ST`:r===2||r===22?`ND`:r===3||r===23?`RD`:`TH`;return`СЕГОДНЯ ${t[e.getDay()]}, ${r}${i} ${n[e.getMonth()]} ${e.getFullYear()}`}function N(e=`Добро пожаловать!`,t=M()){return`
    <header class="welcome">
      <h1 class="welcome__title">${e}</h1>
      <p class="welcome__date">${t}</p>
    </header>
  `}function P(e,t){return`
    <div class="empty-state" role="status">
      <h3 class="empty-state__title">${e}</h3>
      <p class="empty-state__body">${t}</p>
    </div>
  `}function F(e){return new Intl.NumberFormat(`ru-RU`).format(e)}function I(){if(_===`empty`||_===`error`)return`<div class="online-counter online-counter--idle" id="onlineCounter" hidden aria-hidden="true"></div>`;let e=_===`loading`?`<strong id="onlineCount" class="is-loading">…</strong>`:`<strong id="onlineCount">${F(h)}</strong>`;return`
    <div class="online-counter" id="onlineCounter" aria-live="polite" data-source="${g||``}">
      <span class="online-counter-pulse" aria-hidden="true">
        <span class="status-dot"></span>
      </span>
      <span class="online-counter-body">
        ${e}
        <span class="online-counter-label">${_===`loading`?`загрузка…`:`зарегистрированных`}</span>
      </span>
    </div>
  `}function L(e){return`
    <div class="feed-modes" role="tablist" aria-label="Режим ленты">
      ${[{id:`feed`,label:`Лента`},{id:`discussions`,label:`Обсуждения`},{id:`articles`,label:`Статьи`}].map(t=>`
        <button type="button" class="feed-modes__btn${t.id===e?` is-active`:``}" role="tab" aria-selected="${t.id===e}" data-mode="${t.id}">
          ${t.label}
        </button>`).join(``)}
    </div>
  `}function R(){return`
    <section class="composer-feed-card" aria-label="Новый пост">
      <div class="composer-top-feed">
        <span class="avatar avatar--composer" aria-hidden="true">?</span>
        <button type="button" class="composer-trigger-feed" data-composer-open>О чем вы думаете?</button>
      </div>
      <form class="composer-form is-hidden" data-composer-form>
        <textarea class="composer-textarea" name="content" rows="3" placeholder="О чем вы думаете?" required></textarea>
        <div class="composer-form__actions">
          <button type="button" class="feed-filter-btn" data-composer-cancel>Отмена</button>
          <button type="submit" class="feed-modes__btn is-active" data-composer-submit>Опубликовать</button>
        </div>
        <p class="composer-form__status" data-composer-status hidden></p>
      </form>
      <div class="feed-search-row">
        <label class="feed-search-shell-feed">
          <span class="visually-hidden">Поиск в ленте</span>
          <input type="search" class="feed-search-input" placeholder="Поиск в ленте…" autocomplete="off" value="${k(O)}" data-feed-search />
        </label>
        <button type="button" class="feed-filter-btn" data-feed-search-go>Фильтр</button>
      </div>
    </section>
  `}function z(e=3){return Array.from({length:e}).map(()=>`
    <div class="thread-card generated-post feed-skeleton" aria-hidden="true">
      <div class="skel-line skel-line--avatar"></div>
      <div class="skel-line"></div>
      <div class="skel-line skel-line--short"></div>
    </div>`).join(``)}function ae(e){let t=e.likes_count??e.likes??e.like_count??0,n=e.comments_count??e.comments??e.comment_count??0,r=A(e),i=ne(e.created_at||e.created_at_label||e.date),a=e.content||e.body||e.text||``,o=String(r).trim().slice(0,1).toUpperCase()||`?`,s=!!(e.user_liked||e.liked_by_me),c=e.id;return`
    <article class="thread-card generated-post" data-post-id="${k(c)}">
      <header class="thread-head">
        <span class="avatar avatar--sm" aria-hidden="true">${k(o)}</span>
        <div class="thread-meta">
          <strong class="thread-name">${k(r)}</strong>
          ${i?`<span class="thread-date">${k(i)}</span>`:``}
        </div>
      </header>
      <p class="thread-body">${k(a)}</p>
      <footer class="thread-footer">
        <button type="button" class="pill pill--like${s?` is-liked`:``}" data-like="${k(c)}" aria-label="Нравится">
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="${s?`currentColor`:`none`}" stroke="currentColor" stroke-width="1.8" d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
          <span data-like-count>${t}</span>
        </button>
        <button type="button" class="pill pill--comment" data-comments="${k(c)}" aria-label="Комментарии">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 5h16v11H9l-5 3z"/></svg>
          <span>${n}</span>
        </button>
        <button type="button" class="pill pill--chat" data-chat="${k(c)}">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/></svg>
          В чат
        </button>
      </footer>
    </article>
  `}function oe(e){let t=e.title||e.question||`Обсуждение`,n=e.preview||e.body||e.content||``,r=e.answers_count==null?e.author_name||``:`${e.answers_count} ответов`;return`
    <article class="thread-card generated-post">
      <h3 class="post__title">${k(t)}</h3>
      ${n?`<p class="thread-body">${k(n)}</p>`:``}
      ${r?`<p class="thread-date">${k(r)}</p>`:``}
    </article>
  `}function se(e){let t=e.title||`Статья`,n=e.preview||e.excerpt||e.content||``,r=e.read_minutes?`${e.read_minutes} мин`:e.author_name||``;return`
    <article class="thread-card generated-post">
      <h3 class="post__title">${k(t)}</h3>
      ${n?`<p class="thread-body">${k(n)}</p>`:``}
      ${r?`<p class="thread-date">${k(r)}</p>`:``}
    </article>
  `}function B(e){if(e===`discussions`)return S===`loading`?`<div class="post-list">${z(2)}</div>`:S===`error`?P(`Не удалось загрузить обсуждения`,b||`Проверьте API /discussions.php`):x.length?`<div class="post-list">${x.map(oe).join(``)}</div>`:P(`Пока нет обсуждений`,`API вернул пустой список.`);if(e===`articles`)return w===`loading`?`<div class="post-list">${z(2)}</div>`:w===`error`?P(`Не удалось загрузить статьи`,b||`Проверьте API /articles.php`):C.length?`<div class="post-list">${C.map(se).join(``)}</div>`:P(`Пока нет статей`,`API вернул пустой список.`);let t;return t=y===`loading`?z(3):y===`error`?P(`Не удалось загрузить ленту`,b||`Проверьте API /posts.php`):v.length?v.map(ae).join(``):P(`Лента пуста`,`API вернул пустой список постов.`),`
    ${R()}
    <div class="post-list" id="feed-posts">${t}</div>
  `}function V(){return E===`loading`?`<div class="rail-skel"></div>`:E===`error`?P(`Нет рекомендаций`,`API друзей недоступен (нужен вход) или вернул ошибку.`):T.length?`
    <ul class="rail__list">
      ${T.map(e=>{let t=A(e)||e.full_name||`Пользователь`,n=e.username?`@${e.username}`:e.email||``;return`
          <li>
            <a class="rail__row rail__row--person" href="#network">
              <span class="rail__avatar" aria-hidden="true">${k(String(t).slice(0,1).toUpperCase())}</span>
              <span class="rail__person">
                <span class="rail__name">${k(t)}</span>
                ${n?`<span class="rail__handle">${k(n)}</span>`:``}
              </span>
            </a>
          </li>`}).join(``)}
    </ul>
  `:P(`Нет рекомендаций`,`friends.php?type=recommendations вернул пустой список.`)}function H(){let e=D[0],t=!e,n=e?e.title||e.name||`Событие`:`Нет событий на карте`,r=e?e.address||e.location||e.city||e.place||`Локация уточняется`:`Пока пусто`;return`
    <section class="emap${t?` emap--empty`:``}" aria-label="Карта событий кампуса">
      <div class="emap__stage">
        <svg class="emap__streets" viewBox="0 0 320 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="320" height="220" fill="#12141c"/>
          <g stroke="#2a2f3d" stroke-width="10" fill="none" stroke-linecap="round">
            <path d="M0 48 H320"/><path d="M0 118 H320"/><path d="M0 176 H320"/>
            <path d="M52 0 V220"/><path d="M148 0 V220"/><path d="M236 0 V220"/>
          </g>
        </svg>
        ${t?`<p class="emap__empty-label">${k(n)}</p>`:`<div class="emap__pin" style="left:58%;top:42%">
                <span class="emap__pill">${k(n)}</span>
                <span class="emap__dot" aria-hidden="true"></span>
              </div>`}
      </div>
      <div class="emap__bar">
        <span class="emap__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z"/><circle cx="12" cy="10" r="2.4"/></svg>
        </span>
        <div class="emap__meta">
          <span class="emap__kicker">События рядом</span>
          <strong class="emap__addr">${k(r)}</strong>
        </div>
      </div>
    </section>
  `}function U(){return`
    <aside class="rail" aria-label="Сообщества, рекомендации и события рядом" id="right-rail">
      <section class="rail__block">
        <header class="rail__head">
          <h2 class="rail__title">Top communities</h2>
        </header>
        ${P(`Нет сообществ`,`Отдельного communities API в prod нет — список пуст без заглушек.`)}
      </section>
      <section class="rail__block" data-rail-people>
        <header class="rail__head">
          <h2 class="rail__title">Suggested people</h2>
        </header>
        ${V()}
      </section>
      <div data-rail-events>${H()}</div>
    </aside>
  `}function W(){let e=f.includes(m)?m:`feed`;return`
    <div class="feed-layout">
      <div class="feed-col">
        <div class="feed-topbar">
          ${I()}
        </div>
        ${L(e)}
        <div class="feed-pane" id="feed-pane" data-mode="${e}">
          ${B(e)}
        </div>
      </div>
      ${U()}
    </div>
  `}function G(e){return`<div class="mf-legacy-mount" id="mf-legacy-mount"><div class="empty-state" role="status"><p class="empty-state__body">Загрузка раздела…</p></div></div>`}function ce(e){return e===`feed`?W():G(e)}function le(){return document.documentElement.getAttribute(`data-theme`)===`dark`?`dark`:`light`}function K(e){let t=e===`dark`?`dark`:`light`;document.documentElement.setAttribute(`data-theme`,t);try{localStorage.setItem(p,t)}catch{}let n=document.querySelector(`[data-theme-toggle]`);if(n){let e=t===`dark`;n.setAttribute(`aria-pressed`,String(e)),n.innerHTML=`${j(e?`sun`:`moon`,`theme-toggle__svg`)}<span>${e?`Светлая`:`Тёмная`}</span>`}}function ue(){return`
    <div class="desk" data-ready="false">
      <aside class="sidebar" aria-label="Навигация Mendflow">
        <div class="sidebar__top">
          <a class="brand brand-future" href="#feed" data-go="feed" aria-label="Mendflow">
            <strong class="brand-wordmark">mendflow</strong>
          </a>
          <button type="button" class="theme-toggle" data-theme-toggle aria-pressed="false" aria-label="Переключить тему">
            ${j(`moon`,`theme-toggle__svg`)}<span>Тёмная</span>
          </button>
        </div>
        <nav class="nav" aria-label="Разделы">
          ${u.map(e=>`
            <a class="nav__item" href="#${e.id}" data-go="${e.id}">
              <span class="nav__bar" aria-hidden="true"></span>
              ${j(e.icon)}
              <span class="nav__label">${e.label}</span>
            </a>`).join(``)}
        </nav>
      </aside>
      <main class="main" id="main" tabindex="-1">
        <div class="main__inner" id="view"></div>
      </main>
    </div>
  `}var de=document.querySelector(`#app`);de.innerHTML=ue();var q=document.getElementById(`view`),fe=document.querySelector(`.desk`);K((()=>{try{return localStorage.getItem(p)}catch{return null}})()===`dark`?`dark`:`light`),document.querySelector(`[data-theme-toggle]`)?.addEventListener(`click`,()=>{K(le()===`dark`?`light`:`dark`)});function J(){let e=(location.hash||`#feed`).replace(/^#/,``).split(`?`)[0];return d.has(e)?((e===`discussions`||e===`articles`)&&(m=e),`feed`):u.some(t=>t.id===e)?e:`feed`}function pe(e){document.querySelectorAll(`.nav__item`).forEach(t=>{t.classList.toggle(`is-active`,t.dataset.go===e)})}function Y(){let e=q.querySelector(`#feed-pane`);e&&(e.dataset.mode=m,e.innerHTML=B(m),e.classList.remove(`is-swap`),e.offsetWidth,e.classList.add(`is-swap`),X())}function me(){let e=q.querySelector(`.feed-modes`);e&&e.addEventListener(`click`,t=>{let n=t.target.closest(`[data-mode]`);if(!n)return;let r=n.dataset.mode;f.includes(r)&&r!==m&&(m=r,e.querySelectorAll(`.feed-modes__btn`).forEach(e=>{let t=e.dataset.mode===r;e.classList.toggle(`is-active`,t),e.setAttribute(`aria-selected`,String(t))}),document.title=`Mendflow · ${r===`discussions`?`Обсуждения`:r===`articles`?`Статьи`:`Лента`}`,Y(),Q(r))})}function X(){let e=q.querySelector(`#feed-pane`);if(!e||e.dataset.bound===`1`)return;e.dataset.bound=`1`,e.addEventListener(`click`,async t=>{let n=t.target.closest(`[data-composer-open]`);if(n){e.querySelector(`[data-composer-form]`)?.classList.remove(`is-hidden`),n.classList.add(`is-hidden`),e.querySelector(`.composer-textarea`)?.focus();return}if(t.target.closest(`[data-composer-cancel]`)){e.querySelector(`[data-composer-form]`)?.classList.add(`is-hidden`),e.querySelector(`[data-composer-open]`)?.classList.remove(`is-hidden`);return}let r=t.target.closest(`[data-like]`);if(r){try{let e=await ee({postId:r.dataset.like,post_type:`user`});r.classList.toggle(`is-liked`,!!e.liked);let t=r.querySelector(`[data-like-count]`);t&&e.likes_count!=null&&(t.textContent=e.likes_count);let n=r.querySelector(`path`);n&&n.setAttribute(`fill`,e.liked?`currentColor`:`none`)}catch(e){r.title=e.message||`Нужен вход`}return}let i=t.target.closest(`[data-comments]`);if(i)try{await te(i.dataset.comments)}catch{}else t.target.closest(`[data-feed-search-go]`)&&(O=e.querySelector(`[data-feed-search]`)?.value||``,Z())}),e.addEventListener(`submit`,async t=>{let n=t.target.closest(`[data-composer-form]`);if(!n)return;t.preventDefault();let r=n.querySelector(`.composer-textarea`),i=n.querySelector(`[data-composer-status]`),a=(r?.value||``).trim();if(a){i.hidden=!1,i.textContent=`Публикация…`;try{await l({content:a,post_type:`post`}),i.textContent=`Опубликовано`,r.value=``,n.classList.add(`is-hidden`),e.querySelector(`[data-composer-open]`)?.classList.remove(`is-hidden`),await Z()}catch(e){i.textContent=e.message||`Не удалось опубликовать (нужен вход)`}}});let t=e.querySelector(`[data-feed-search]`);t?.addEventListener(`keydown`,e=>{e.key===`Enter`&&(O=t.value||``,Z())})}async function Z(){y=`loading`,m===`feed`&&Y();try{v=(await i({page:1,mode:`mixed`,section:`feed`,q:O})).posts||[],y=v.length?`ready`:`empty`,b=``}catch(e){v=[],y=`error`,b=e.message||String(e)}m===`feed`&&Y()}async function he(){S=`loading`,m===`discussions`&&Y();try{x=(await a(`new`)).discussions||[],S=x.length?`ready`:`empty`}catch(e){x=[],S=`error`,b=e.message||String(e)}m===`discussions`&&Y()}async function ge(){w=`loading`,m===`articles`&&Y();try{let e=await o(`popular`);C=e.articles||e.items||[],w=C.length?`ready`:`empty`}catch(e){C=[],w=`error`,b=e.message||String(e)}m===`articles`&&Y()}async function _e(){E=`loading`;let e=q.querySelector(`[data-rail-people]`),t=q.querySelector(`[data-rail-events]`);e&&(e.innerHTML=`<header class="rail__head"><h2 class="rail__title">Suggested people</h2></header>${V()}`);try{T=(await s(12)).recommendations||[],E=T.length?`ready`:`empty`}catch{T=[],E=`error`}e&&(e.innerHTML=`<header class="rail__head"><h2 class="rail__title">Suggested people</h2></header>${V()}`);try{let[e,t]=await Promise.all([c({limit:30}),c({recommended:!0,limit:12})]),n=e.events||[],r=t.events||[];D=r.length?r:n,D.length}catch{D=[]}t&&(t.innerHTML=H())}function Q(e){return e===`discussions`?he():e===`articles`?ge():Z()}function $(e){let t=(location.hash||`#feed`).replace(/^#/,``).split(`?`)[0];d.has(t)&&location.hash!==`#feed`&&history.replaceState(null,``,`#feed`),pe(e),e===`feed`?(q.innerHTML=ce(e),me(),X(),ye(),Q(m),_e()):(window.__MF_LEGACY_READY__?window.mfShellActivateRoute?.(e):(q.innerHTML=ce(e),window.__MF_SHELL_PENDING_ROUTE__=e)),q.scrollTop=0,document.getElementById(`main`).scrollTop=0,fe.dataset.ready=`true`;let n=e===`feed`?m===`discussions`?`Обсуждения`:m===`articles`?`Статьи`:`Лента`:u.find(t=>t.id===e)?.label||`Лента`;document.title=`Mendflow · ${n}`}function ve(e){d.has(e)&&((e===`discussions`||e===`articles`)&&(m=e),e=`feed`),location.hash.replace(/^#/,``)===e?$(e):location.hash=e}document.querySelector(`.sidebar`).addEventListener(`click`,e=>{let t=e.target.closest(`[data-go]`);t&&(e.preventDefault(),t.dataset.go===`feed`&&(m=`feed`),ve(t.dataset.go))}),window.addEventListener(`hashchange`,()=>$(J())),$(J());async function ye(){_=`loading`;try{let e=await r();typeof e.count!=`number`||e.count<=0?(_=`empty`,h=null):(h=e.count,g=e.source||`users.php?count=1`,_=`ready`)}catch{_=`error`,h=null}if(J()===`feed`){let e=q.querySelector(`#onlineCounter`);if(e){let t=document.createElement(`div`);t.innerHTML=I().trim();let n=t.firstElementChild;n&&e.replaceWith(n)}}}