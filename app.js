/* ГЕОС: полевой дневник поездки на 17а. Без сервера и сборки, работает офлайн после первого открытия. */
(function () {
  'use strict';
  var KEY = 'geos.v3.17a';
  var app = document.getElementById('app');
  var R = null, offlineReady = false, wake = null, chosen = null;
  var cv = { seg: -1, qi: 0, badge: false };
  var ck = null;
  var DAY = 864e5;
  var LET = ['А', 'Б', 'В', 'Г'];

  var GOOSE = {
    hello: ['Га. Я гусь ГЕОС. Садись у окна, будем смотреть вместе.', 'Новгород видно из автобуса лучше, чем кажется.', 'Сегодня мы исследователи. Блокнот у меня.'],
    ok: ['Верно. Записываю в дневник.', 'Точное наблюдение.', 'Так и есть. Учёный бы одобрил.', 'Отлично, едем дальше.'],
    bad: ['Не страшно. Прочитай объяснение, оно короткое.', 'Почти. Посмотри, почему так.', 'Запомни это место, оно ещё пригодится.'],
    open: ['Хорошее наблюдение. Его можно обсудить в классе.', 'Тут каждый видит своё. Запиши в дневник.'],
    seg: ['Новый штамп в дневнике.', 'Ещё одна профессия у тебя в дневнике.', 'Штамп поставлен. Смотрим в окно дальше.'],
    fin: ['Весь маршрут пройден. Дневник заполнен.', 'Доехали. Теперь ты знаешь этот путь иначе.']
  };
  var EGG = ['Га?', 'Га-га?', 'Щекотно.', 'Ну хватит.', 'Секрет: гуси жили в Новгороде задолго до автобусов.'];

  function load() { try { var s = JSON.parse(localStorage.getItem(KEY)); if (s && typeof s === 'object') return s; } catch (e) {} return null; }
  var S = load() || { start: null, cur: null, ans: {}, done: [], fin: null, checks: [], egg: 0 };
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function fresh(keepChecks) { return { start: null, cur: null, ans: {}, done: [], fin: null, checks: keepChecks ? S.checks : [], egg: keepChecks ? S.egg : 0 }; }

  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function seg(i) { return R.segments[i]; }
  function k(si, qi) { return si + '-' + qi; }
  function order(n, seed) {
    var a = []; for (var i = 0; i < n; i++) a.push(i);
    var x = seed * 9301 + 49297;
    for (var j = n - 1; j > 0; j--) { x = (x * 9301 + 49297) % 233280; var r = Math.floor(x / 233280 * (j + 1)); var t = a[j]; a[j] = a[r]; a[r] = t; }
    return a;
  }
  function segDone(i) { return S.done.indexOf(i) >= 0; }
  function lastSeg() { return R.segments.length - 1; }
  function closedTotal() { var n = 0; R.segments.forEach(function (s) { s.qs.forEach(function (q) { if (q.c !== null) n++; }); }); return n; }
  function stats() { var ok = 0, closed = 0; Object.keys(S.ans).forEach(function (x) { var a = S.ans[x]; if (a.ok !== null) { closed++; if (a.ok) ok++; } }); return { ok: ok, closed: closed }; }
  function inTrip() { return S.cur !== null && !S.fin; }
  function checkDue() { return S.fin && Date.now() - S.fin >= 7 * DAY && !S.checks.some(function (c) { return c.at > S.fin; }); }
  function segName(s) { return s.to !== s.from ? s.from + ' · ' + s.to : s.from; }
  function go(h) { if (location.hash === h) render(); else location.hash = h; }
  function top() { window.scrollTo(0, 0); }
  function toast(t) { var d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 2400); }
  function goose(text) { return '<div class="goose"><img src="goose.svg" alt="Гусь ГЕОС" data-goose><p class="say">' + esc(text) + '</p></div>'; }
  function btn(label, act, out, dis) { return '<button class="btn' + (out ? ' out' : '') + '" data-act="' + act + '"' + (dis ? ' disabled' : '') + '>' + esc(label) + '</button>'; }
  function header(left, right) { return '<div class="top">' + left + (right || '') + '</div>'; }
  function plate() { return '<span class="plate"><b>' + esc(R.number.toUpperCase()) + '</b><span class="m">ГЕОС</span></span>'; }
  function back(h, t) { return '<button class="link" data-go="' + h + '">' + esc(t || 'Назад') + '</button>'; }
  function prog(cur) {
    var h = '<div class="prog" aria-hidden="true">';
    R.segments.forEach(function (s, i) { h += '<i class="' + (i === cur ? 'now' : segDone(i) ? 'on' : '') + '"></i>'; });
    return h + '</div>';
  }
  function collection() {
    var h = '<div class="coll">';
    R.segments.forEach(function (s, i) {
      var on = segDone(i);
      h += '<div class="ci' + (on ? '' : ' no') + '"><span class="n">' + String(i + 1).padStart(2, '0') + '</span><span class="t">' + (on ? esc(s.job[0]) : 'ещё не открыта') + '</span><span class="s">' + (on ? 'штамп' : '') + '</span></div>';
    });
    return h + '</div>';
  }

  // ---------- экраны ----------
  function home() {
    var h = '<section class="screen">';
    h += header(plate(), '<span class="m mut">Великий Новгород</span>');
    h += '<h1>Наука за окном автобуса</h1>';
    h += '<p class="lead">Полевой дневник для маршрута ' + esc(R.number) + '. На каждом участке пути одно наблюдение, один вопрос и одна профессия учёного.</p>';
    if (checkDue()) h += '<div class="rule2"></div><p class="label">Прошла неделя</p><h2 style="margin-top:4px">Проверь себя: 3 вопроса</h2>' + btn('Начать проверку', 'check', true);
    h += '<div class="rule2"></div>';
    h += '<p class="label">Маршрут · пилот</p><h2 style="margin-top:4px">' + esc(R.title) + '</h2>';
    h += '<p class="mut" style="margin-top:4px">' + R.segments.length + ' участков · ' + closedTotal() + ' вопросов и одно открытое · ' + esc(R.duration) + '</p>';
    h += '<p style="margin-top:12px"><i>Сквозной вопрос:</i> ' + esc(R.theme) + '</p>';
    h += '<div class="line">';
    R.segments.forEach(function (s, i) { h += '<div class="st ' + (segDone(i) ? 'done' : 'todo') + '"><span class="nm">' + esc(s.from) + '</span><span class="m mut">' + (segDone(i) ? 'пройдено' : String(i + 1).padStart(2, '0')) + '</span></div>'; });
    h += '</div>';
    h += '<p class="m mut" style="margin-top:8px">' + (offlineReady ? 'Сохранено на телефоне, работает без сети' : 'Сохраняется для работы без сети…') + '</p>';
    h += btn(inTrip() ? 'Продолжить поездку' : (S.fin ? 'Пройти ещё раз' : 'Начать поездку'), inTrip() ? 'trip' : 'begin');
    if (inTrip()) h += '<p style="text-align:center;margin-top:10px"><button class="link" data-act="reset">Начать заново</button></p>';
    h += '<div class="rule2"></div><p class="label">Дневник · ' + S.done.length + ' из ' + R.segments.length + ' профессий</p>' + collection();
    h += goose(S.done.length ? (S.fin ? 'Маршрут можно пройти ещё раз. Вопросы те же, но смотреть будешь уже иначе.' : 'Продолжим с того места, где остановились?') : pick(GOOSE.hello));
    h += '<div class="rule2"></div>';
    h += '<div class="row"><button class="link" data-go="#/diary">Ответы</button><button class="link" data-go="#/about">О проекте</button><button class="link" data-go="#/data">Данные и условия</button></div>';
    return h + '</section>';
  }

  function start() {
    var h = '<section class="screen">' + header(plate(), back('#/'));
    h += '<h1>Где ты сел?</h1><p class="lead">Выбери остановку посадки. Маршрут начнётся с неё.</p><div style="margin-top:14px">';
    for (var i = 0; i < lastSeg(); i++) {
      var s = seg(i);
      h += '<button class="pick' + (chosen === i ? ' sel' : '') + '" data-stop="' + i + '"><div class="row"><span class="nm">' + esc(s.from) + '</span><span class="m mut">' + (R.segments.length - i) + ' участков</span></div></button>';
    }
    h += '</div><p class="note">Не гаси экран до конца поездки: так удобнее отмечать остановки.</p>';
    h += btn('Поехали', 'go', false, chosen === null);
    return h + '</section>';
  }

  function trip() {
    if (S.cur === null) { go('#/start'); return ''; }
    var c = S.cur, s = seg(c), n = R.segments.length - S.start, kk = c - S.start + 1;
    var h = '<section class="screen">' + header(plate(), '<button class="link" data-act="finish">Закончить</button>');
    h += prog(c);
    h += '<p class="label" style="margin-top:18px">Участок ' + kk + ' из ' + n + ' · ' + esc(segName(s)) + '</p>';
    h += '<h1 style="margin-top:6px">' + esc(s.title) + '</h1>';
    h += '<p class="look"><span class="m">Смотри в окно</span>' + esc(s.look) + '</p>';
    if (segDone(c)) h += '<p style="margin-top:16px"><span class="stamp">' + esc(s.job[0]) + '</span></p>' + btn('Открыть запись ещё раз', 'open', true);
    else h += btn('Открыть запись участка', 'open');
    h += '<div class="rule2"></div><p class="label">Схема поездки</p><div class="line">';
    for (var i = S.start; i < R.segments.length; i++) {
      var x = seg(i), cls = i === c ? 'now' : segDone(i) ? 'done' : 'todo';
      h += '<div class="st ' + cls + '"><span class="nm">' + esc(x.from) + '</span><span class="m mut">' + (i === c ? 'ты здесь' : segDone(i) ? 'пройдено' : '') + '</span></div>';
    }
    h += '</div>';
    h += btn(c === lastSeg() ? 'Завершить маршрут' : 'Следующая остановка', 'next', !segDone(c));
    if (!segDone(c)) h += goose(c === S.start ? 'Открой запись, пока едем до следующей остановки.' : 'Новая остановка, новая запись.');
    return h + '</section>';
  }

  function card(si) {
    var s = seg(si); if (!s) { go('#/trip'); return ''; }
    if (cv.seg !== si) cv = { seg: si, qi: 0, badge: false };
    var h = '<section class="screen">' + header(back('#/trip', 'К поездке'), '<span class="m mut">Запись ' + String(si + 1).padStart(2, '0') + ' из ' + String(R.segments.length).padStart(2, '0') + '</span>');
    if (cv.badge) {
      h += '<p class="label" style="margin-top:22px">Участок пройден</p><h1 style="margin-top:6px">' + esc(s.title) + '</h1>';
      h += '<p style="margin-top:24px;text-align:center"><span class="stamp big">' + esc(s.job[0]) + '</span></p>';
      h += '<p class="story" style="text-align:center">' + esc(s.job[0]) + ' ' + esc(s.job[1]) + '.</p>';
      h += '<div class="rule2"></div><p class="label">Вывод участка</p><p style="margin-top:4px;font-weight:700">' + esc(s.takeaway) + '</p>';
      h += goose(pick(GOOSE.seg));
      h += btn(si === lastSeg() ? 'К итогам маршрута' : 'Вернуться к поездке', si === lastSeg() ? 'final' : 'back');
      return h + '</section>';
    }
    var qi = cv.qi, q = s.qs[qi], a = S.ans[k(si, qi)];
    h += '<p class="label" style="margin-top:20px">' + esc(q.m) + (q.sci ? ' · ' + esc(q.sci) : '') + (s.qs.length > 1 ? ' · вопрос ' + (qi + 1) + ' из ' + s.qs.length : '') + '</p>';
    h += '<h1 style="margin-top:6px">' + esc(s.title) + '</h1>';
    if (qi === 0) h += '<p class="story">' + esc(s.text) + '</p>';
    h += '<p class="look"><span class="m">Смотри в окно</span>' + esc(s.look) + '</p>';
    if (s.draft) h += '<p class="draft">Рабочая версия: этот факт уточняется на контрольном проезде.</p>';
    h += '<p class="q">' + esc(q.q) + '</p><div class="opts">';
    order(q.o.length, si * 10 + qi + 3).forEach(function (oi, pos) {
      var cls = '', r = '';
      if (a) {
        if (q.c === null) { cls = a.c === oi ? 'pick2' : 'dim'; r = a.c === oi ? 'твой выбор' : ''; }
        else if (oi === q.c) { cls = 'ok'; r = 'верно'; }
        else if (oi === a.c) { cls = 'bad'; r = 'неверно'; }
        else cls = 'dim';
      }
      h += '<button class="opt ' + cls + '" data-opt="' + oi + '"' + (a ? ' disabled' : '') + '><span class="k">' + LET[pos] + '</span><span class="v">' + esc(q.o[oi]) + '</span><span class="r">' + r + '</span></button>';
    });
    h += '</div>';
    if (a) {
      var lab = q.c === null ? 'Наблюдение.' : a.ok ? 'Верно.' : 'Объяснение.';
      h += '<p class="expl"><b>' + lab + '</b>' + esc(q.e) + '</p>';
      h += goose(q.c === null ? pick(GOOSE.open) : a.ok ? pick(GOOSE.ok) : pick(GOOSE.bad));
      var more = qi < s.qs.length - 1;
      h += btn(more ? 'Следующий вопрос' : 'Поставить штамп', more ? 'nextq' : 'badge');
    }
    return h + '</section>';
  }

  function finalScr() {
    var st = stats();
    var h = '<section class="screen">' + header(plate(), back('#/', 'На главную'));
    h += '<p class="label" style="margin-top:22px">Итог поездки</p><h1 style="margin-top:6px">' + (S.done.length === R.segments.length - S.start ? 'Маршрут пройден' : 'Поездка окончена') + '</h1>';
    h += goose(pick(GOOSE.fin));
    h += '<div class="rule2"></div><div class="row"><div><p class="big-num">' + st.ok + '<span class="mut" style="font-size:28px"> / ' + st.closed + '</span></p><p class="m mut">верных ответов</p></div><div style="text-align:right"><p class="big-num">' + S.done.length + '</p><p class="m mut">штампов</p></div></div>';
    h += '<div class="rule2"></div><p class="label">Ответ на сквозной вопрос</p><h2 style="margin-top:4px">' + esc(R.theme) + '</h2><ol style="margin:10px 0 0 22px">';
    var any = false;
    R.segments.forEach(function (s, i) { if (segDone(i)) { any = true; h += '<li style="margin-top:6px">' + esc(s.takeaway) + '</li>'; } });
    h += '</ol>';
    if (!any) h += '<p class="mut">Пройди хотя бы один участок, и здесь появится ответ.</p>';
    h += '<div class="rule2"></div><p class="label">Дневник профессий</p>' + collection();
    h += '<div class="rule2"></div><p><b>Через 7 дней</b> на главной появится проверка из трёх вопросов этой поездки. <button class="link" data-act="check">Попробовать сейчас</button></p>';
    h += '<p class="note">В пилоте с классом за пройденный маршрут будет мерч ГЕОС. Сохрани этот экран.</p>';
    h += btn('Мои ответы', 'diary', true);
    return h + '</section>';
  }

  function diary() {
    var h = '<section class="screen">' + header(plate(), back(inTrip() ? '#/trip' : '#/'));
    h += '<h1>Мои ответы</h1>';
    if (!Object.keys(S.ans).length) h += goose('Пока пусто. Ответь на первый вопрос, и я всё запишу.');
    R.segments.forEach(function (s, si) {
      var rows = '';
      s.qs.forEach(function (q, qi) {
        var a = S.ans[k(si, qi)]; if (!a) return;
        var mark = a.ok === null ? 'наблюдение' : a.ok ? 'верно' : 'неверно';
        rows += '<div style="padding:10px 0;border-bottom:1px solid var(--rule)"><p class="m mut">' + esc(q.m) + (q.sci ? ' · ' + esc(q.sci) : '') + ' · ' + mark + '</p><p style="font-weight:700;margin-top:2px">' + esc(q.q) + '</p><p style="margin-top:2px">' + esc(q.o[a.c]) + '</p></div>';
      });
      if (rows) h += '<p class="label" style="margin-top:22px">' + String(si + 1).padStart(2, '0') + ' · ' + esc(s.title) + '</p>' + rows;
    });
    if (S.checks.length) {
      h += '<div class="rule2"></div><p class="label">Проверки</p>';
      S.checks.forEach(function (c) { h += '<p style="margin-top:6px">' + new Date(c.at).toLocaleDateString('ru-RU') + ': ' + c.ok + ' из ' + c.n + (c.demo ? ' (пробная)' : '') + '</p>'; });
    }
    return h + '</section>';
  }

  function about() {
    var h = '<section class="screen doc">' + header(plate(), back('#/'));
    h += '<h1>О проекте</h1>';
    h += '<p class="lead">ГЕОС связывает факты о Великом Новгороде с местами, которые видно из окна автобуса, и с науками, которые эти места изучают.</p>';
    h += '<h2>Как устроено</h2><p>Маршрут разбит на участки между остановками. На каждом участке: что искать за окном, короткая история, вопрос и профессия учёного. Ответы попадают в дневник, через неделю можно проверить, что запомнилось.</p>';
    h += '<h2>Три вида вопросов</h2><p><b>Найди:</b> увидеть объект за окном. <b>Заметь:</b> сравнить, как меняется город. <b>Подумай:</b> объяснить, почему он такой.</p>';
    h += '<h2>Для кого</h2><p>Школьники 8–11 классов, которым интересны история, природа или устройство города.</p>';
    h += '<h2>Статус</h2><p>Маршрут 17а: пилот, позже появятся другие маршруты. ' + esc(R.status) + '.</p>';
    h += '<h2>Без интернета</h2><p>Открой сайт один раз по Wi-Fi, дальше он работает и в режиме полёта. На iPhone: «Поделиться», затем «На экран Домой».</p>';
    h += '<p class="note">ГЕОС · трек «Наука в движении» · НовГУ · прототип</p>';
    return h + '</section>';
  }

  function data() {
    var h = '<section class="screen doc">' + header(plate(), back('#/'));
    h += '<h1>Данные и условия</h1>';
    h += '<h2>Какие данные мы храним</h2><p>Никаких на сервере. Сайт не просит имя, телефон или почту и не использует аналитику. Твои ответы, пройденные участки и дата поездки хранятся только в памяти браузера на этом телефоне.</p>';
    h += '<p>Они нужны, чтобы продолжить поездку с того же места и показать проверку через 7 дней. Никто, включая авторов проекта, их не видит.</p>';
    h += '<h2>Как удалить</h2><p>Нажми кнопку ниже или очисти данные сайта в настройках браузера.</p>';
    h += btn('Стереть мои ответы', 'wipe', true);
    h += '<h2>Условия использования</h2><p>ГЕОС бесплатный некоммерческий учебный проект студентки НовГУ. Платежей и подписок нет. Факты с пометкой «рабочая версия» ещё проверяются; если нашёл ошибку, сообщи учителю или авторам проекта.</p>';
    h += '<p>Пользуйся сайтом, только когда это безопасно: в салоне держись за поручень, на выходе убери телефон.</p>';
    return h + '</section>';
  }

  function check() {
    if (!ck) {
      var pool = [];
      R.segments.forEach(function (s, si) { s.qs.forEach(function (q, qi) { if (q.c !== null && S.ans[k(si, qi)]) pool.push([si, qi]); }); });
      if (pool.length < 3) R.segments.forEach(function (s, si) { s.qs.forEach(function (q, qi) { if (q.c !== null && pool.length < 6) pool.push([si, qi]); }); });
      pool.sort(function () { return Math.random() - 0.5; });
      ck = { items: pool.slice(0, 3), i: 0, res: [], demo: !checkDue(), cur: null };
    }
    var h = '<section class="screen">' + header(plate(), '<button class="link" data-act="ckexit">Выйти</button>');
    if (ck.i >= ck.items.length) {
      var ok = ck.res.filter(Boolean).length;
      h += '<p class="label" style="margin-top:22px">Проверка</p><p class="big-num" style="margin-top:8px">' + ok + ' из ' + ck.items.length + '</p>';
      h += '<p class="lead">' + (ok === ck.items.length ? 'Всё запомнилось.' : 'Часть забылась. Перечитай свои ответы, это займёт минуту.') + '</p>';
      h += goose(ok >= 2 ? pick(GOOSE.ok) : pick(GOOSE.bad));
      h += btn('Готово', 'ckdone');
      return h + '</section>';
    }
    var it = ck.items[ck.i], s = seg(it[0]), q = s.qs[it[1]], ans = ck.res.length > ck.i ? ck.cur : null;
    h += '<p class="label" style="margin-top:22px">Проверка · ' + (ck.i + 1) + ' из ' + ck.items.length + ' · ' + esc(s.title) + '</p><p class="q" style="margin-top:8px">' + esc(q.q) + '</p><div class="opts">';
    order(q.o.length, it[0] * 10 + it[1] + 3).forEach(function (oi, pos) {
      var cls = '', r = '';
      if (ans !== null) { if (oi === q.c) { cls = 'ok'; r = 'верно'; } else if (oi === ans) { cls = 'bad'; r = 'неверно'; } else cls = 'dim'; }
      h += '<button class="opt ' + cls + '" data-ck="' + oi + '"' + (ans !== null ? ' disabled' : '') + '><span class="k">' + LET[pos] + '</span><span class="v">' + esc(q.o[oi]) + '</span><span class="r">' + r + '</span></button>';
    });
    h += '</div>';
    if (ans !== null) h += '<p class="expl"><b>' + (ans === q.c ? 'Верно.' : 'Объяснение.') + '</b>' + esc(q.e) + '</p>' + btn(ck.i < ck.items.length - 1 ? 'Дальше' : 'Результат', 'cknext');
    return h + '</section>';
  }

  // ---------- роутер ----------
  function render() {
    if (!R) return;
    var p = location.hash.replace(/^#\/?/, '').split('/'), out;
    if (p[0] !== 'card') cv.seg = -1;
    if (p[0] !== 'check') ck = null;
    switch (p[0]) {
      case 'start': out = start(); break;
      case 'trip': out = trip(); break;
      case 'card': out = card(parseInt(p[1], 10)); break;
      case 'final': out = finalScr(); break;
      case 'diary': out = diary(); break;
      case 'about': out = about(); break;
      case 'data': out = data(); break;
      case 'check': out = check(); break;
      default: out = home();
    }
    if (out) app.innerHTML = out;
    if (p[0] === 'trip') lockScreen(); else unlockScreen();
  }
  function rerender(toExpl) { render(); if (toExpl) { var b = app.querySelector('.expl'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }
  function lockScreen() { if (wake || !('wakeLock' in navigator)) return; navigator.wakeLock.request('screen').then(function (w) { wake = w; w.addEventListener('release', function () { wake = null; }); }).catch(function () {}); }
  function unlockScreen() { if (wake) { try { wake.release(); } catch (e) {} wake = null; } }
  function confirmSoft(el, msg) {
    if (el.dataset.armed) return true;
    el.dataset.armed = '1'; var old = el.textContent; el.textContent = msg;
    setTimeout(function () { if (el.isConnected) { delete el.dataset.armed; el.textContent = old; } }, 3000);
    return false;
  }

  app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-goose],[data-go],[data-act],[data-stop],[data-opt],[data-ck]');
    if (!t) return;
    if (t.hasAttribute('data-goose')) {
      S.egg = (S.egg || 0) + 1; save();
      t.classList.remove('hop'); void t.offsetWidth; t.classList.add('hop');
      if (S.egg % 3 === 0) toast(EGG[Math.min(Math.floor(S.egg / 3) - 1, EGG.length - 1)]);
      return;
    }
    if (t.dataset.go) { go(t.dataset.go); top(); return; }
    if (t.dataset.stop) { chosen = +t.dataset.stop; render(); return; }
    if (t.dataset.opt !== undefined && cv.seg >= 0) {
      var s = seg(cv.seg), q = s.qs[cv.qi], c = +t.dataset.opt;
      S.ans[k(cv.seg, cv.qi)] = { c: c, ok: q.c === null ? null : c === q.c, t: Date.now() };
      if (navigator.vibrate) { try { navigator.vibrate(q.c === null || c === q.c ? 25 : [40, 60, 40]); } catch (er) {} }
      save(); rerender(true); return;
    }
    if (t.dataset.ck !== undefined && ck) { var it = ck.items[ck.i], qq = seg(it[0]).qs[it[1]]; ck.cur = +t.dataset.ck; ck.res.push(ck.cur === qq.c); rerender(true); return; }
    switch (t.dataset.act) {
      case 'begin': if (S.fin) { S = fresh(true); save(); } chosen = 0; go('#/start'); top(); break;
      case 'go': if (chosen === null) return; S.start = chosen; S.cur = chosen; save(); go('#/trip'); top(); break;
      case 'trip': go('#/trip'); top(); break;
      case 'diary': go('#/diary'); top(); break;
      case 'open':
        cv = { seg: S.cur, qi: 0, badge: false };
        var s0 = seg(S.cur); for (var j = 0; j < s0.qs.length; j++) { cv.qi = j; if (!S.ans[k(S.cur, j)]) break; }
        go('#/card/' + S.cur); top(); break;
      case 'nextq': cv.qi++; render(); top(); break;
      case 'badge': if (!segDone(cv.seg)) { S.done.push(cv.seg); save(); } cv.badge = true; render(); top(); break;
      case 'back': if (S.cur === cv.seg && S.cur < lastSeg()) toast('Нажми «Следующая остановка», когда автобус её проедет.'); go('#/trip'); top(); break;
      case 'next': if (S.cur >= lastSeg()) { S.fin = Date.now(); save(); go('#/final'); } else { S.cur++; save(); render(); } top(); break;
      case 'final': S.fin = Date.now(); save(); go('#/final'); top(); break;
      case 'finish': if (S.done.length) { S.fin = Date.now(); save(); go('#/final'); } else { S.cur = null; save(); go('#/'); } top(); break;
      case 'reset': if (confirmSoft(t, 'Точно? Нажми ещё раз')) { S = fresh(true); save(); render(); } break;
      case 'wipe': if (confirmSoft(t, 'Нажми ещё раз, чтобы стереть')) { S = fresh(false); save(); toast('Ответы стёрты.'); go('#/'); } break;
      case 'check': ck = null; go('#/check'); top(); break;
      case 'cknext': ck.i++; render(); top(); break;
      case 'ckdone': S.checks.push({ at: Date.now(), ok: ck.res.filter(Boolean).length, n: ck.items.length, demo: ck.demo }); save(); ck = null; go('#/diary'); top(); break;
      case 'ckexit': ck = null; go('#/'); top(); break;
    }
  });
  window.addEventListener('hashchange', function () { render(); top(); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && /trip/.test(location.hash)) lockScreen(); });

  fetch('route/route-17a.json').then(function (r) { return r.json(); }).then(function (d) {
    R = d; if (S.cur !== null && S.cur > lastSeg()) S.cur = lastSeg(); render();
  }).catch(function () {
    app.innerHTML = '<section class="screen">' + goose('Не получилось загрузить маршрут. Открой сайт один раз с интернетом, потом он будет работать и без сети.') + '</section>';
  });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; }).then(function () { offlineReady = true; if (!location.hash || location.hash === '#/') render(); }).catch(function () {});
  }
})();
