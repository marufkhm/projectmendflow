/**
 * Mendflow — вход, регистрация, подтверждение почты
 * Классический script (не type=module): var и function общие для js/app.js,
 * auth.js, feed.js, chat.js, projects.js, profile.js, boot.js.
 * Порядок тегов в index.html менять нельзя.
 */

'use strict';

/* ═══ АУТЕНТИФИКАЦИЯ ════════════════════════════════════════ */
async function doRegister(firstName, lastName, email, password) {
  const d = await api('/register.php', {method:'POST', body:JSON.stringify({firstName,lastName,email,password})});
  currentToken = d.token; currentUser = d.user;
  localStorage.setItem(TOKEN_KEY, currentToken);
  localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
  persistTokenCookie(currentToken);
  return d;
}
async function doLogin(email, password) {
  const d = await api('/login.php', {method:'POST', body:JSON.stringify({email,password})});
  currentToken = d.token;
  currentUser = d.user;
  if (!isOrgAccount(currentUser)) delete currentUser.logo;
  localStorage.setItem(TOKEN_KEY, currentToken);
  localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
  persistTokenCookie(currentToken);
  return d;
}

function mfValidatePassword(pw) {
  if (!pw || pw.length < 8) return 'Пароль: минимум 8 символов';
  if (!/[a-zа-яё]/u.test(pw)) return 'Пароль должен содержать строчную букву';
  if (!/[A-ZА-ЯЁ]/u.test(pw)) return 'Пароль должен содержать заглавную букву';
  if (!/\d/u.test(pw)) return 'Пароль должен содержать цифру';
  if (!/[^a-zA-Zа-яА-ЯёЁ0-9]/u.test(pw)) return 'Пароль должен содержать спецсимвол (!@#$% и т.п.)';
  return null;
}
async function doLogout() {
  const token = resolveAuthToken();
  mfLockModeratorPanel();
  currentToken=null; currentUser=null;
  localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY);
  clearTokenCookie();
  await mfRevokeSession(token);
  location.reload();
}
function loadAuth() {
  const t=localStorage.getItem(TOKEN_KEY), u=localStorage.getItem(USER_KEY);
  if(t&&u){
    currentToken=t;
    currentUser=JSON.parse(u);
    persistTokenCookie(t);
    if (currentUser && (currentUser.role === 'university' || loadProfile(currentUser.id)?.role === 'university') && !getUniversityId(currentUser)) {
      api('/universities.php?action=my').then(d => {
        if (d.university?.id) {
          currentUser.role = 'university';
          currentUser.university_id = d.university.id;
          currentUser.university_name = d.university.university_name;
          currentUser.first_name = d.university.university_name;
          if (d.university.logo) {
            currentUser.logo = d.university.logo;
            currentUser.avatar = d.university.logo;
          }
          localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
          syncUserProfile(currentUser);
          updateBadge();
          if (d.university.logo) applyAvatarEverywhere(d.university.logo);
        }
      }).catch(() => {});
    }
    if (currentUser && isCompanyAccount(currentUser) && !currentUser.company_id) {
      api('/companies.php?action=my').then(d => {
        if (d.company?.id) {
          currentUser.company_id = d.company.id;
          currentUser.company_name = d.company.company_name;
          currentUser.first_name = d.company.company_name;
          if (d.company.logo) {
            currentUser.logo = d.company.logo;
            currentUser.avatar = d.company.logo;
          }
          localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
          syncUserProfile(currentUser);
          updateBadge();
          if (d.company.logo) applyAvatarEverywhere(d.company.logo);
        }
      }).catch(() => {});
    }
    return true;
  }
  return false;
}

function attachAuthForms() {
attachVerifyCodeInputs();

$('goToLoginButton')?.addEventListener('click', ()=>showAuth('login'));
$('backToRegister')?.addEventListener('click',  ()=>showAuth('register'));
$('goToForgotPasswordButton')?.addEventListener('click', ()=>showAuth('forgot'));
$('backFromForgotButton')?.addEventListener('click', ()=>showAuth('login'));
$('backFromResetButton')?.addEventListener('click', ()=>showAuth('login'));
$('verifyBackButton')?.addEventListener('click', ()=>{ showRegStep(1); hideVerifyCode(); });
$('regSuccessLoginButton')?.addEventListener('click', ()=>{
  if (currentToken) {
    showApp();
  } else {
    showAuth('login');
  }
});

$('logoutButton')?.addEventListener('click', doLogout);
$('headerLogoutButton')?.addEventListener('click', doLogout);
$('profileSettingsLogoutButton')?.addEventListener('click', doLogout);

// ── Переключатель ролей ──────────────────────────────────────
var activeRole = 'student';

var studentFields    = ['firstName','lastName'];       // поля только студента
var companyRequired  = ['companyName'];
var uniRequired      = ['universityName'];

document.querySelectorAll('.role-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    activeRole = btn.dataset.role;

    // Кнопки
    document.querySelectorAll('.role-btn').forEach(b => b.classList.remove('is-active'));
    btn.classList.add('is-active');

    // Показываем / скрываем блоки полей
    $('companyFields')?.classList.toggle('is-hidden',    activeRole !== 'company');
    $('universityFields')?.classList.toggle('is-hidden', activeRole !== 'university');

    // Поля студента (имя, фамилия) — скрываем для орг-аккаунтов
    const studentBlock = document.querySelector('.register-student-fields');
    if (studentBlock) studentBlock.classList.toggle('is-hidden', activeRole !== 'student');

    // required — чтобы браузер не ругался на скрытые поля
    document.querySelectorAll('#companyFields input').forEach(i => {
      i.required = activeRole === 'company' && companyRequired.includes(i.name);
    });
    document.querySelectorAll('#universityFields input').forEach(i => {
      i.required = activeRole === 'university' && uniRequired.includes(i.name);
    });
    document.querySelectorAll('[name=firstName],[name=lastName]').forEach(i => {
      i.required = activeRole === 'student';
    });
  });
});

// ── S7-A: защита регистрации от ботов ─────────────────────────
// Сервер выдаёт подписанный токен формы. Регистрация с токеном младше 3 секунд,
// без токена или с уже использованным токеном отклоняется. Скрытое поле contact_note — ловушка.
var mfSignupToken = null;
var mfSignupTokenPromise = null;
function mfFetchSignupToken() {
  mfSignupTokenPromise = api('/trust.php?action=signup_token')
    .then(d => { mfSignupToken = d.token || null; return mfSignupToken; })
    .catch(() => { mfSignupToken = null; return null; });
  return mfSignupTokenPromise;
}
function mfSignupGuardFields(form) {
  return {
    form_token: mfSignupToken || '',
    contact_note: form.querySelector('[name=contact_note]')?.value || '',
  };
}
// Токен берём, когда человек начал заполнять форму, а не при каждой загрузке страницы:
// за общим NAT университета иначе быстро закончится лимит запросов с одного IP.
$('registerForm')?.addEventListener('focusin', () => {
  if (!mfSignupToken && !mfSignupTokenPromise) mfFetchSignupToken();
});
// Токен живёт 2 часа: обновляем, только если форму уже начинали заполнять.
setInterval(() => { if (mfSignupToken) mfFetchSignupToken(); }, 60 * 60 * 1000);

// ── Регистрация ─────────────────────────────────────────────
$('registerForm')?.addEventListener('submit', async e => {
  e.preventDefault();
  const f  = e.target;
  const em = f.querySelector('[name=email]')?.value.trim();
  const pw = f.querySelector('[name=password]')?.value;
  const pc = f.querySelector('[name=passwordConfirm]')?.value;

  if (!em || !pw)   return showMsg('registerMessage', 'Введите email и пароль', 'error');
  if (pw !== pc)    return showMsg('registerMessage', 'Пароли не совпадают', 'error');
  const pwErr = mfValidatePassword(pw);
  if (pwErr) return showMsg('registerMessage', pwErr, 'error');

  let endpoint = '/register.php';
  let body = { email: em, password: pw };

  if (activeRole === 'student') {
    const fn = f.querySelector('[name=firstName]')?.value.trim();
    const ln = f.querySelector('[name=lastName]')?.value.trim();
    if (!fn || !ln) return showMsg('registerMessage', 'Введите имя и фамилию', 'error');
    body = { ...body, firstName: fn, lastName: ln };
    endpoint = '/register.php';

  } else if (activeRole === 'company') {
    const companyName = f.querySelector('[name=companyName]')?.value.trim();
    if (!companyName) return showMsg('registerMessage', 'Введите название компании', 'error');
    body = {
      ...body,
      companyName,
      industry:    f.querySelector('[name=industry]')?.value.trim() || '',
      website:     f.querySelector('[name=website]')?.value.trim()  || '',
      city:        f.querySelector('[name=city]')?.value.trim()     || '',
    };
    endpoint = '/register-company.php';

  } else if (activeRole === 'university') {
    const universityName = f.querySelector('[name=universityName]')?.value.trim();
    if (!universityName) return showMsg('registerMessage', 'Введите название университета', 'error');
    body = {
      ...body,
      universityName,
      city:    f.querySelector('[name=city]')?.value.trim()    || '',
      website: f.querySelector('[name=website]')?.value.trim() || '',
    };
    endpoint = '/register-university.php';
  }

  showMsg('registerMessage', 'Регистрация...', 'info');

  if (!mfSignupToken) await (mfSignupTokenPromise || mfFetchSignupToken());
  body = { ...body, ...mfSignupGuardFields(f) };

  try {
    const d = await api(endpoint, { method: 'POST', body: JSON.stringify(body) });
    mfFetchSignupToken();

    const needsVerify = d.requires_verification || d.email_verified === false || (d.success && d.email_verified !== true);
    if (needsVerify) {
      const code = d.verification_code || d.dev_code;
      openVerifyStep(d.email || em, code, d.message || 'Подтвердите email', d.email_sent);
      return;
    }

    currentToken = d.token;
    currentUser  = d.user;
    localStorage.setItem(TOKEN_KEY, currentToken);
    localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
    persistTokenCookie(currentToken);
    syncUserProfile(d.user);

    if (activeRole === 'student') {
      saveProfile({
        userId: d.user?.id,
        firstName: body.firstName || d.user?.first_name,
        lastName: body.lastName || d.user?.last_name,
        email: em,
      }, d.user?.id);
    }

    showMsg('registerMessage', d.message || 'Аккаунт создан! Загружаем...', 'success');
    setTimeout(async () => {
      await refreshAccountBranding();
      await hydrateCurrentUserProfile();
      showApp();
    }, 800);
  } catch(err) {
    // «Слишком быстро» не расходует токен: оставляем его, иначе отсчёт 3 секунд начнётся заново.
    if (err.data?.trust_block !== 'signup_too_fast') mfFetchSignupToken();
    showMsg('registerMessage', err.message, 'error');
  }
});

// ── Подтверждение email ─────────────────────────────────────
$('verifyForm')?.addEventListener('submit', async e => {
  e.preventDefault();
  const code = getVerifyCode();
  if (code.length !== 6) {
    document.querySelectorAll('#verifyCodeRow .verify-code-input').forEach(i => i.classList.add('is-error'));
    return showMsg('registerMessage', 'Введите 6-значный код', 'error');
  }
  if (!pendingVerifyEmail) return showMsg('registerMessage', 'Email не найден. Вернитесь к регистрации.', 'error');

  showMsg('registerMessage', 'Проверяем код...', 'info');
  try {
    const d = await api('/verify-email.php', {
      method: 'POST',
      body: JSON.stringify({ email: pendingVerifyEmail, code }),
    });
    currentToken = d.token;
    currentUser  = d.user;
    localStorage.setItem(TOKEN_KEY, currentToken);
    localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
    persistTokenCookie(currentToken);
    if (activeRole === 'student' && currentUser) {
      saveProfile({
        userId: currentUser.id,
        firstName: currentUser.first_name || currentUser.firstName,
        lastName: currentUser.last_name || currentUser.lastName,
        email: pendingVerifyEmail,
      }, currentUser.id);
    } else {
      syncUserProfile(currentUser);
    }
    const name = getUserFullName(currentUser) || pendingVerifyEmail;
    if ($('regSuccessName')) $('regSuccessName').textContent = `Добро пожаловать, ${name}!`;
    showRegStep(3);
    showMsg('registerMessage', d.message || 'Email подтверждён!', 'success');
  } catch (err) {
    document.querySelectorAll('#verifyCodeRow .verify-code-input').forEach(i => i.classList.add('is-error'));
    showMsg('registerMessage', err.message, 'error');
  }
});

$('verifyResendButton')?.addEventListener('click', async () => {
  if (!pendingVerifyEmail) return;
  showMsg('registerMessage', 'Отправляем код...', 'info');
  try {
    const d = await api('/resend-verification.php', {
      method: 'POST',
      body: JSON.stringify({ email: pendingVerifyEmail }),
    });
    const code = d.verification_code || d.dev_code;
    if (code) showVerifyCode(code, d.email_sent);
    showMsg('registerMessage', d.message || 'Код отправлен', 'success');
    startVerifyResendTimer(60);
  } catch (err) {
    showMsg('registerMessage', err.message, 'error');
  }
});

// ── Забыли пароль ───────────────────────────────────────────
$('forgotPasswordForm')?.addEventListener('submit', async e => {
  e.preventDefault();
  const email = e.target.querySelector('[name=email]')?.value.trim();
  if (!email) return showMsg('loginMessage', 'Введите email', 'error');
  showMsg('loginMessage', 'Отправляем ссылку...', 'info');
  try {
    const d = await api('/forgot-password.php', { method: 'POST', body: JSON.stringify({ email }) });
    showMsg('loginMessage', d.message || 'Ссылка отправлена', 'success');
  } catch (err) {
    showMsg('loginMessage', err.message, 'error');
  }
});

// ── Сброс пароля по токену ──────────────────────────────────
var resetToken = new URLSearchParams(location.search).get('reset') || '';

$('resetPasswordForm')?.addEventListener('submit', async e => {
  e.preventDefault();
  const pw = e.target.querySelector('[name=password]')?.value;
  const pc = e.target.querySelector('[name=passwordConfirm]')?.value;
  if (!resetToken) return showMsg('loginMessage', 'Ссылка недействительна. Запросите сброс снова.', 'error');
  const pwErr = mfValidatePassword(pw);
  if (pwErr) return showMsg('loginMessage', pwErr, 'error');
  if (pw !== pc) return showMsg('loginMessage', 'Пароли не совпадают', 'error');
  showMsg('loginMessage', 'Сохраняем пароль...', 'info');
  try {
    const d = await api('/reset-password.php', {
      method: 'POST',
      body: JSON.stringify({ token: resetToken, password: pw }),
    });
    showMsg('loginMessage', d.message || 'Пароль обновлён', 'success');
    history.replaceState({}, '', location.pathname);
    resetToken = '';
    setTimeout(() => showAuth('login'), 1200);
  } catch (err) {
    showMsg('loginMessage', err.message, 'error');
  }
});

if (resetToken) {
  showAuth('reset');
}

// ── Вход ─────────────────────────────────────────────────────
$('loginForm')?.addEventListener('submit', async e => {
  e.preventDefault();
  const f  = e.target;
  const em = f.querySelector('[name=identifier]')?.value.trim();
  const pw = f.querySelector('[name=password]')?.value;
  if (!em || !pw) return showMsg('loginMessage', 'Введите email и пароль', 'error');
  showMsg('loginMessage', 'Вход...', 'info');
  try {
    const r = await doLogin(em, pw);
    try {
      const legacy = localStorage.getItem(STORAGE_KEY);
      if (legacy) {
        const lp = JSON.parse(legacy);
        const sameEmail = lp.email && r.user?.email
          && String(lp.email).toLowerCase() === String(r.user.email).toLowerCase();
        const sameId = lp.userId && String(lp.userId) === String(r.user.id);
        if (!sameEmail && !sameId) localStorage.removeItem(STORAGE_KEY);
      }
    } catch (_) {}
    resetLocalProfileMedia(r.user);
    applyCoverToProfile(null);
    syncUserProfile(r.user);
    showMsg('loginMessage', 'Вход выполнен!', 'success');
    purgeStaleProfileAvatar();
    window.mfPerfMark?.('login-showApp');
    showApp();
    if (typeof sendHeartbeat === 'function') sendHeartbeat();
    Promise.all([
      refreshAccountBranding(),
      hydrateCurrentUserProfile(),
    ]).then(() => {
      applyProfileToUI(loadProfile(currentUser?.id));
      updateBadge();
    }).catch(() => {});
    setTimeout(() => mfHandleDeepLinks(), 120);
  } catch(err) {
    const info = err.data;
    if (info && (info.requires_verification || info.email_verified === false)) {
      const code = info.verification_code || info.dev_code;
      openVerifyStep(info.email || em, code, info.message || 'Подтвердите email, чтобы войти', info.email_sent);
      showAuth('register');
      showMsg('loginMessage', info.message || 'Подтвердите email', 'info');
      return;
    }
    showMsg('loginMessage', err.message, 'error');
  }
});
}

