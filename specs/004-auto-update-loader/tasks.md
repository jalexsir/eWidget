---

description: "Task list for the self-updating loader, visible version number and safe publishing"
---

# Tasks: Автооновлення віджета з репозиторію

**Input**: Design documents from `specs/004-auto-update-loader/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/module-api.md, contracts/github-source.md, contracts/loader-behavior.md, quickstart.md

**Tests**: Включено, бо план передбачає автоматичні тести, а FR-028 робить їх обов'язковими. Тести пишуться до реалізації й спершу мають не проходити.

**Organization**: Задачі згруповано за історіями користувача. Увесь код завантажувача міститься в `eWidget-loader.js`, тому його задачі виконуються послідовно.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: можна виконувати паралельно (інший файл, немає незавершених залежностей)
- **[Story]**: історія користувача (US1–US5)
- **👤**: потрібна дія користувача на iPhone або GitHub
- Посилання виду `data-model.md: Entity.field` вказують на канонічне правило в `specs/004-auto-update-loader/data-model.md`

## Phase 1: Setup

**Purpose**: Підтвердити на iPhone те, від чого залежить уся конструкція

- [X] T001 Створити гілку `004-auto-update-loader` від `main` і написати тимчасовий пробний скрипт `probe.js` у scratchpad (поза репозиторієм) за таблицею `specs/004-auto-update-loader/quickstart.md`, розділ 1. Скрипт виконує всі перевірки, не зупиняючись на першій помилці, видаляє власну теку `ewidget-loader-probe` і показує підсумок одним екраном без ключів та адреси
- [X] T002 👤 Запустити пробний скрипт на iPhone в застосунку та як віджет; записати результат у `specs/004-auto-update-loader/research.md`, розділ R2. Якщо `importModule` не приймає повного шляху, перейти на `AsyncFunction` (R2) і відповідно змінити `specs/004-auto-update-loader/contracts/module-api.md` до початку Phase 2

**Checkpoint**: Спосіб імпорту й отримання ревізії підтверджено

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: `eWidget.js` стає модулем без зміни вигляду

**⚠️ CRITICAL**: Історії починаються лише після завершення цієї фази

- [X] T003 Розширити `tests/helpers/scriptable-mock.js`: глобальний `module`; `importModule` за повним шляхом, що виконує текст із підставного сховища; у `FileManager` теки, `createDirectory`, `listContents`, `remove`; помилка запису й читання для вибраного шляху. Наявні тести мають і далі проходити
- [X] T004 Створити `tests/module.test.js` за `specs/004-auto-update-loader/contracts/module-api.md`: заголовок і кінцевий рядок; `build` повертає `widget` і наявний метод `present` для кожного розміру; імпорт нічого не запитує й не записує; помилка коду викидається; без мережі, графіка чи адреси повертається віджет; відомі поля `settings` діють, невідомі ігноруються. Для `trial: true`: побудовано всі чотири розкладки, помилка в будь-якій із них викидається, файли, Keychain і сповіщення не змінено, наступний `build` не повторює запитів і надсилає сповіщення рівно один раз
- [X] T005 Перетворити `eWidget.js` на модуль: перший і останній рядки угоди, константа `VERSION = "1.01"`, `module.exports = { build }` замість `main` і `await` верхнього рівня, `settings` поверх `CONFIG`; прибрати `errorWidget`, `Script.setWidget`, перегляд і `Script.complete`; тестовий вхід `__EWIDGET_TEST__` лишити
- [X] T006 Перевести `tests/helpers/load-widget.js` на `build`: допоміжна функція ставить віджет або показує перегляд замість колишнього `main`. Оновити `tests/main.test.js`, `tests/family.test.js` і `tests/widget.test.js`: перевірку `completed` прибрати (вона переходить до T010), «Помилка віджета» замінити на викинуту помилку
- [X] T007 Додати в `eWidget.js` пробну побудову (research.md R3): записи й сповіщення вимкнено, будуються всі розкладки, відповіді мережі зберігаються в пам'яті для наступного `build`; правило «тривоги не частіше ніж раз на хвилину» не порушується

**Checkpoint**: `tests/module.test.js` і всі попередні тести проходять, `tests/fixtures/medium-snapshot.json` не змінено, `tools/preview.js` працює

---

## Phase 3: User Story 1 - Зміни приходять самі (Priority: P1) 🎯 MVP

**Goal**: Опублікована зміна модуля з'являється на телефоні без вставляння коду

**Independent Test**: Із підставним GitHub віддати нову ревізію з іншим текстом і побачити новий віджет; повторити в межах 5 хвилин і переконатися, що запитів немає

### Tests for User Story 1

- [X] T008 [P] [US1] Створити `tests/helpers/load-loader.js`: виконує `eWidget-loader.js` з API із `scriptable-mock.js`, дозволяє задати константи `SETTINGS`, `CHECK_MINUTES`, `UPDATE_NOTICES`, `BRANCH`, спільні файли між запусками та підставний GitHub (ревізії, тексти модуля, збої, лічильник запитів за видом); має малий тестовий модуль за угодою та дозволяє взяти справжній `eWidget.js`
- [X] T009 [US1] Створити `tests/loader-update.test.js` за `specs/004-auto-update-loader/contracts/github-source.md` і розділом «Коли потрібна перевірка» в data-model.md: межі 60 і 5 хвилин, годинник назад, перший запуск; ревізія з Git і запасна з API; та сама ревізія не завантажує файл; нова ревізія з тим самим текстом не створює файла; нова версія видна в тому ж запуску; файл запитується за точною ревізією; у запитах немає параметра віджета й ключа; усі адреси HTTPS
- [X] T010 [US1] Доповнити `tests/loader-update.test.js`: справжній `eWidget.js` через `eWidget-loader.js` дає той самий віджет і ті самі сповіщення, що й прямий `build`, у віджеті та в застосунку; кожен із чотирьох розмірів показано своїм методом; `Script.complete` викликано завжди

### Implementation for User Story 1

- [X] T011 [US1] Створити `eWidget-loader.js` з константами із `specs/004-auto-update-loader/contracts/loader-behavior.md`, теку версій і читання та запис стану за `data-model.md: LoaderState.version`, `data-model.md: LoaderState.active`, `data-model.md: LoaderState.previous`, `data-model.md: LoaderState.checkedAt`, `data-model.md: LoaderState.seen`; назви файлів за `data-model.md: Version.file`
- [X] T012 [US1] Додати в `eWidget-loader.js` отримання ревізії двома способами й завантаження модуля за contracts/github-source.md; ревізія за `data-model.md: Version.revision`, номер із заголовка за `data-model.md: Version.version`; `checkedAt` записується до запиту
- [X] T013 [US1] Додати в `eWidget-loader.js` установлення нової версії (порівняння тексту, запис у файл з унікальною назвою, імпорт, пробна побудова, зміна стану) і показ активної версії за кроками 1–3 та 7 із contracts/loader-behavior.md

**Checkpoint**: `tests/loader-update.test.js` проходить. MVP працює, але ще не захищений від несправних версій: іншим людям не передавати

---

## Phase 4: User Story 2 - Невдале оновлення не ламає віджет (Priority: P1)

**Goal**: За будь-якого збою видно робочий віджет

**Independent Test**: По черзі подати кожну несправність із таблиці contracts/github-source.md і перервати запуск на кожному записі; щоразу показано збережену версію

### Tests for User Story 2

- [X] T014 [P] [US2] Створити `tests/loader-recovery.test.js`: 404, 429, HTML, завеликий, порожній і обрізаний файл (не стають `rejected`); синтаксична помилка, помилка імпорту, немає `build`, не віджет, помилка в пробі, `api=2` (стають `rejected`); відхилений текст у фоні не пробується, у застосунку пробується, інший текст установлюється; відкат у тому ж запуску; обидві версії не працюють зі зв'язком і без; відхилена версія не змінює файлів віджета й не надсилає його сповіщень
- [X] T015 [US2] Доповнити `tests/loader-recovery.test.js`: пошкоджений основний стан, обидва файли стану, зниклий файл версії; переривання після кожного запису на диск; дві перервані проби відхиляють версію у фоні; два запуски одночасно завершуються робочим станом, і жоден не видаляє файл іншого; файли старші за годину без посилань видаляються; диск не приймає запис
- [X] T016 [P] [US2] Створити `tests/loader-view.test.js`: обидві заглушки з contracts/loader-behavior.md у чотирьох розмірах, повторний запуск через 5 хвилин, посилання на скрипт, тексти вміщуються; сповіщення про невстановлене оновлення й відкат лише з `UPDATE_NOTICES: true`, про застарілий завантажувач усім; кожне беззвучне й одне на текст версії, зокрема за двох одночасних запусків

### Implementation for User Story 2

- [X] T017 [US2] Додати в `eWidget-loader.js` перевірку файлу за contracts/github-source.md і відхилення за `data-model.md: LoaderState.rejected`, `data-model.md: Rejection.print`, `data-model.md: Rejection.revision`, `data-model.md: Rejection.version`, `data-model.md: Rejection.reason`; синтаксис перевіряється до імпорту
- [X] T018 [US2] Додати в `eWidget-loader.js` облік перерваних проб за `data-model.md: LoaderState.trial`, `data-model.md: Trial.print`, `data-model.md: Trial.attempts` і таблицею переходів
- [X] T019 [US2] Додати в `eWidget-loader.js` відкат на попередню версію, позачергову перевірку, коли не працюють обидві, відновлення стану з копії, повторне читання перед записом і видалення зайвих файлів (research.md R5, R6)
- [X] T020 [US2] Додати в `eWidget-loader.js` заглушку для чотирьох розмірів і обидва сповіщення за contracts/loader-behavior.md; повтори стримує `data-model.md: LoaderState.noticed`

**Checkpoint**: `tests/loader-recovery.test.js`, `tests/loader-view.test.js` і всі попередні тести проходять

---

## Phase 5: User Story 5 - Безпечна публікація (Priority: P2)

**Goal**: Зміну видно на телефоні розробника до публікації, а непрохідні тести блокують злиття

**Independent Test**: Два екземпляри завантажувача з різними `BRANCH` показують різні версії; зміна `eWidget.js` без нового номера дає помилку тесту

### Tests for User Story 5

- [X] T021 [P] [US5] Створити `tests/version.test.js` (research.md R11): номер у заголовку `eWidget.js` дорівнює `VERSION` і має вигляд `X.XX`; якщо текст відрізняється від `origin/main:eWidget.js`, номер більший; без `origin/main` або без номера в ньому порівняння пропускається з поясненням; кінці рядків LF і CRLF вважаються однаковими
- [X] T022 [US5] Доповнити `tests/loader-update.test.js`: `BRANCH` з `/` у назві; окремі теки версій; спільні файли графіка не дають подвійних сповіщень; `main` не зачеплено

### Implementation for User Story 5

- [X] T023 [US5] Додати в `eWidget-loader.js` теку версій за назвою гілки та гілку в обох запитах ревізії за вступом data-model.md і contracts/github-source.md
- [X] T024 [P] [US5] Створити `.github/workflows/tests.yml`: завдання `tests` на Node 22 для запитів на злиття та push у `main`, повна історія Git, `node --test`, права лише на читання

**Checkpoint**: Тести проходять; навмисна зміна `eWidget.js` без нового номера дає зрозумілу помилку

---

## Phase 6: User Story 3 - Одноразовий перехід на завантажувач (Priority: P2)

**Goal**: Заміна вмісту скрипта зберігає параметри, дані й сповіщення

**Independent Test**: Стан і Keychain, створені версією з `main`, використовуються після переходу без повторного налаштування й зайвих сповіщень

### Tests for User Story 3

- [X] T025 [P] [US3] Створити `tests/loader-migration.test.js`: файли `ewidget-*.json`, Keychain і заплановані нагадування від попереднього скрипта лишаються чинними для обох міст; перший запуск не надсилає сповіщень; `SETTINGS` переживає оновлення модуля; нове поле `CONFIG` діє без заміни завантажувача; `eWidget-loader.js` у репозиторії має порожній `SETTINGS`, `BRANCH: "main"` і `UPDATE_NOTICES: false`

### Implementation for User Story 3

- [X] T026 [US3] Додати на початок `eWidget-loader.js` інструкцію, попередження про автоматичне оновлення коду й доступ до адреси та ключа, приклади `SETTINGS` у коментарях (FR-027); виправити в `eWidget-loader.js` та `eWidget.js` те, що виявить T025

**Checkpoint**: `tests/loader-migration.test.js` і всі попередні тести проходять

---

## Phase 7: User Story 4 - Видно, яка версія працює (Priority: P3)

**Goal**: Номер на середньому й квадратному віджетах, причина невдачі в журналі

**Independent Test**: На перегляді видно `черга 4.2 (v1.01)`, `група 3 (v1.01)` і `v1.01` у куті; журнал кожного виду результату збігається з угодою

### Tests for User Story 4

- [X] T027 [P] [US4] Доповнити `tests/version.test.js`: номер на середньому та квадратному для обох міст і на повідомленнях із відомим місцем; під час тривоги його немає; на екрані блокування немає ніколи; номер береться з `VERSION`
- [X] T028 [P] [US4] Доповнити `tests/layout.test.js`: найдовший підпис (`група` з довгим номером і версією) уміщується на найвужчому екрані, напис у куті не торкається кільця. У `tests/medium-unchanged.test.js` прибирати ` (vX.XX)` перед порівнянням; у `tests/small-widget.test.js` оновити очікувані кути
- [X] T029 [P] [US4] Доповнити `tests/loader-view.test.js`: усі рядки журналу з contracts/loader-behavior.md; у жодному рядку й сповіщенні немає параметра, адреси та ключа, навіть якщо їх містить текст помилки; причина не довша за 200 символів

### Implementation for User Story 4

- [X] T030 [US4] Показати номер версії в `eWidget.js`: шапка середнього після черги чи групи, лівий нижній кут квадратного, зокрема повідомлення (FR-024)
- [X] T031 [US4] Додати в `eWidget-loader.js` журнал і очищення причин за contracts/loader-behavior.md

**Checkpoint**: Усі тести проходять, `tests/fixtures/medium-snapshot.json` не змінено

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T032 [P] Оновити `README.md`: встановлення через `eWidget-loader.js`, перехід зі старого скрипта, перенесення `CONFIG` у `SETTINGS`, попередження з FR-027, номер версії, заміна завантажувача (розділ, який відкриває сповіщення), публікація, тестовий скрипт, скасування невдалої зміни
- [X] T033 [P] Оновити `EWIDGET.md`: структура файлів, `build`, пробна побудова, розташування номера, опис завантажувача, файли на пристрої
- [X] T034 Переглянути `node tools/preview.js` для всіх станів у двох темах, звірити номер версії на середньому та квадратному; запустити всі тести й перевірити `eWidget-loader.js` та `eWidget.js` на зайвий код
- [X] T035 👤 Опублікувати гілку й перевірити на iPhone тестовим скриптом за `specs/004-auto-update-loader/quickstart.md`, розділ 4: оновлення, несправні версії, `api=2`, режим польоту, заглушка, усі розміри. Після перевірки несправних версій повернути гілку до робочого стану. Не все перевірено на iPhone: `EWIDGET.md`, 18.5
- [X] T036 👤 Відкрити запит на злиття, дочекатися успішної перевірки `tests` і злити в `main`; після цього замінити звичайний скрипт за quickstart.md, розділ 3, і звірити віджети обох міст. Київ через завантажувач на iPhone не звірено
- [X] T037 👤 Увімкнути захист `main` за quickstart.md, розділ 5, і перевірити, що злиття з непрохідним тестом заблоковано. Правила звірено через API GitHub, непрохідний запит не створювали
- [X] T038 Позначити доробку завершеною в `specs/004-auto-update-loader/spec.md`, записавши в `EWIDGET.md`, що саме перевірено на iPhone, а що ні

---

## Dependencies & Execution Order

```text
Setup (T001–T002) → Foundational (T003–T007) → US1 (T008–T013) → US2 (T014–T020) ─┬─→ US5 (T021–T024) ─┐
                                                                                  ├─→ US3 (T025–T026) ─┼─→ Polish (T032–T038)
                                                                                  └─→ US4 (T027–T031) ─┘
```

- **T002** блокує все: від результату залежить спосіб імпорту.
- **US2** доповнює завантажувач з US1, тому не починається раніше.
- **US5**, **US3** і **US4** не залежать одна від одної за змістом, але всі змінюють `eWidget-loader.js`, тому виконуються по черзі. T027 доповнює файл, створений у T021.
- У кожній історії тести передують реалізації.
- T032 передує T036, бо сповіщення веде до розділу README. T035 → T036 → T037 → T038 строго по черзі.

### Parallel Opportunities

- US1: T008 окремо від решти; T009 і T010 після нього.
- US2: T014 і T016; T015 після T014 (той самий файл).
- US5: T021 і T024.
- US4: T027, T028 і T029.
- Polish: T032 і T033.

## Parallel Example

```text
US2:     tests/loader-recovery.test.js | tests/loader-view.test.js
US5:     tests/version.test.js | .github/workflows/tests.yml
US4:     tests/version.test.js | tests/layout.test.js | tests/loader-view.test.js
Polish:  README.md | EWIDGET.md
```

## Implementation Strategy

- **MVP**: Phase 1–3 (T001–T013): зміни приходять самі. Лише для власної перевірки.
- **Перше безпечне встановлення**: після Phase 5 (T024): відкат працює, і зміну можна показати з робочої гілки, не чіпаючи `main`.
- **Передавати іншим**: лише після T037, бо помилку в завантажувачі вони можуть виправити тільки вручну.
- **Поставка**: після кожного checkpoint запускаються всі тести; команда для комп'ютера без Node є в quickstart.md, розділ 2.
