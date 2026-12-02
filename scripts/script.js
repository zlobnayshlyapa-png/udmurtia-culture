// ключ под сохраненки в браузере
var STORAGE_KEY = "dk_electron_udmurtia_profiles_v1";

// все иконки тупо лежат в папке icons, если не грузятся будет заглушка
var ICONS_CONFIG = {
  "hall":        "icons/hall.png",
  "game":        "icons/game.png",
  "quiz":        "icons/quiz.png",
  "passport":    "icons/passport.png",
  "hint":        "icons/hint.png",
  "udmurts":     "icons/udmurts.png",
  "russians":    "icons/russians.png",
  "korka":       "icons/korka.png",
  "udm-clothes": "icons/udm-clothes.png",
  "tabani":      "icons/tabani.png",
  "izba":        "icons/izba.png",
  "rus-clothes": "icons/rus-clothes.png",
  "karavay":     "icons/karavay.png",
  "badge-book":  "icons/badge-book.png",
  "badge-hall":  "icons/badge-hall.png",
  "badge-trophy":"icons/badge-trophy.png"
};

// фотки элика под каждую эмоцию
var ELIK_IMAGES = {
  normal: "images/elik/normal.png",
  wave:   "images/elik/wave.png",
  clap:   "images/elik/clap.png",
  cry:    "images/elik/cry.png"
};

// глобалки чтоб везде видеть данные и текущий прогресс
var appData = null;
var store = loadStore();
var state = getActiveProfile();
var currentTab = "hall";
var currentFilter = "all";
var selectedMatchItem = null;
var quizIndex = 0;

// делаем спан с картинкой иконки, если файла нет ставим просто бирюзовый квадратик
function createIconElement(iconKey, isLarge) {
  var wrap = document.createElement("span");
  wrap.className = "icon-slot" + (isLarge ? " icon-slot-lg" : "");
  wrap.setAttribute("aria-hidden", "true");

  var src = ICONS_CONFIG[iconKey];
  if (!src) return wrap;

  var img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.onerror = function () {
    wrap.style.background = "#e0f4f3";
    wrap.style.borderRadius = "6px";
    img.remove();
  };

  wrap.appendChild(img);
  return wrap;
}

// подменяем пустые слоты в хтмл на реальные картинки
function hydrateStaticIcons() {
  document.querySelectorAll(".icon-slot[data-icon]").forEach(function (slot) {
    var key = slot.getAttribute("data-icon");
    slot.parentNode.replaceChild(createIconElement(key, false), slot);
  });
}

// пустой шаблон для нового юзера
function getDefaultState(nick) {
  return { nickname: nick || "", learnedItems: [], matchedItems: [], solvedQuizzes: [] };
}

// убираем пробелы и приводим к нижнему регистру чтоб Вася и вася был один акк
function normalizeNick(nick) {
  return (nick || "").trim().toLowerCase();
}

// достаем все профили из локалстораджа, если там битый джсон или пусто то создаем гостя
function loadStore() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { activeKey: "__guest__", profiles: { "__guest__": getDefaultState("") } };
    var parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.profiles !== "object") {
      return { activeKey: "__guest__", profiles: { "__guest__": getDefaultState("") } };
    }
    return parsed;
  } catch (e) {
    return { activeKey: "__guest__", profiles: { "__guest__": getDefaultState("") } };
  }
}

// берем данные текущего активного ника и проверяем что массивы не сломались
function getActiveProfile() {
  var key = store.activeKey || "__guest__";
  var p = store.profiles[key] || getDefaultState("");
  return {
    nickname: typeof p.nickname === "string" ? p.nickname : "",
    learnedItems: Array.isArray(p.learnedItems) ? p.learnedItems : [],
    matchedItems: Array.isArray(p.matchedItems) ? p.matchedItems : [],
    solvedQuizzes: Array.isArray(p.solvedQuizzes) ? p.solvedQuizzes : []
  };
}

// кидаем актуальный прогресс в память браузера и сразу двигаем полоску процентов
function saveState() {
  var key = normalizeNick(state.nickname) || "__guest__";
  store.activeKey = key;
  store.profiles[key] = {
    nickname: state.nickname,
    learnedItems: state.learnedItems,
    matchedItems: state.matchedItems,
    solvedQuizzes: state.solvedQuizzes
  };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch (e) {}
  updateProgressUI();
}

// переключение между никами, если ник старый то грузим его сейв, если новый то переносим с гостя или с нуля
function switchProfileByNick(rawNick) {
  var cleanNick = rawNick.trim();
  var key = normalizeNick(cleanNick) || "__guest__";

  if (store.profiles[key]) {
    store.activeKey = key;
    state = getActiveProfile();
    state.nickname = cleanNick;
    if (appData && (state.learnedItems.length + state.matchedItems.length + state.solvedQuizzes.length) > 0) {
      setElik("clap", "С возвращением, " + cleanNick + "! Я загрузил твой прошлый прогресс.");
    }
  } else {
    var wasGuestWithProgress = store.activeKey === "__guest__" &&
      (state.learnedItems.length + state.matchedItems.length + state.solvedQuizzes.length) > 0;
    if (wasGuestWithProgress) {
      state.nickname = cleanNick;
      delete store.profiles["__guest__"];
    } else {
      state = getDefaultState(cleanNick);
    }
    store.activeKey = key;
  }

  selectedMatchItem = null;
  quizIndex = 0;
  saveState();
  if (appData) {
    renderItems();
    renderMatchGame();
    renderQuiz();
    renderPassport();
  }
}

// меняем фразу, бейджик и саму фотку элика в зависимости от настроения
function setElik(mood, text) {
  var moodTag = document.getElementById("elik-mood-tag");
  var speech = document.getElementById("elik-speech");
  var img = document.getElementById("elik-img");

  // маппим старые названия на новые файлы на всякий случай
  var map = {
    welcome: "wave",
    joy: "clap",
    encourage: "cry"
  };
  var stateKey = map[mood] || mood;

  var labels = {
    normal: "рядом",
    wave: "приветствует",
    clap: "радуется",
    cry: "переживает"
  };

  moodTag.textContent = labels[stateKey] || "рядом";
  speech.textContent = text;

  // если конкретная фотка не нашлась откатываем на обычного элика
  img.onerror = function () {
    if (img.src.indexOf("normal.png") === -1) {
      img.src = ELIK_IMAGES.normal;
    } else {
      img.src = "elik.png";
    }
  };
  img.src = ELIK_IMAGES[stateKey] || ELIK_IMAGES.normal;
}
// точка входа, вешаем клики и тянем данные из data.json
function initApp() {
  hydrateStaticIcons();
  bindDrawerMenu();
  bindNavigation();
  bindElikControls();

  fetch("./data.json")
    .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
    .then(function (data) {
      appData = data;
      document.getElementById("platform-title").textContent = appData.platformTitle;
      document.getElementById("excursion-topic").textContent = appData.excursionTopic;

      // настраиваем инпут ника чтоб срабатывал и по энтеру и при уходе фокуса
      var nick = document.getElementById("nickname-input");
      nick.value = state.nickname;
      nick.addEventListener("change", function (e) { switchProfileByNick(e.target.value); });
      nick.addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); switchProfileByNick(e.target.value); nick.blur(); }
      });

      // отрисовываем все разделы сразу
      renderPeoples();
      renderItems();
      renderMatchGame();
      renderQuiz();
      updateProgressUI();

      // если юзер уже заходил и чето прошел то хвалим его сразу
      if (state.nickname && (state.learnedItems.length + state.matchedItems.length + state.solvedQuizzes.length) > 0) {
        setElik("clap", "Привет, " + state.nickname + "! Твой прогресс сохранён — продолжаем экскурсию!");
      } else {
        setElik("wave", appData.elikPhrases.welcome);
      }
    })
    .catch(function () {
      // если открыли просто файлом без сервера выводим плашку с предупреждением
      var b = document.getElementById("status-banner");
      b.textContent = "Ошибка загрузки data.json. Запусти через Live Server.";
      b.classList.remove("hidden");
    });
}

// логика мобильной шторки меню и закрытие по эскейпу или клику мимо
function bindDrawerMenu() {
  var burgerBtn = document.getElementById("burger-btn");
  var closeBtn = document.getElementById("drawer-close");
  var drawer = document.getElementById("nav-drawer");
  var backdrop = document.getElementById("drawer-backdrop");

  function openDrawer() {
    drawer.classList.add("open");
    backdrop.hidden = false;
    burgerBtn.setAttribute("aria-expanded", "true");
    closeBtn.focus();
  }
  function closeDrawer() {
    drawer.classList.remove("open");
    backdrop.hidden = true;
    burgerBtn.setAttribute("aria-expanded", "false");
  }
  burgerBtn.addEventListener("click", openDrawer);
  closeBtn.addEventListener("click", closeDrawer);
  backdrop.addEventListener("click", closeDrawer);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && drawer.classList.contains("open")) { closeDrawer(); burgerBtn.focus(); }
  });
  window.closeMobileDrawer = closeDrawer;
}

// переключение вкладок, фильтров по народам и кнопка полного сброса
function bindNavigation() {
  var navBtns = document.querySelectorAll(".nav-btn");
  navBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var target = btn.getAttribute("data-tab");
      currentTab = target;
      navBtns.forEach(function (b) { b.classList.remove("active"); });
      btn.classList.add("active");
      document.querySelectorAll(".tab-section").forEach(function (sec) {
        var isTarget = sec.id === "tab-" + target;
        sec.hidden = !isTarget;
        sec.classList.toggle("active", isTarget);
      });
      // на мобилке закрываем шторку после выбора раздела
      if (window.closeMobileDrawer) window.closeMobileDrawer();
      if (appData) {
        if (target === "hall") setElik("normal", appData.elikPhrases.enc);
        if (target === "game") setElik("normal", appData.elikPhrases.game);
        if (target === "quiz") setElik("normal", appData.elikPhrases.quiz);
        if (target === "passport") renderPassport();
      }
    });
  });

  // кнопки фильтра удмурты / русские / все
  document.querySelectorAll(".filter-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      currentFilter = btn.getAttribute("data-filter");
      document.querySelectorAll(".filter-btn").forEach(function (b) { b.classList.remove("active"); });
      btn.classList.add("active");
      renderItems();
    });
  });

  // обнуляем прогресс текущего ника
  document.getElementById("reset-btn").addEventListener("click", function () {
    state = getDefaultState(state.nickname);
    selectedMatchItem = null;
    quizIndex = 0;
    saveState();
    renderItems();
    renderMatchGame();
    renderQuiz();
    renderPassport();
    setElik("wave", "Начинаем заново! Выбирай любой экспонат в зале ДК «Электрон».");
  });
}

// сворачивание виджета элика и умные подсказки под текущую вкладку
function bindElikControls() {
  var widget = document.getElementById("elik-widget");
  var toggleBtn = document.getElementById("elik-toggle");
  var body = document.getElementById("elik-body");
  var chevron = document.getElementById("elik-chevron");

  toggleBtn.addEventListener("click", function () {
    var collapsed = body.classList.toggle("collapsed");
    widget.classList.toggle("is-collapsed", collapsed);
    toggleBtn.setAttribute("aria-expanded", String(!collapsed));
    chevron.textContent = collapsed ? "▲" : "▼";
  });

  // ищем первый непройденный шаг на текущей вкладке и подсказываем
  function giveHint() {
    if (!appData) return;
    if (body.classList.contains("collapsed")) {
      body.classList.remove("collapsed");
      widget.classList.remove("is-collapsed");
      toggleBtn.setAttribute("aria-expanded", "true");
      chevron.textContent = "▼";
    }
    if (currentTab === "hall") {
      var u = appData.items.find(function (i) { return state.learnedItems.indexOf(i.id) === -1; });
      setElik(u ? "cry" : "normal", u ? "Подсказка: открой карточку «" + u.title + "» и нажми «Изучить экспонат»." : "Все карточки изучены! Переходи в «Собери выставку».");
    } else if (currentTab === "game") {
      var t = selectedMatchItem ? appData.items.find(function (i) { return i.id === selectedMatchItem; }) : appData.items.find(function (i) { return state.matchedItems.indexOf(i.id) === -1; });
      setElik(t ? "cry" : "clap", t ? "Подсказка по «" + t.title + "»: " + t.hint : "Все таблички на месте!");
    } else if (currentTab === "quiz") {
      var q = appData.items[quizIndex];
      setElik(q ? "cry" : "clap", q ? "Подсказка: " + q.hint : "Все вопросы решены!");
    } else {
      setElik("normal", "Изучи 6 карточек, собери 6 пар и ответь на 6 вопросов!");
    }
  }

  document.getElementById("elik-hint-btn").addEventListener("click", giveHint);

  // подсказка по клавише 7 или ? если фокус не в поле ввода
  document.addEventListener("keydown", function (e) {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
    if (e.key === "7" || e.key === "?") {
      giveHint();
    }
  });
}

// рендерим две верхние плашки про удмуртов и русских
function renderPeoples() {
  var c = document.getElementById("peoples-overview"); c.innerHTML = "";
  appData.peoples.forEach(function (p) {
    var card = document.createElement("article"); card.className = "people-card";
    var b = document.createElement("span"); b.className = "people-badge"; b.textContent = p.badge;
    var h = document.createElement("div"); h.className = "people-head";
    var t = document.createElement("h3"); t.style.margin = "0"; t.textContent = p.name;
    h.append(createIconElement(p.icon, true), t);
    var d = document.createElement("p"); d.style.margin = "0"; d.textContent = p.summary;
    card.append(b, h, d); c.appendChild(card);
  });
}

// собираем сетку карточек экспонатов с фотками и кнопкой изучения
function renderItems() {
  var grid = document.getElementById("items-grid"); grid.innerHTML = "";
  appData.items.filter(function (i) { return currentFilter === "all" || i.peopleId === currentFilter; }).forEach(function (item) {
    var learned = state.learnedItems.indexOf(item.id) !== -1;
    var card = document.createElement("article"); card.className = "item-card" + (learned ? " learned" : "");
    var top = document.createElement("div");

    // перебираем расширения картинок по очереди, если вообще не нашли то прячем рамку
    var photoWrap = document.createElement("div"); photoWrap.className = "item-photo-wrap";
    var photo = document.createElement("img"); photo.className = "item-photo";
    photo.alt = item.title;
    photo.loading = "lazy";
    var exts = [".jpg", ".jpeg", ".png", ".webp"];
    var extIndex = 0;
    photo.src = "images/" + item.icon + exts[extIndex];
    photo.onerror = function () {
      extIndex++;
      if (extIndex < exts.length) {
        photo.src = "images/" + item.icon + exts[extIndex];
      } else {
        photoWrap.style.display = "none";
      }
    };
    photoWrap.appendChild(photo);

    var meta = document.createElement("div"); meta.className = "item-meta"; meta.textContent = item.peopleName + " | " + item.category;
    var title = document.createElement("h3"); title.className = "item-title";
    var ts = document.createElement("span"); ts.textContent = item.title;
    title.append(createIconElement(item.icon, true), ts);
    var nw = document.createElement("div"); nw.className = "native-word"; nw.textContent = item.nativeWord;
    var tx = document.createElement("p"); tx.textContent = item.text;
    var nt = document.createElement("div"); nt.className = "excursion-note"; nt.textContent = item.excursionNote;

    top.append(photoWrap, meta, title, nw, tx, nt);

    var btn = document.createElement("button"); btn.type = "button"; btn.className = "btn btn-primary" + (learned ? " done" : "");
    btn.textContent = learned ? "Изучено (в паспорте)" : "Изучить экспонат";
    btn.addEventListener("click", function () {
      if (state.learnedItems.indexOf(item.id) === -1) {
        state.learnedItems.push(item.id); saveState(); renderItems();
        setElik("clap", "Здорово! Экспонат «" + item.title + "» теперь в твоём паспорте!");
      } else { setElik("normal", "Ты уже изучил «" + item.title + "»!"); }
    });
    card.append(top, btn); grid.appendChild(card);
  });
}

// мини-игра сопоставь предмет слева и описание справа
function renderMatchGame() {
  var ic = document.getElementById("match-items"), cc = document.getElementById("match-clues"), fb = document.getElementById("game-feedback");
  ic.innerHTML = ""; cc.innerHTML = "";

  // левый столбик с названиями
  appData.items.forEach(function (item) {
    var m = state.matchedItems.indexOf(item.id) !== -1;
    var btn = document.createElement("button"); btn.type = "button"; btn.className = "match-btn" + (m ? " matched" : "") + (selectedMatchItem === item.id ? " selected" : "");
    btn.disabled = m;
    var lbl = document.createElement("span"); lbl.textContent = m ? "✓ " + item.title : item.title;
    btn.append(createIconElement(item.icon, false), lbl);
    btn.addEventListener("click", function () { selectedMatchItem = item.id; fb.textContent = "Выбран: «" + item.title + "». Выбери табличку."; renderMatchGame(); });
    ic.appendChild(btn);
  });

  // правый столбик разворачиваем задом наперед чтоб не шли подряд
  appData.items.slice().reverse().forEach(function (item) {
    var m = state.matchedItems.indexOf(item.id) !== -1;
    var btn = document.createElement("button"); btn.type = "button"; btn.className = "match-btn" + (m ? " matched" : "");
    btn.disabled = m; btn.textContent = m ? "✓ " + item.matchClue : item.matchClue;
    btn.addEventListener("click", function () {
      if (!selectedMatchItem) { fb.textContent = "Сначала нажми на экспонат!"; setElik("cry", "Выбери сначала сам экспонат."); return; }
      if (selectedMatchItem === item.id) {
        state.matchedItems.push(item.id); selectedMatchItem = null; saveState();
        fb.textContent = "Верно! Табличка для «" + item.title + "» на месте!"; setElik("clap", appData.elikPhrases.joy); renderMatchGame();
      } else { fb.textContent = "Пока не совпало — попробуй другую!"; setElik("cry", appData.elikPhrases.encourage); }
    });
    cc.appendChild(btn);
  });
}

// отрисовка текущего вопроса викторины и кнопок вперед-назад
function renderQuiz() {
  var c = document.getElementById("quiz-container"); c.innerHTML = "";
  var item = appData.items[quizIndex], solved = state.solvedQuizzes.indexOf(item.id) !== -1;
  var cnt = document.createElement("div"); cnt.className = "item-meta"; cnt.textContent = "Вопрос " + (quizIndex + 1) + " из " + appData.items.length + " | " + item.title;
  var q = document.createElement("h3"); q.textContent = item.quiz.question;
  var ow = document.createElement("div"); ow.className = "quiz-options";
  var exp = document.createElement("p"); exp.className = "feedback-box";
  if (solved) exp.textContent = "Верно: " + item.quiz.explanation;
  item.quiz.options.forEach(function (opt, idx) {
    var btn = document.createElement("button"); btn.type = "button"; btn.className = "quiz-option-btn";
    if (solved && idx === item.quiz.correctIndex) btn.classList.add("correct");
    btn.textContent = opt;
    btn.addEventListener("click", function () {
      if (idx === item.quiz.correctIndex) {
        btn.classList.add("correct"); exp.textContent = "Верно! " + item.quiz.explanation;
        if (state.solvedQuizzes.indexOf(item.id) === -1) { state.solvedQuizzes.push(item.id); saveState(); }
        setElik("clap", "Точно в цель!");
      } else { btn.classList.add("wrong"); exp.textContent = "Подумай ещё или спроси Элика!"; setElik("cry", item.hint); }
    });
    ow.appendChild(btn);
  });
  var nr = document.createElement("div"); nr.style.display = "flex"; nr.style.gap = "10px";
  var pb = document.createElement("button"); pb.type = "button"; pb.className = "filter-btn"; pb.textContent = "← Назад"; pb.disabled = quizIndex === 0;
  pb.addEventListener("click", function () { if (quizIndex > 0) { quizIndex--; renderQuiz(); } });
  var nb = document.createElement("button"); nb.type = "button"; nb.className = "filter-btn"; nb.textContent = "Следующий →"; nb.disabled = quizIndex === appData.items.length - 1;
  nb.addEventListener("click", function () { if (quizIndex < appData.items.length - 1) { quizIndex++; renderQuiz(); } });
  nr.append(pb, nb); c.append(cnt, q, ow, exp, nr);
}

// считаем общий процент (6 карточек + 6 пар + 6 вопросов = 18 действий)
function calculatePercent() {
  if (!appData) return 0;
  return Math.round(((state.learnedItems.length + state.matchedItems.length + state.solvedQuizzes.length) / (appData.items.length * 3)) * 100);
}

// обновляем цифры и ширину прогресс-бара в шапке
function updateProgressUI() {
  var p = calculatePercent();
  document.getElementById("progress-percent").textContent = p + "%";
  document.getElementById("progress-fill").style.width = p + "%";
  if (p === 100 && appData) setElik("clap", appData.elikPhrases.complete);
}

// вкладка мой путь со значками за каждый пройденный блок
function renderPassport() {
  document.getElementById("passport-name").textContent = state.nickname || "Гость ДК «Электрон»";
  document.getElementById("passport-total").textContent = calculatePercent() + "%";
  var bg = document.getElementById("badges-grid"); bg.innerHTML = "";
  [
    { icon: "badge-book", title: "Внимательный слушатель", desc: "Изучены все 6 карточек", unlocked: state.learnedItems.length === appData.items.length },
    { icon: "badge-hall", title: "Хранитель зала ДК «Электрон»", desc: "Собраны все 6 пар", unlocked: state.matchedItems.length === appData.items.length },
    { icon: "badge-trophy", title: "Знаток народов Удмуртии", desc: "Решены все 6 вопросов", unlocked: state.solvedQuizzes.length === appData.items.length }
  ].forEach(function (b) {
    var el = document.createElement("div"); el.className = "badge-item" + (b.unlocked ? " unlocked" : "");
    var hd = document.createElement("div"); hd.className = "badge-head";
    var h = document.createElement("strong"); h.textContent = b.unlocked ? b.title + " (Получен!)" : b.title;
    hd.append(createIconElement(b.icon, false), h);
    var p = document.createElement("p"); p.style.margin = "6px 0 0"; p.textContent = b.desc;
    el.append(hd, p); bg.appendChild(el);
  });
}
document.querySelectorAll('[id*="netlify" i], [class*="netlify" i], netlify-drawer').forEach(function (el) {
  el.remove();
});

// поехали
initApp();
