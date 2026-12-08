/* ГЕОС · офлайн-маршруты по профессиям. */
(function () {
  'use strict';
  var KEY = 'geos.v3.17a';
  var ACTIVE = 'geos.activeRoute';
  var catalog = [];
  var pendingRoute = false;
  var app = document.getElementById('app');
  var R = null;               // маршрут
  var offlineReady = false;
  var wake = null;
  var cv = { seg: -1, qi: 0 };   // что открыто в карточке
  var ck = null;              // проверка через 7 дней
  var DAY = 864e5;

  var GOOSE = {
    hello: ['Га! Я гусь ГЕОСа. Готов разгадать первую городскую загадку?', 'Га! Я гусь ГЕОСа. Давай выясним, какие тайны хранит этот маршрут.', 'Га! Я гусь ГЕОСа. Начнём с загадки, которую загадал сам Новгород?'],
    ok: ['Га-га! Точно в цель.', 'Вот это наблюдательность!', 'Верно! Ты читаешь город как учёный.', 'Именно так. Записываю в дневник.', 'Отлично! Ещё немного — и в экспедицию.'],
    bad: ['Не страшно, учёные тоже ошибаются. Прочитай объяснение.', 'Почти! Посмотри, почему так.', 'Га… Запомни это — пригодится в финале.'],
    open: ['Интересная мысль. Тут нет одного верного ответа.', 'Хорошее наблюдение! Его можно обсудить в классе.'],
    seg: ['Профессия в коллекции! Смотри в окно дальше.', 'Ещё одна профессия твоя.', 'Новый значок! Едем к следующей остановке.'],
    fin: ['Ты прошёл маршрут целиком. Горжусь, га!', 'Весь маршрут! Город теперь знает тебя тоже.']
  };
  var EGG = ['Га?', 'Га-га, я слушаю!', 'Щекотно!', 'Заметил что-нибудь за окном?', 'Готов к следующей остановке, га!'];

  // ---------- хранилище ----------
  function read(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }
  function routeKey(id) { return id === 'route-17a' ? KEY : 'geos.progress.' + id; }
  function progress(id) {
    return read(routeKey(id)) || { start: null, cur: null, ans: {}, done: [], fin: null, checks: [], egg: 0 };
  }
  var S;
  function save() {
    write(routeKey(R.id), S);
    rememberHat();
  }
  async function getJSON(path) {
    var response = await fetch(path);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.json();
  }
  async function selectRoute(id, navigate) {
    if (pendingRoute || !catalog.some(function (item) { return item.id === id; })) return;
    pendingRoute = true;
    try {
      R = await getJSON('route/' + id + '.json');
      S = progress(id);
      // Старые версии могли оставить cur без фактического начала поездки.
      if (S.cur !== null && !S.fin && !S.startedAt) {
        if (Object.keys(S.ans || {}).length || (S.done || []).length) S.startedAt = Date.now();
        else { S.start = null; S.cur = null; }
      }
      if (S.professionRules !== 2) {
        S.careers = [];
        S.professionRules = 2;
      }
      rememberHat();
      if (S.cur !== null && S.cur > lastSeg()) S.cur = lastSeg();
      rememberCareers();
      chosen = null;
      cv.seg = -1;
      ck = null;
      write(ACTIVE, id);
      if (navigate) { go('#/route'); top(); } else render();
    } catch (error) {
      if (R) toast('Маршрут не загрузился. Попробуй ещё раз.');
      else app.innerHTML = '<section class="screen"><p role="alert">Маршрут не загрузился.</p><button class="link" data-act="retry">Повторить</button></section>';
    } finally { pendingRoute = false; }
  }

  // ---------- утилиты ----------
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function seg(i) { return R.segments[i]; }
  function k(si, qi) { return si + '-' + qi; }
  function order(n, seed) {      // стабильное перемешивание вариантов
    var a = []; for (var i = 0; i < n; i++) a.push(i);
    var x = seed * 9301 + 49297;
    for (var j = n - 1; j > 0; j--) { x = (x * 9301 + 49297) % 233280; var r = Math.floor(x / 233280 * (j + 1)); var t = a[j]; a[j] = a[r]; a[r] = t; }
    return a;
  }
  function segDone(i) { return S.done.indexOf(i) >= 0; }
  function rideSteps(direction) {
    return direction === 'return' && R.returnSteps ? R.returnSteps : R.segments.map(function (segment, index) {
      return { index: index, from: segment.from, to: segment.to };
    });
  }
  function activeSteps() { return rideSteps(S.direction); }
  function followingStep(index) {
    var steps = activeSteps();
    var position = steps.findIndex(function (step) { return step.index === index; });
    return position < 0 ? undefined : steps[position + 1];
  }
  function professionGroups(indices) {
    var groups = [], start = 0;
    while (start < indices.length) {
      var end = start + (indices.length - start === 3 ? 3 : 2);
      groups.push(indices.slice(start, end));
      start = end;
    }
    return groups;
  }
  function activeGroups() { return professionGroups(activeSteps().map(function (step) { return step.index; })); }
  function groupReward(group) { return seg(group[group.length - 1]); }
  function groupComplete(group) {
    return group.every(function (index) {
      return segDone(index) && seg(index).qs.every(function (_, qi) {
        var answer = S.ans[k(index, qi)];
        return answer && answer.ok !== false;
      });
    });
  }
  function unlockedGroups() { return activeGroups().filter(groupComplete); }
  function rememberCareers() {
    var direction = S.direction || 'outbound';
    var groups = activeGroups();
    var earned = groups.filter(groupComplete);
    S.careers = S.careers || [];
    earned.forEach(function (group) {
      var job = groupReward(group).job;
      if (!S.careers.some(function (entry) { return entry[0] === job[0]; })) S.careers.push(job);
    });
    S.ratings = S.ratings || {};
    var previous = S.ratings[direction] || { filled: 0 };
    var opened = new Set(previous.opened || []);
    earned.forEach(function (group) { opened.add(group.join('-')); });
    S.ratings[direction] = {
      filled: Math.min(groups.length, Math.max(previous.filled, opened.size)),
      total: groups.length,
      opened: Array.from(opened)
    };
    save();
  }
  function stats() {
    var ok = 0, closed = 0;
    Object.keys(S.ans).forEach(function (key) { var a = S.ans[key]; if (a.ok !== null) { closed++; if (a.ok) ok++; } });
    return { ok: ok, closed: closed, jobs: unlockedGroups().length };
  }
  function lastSeg() { return R.segments.length - 1; }
  function go(h) { if (location.hash === h) render(); else location.hash = h; }
  function top() { window.scrollTo(0, 0); }
  function toast(t) {
    var d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d);
    setTimeout(function () { d.remove(); }, 2200);
  }
  function speech(line) {
    return '<strong>Гоша</strong><p class="speech-line">' + esc(line) + '</p>';
  }
  var hats = [
    { id: 'travel', name: 'Шляпа путешественника', image: 'goose.svg' },
    { id: 'graduate', name: 'Шапочка выпускника', image: 'goose-graduate.svg', route: 'route-27', total: 5, goal: 'Пройди все 5 участков маршрута НовГУ и заверши поездку.' },
    { id: 'helmet', name: 'Защитная каска', image: 'goose-helmet.svg', route: 'route-3', total: 5, goal: 'Пройди все 5 участков маршрута «Акрон» и заверши поездку.' }
  ];
  function finishedRoute(id, total) {
    var state = progress(id);
    return Boolean(total && state.fin && state.done.length === total);
  }
  function canWear(hat) {
    return !hat.route || (read('geos.unlockedHats') || []).includes(hat.id) || finishedRoute(hat.route, hat.total);
  }
  function unlockHat(id) {
    var unlocked = read('geos.unlockedHats') || [];
    if (!unlocked.includes(id)) write('geos.unlockedHats', unlocked.concat(id));
  }
  function rememberHat() {
    var reward = hats.find(function (hat) { return hat.route === R.id; });
    if (reward && S.fin && S.done.length === R.segments.length) unlockHat(reward.id);
  }
  function selectedHat() {
    var selected = read('geos.selectedHat');
    return hats.find(function (hat) { return hat.id === selected && canWear(hat); }) || hats[0];
  }
  function goose(text, cls, audio) {
    var hat = hats.find(function (item) { return item.id === R.mascot; }) || selectedHat();
    var narration = audio ? '<audio controls preload="none" src="' + esc(audio) + '" aria-label="Рассказ Гоши"></audio>' : '';
    return '<div class="goose ' + (cls || '') + '"><button class="mascot-tap" data-goose aria-label="' + (audio ? 'Включить или остановить рассказ Гоши' : 'Поговорить с Гошей') + '"><img src="' + hat.image + '#talk" alt="' + esc(hat.name) + '"></button><div class="say">' + speech(text) + narration + '</div></div>';
  }
  var professionArt = {
    'Градостроитель': '581 39 105 93',
    'Гидролог': '334 194 105 40',
    'Ландшафтный архитектор': '332 38 107 97',
    'Топонимист': '804 150 102 89',
    'Историк города': '512 470 89 76',
    'Археолог': '23 359 91 89',
    'Историк архитектуры': '462 27 101 107',
    'Урбанист': '608 263 92 77',
    'Транспортный планировщик': '426 262 170 77',
    'Инженер водоотведения': '513 360 89 83',
    'Инженер-мостовик': '431 261 262 82',
    'Городской проектировщик': '581 39 105 93',
    'Химик-технолог': '34 666 67 86',
    'Лаборант химического анализа': '806 356 88 94',
    'Логист': '807 764 88 87',
    'Инженер-разработчик': '24 564 88 89',
    'Инженер-мостостроитель': '431 261 262 82'
  };
  function professionIcon(segment) {
    var job = segment.job[0];
    var illustration = segment.illustration || (job === 'Реставратор' ? 'fresco' : '');
    if (illustration) return '<img class="route-art route-art-' + esc(illustration) + '" src="assets/route-27-icons.png" alt="">';
    var crop = professionArt[job];
    if (!crop) return '';
    var bridge = job === 'Инженер-мостовик' || job === 'Инженер-мостостроитель';
    var asset = bridge ? 'geos-professions.png' : 'geos-professions-v2.png';
    var width = bridge ? 1008 : 1024;
    var height = bridge ? 1050 : 1024;
    var bounds = crop.split(' ').map(Number);
    var inset = [bounds[1], width - bounds[0] - bounds[2], height - bounds[1] - bounds[3], bounds[0]].map(function (value) { return value + 'px'; }).join(' ');
    return '<svg class="route-art" viewBox="' + crop + '" aria-hidden="true"><image href="assets/' + asset + '" width="' + width + '" height="' + height + '" filter="url(#profession-transparency)" style="clip-path:inset(' + inset + ')"/></svg>';
  }
  function setSeg(c) { document.documentElement.style.setProperty('--seg', c); }
  function btn(label, act, cls, dis) {
    return '<div class="screen-actions"><button class="btn ' + (cls || '') + '" data-act="' + act + '"' + (dis ? ' disabled' : '') + '>' + label + '</button></div>';
  }
  function line(upto) {
    var h = '<div class="line" aria-hidden="true">';
    R.segments.forEach(function (s, i) {
      h += '<b class="' + (segDone(i) ? 'on' : '') + '"></b><i class="' + (segDone(i) ? 'on' : '') + '" style="background:' + s.color + '"></i>';
    });
    return h + '<b></b></div>';
  }
  function collection() {
    var h = '<div class="grid">';
    activeGroups().forEach(function (group) {
      var on = groupComplete(group);
      var count = group.filter(segDone).length;
      var reward = groupReward(group);
      h += '<div class="gc' + (on ? '' : ' lock') + '">' + (on ? '<div class="bi profession-art">' + professionIcon(reward) + '</div>' + esc(reward.job[0]) : count === group.length ? 'Профессия не открыта' : count + ' из ' + group.length + ' участков') + '</div>';
    });
    return h + '</div>';
  }
  function checkDue() { return S.fin && Date.now() - S.fin >= 7 * DAY && !S.checks.some(function (c) { return c.at > S.fin; }); }
  function inTrip() { return Boolean(S.startedAt) && S.cur !== null && !S.fin; }

  // ---------- экраны ----------
  function home() {
    setSeg('var(--te)');
    var h = '<section class="screen catalog"><header class="masthead"><strong class="wordmark">геос<span>.</span></strong><button class="link" data-go="#/about">О проекте</button></header>';
    h += '<div class="intro"><div class="intro-copy"><p class="eyebrow">Великий Новгород</p><h1>Профессии<br>за окном</h1><p class="lead">Смотри в окно, решай задачи и открывай профессии по дороге.</p></div><button class="guide-portrait" data-go="#/guide" aria-label="Открыть шкаф Гоши"><img src="' + selectedHat().image + '" alt=""><span>Шкаф Гоши</span></button></div>';
    h += '<div class="catalog-heading"><h2>Маршруты</h2><span>' + (offlineReady ? 'Доступны офлайн' : 'Можно открыть заранее') + '</span></div>';
    catalog.forEach(function (item) {
      var state = progress(item.id);
      var ratings = state.ratings || {};
      var rating = ratings[state.direction || 'outbound'] || ratings.outbound || ratings.return;
      h += '<button class="route-row" data-route="' + esc(item.id) + '"><span class="route-number">' + esc(item.number) + '</span><span class="route-info"><small>' + esc(item.label) + '</small><strong>' + esc(item.title) + '</strong>' + pawRating(rating || { filled: 0, total: item.professionCount }) + '</span><span class="route-arrow" aria-hidden="true">↗</span></button>';
    });
    h += '<footer class="atlas-footer"><button class="atlas-button" data-go="#/careers"><span><strong>Атлас профессий</strong><small>Профессии, которые ты уже открыл</small></span><span aria-hidden="true">→</span></button></footer></section>';
    return h;
  }
  function pawRating(rating) {
    var outline = 'M363 419C372 375 392 331 409 335C431 339 425 400 449 416C480 436 525 350 562 348C603 346 546 441 558 474C569 505 617 462 650 480C712 515 586 619 526 650C448 693 397 696 371 665C328 616 343 493 363 419Z';
    var h = '<span class="paw-rating" role="img" aria-label="Открыто профессий: ' + rating.filled + ' из ' + rating.total + '">';
    for (var i = 0; i < rating.total; i++) {
      h += '<svg viewBox="330 320 365 390" aria-hidden="true">' +
        (i < rating.filled ? '<path class="paw-fill" d="' + outline + '" transform="translate(12 9)"/>' : '') +
        '<path class="paw-outline" d="' + outline + '"/></svg>';
    }
    return h + '</span>';
  }

  function guide() {
    var active = selectedHat();
    var cards = hats.map(function (hat) {
      var available = canWear(hat);
      var selected = active.id === hat.id;
      var pending = hat.route && !catalog.some(function (item) { return item.id === hat.route; });
      return '<article class="hat-card' + (selected ? ' hat-selected' : '') + '"><img src="' + hat.image + '" alt=""><div><h2>' + hat.name + '</h2>' +
        (available ? '<button class="link" data-hat="' + hat.id + '"' + (selected ? ' disabled' : '') + '>' + (selected ? 'На Гоше' : 'Надеть') + '</button>' :
          '<p>' + hat.goal + '</p>' + (pending ? '<small>Маршрут готовится</small>' : '<button class="link" data-route="' + hat.route + '">К маршруту</button>')) +
        '</div></article>';
    }).join('');
    return '<section class="screen wardrobe"><div class="top"><button class="link" data-go="#/">← Маршруты</button></div><h1 class="u h1">Шкаф Гоши</h1><p class="lead">Выбери шляпу для Гоши. Новые открываются за поездки.</p><div class="hat-list">' + cards + '</div></section>';
  }

  function routeOverview() {
    setSeg('var(--te)');
    var h = '<section class="screen">';
    h += '<div class="top"><button class="link" data-go="#/">← Маршруты</button><button class="link" data-go="#/diary">Дневник</button></div>';
    h += '<h1 class="u h1">' + esc(R.number) + ' · ' + esc(R.title) + '</h1>';
    if (R.intro) h += goose(R.intro.text, '', R.intro.audio);
    if (checkDue()) h += '<button class="plaque" data-act="check"><p class="u" style="font-size:15px;font-weight:700">Проверь себя · 3 вопроса</p><p style="font-size:13px;font-weight:700">Прошла неделя. Что ты запомнил?</p></button>';
    var questions = R.segments.reduce(function (count, segment) { return count + segment.qs.length; }, 0);
    h += '<div class="card"><p class="eyebrow">' + esc(catalog.find(function (item) { return item.id === R.id; }).label) + '</p><p>' + R.segments.length + ' участков · заданий: ' + questions + '</p>';
    h += '<p class="eyebrow" style="margin-top:14px">Сквозной вопрос</p><p style="font-size:16px;font-weight:700;margin-top:4px;line-height:1.35">' + esc(R.theme) + '</p>';
    h += line();
    h += '<div style="display:flex;justify-content:space-between;margin-top:12px"><p style="font-size:12px;font-weight:800;color:' + (offlineReady ? 'var(--te)' : 'var(--mu)') + '">' + (offlineReady ? '✓ Сохранён · работает без интернета' : '⟳ Сохраняется для офлайна…') + '</p><p style="font-size:12px;color:var(--mu)">' + S.done.length + ' / ' + R.segments.length + '</p></div></div>';
    h += '<details class="card"><summary>Участки и профессии</summary><ol class="route-stops">';
    R.segments.forEach(function (s) { h += '<li><strong>' + esc(s.job[0]) + '</strong><br>' + esc(s.from) + ' → ' + esc(s.to) + '</li>'; });
    h += '</ol></details><p class="route-notice">' + esc(R.status) + '</p>';
    h += '<p class="eyebrow" style="margin-top:20px">Коллекция профессий · ' + unlockedGroups().length + ' из ' + activeGroups().length + '</p><p class="route-notice">Ответь верно на все вопросы блока, чтобы открыть профессию.</p>' + collection();
    h += '<button class="bar dash" data-go="#/diary"><span style="font-size:13px;color:var(--mu)">Дневник · ' + Object.keys(S.ans).length + ' записей</span><span style="font-size:13px;font-weight:700">Открыть →</span></button>';
    if (S.fin) h += '<button class="catalog-link" data-go="#/final">Итоги поездки →</button>';
    if (!R.intro) h += goose(S.done.length ? 'С возвращением! ' + (S.fin ? 'Можно пройти маршрут ещё раз.' : 'Продолжим с того места, где остановились?') : pick(GOOSE.hello));
    if (inTrip()) h += '<p style="text-align:center;margin-top:14px"><button class="link" data-act="reset">Начать маршрут заново</button></p>';
    h += btn(inTrip() ? 'Продолжить поездку' : (S.fin ? 'Пройти ещё раз' : 'Поехали'), inTrip() ? 'trip' : 'begin');
    return h + '</section>';
  }

  function careers() {
    var h = '<section class="screen"><div class="top"><button class="link" data-go="#/">← Маршруты</button></div><h1 class="u h1">Атлас профессий</h1>';
    catalog.forEach(function (item) {
      var state = progress(item.id), jobs = state.professionRules === 2 ? state.careers || [] : [];
      h += '<div class="card atlas-route"><h2 class="u">Маршрут ' + esc(item.number) + '</h2>';
      if (!jobs.length) h += '<p class="atlas-empty">Профессии появятся здесь после заданий.</p>';
      jobs.forEach(function (job) {
        h += '<div class="career-entry"><strong>' + esc(job[0]) + '</strong><p>' + esc(job[1]) + '</p></div>';
      });
      h += '<button class="link atlas-route-link" data-route="' + esc(item.id) + '">Открыть маршрут →</button></div>';
    });
    return h + '</section>';
  }

  var chosen = null;
  var chosenDirection = 'outbound';
  function start() {
    setSeg('#FF6A3D');
    var steps = rideSteps(chosenDirection);
    var h = '<section class="screen"><div class="top"><button class="link" data-go="#/route">← Назад</button><p class="eyebrow">Маршрут ' + esc(R.number) + '</p></div>';
    h += '<h1 class="u h1" style="font-size:24px">Где ты сел?</h1><div class="card"><p class="eyebrow">' + (R.loop ? 'Круговой маршрут' : 'Направление') + '</p><p><strong>' + esc(steps[0].from) + ' → ' + esc(steps[steps.length - 1].to) + '</strong></p>';
    if (R.loop) h += '<p class="route-notice">Выбери остановку посадки. Карточки пойдут по ходу движения автобуса.</p>';
    else if (R.returnSteps) h += '<button class="link" data-act="direction" style="margin-top:10px">Сменить направление</button>';
    else h += '<p class="route-notice">Для обратного направления пока нет проверенных карточек.</p>';
    if (R.returnNote && chosenDirection === 'return') h += '<p class="route-notice">' + esc(R.returnNote) + '</p>';
    h += '</div><div style="margin-top:12px">';
    steps.forEach(function (step, position) {
      var s = seg(step.index);
      h += '<button class="stop' + (chosen === step.index ? ' sel' : '') + '" data-stop="' + step.index + '"><span class="dot" style="background:' + s.color + '"></span><span style="flex:1"><span style="display:block;font-weight:800;font-size:15px">' + esc(step.from) + '</span><span style="font-size:12px;color:var(--mu)">' + esc(s.title) + '</span></span>' + (position === 0 ? '<span class="pill" style="color:var(--te);border-color:var(--te)">НАЧАЛО</span>' : '') + '</button>';
    });
    h += '</div><p style="font-size:13px;color:var(--mu);margin-top:14px;text-align:center">Не гаси экран до конца поездки 🔆</p>';
    h += btn('Поехали', 'go', '', chosen === null);
    return h + '</section>';
  }

  function trip() {
    if (S.cur === null) { go('#/start'); return ''; }
    var c = S.cur, s = seg(c);
    var steps = activeSteps();
    var startAt = Math.max(0, steps.findIndex(function (step) { return step.index === S.start; }));
    var currentAt = steps.findIndex(function (step) { return step.index === c; });
    var currentStep = steps[currentAt] || steps[0];
    setSeg(s.color);
    var n = steps.length - startAt, kk = Math.max(1, currentAt - startAt + 1);
    var h = '<section class="screen"><div class="top"><button class="link" data-go="#/route">← Маршрут ' + esc(R.number) + '</button><button class="link" data-act="finish">Закончить</button></div><p class="eyebrow">Участок ' + kk + ' из ' + n + '</p>';
    h += '<div class="prog"><i style="width:' + Math.round((kk - (segDone(c) ? 0 : 1)) / n * 100) + '%"></i></div>';
    h += '<div class="hero"><span class="ic">' + professionIcon(s) + '</span><p class="eyebrow" style="color:rgba(14,22,38,.7)">' + esc(currentStep.from) + (currentStep.to !== currentStep.from ? ' → ' + esc(currentStep.to) : '') + '</p>';
    h += '<p class="u t">' + esc(s.title) + '</p><p class="look">👁 ' + esc(s.look) + '</p>';
    if (segDone(c)) h += '<div class="done">Участок пройден</div>';
    h += '<button class="open" data-card="' + c + '">К заданию</button>';
    h += '</div><div class="tl">';
    steps.slice(startAt).forEach(function (step, position) {
      var x = seg(step.index), d = segDone(step.index), cur = step.index === c, last = position === n - 1;
      var nd = cur ? 'background:var(--pr)' : d ? 'background:' + x.color : 'background:var(--bg);border-color:var(--s2)';
      h += '<div class="tli">' + (last ? '' : '<div class="ln" style="background:' + (d ? x.color : 'var(--s2)') + '"></div>') + '<div class="nd ' + (cur ? 'pulse' : '') + '" style="' + nd + '"></div><div><p class="nm" style="' + (cur ? 'font-weight:800' : d ? '' : 'color:var(--mu)') + '">' + esc(step.from) + '</p>' + (d ? '<p class="sb">' + esc(x.title) + ' · ✓</p>' : cur ? '<p class="sb" style="color:var(--so)">ты здесь</p>' : '') + '</div></div>';
    });
    h += '</div>';
    h += btn(followingStep(c) ? 'Следующая остановка' : 'Завершить поездку', 'next');
    return h + '</section>';
  }

  function card(si) {
    var s = seg(si); if (!s) { go('#/trip'); return ''; }
    setSeg(s.color);
    if (cv.seg !== si) {
      var firstUnanswered = s.qs.findIndex(function (_, index) { return !S.ans[k(si, index)]; });
      cv = { seg: si, qi: firstUnanswered < 0 ? s.qs.length - 1 : firstUnanswered };
    }
    var steps = activeSteps();
    var position = steps.findIndex(function (step) { return step.index === si; });
    var h = '<section class="screen"><div class="top"><button class="link" data-go="#/trip">Вернуться к поездке</button>' + (position >= 0 ? '<p class="eyebrow route-card-progress">' + (position + 1) + ' / ' + steps.length + '</p>' : '') + '</div>';
    var qi = cv.qi, q = s.qs[qi], a = S.ans[k(si, qi)];
    var mc = { 'Найди': 'var(--task-find)', 'Заметь': 'var(--task-notice)', 'Подумай': 'var(--task-think)' }[q.m] || 'var(--s2)';
    h += '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px"><span class="tag" style="background:' + mc + '">' + esc(q.m.toUpperCase()) + '</span>' + (s.qs.length > 1 ? '<div class="qdots">' + s.qs.map(function (_, j) { return '<i class="' + (j <= qi ? 'on' : '') + '"></i>'; }).join('') + '</div>' : '') + '</div>';
    h += '<h1 class="u card-title">' + professionIcon(s) + esc(s.title) + '</h1>';
    if (qi === 0) h += s.audio ? goose(s.text, '', s.audio) : '<p class="story">' + esc(s.text) + '</p>';
    h += '<div class="lookbox">👁 ' + esc(s.look) + '</div>';
    if (s.draft) h += '<p class="draft">● Рабочая версия: факт уточняется на контрольном проезде</p>';
    h += '<p class="q">' + esc(q.q) + '</p><div class="answer-options">';
    order(q.o.length, si * 10 + qi + 3).forEach(function (oi) {
      var cls = '', mk = '○';
      if (a) {
        if (q.c === null) { cls = a.c === oi ? 'pick' : 'dim'; mk = a.c === oi ? '●' : '○'; }
        else if (oi === q.c) { cls = 'ok'; mk = '✓'; }
        else if (oi === a.c) { cls = 'bad'; mk = '✕'; }
        else cls = 'dim';
      }
      h += '<button class="opt ' + cls + '" data-opt="' + oi + '"' + (a ? ' disabled' : '') + '><span class="m">' + mk + '</span><span>' + esc(q.o[oi]) + '</span></button>';
    });
    h += '</div>';
    if (a) {
      if (q.c === null) h += '<div class="expl" style="border-color:var(--observation)"><b style="color:var(--observation)">Твоё наблюдение.</b> ' + esc(q.e) + '</div>' + goose(pick(GOOSE.open));
      else if (a.ok) h += '<div class="expl"><b>Верно.</b> ' + esc(q.e) + '</div>' + goose(pick(GOOSE.ok), 'ok');
      else h += '<div class="expl bad"><b>Не совсем.</b> ' + esc(q.e) + '</div>' + goose(pick(GOOSE.bad));
      var more = qi < s.qs.length - 1;
      if (!more) {
        var group = activeGroups().find(function (entry) { return entry.includes(si); });
        if (group && groupComplete(group)) h += '<p class="route-notice">Профессия открыта: ' + esc(groupReward(group).job[0]) + '</p>';
        else if (group) h += '<p class="route-notice">Ответь верно на все вопросы блока, чтобы открыть профессию.</p>';
      }
    }
    if (!a) h += btn('Выбери ответ', more ? 'nextq' : 'continue-card', '', true);
    else if (more) h += btn('Следующий вопрос', 'nextq');
    else h += btn(followingStep(si) ? 'Следующая остановка' : 'Завершить поездку', 'continue-card');
    return h + '</section>';
  }

  function finalScr() {
    setSeg('#FF6A3D');
    var st = stats();
    var h = '<section class="screen"><div class="top"><button class="link" data-go="#/route">← К маршруту</button><p class="eyebrow">' + esc(R.number) + ' · ИТОГ</p></div>';
    var steps = activeSteps();
    var from = Math.max(0, steps.findIndex(function (step) { return step.index === S.start; }));
    h += '<h1 class="u" style="font-size:26px;font-weight:700;text-align:center;margin-top:14px">' + (steps.slice(from).every(function (step) { return segDone(step.index); }) ? 'Маршрут пройден' : 'Поездка окончена') + '</h1>';
    h += goose(pick(GOOSE.fin));
    h += '<div class="row" style="margin-top:18px;gap:10px"><div class="stat"><p class="u" style="color:var(--te)">' + st.ok + '/' + st.closed + '</p><p>верных ответов</p></div><div class="stat"><p class="u" style="color:var(--am)">' + st.jobs + '</p><p>профессий</p></div></div>';
    h += '<p class="eyebrow" style="margin-top:20px">Ответ на сквозной вопрос</p><p style="font-weight:800;margin-top:4px">' + esc(R.theme) + '</p>';
    var any = false;
    R.segments.forEach(function (s, i) { if (segDone(i)) { any = true; h += '<div class="chain"><i style="background:' + s.color + '"></i><span>' + esc(s.takeaway) + '</span></div>'; } });
    if (!any) h += '<p style="font-size:14px;color:var(--mu);margin-top:6px">Пройди хотя бы один участок, и здесь появится ответ.</p>';
    h += '<p class="eyebrow" style="margin-top:20px">Коллекция профессий</p>' + collection();
    h += '<div class="card" style="background:var(--s2)"><p style="font-size:14px;font-weight:800">🗓 Через 7 дней — «Проверь себя»</p><p style="font-size:13px;color:var(--mu);margin-top:3px">3 вопроса из этой поездки: проверим, что запомнилось. <button class="link" data-act="check" style="color:var(--te);padding:0">Попробовать сейчас (демо)</button></p></div>';
    var reward = hats.find(function (hat) { return hat.route === R.id; });
    if (reward && canWear(reward)) h += '<button class="catalog-link" data-go="#/guide">' + reward.name + ' в шкафу Гоши</button>';
    h += btn('Открыть дневник', 'diary');
    return h + '</section>';
  }

  function diary() {
    setSeg('var(--te)');
    var h = '<section class="screen"><div class="top"><button class="link" data-go="#/route">← К маршруту</button><p class="eyebrow">Маршрут ' + esc(R.number) + '</p></div>';
    var keys = Object.keys(S.ans);
    var hat = hats.find(function (item) { return item.id === R.mascot; }) || selectedHat();
    h += '<header class="diary-cover"><div><h1 class="u">Дневник наблюдений</h1><p>' + (keys.length ? 'Здесь Гоша собрал твои ответы по маршруту.' : 'Гоша запишет сюда твой первый ответ.') + '</p></div>';
    h += '<div class="diary-illustration" aria-hidden="true"><img src="' + hat.image + '" alt=""></div></header>';
    R.segments.forEach(function (s, si) {
      var rows = '';
      s.qs.forEach(function (q, qi) {
        var a = S.ans[k(si, qi)]; if (!a) return;
        var mark = a.ok === null ? '💭' : a.ok ? '✓' : '✕', col = a.ok === null ? 'var(--observation)' : a.ok ? 'var(--te)' : 'var(--pr)';
        rows += '<div class="di" style="border-color:' + s.color + '"><small>' + esc(q.m) + '</small><p style="font-weight:700">' + esc(q.q) + '</p><p style="margin-top:4px"><b style="color:' + col + '">' + mark + '</b> ' + esc(q.o[a.c]) + '</p></div>';
      });
      if (rows) h += '<p class="eyebrow" style="margin-top:18px">' + esc(s.title) + '</p>' + rows;
    });
    if (S.checks.length) {
      h += '<p class="eyebrow" style="margin-top:22px">Проверь себя</p>';
      S.checks.forEach(function (c) { h += '<div class="di"><p style="font-weight:700">' + c.ok + ' из ' + c.n + ' верно</p><small>' + new Date(c.at).toLocaleDateString('ru-RU') + (c.demo ? ' · демо' : ' · повтор через 7 дней') + '</small></div>'; });
    }
    h += btn(inTrip() ? 'Вернуться к поездке' : 'На главную', inTrip() ? 'trip' : 'home', 'ghost');
    return h + '</section>';
  }

  function about() {
    setSeg('#5B8DEF');
    var h = '<section class="screen"><div class="top"><button class="link" data-go="#/">← Главная</button><p class="eyebrow">О проекте</p></div>';
    h += '<h1 class="u h1" style="font-size:24px">Что такое ГЕОС</h1>';
    h += '<p class="story">ГЕОС помогает школьникам попробовать задачи разных специалистов. На каждом участке пути есть наблюдение из окна, короткое задание и объяснение, как оно связано с профессией.</p>';
    h += '<div class="card"><p style="font-weight:800">Три типа заданий</p><p style="font-size:14px;color:var(--so);margin-top:6px"><b style="color:var(--te)">Найди</b> — увидеть объект за окном.<br><b style="color:var(--am)">Заметь</b> — сравнить, как меняется город.<br><b style="color:var(--observation)">Подумай</b> — объяснить, почему он такой.</p></div>';
    h += '<div class="card"><p style="font-weight:800">Для кого</p><p style="font-size:14px;color:var(--so);margin-top:6px">Школьники 8–11 классов. По нашему опросу (21 ответ) 86% считают время в автобусе потерянным, а 90% готовы послушать минутную историю или подумать об этом.</p></div>';
    h += '<div class="card"><p style="font-weight:800">Прогресс маршрута ' + esc(R.number) + '</p><button class="link" data-act="wipe">Стереть прогресс этого маршрута</button></div>';
    h += '<div class="card"><p style="font-weight:800">Без интернета</p><p style="font-size:14px;color:var(--so);margin-top:6px">Открой сайт один раз по Wi-Fi — дальше он работает даже в режиме «в самолёте». На iPhone: «Поделиться» → «На экран Домой». Ответы хранятся только на твоём телефоне.</p></div>';
    h += btn('На главную', 'home', 'ghost');
    return h + '</section>';
  }

  function check() {
    setSeg('var(--te)');
    if (!ck) {
      var pool = [];
      R.segments.forEach(function (s, si) { s.qs.forEach(function (q, qi) { if (q.c !== null && (S.ans[k(si, qi)] || !Object.keys(S.ans).length)) pool.push([si, qi]); }); });
      if (pool.length < 3) R.segments.forEach(function (s, si) { s.qs.forEach(function (q, qi) { if (q.c !== null && !pool.some(function (item) { return item[0] === si && item[1] === qi; })) pool.push([si, qi]); }); });
      pool.sort(function () { return Math.random() - .5; });
      ck = { items: pool.slice(0, 3), i: 0, res: [], demo: !checkDue() };
    }
    var h = '<section class="screen"><div class="top"><button class="link" data-act="ckexit">← Выйти</button><p class="eyebrow">Проверь себя · ' + Math.min(ck.i + 1, 3) + ' / 3</p></div>';
    if (ck.i >= ck.items.length) {
      var ok = ck.res.filter(Boolean).length;
      h += '<h1 class="u h1" style="text-align:center">' + ok + ' из ' + ck.items.length + '</h1><p class="lead" style="text-align:center">' + (ok === ck.items.length ? 'Всё запомнилось. Это уже знание, а не просто поездка.' : 'Часть забылась — это нормально. Перечитай дневник.') + '</p>';
      h += goose(ok >= 2 ? pick(GOOSE.ok) : pick(GOOSE.bad));
      h += btn('Готово', 'ckdone');
      return h + '</section>';
    }
    var it = ck.items[ck.i], s = seg(it[0]), q = s.qs[it[1]], ans = ck.res.length > ck.i ? ck.cur : null;
    h += '<p class="eyebrow" style="margin-top:18px">' + esc(s.title) + '</p><p class="q" style="margin-top:6px">' + esc(q.q) + '</p><div>';
    order(q.o.length, it[0] * 10 + it[1] + 3).forEach(function (oi) {
      var cls = '', mk = '○';
      if (ans !== null) { if (oi === q.c) { cls = 'ok'; mk = '✓'; } else if (oi === ans) { cls = 'bad'; mk = '✕'; } else cls = 'dim'; }
      h += '<button class="opt ' + cls + '" data-ck="' + oi + '"' + (ans !== null ? ' disabled' : '') + '><span class="m">' + mk + '</span><span>' + esc(q.o[oi]) + '</span></button>';
    });
    h += '</div>';
    if (ans !== null) h += '<div class="expl' + (ans === q.c ? '' : ' bad') + '"><b>' + (ans === q.c ? 'Верно.' : 'Не совсем.') + '</b> ' + esc(q.e) + '</div>' + btn(ck.i < ck.items.length - 1 ? 'Дальше →' : 'Результат', 'cknext');
    return h + '</section>';
  }

  // ---------- роутер ----------
  function render() {
    if (!R) return;
    var h = location.hash.replace(/^#\/?/, ''), p = h.split('/'), out;
    if (p[0] !== 'card') cv.seg = -1;
    if (p[0] !== 'check') ck = null;
    switch (p[0]) {
      case 'route': out = routeOverview(); break;
      case 'guide': out = guide(); break;
      case 'careers': out = careers(); break;
      case 'start': out = start(); break;
      case 'trip': out = trip(); break;
      case 'card': out = card(parseInt(p[1], 10)); break;
      case 'final': out = finalScr(); break;
      case 'diary': out = diary(); break;
      case 'about': out = about(); break;
      case 'check': out = check(); break;
      default: out = home();
    }
    if (out) app.innerHTML = out;
    if (p[0] === 'trip') lockScreen(); else unlockScreen();
  }
  function rerender(scrollEnd) {
    render();
    if (scrollEnd) { var b = app.querySelector('.expl'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }

  function confetti() {
    var box = document.createElement('div'); box.className = 'conf';
    var cols = R.segments.map(function (s) { return s.color; });
    for (var i = 0; i < 70; i++) {
      var c = document.createElement('i');
      c.style.left = Math.random() * 100 + '%'; c.style.background = cols[i % cols.length];
      c.style.animationDuration = 1.8 + Math.random() * 1.8 + 's'; c.style.animationDelay = Math.random() * .6 + 's';
      box.appendChild(c);
    }
    document.body.appendChild(box); setTimeout(function () { box.remove(); }, 4500);
  }

  function lockScreen() {
    if (wake || !('wakeLock' in navigator)) return;
    navigator.wakeLock.request('screen').then(function (w) { wake = w; w.addEventListener('release', function () { wake = null; }); }).catch(function () {});
  }
  function unlockScreen() { if (wake) { try { wake.release(); } catch (e) {} wake = null; } }

  // ---------- события ----------
  app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-goose],[data-go],[data-act],[data-stop],[data-card],[data-opt],[data-ck],[data-route],[data-hat]');
    if (!t) return;
    if (t.dataset.hat) {
      var hat = hats.find(function (item) { return item.id === t.dataset.hat; });
      if (hat && canWear(hat)) { write('geos.selectedHat', hat.id); render(); }
      return;
    }
    if (t.dataset.route) { selectRoute(t.dataset.route, true); return; }
    if (t.hasAttribute('data-goose')) {
      var narration = t.nextElementSibling.querySelector('audio');
      if (narration) {
        if (narration.paused) narration.play().catch(function () { toast('Не удалось включить рассказ.'); });
        else narration.pause();
        return;
      }
      var line = EGG[(S.egg || 0) % EGG.length];
      S.egg = (S.egg || 0) + 1;
      save();
      var portrait = t.querySelector('img');
      portrait.replaceWith(portrait.cloneNode());
      t.classList.remove('hop');
      void t.offsetWidth;
      t.classList.add('hop');
      t.nextElementSibling.innerHTML = speech(line);
      return;
    }
    if (t.dataset.go) { go(t.dataset.go); top(); return; }
    if (t.dataset.stop) { chosen = +t.dataset.stop; render(); return; }
    if (t.dataset.card) { cv.seg = -1; go('#/card/' + t.dataset.card); top(); return; }
    if (t.dataset.opt !== undefined && cv.seg >= 0) {
      var s = seg(cv.seg), q = s.qs[cv.qi], c = +t.dataset.opt;
      S.ans[k(cv.seg, cv.qi)] = { c: c, ok: q.c === null ? null : c === q.c, t: Date.now() };
      if (navigator.vibrate) { try { navigator.vibrate(q.c === null || c === q.c ? 30 : [40, 60, 40]); } catch (er) {} }
      if (!segDone(cv.seg) && s.qs.every(function (_, index) { return S.ans[k(cv.seg, index)]; })) {
        S.done.push(cv.seg);
        rememberCareers();
      } else save();
      rerender(true); return;
    }
    if (t.dataset.ck !== undefined && ck) {
      var it = ck.items[ck.i], qq = seg(it[0]).qs[it[1]]; ck.cur = +t.dataset.ck; ck.res.push(ck.cur === qq.c); rerender(true); return;
    }
    switch (t.dataset.act) {
      case 'retry': launch(); break;
      case 'begin':
        chosenDirection = R.loop ? 'outbound' : S.direction || 'outbound';
        chosen = rideSteps(chosenDirection)[0].index;
        go('#/start'); top(); break;
      case 'direction':
        if (!R.returnSteps) return;
        chosenDirection = chosenDirection === 'return' ? 'outbound' : 'return';
        chosen = rideSteps(chosenDirection)[0].index;
        render();
        app.querySelector('[data-act="direction"]').focus();
        break;
      case 'go':
        if (chosen === null) return;
        if (S.fin) S = { ...S, ans: {}, done: [], fin: null };
        S.direction = chosenDirection;
        S.startedAt = Date.now();
        S.start = chosen; S.cur = chosen; save(); go('#/card/' + chosen); top(); break;
      case 'trip': go('#/trip'); top(); break;
      case 'home': go('#/'); top(); break;
      case 'diary': go('#/diary'); top(); break;
      case 'nextq':
        if (!S.ans[k(cv.seg, cv.qi)]) break;
        cv.qi = Math.min(cv.qi + 1, seg(cv.seg).qs.length - 1); render(); top(); break;
      case 'continue-card':
        var firstUnanswered = seg(cv.seg).qs.findIndex(function (_, index) { return !S.ans[k(cv.seg, index)]; });
        if (firstUnanswered >= 0) {
          cv.qi = firstUnanswered; render(); top(); toast('Сначала ответь на этот вопрос.'); break;
        }
        if (!segDone(cv.seg)) {
          S.done.push(cv.seg);
          rememberCareers();
        }
        advanceFrom(cv.seg); break;
      case 'next':
        advanceFrom(S.cur); break;
      case 'finish':
        if (S.done.length) { S.fin = Date.now(); rememberCareers(); go('#/final'); confetti(); } else { S.cur = null; save(); go('#/'); }
        top(); break;
      case 'reset': if (confirmSoft(t, 'Точно заново? Нажми ещё раз')) { S = { ...S, start: null, cur: null, startedAt: null, ans: {}, done: [], fin: null }; save(); render(); } break;
      case 'wipe': if (confirmSoft(t, 'Нажми ещё раз, чтобы стереть всё')) { S = { start: null, cur: null, startedAt: null, ans: {}, done: [], fin: null, checks: [], egg: 0 }; save(); toast('Прогресс стёрт'); go('#/'); } break;
      case 'check': ck = null; go('#/check'); top(); break;
      case 'cknext': ck.i++; render(); top(); break;
      case 'ckdone': S.checks.push({ at: Date.now(), ok: ck.res.filter(Boolean).length, n: ck.items.length, demo: ck.demo }); save(); ck = null; go('#/diary'); top(); break;
      case 'ckexit': ck = null; go('#/route'); top(); break;
    }
  });
  function advanceFrom(index) {
    if (S.start === null) S.start = index;
    var next = followingStep(index);
    if (next) {
      if (!S.fin && (S.cur === null || S.cur === index)) S.cur = next.index;
      save();
      go('#/card/' + next.index);
    } else {
      if (!S.fin) { S.fin = Date.now(); rememberCareers(); confetti(); }
      go('#/final');
    }
    top();
  }
  function confirmSoft(el, msg) {   // без системных диалогов: второе нажатие подтверждает
    if (el.dataset.armed) return true;
    el.dataset.armed = '1'; var old = el.textContent; el.textContent = msg; el.style.color = 'var(--pr)';
    setTimeout(function () { if (el.isConnected) { delete el.dataset.armed; el.textContent = old; el.style.color = ''; } }, 3000);
    return false;
  }
  window.addEventListener('hashchange', function () { render(); top(); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && /trip/.test(location.hash)) lockScreen(); });

  // ---------- запуск ----------
  async function launch() {
    try {
      catalog = await getJSON('route/catalog.json');
      var previous = new URLSearchParams(location.search).get('route') || read(ACTIVE);
      var initial = catalog.find(function (item) { return item.id === previous; }) || catalog[0];
      await selectRoute(initial.id, false);
    } catch (error) {
      app.innerHTML = '<section class="screen"><p role="alert">Каталог не загрузился.</p><button class="link" data-act="retry">Повторить</button></section>';
    }
  }
  launch();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; }).then(function () {
      offlineReady = true; if (!location.hash || location.hash === '#/') render();
    }).catch(function () {});
  }
})();
