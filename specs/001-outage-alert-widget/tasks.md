---

description: "Task list for the outage and air alert widget"
---

# Tasks: Віджет відключень світла та повітряних тривог

**Input**: Design documents from `specs/001-outage-alert-widget/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Включено, бо автоматичні тести передбачено затвердженим планом (research.md, R8). Тести історії пишуться до її реалізації й спершу мають не проходити.

**Organization**: Задачі згруповано за історіями користувача. Увесь робочий код міститься в одному файлі `Svitlo.if.widget.js`, тому задачі реалізації виконуються послідовно; паралельно можна писати лише окремі файли тестів та інструментів.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: можна виконувати паралельно (інший файл, немає незавершених залежностей)
- **[Story]**: історія користувача (US1–US4)
- Посилання виду `data-model.md: Entity.field` вказують на канонічне правило поля

## Phase 1: Setup

**Purpose**: Каркас скрипта й тестове середовище

- [X] T001 Створити `Svitlo.if.widget.js` із чотирма блоками (НАЛАШТУВАННЯ, ЛОГІКА, ДИЗАЙН, ЗАПУСК) і точкою входу, яка викликає `main()` лише без тестового об'єкта `__EWIDGET_TEST__`, а з ним експортує в нього внутрішні функції
- [X] T002 [P] Створити підставні API Scriptable в `tests/helpers/scriptable-mock.js`: `ListWidget`, стеки, текст, зображення, `DrawContext` із записом команд, `Path`, `Color`, `Font`, `LinearGradient`, `Request` із заданими відповідями, `FileManager`, `Keychain`, `Notification`, `Device`, `Script`, `URLScheme`, `args`, `config`
- [X] T003 [P] Створити приклади відповідей за contracts/external-apis.md у `tests/fixtures/schedule.js` і `tests/fixtures/alerts.js`: порожній список, один і два дні, лише завтра, черга відсутня, невідомий статус, інтервал до 24:00, зламані дані; тривоги Red, Yellow, обидві, без рівнів, без AIR, 429
- [X] T004 Створити `tests/helpers/load-widget.js`, який виконує `Svitlo.if.widget.js` в ізольованому контексті з підставними API, керованим часом і випадковістю та повертає внутрішні функції (залежить від T001, T002)
- [X] T005 [P] Додати згенерований `preview.html` до `.gitignore`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Час, налаштування, сховище й базові елементи, потрібні всім історіям

**⚠️ CRITICAL**: Історії починаються лише після завершення цієї фази

- [X] T006 [P] Написати тести часу в `tests/time.test.js`: Київ за іншого поясу телефона, запасна назва поясу, обидва переведення годинника, північ, формати `30хв`, `1г`, `3,5г`, `1г 30хв`
- [X] T007 [P] Написати тести налаштувань у `tests/settings.test.js`: `4.2`, `4,2`, `4.2;КЛЮЧ`, пробіли, порожнє та хибне значення, пріоритет джерел, відсутність ключа в журналі, URL і файлах
- [X] T008 Реалізувати київський час, арифметику дат і формати тривалостей у `Svitlo.if.widget.js` (research.md R4; contracts/widget-ui.md «Формати»)
- [X] T009 Реалізувати константи й збирання налаштувань у `Svitlo.if.widget.js` за `data-model.md: Settings.queue`, `data-model.md: Settings.alertsKey`, `data-model.md: Settings.regionId`, `data-model.md: Settings.themeColor`, `data-model.md: Settings.notifications`, `data-model.md: Settings.reminders`, `data-model.md: Settings.reminderMinutes`, `data-model.md: Settings.alertPreview`, `data-model.md: Settings.quietFrom`, `data-model.md: Settings.quietTo`; під час запуску з віджета зберігати ключ у Keychain
- [X] T010 Реалізувати в `Svitlo.if.widget.js` читання й запис JSON у локальній папці Documents (пошкоджений файл дорівнює відсутньому) та HTTP-запит із тайм-аутом і перевіркою коду відповіді без запису заголовків у журнал
- [X] T011 Реалізувати в `Svitlo.if.widget.js` палітру з `Color.dynamic`, градієнт шапки з `THEME_COLOR` і таблицю розмірів із найближчою шириною для невідомих екранів (research.md R2, R9; SVITLO_IF.md 8.1, 8.6)

**Checkpoint**: `node --test` проходить для часу й налаштувань; коміт і push

---

## Phase 3: User Story 1 - Графік відключень на сьогодні (Priority: P1) 🎯 MVP

**Goal**: Віджет показує поточний стан, найближче відключення та шкалу доби, працює без мережі й має зрозумілі екрани помилок

**Independent Test**: Стани S01, S02, S04, S07, S08 і «Зараз буде» у перегляді відповідають макетам і сценаріям US1 зі spec.md

### Tests for User Story 1

- [X] T012 [P] [US1] Написати тести розбору, 48 клітинок, періодів і суми в `tests/schedule.test.js` для всіх рядків таблиці відповідей у contracts/external-apis.md
- [X] T013 [P] [US1] Написати тести текстів і статусів у `tests/view.test.js`: сценарії US1 1–4 і 6–8, межі 16:44, 16:45, 17:15 і 17:16 для «Зараз буде», перехід через північ, «Можливо»
- [X] T014 [P] [US1] Написати тести кешу в `tests/state.test.js`: придатність, 24 години, північ без зв'язку, повторна спроба, підтвердження `[]` до і після 5 хвилин, збій між двома порожніми відповідями, запис і скидання скорочення
- [X] T015 [P] [US1] Написати тести складання віджета в `tests/widget.test.js`: S01, S02, S04, S07, S08, застарілий кеш, непередбачена помилка, непорожнє дерево в кожному стані

### Implementation for User Story 1

- [X] T016 [US1] Реалізувати запит і розбір графіка в `Svitlo.if.widget.js` за contracts/external-apis.md та `data-model.md: DaySchedule.date`, `data-model.md: DaySchedule.cells`, `data-model.md: DaySchedule.published`, `data-model.md: DaySchedule.sourceAt`
- [X] T017 [US1] Реалізувати періоди, суму годин і тривалості в `Svitlo.if.widget.js` за `data-model.md: Period.start`, `data-model.md: Period.end`, `data-model.md: Period.state`
- [X] T018 [US1] Реалізувати кеш у `Svitlo.if.widget.js` за `data-model.md: ScheduleCache.version`, `data-model.md: ScheduleCache.queue`, `data-model.md: ScheduleCache.today`, `data-model.md: ScheduleCache.tomorrow`, `data-model.md: ScheduleCache.checkedAt`, `data-model.md: ScheduleCache.missingSince`, зокрема підтвердження зникнення графіка (FR-009a)
- [X] T019 [US1] Реалізувати виявлення скороченого відключення в `Svitlo.if.widget.js` за `data-model.md: ScheduleCache.shortening`, `data-model.md: OutageShortening.date`, `data-model.md: OutageShortening.oldEnd`, `data-model.md: OutageShortening.newEnd`, `data-model.md: OutageShortening.detectedAt`
- [X] T020 [US1] Реалізувати модель вигляду в `Svitlo.if.widget.js`: статус за таблицею PowerStatus у data-model.md, заголовок із відліком, основний період, «Потім …», позначки «завтра» і «до завтра» (SVITLO_IF.md 7.2; тексти за contracts/widget-ui.md)
- [X] T021 [US1] Реалізувати малювання однієї шкали в `Svitlo.if.widget.js`: 48 кубиків, маркер, лінійка, підписи без накладання (SVITLO_IF.md розділ 9); підписи окремим шаром із тонуванням за темою
- [X] T022 [US1] Реалізувати випадковий симетричний орнамент у `Svitlo.if.widget.js` (SVITLO_IF.md 8.5)
- [X] T023 [US1] Скласти у `Svitlo.if.widget.js` шапку, основний блок і шкалу для S01, S02, S04 за contracts/widget-ui.md із гнучкими відступами
- [X] T024 [US1] Скласти у `Svitlo.if.widget.js` екрани S07, S08 (перенос рядків замість обрізання), «Немає графіка на сьогодні» і «Помилка віджета»
- [X] T025 [US1] Реалізувати `main()` у `Svitlo.if.widget.js`: віджет або перегляд, дотик через URL скрипта з чергою, наступне оновлення для графіка, перехоплення помилок (research.md R3, R7)
- [X] T026 [US1] Створити `tools/preview.js`, який із підставних API будує `preview.html` зі станами S01, S02, S04, S07, S08, «Зараз буде» у двох темах; зробити знімок у браузері та виправити розбіжності з `black_preview.PNG` і `white_preview.PNG`

**Checkpoint**: US1 працює самостійно; усі тести проходять; коміт і push

---

## Phase 4: User Story 2 - Повітряна тривога у віджеті (Priority: P2)

**Goal**: Шапка показує ракетну або дронову небезпеку й час оголошення, не заважаючи графіку

**Independent Test**: `ALERT_PREVIEW` для `red` і `yellow` відтворює S09 і S11 у двох темах; сценарії US2 проходять на підставних відповідях

### Tests for User Story 2

- [X] T027 [P] [US2] Написати тести тривог у `tests/alerts.test.js`: рівні та пріоритет, найраніший час, скасування, запит без ключа, ліміт 60 секунд, очікування після 429, збій на 14-й і 16-й хвилині, збій без попередньої тривоги, незалежність графіка
- [X] T028 [P] [US2] Написати тести вигляду тривоги в `tests/alert-widget.test.js`: S09, S11, «Перевірено ГГ:ХХ», примусовий перегляд, відсутність ключа в дереві віджета

### Implementation for User Story 2

- [X] T029 [US2] Реалізувати запит, розбір і стан тривог у `Svitlo.if.widget.js` за contracts/external-apis.md та `data-model.md: AlertState.level`, `data-model.md: AlertState.announcedAt`, `data-model.md: AlertState.successAt`, `data-model.md: AlertState.nextRequestAt`; запускати паралельно з графіком
- [X] T030 [US2] Намалювати значки ракети й дрона в `Svitlo.if.widget.js`; кольори дрона уточнено в T051 (SVITLO_IF.md 8.2; research.md R2)
- [X] T031 [US2] Додати у `Svitlo.if.widget.js` шапку тривоги, непідтверджену тривогу й кольори основного часу за contracts/widget-ui.md
- [X] T032 [US2] Додати у `Svitlo.if.widget.js` інтервали оновлення з ключем тривог: 5 хвилин звичайно, 2 хвилини під час тривоги, не раніше дозволеного запиту (research.md R7)
- [X] T033 [US2] Додати S09, S11 і непідтверджену тривогу до `tools/preview.js`, звірити знімок із макетами та виправити розбіжності

**Checkpoint**: US1 і US2 працюють; усі тести проходять; коміт і push

---

## Phase 5: User Story 3 - Графік на завтра і зміни графіка (Priority: P3)

**Goal**: Видно графік на завтра та будь-яку зміну сьогоднішніх інтервалів

**Independent Test**: Два послідовні набори даних відтворюють S03, S05, S06 і перенесення без зміни суми

### Tests for User Story 3

- [X] T034 [P] [US3] Написати тести змін у `tests/change.test.js`: перший запуск, зміна суми, перенесення, нова дата з відомим і невідомим учорашнім «завтра», зникнення позначки опівночі, поява графіка після `[]`
- [X] T035 [P] [US3] Написати тести вигляду в `tests/tomorrow-widget.test.js`: S03, S05, S06, S10, S12, невідоме завтра, пріоритет другого рядка шапки

### Implementation for User Story 3

- [X] T036 [US3] Реалізувати виявлення змін у `Svitlo.if.widget.js` за `data-model.md: ScheduleCache.change`, `data-model.md: ScheduleChange.date`, `data-model.md: ScheduleChange.fromHours`, `data-model.md: ScheduleChange.changedAt`
- [X] T037 [US3] Додати у `Svitlo.if.widget.js` дві шкали зі спільною лінійкою та режим «Сьогодні та завтра без відключень» (SVITLO_IF.md розділ 9)
- [X] T038 [US3] Додати у `Svitlo.if.widget.js` другий рядок шапки за пріоритетом і закреслену попередню суму (FR-012, FR-013)
- [X] T039 [US3] Додати S03, S05, S06, S10, S12 до `tools/preview.js`, звірити знімок із макетами та виправити розбіжності

**Checkpoint**: Усі 12 станів відповідають макетам; усі тести проходять; коміт і push

---

## Phase 6: User Story 4 - Сповіщення про світло (Priority: P4)

**Goal**: Сповіщення про зміни та вчасні нагадування без дублікатів

**Independent Test**: Два послідовні запуски з підставними даними дають рівно очікувані сповіщення та список запланованих нагадувань

### Tests for User Story 4

- [X] T040 [P] [US4] Написати тести в `tests/notifications.test.js`: кожен рядок таблиці сповіщень contracts/widget-ui.md, повторний запуск без дубліката, перший запуск, вимкнені налаштування, межі 22:59, 23:00, 06:59 і 07:00, скасування застарілих, збереження чужих сповіщень, відсутній дозвіл

### Implementation for User Story 4

- [X] T041 [US4] Реалізувати у `Svitlo.if.widget.js` сповіщення про зміни на сьогодні, завтра та поточне відключення; спершу зберігати новий стан, потім надсилати (FR-020, FR-021; research.md R6)
- [X] T042 [US4] Реалізувати у `Svitlo.if.widget.js` планування нагадувань за розділом «Reminder» у data-model.md: сталі ідентифікатори, видалення лише власних застарілих, час доставки за `data-model.md: Settings.reminderMinutes`
- [X] T043 [US4] Додати у `Svitlo.if.widget.js` вибір звуку за часом доставки згідно з `data-model.md: Settings.quietFrom` і `data-model.md: Settings.quietTo`
- [X] T044 [US4] Під'єднати сповіщення до `main()` у `Svitlo.if.widget.js` так, щоб їхній збій не заважав показу віджета

**Checkpoint**: Усі історії працюють; усі тести проходять; коміт і push

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T045 [P] Написати в `README.md` інструкцію: встановлення, параметр `4.2;КЛЮЧ`, перевірка номера черги, налаштування, запуск тестів, застереження щодо тривог
- [X] T046 [P] Додати наскрізний тест `tests/main.test.js`: від запиту до готового віджета, паралельність запитів, найгірший збій обох сервісів, ключ не з'являється в журналі, файлах чи URL
- [X] T047 Перевірити всі стани на розмірах 329×155, 338×158, 344×162, 360×169 і 364×170 через `tools/preview.js` та усунути обрізання й накладання у `Svitlo.if.widget.js`
- [X] T048 Звірити результат зі сценаріями `specs/001-outage-alert-widget/quickstart.md` та живою відповіддю API графіка; записати в `specs/001-outage-alert-widget/contracts/external-apis.md`, чи підтверджено непорожній формат
- [X] T049 Користувачу: перевірити готовий віджет на iPhone за розділами 3–4 `specs/001-outage-alert-widget/quickstart.md`, зокрема тривоги з власним ключем; виправити знайдене у `Svitlo.if.widget.js`

**Checkpoint**: Після підтвердження користувача гілка зливається в `main`

---

## Phase 8: Зауваження після перевірки на iPhone

- [X] T050 Усунути зсув вмісту й обрізання шапки, поставити індикатор під значком стану, вирівняти поля в `Svitlo.if.widget.js`; додати `tests/layout.test.js` і мінімальний відступ iOS до `tools/preview.js` (research.md R10)
- [X] T051 Підняти шкалу, опустити «До кінця дня без відключень», прибрати «в» і збільшити «Оголошено ГГ:ХХ», зробити чорний значок дрона в обох темах у `Svitlo.if.widget.js` (contracts/widget-ui.md «Розкладка»)
- [X] T052 Привести `SVITLO_IF.md` і документи в `specs/001-outage-alert-widget/` у відповідність до готового віджета

---

## Dependencies & Execution Order

```text
Setup (T001–T005) → Foundational (T006–T011) → US1 (T012–T026)
                                                 ├─→ US2 (T027–T033) ─┐
                                                 ├─→ US3 (T034–T039) ─┼─→ Polish (T045–T049) → Зауваження (T050–T052)
                                                 └─→ US4 (T040–T044) ─┘
```

- **US1** потребує лише основи.
- **US2** використовує розкладку US1, але не US3 чи US4.
- **US3** використовує кеш і шкалу US1. Стани S10 і S12 у T035 і T039 потребують також US2.
- **US4** використовує кеш US1. Сповіщення про зміни (T041) потребують T036 з US3; нагадування (T042–T043) від US3 не залежать.
- Рекомендований порядок: US1 → US2 → US3 → US4.

### Within Each User Story

Тести → дані та стан → модель вигляду → малювання → складання → перегляд.

### Parallel Opportunities

- Setup: T002, T003, T005 незалежно від T001.
- Foundational: T006 і T007.
- US1: T012–T015; US2: T027–T028; US3: T034–T035.
- Polish: T045 і T046.
- Задачі, що змінюють `Svitlo.if.widget.js`, паралельно не виконуються.

## Parallel Example

```text
US1: tests/schedule.test.js | tests/view.test.js | tests/state.test.js | tests/widget.test.js
US2: tests/alerts.test.js | tests/alert-widget.test.js
US3: tests/change.test.js | tests/tomorrow-widget.test.js
US4: лише tests/notifications.test.js; паралельних задач немає
```

## Implementation Strategy

- **MVP**: Phase 1–3 (T001–T026) дають робочий віджет із графіком.
- **Поставка**: за рішенням користувача реалізуються всі історії одразу; після кожного checkpoint виконуються всі тести, коміт і push.
- **Перевірка на iPhone**: один раз, для готового віджета (T049).
