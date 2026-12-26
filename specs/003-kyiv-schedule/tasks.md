---

description: "Task list for the Kyiv schedule, address lookup and emergency shutdowns"
---

# Tasks: Графік відключень для Києва

**Input**: Design documents from `specs/003-kyiv-schedule/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/kyiv-api.md, contracts/widget-behavior.md, quickstart.md

**Tests**: Включено, бо план передбачає автоматичні тести. Тести пишуться до реалізації й спершу мають не проходити.

**Organization**: Задачі згруповано за історіями користувача. Весь робочий код міститься в `eWidget.js`, тому задачі реалізації виконуються послідовно.

**Порядок**: US1 і US2 мають однаковий пріоритет P1. US2 іде першою, бо захищає вже встановлені віджети й дає основу для Києва.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: можна виконувати паралельно (інший файл, немає незавершених залежностей)
- **[Story]**: історія користувача (US1–US4)
- Посилання виду `data-model.md: Entity.field` вказують на канонічне правило в `specs/003-kyiv-schedule/data-model.md`

## Phase 1: Setup

**Purpose**: Відповіді київського сервісу для тестів

- [X] T001 [P] Створити `tests/fixtures/kyiv.js`: відповіді `/streets`, `/houses`, `/group` для трьох статусів, `{group: null}` і хибних даних за `specs/003-kyiv-schedule/contracts/kyiv-api.md`; функцію `respond`, яка розбирає URL, рахує запити за видом і дозволяє задати різні id для різних `q` (research.md R3). Адреси лише громадські: Хрещатик, бульвар Шевченка

**Checkpoint**: Усі наявні тести проходять

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Місце замість черги в усьому скрипті без зміни поведінки

**⚠️ CRITICAL**: Історії починаються лише після завершення цієї фази

- [X] T002 [P] Створити `tests/place.test.js`: таблиця параметрів із `specs/003-kyiv-schedule/contracts/widget-behavior.md` (місто, значення, ключ, роздільники `;` і `|`), `42` і `4.2.1` як адреси, порожня перша частина з `GROUP` і без неї, пріоритет джерел, URL дотику обох міст, запуск із застосунку через Keychain
- [X] T003 Додати в `eWidget.js` розбір параметра й об'єкт місця за `data-model.md: Place.city`, `data-model.md: Place.value`, `data-model.md: Place.id`, `data-model.md: Place.regionId`; `readSettings` і `scriptUrl` працюють із місцем; у `CONFIG` додати `ALERTS_REGION_ID_KYIV` (research.md R2, R9, R10)
- [X] T004 Замінити в `eWidget.js` параметр `queue` на місце у завантаженні, кеші, сповіщеннях, тривогах і всіх розкладках; підписи й посилання брати з однієї таблиці міст за розділом «Підписи» в contracts/widget-behavior.md

**Checkpoint**: `tests/place.test.js` і всі попередні тести проходять, зразок `tests/fixtures/medium-snapshot.json` не змінено

---

## Phase 3: User Story 2 - Івано-Франківськ працює як раніше (Priority: P1)

**Goal**: Наявні віджети не помічають оновлення, а нагадування різних місць не заважають одне одному

**Independent Test**: Віджет `12.3; КЛЮЧ` зі старими файлами й нагадуваннями поводиться як до оновлення

### Tests for User Story 2

- [X] T005 [P] [US2] Доповнити `tests/state.test.js`: файл стану попередньої версії без нових полів лишається чинним, його назва й `queue` не змінилися, перше оновлення не надсилає зайвих сповіщень
- [X] T006 [P] [US2] Доповнити `tests/notifications.test.js`: нагадування іншого місця лишаються, власні застарілі видаляються, ідентифікатори для черги незмінні (FR-024)

### Implementation for User Story 2

- [X] T007 [US2] Обмежити `syncReminders` у `eWidget.js` нагадуваннями власного місця (research.md R8; розділ «Reminder» у data-model.md)

**Checkpoint**: Івано-Франківськ працює без змін; усі тести проходять

---

## Phase 4: User Story 1 - Графік за київською адресою (Priority: P1) 🎯 MVP

**Goal**: Адреса в параметрі дає графік, групу й тривоги Києва в усіх розмірах

**Independent Test**: Параметр `вул. Хрещатик, 12; КЛЮЧ` дає «Київ», «група 1» і графік із підставних відповідей; друге оновлення робить один запит

### Tests for User Story 1

- [X] T008 [P] [US1] Створити `tests/kyiv-address.test.js`: форми адреси (кома, пробіл, тип на початку, в кінці й відсутній, порядок слів, апострофи, латинські двійники, `1-й … 5`, `10/Б`, `12 Б`, `ввод N`), однаковий `Place.id` для різних форм, точний набір слів, обрізаний список із 20 рядків, збіг `10` але не `10А`
- [X] T009 [US1] Додати до `tests/kyiv-address.test.js` підтвердження адреси: дві однакові групи, більшість із трьох, суперечність без показу чужого графіка (SC-009), `{group: null}` і зміна групи для збереженої пари, один запит під час звичайного оновлення, відсутність адреси в журналі та ідентифікаторах сповіщень (FR-011)
- [X] T010 [P] [US1] Створити `tests/kyiv-schedule.test.js`: `Definite` та інші типи, порожній `off`, хибні інтервали, невідомий статус, застаріла дата з повтором `t` у мс, потрібний день у `tomorrow`, `WaitingForSchedule` сьогодні й завтра, перша поява графіка на сьогодні без «Графік змінено», кеш без зв'язку, тривоги регіону Києва, чотири розміри з підписами групи

### Implementation for User Story 1

- [X] T011 [US1] Реалізувати в `eWidget.js` нормалізацію й розбір адреси за `data-model.md: ParsedAddress.type`, `data-model.md: ParsedAddress.words`, `data-model.md: ParsedAddress.house` та відбиток для `data-model.md: Place.id` (research.md R4, R5)
- [X] T012 [US1] Реалізувати в `eWidget.js` пошук вулиці й будинку за contracts/kyiv-api.md та research.md R4, R5; невдача дає помилку з `data-model.md: AddressProblem.kind` і, де потрібно, `data-model.md: AddressProblem.options`; журнал без адреси та URL
- [X] T013 [US1] Реалізувати в `eWidget.js` підтвердження двома фрагментами назви та збереження `data-model.md: ResolvedAddress.street`, `data-model.md: ResolvedAddress.house`, `data-model.md: ResolvedAddress.group` з повторним визначенням (research.md R3)
- [X] T014 [US1] Винести в `eWidget.js` спільне заповнення клітинок із `buildCells` на хвилини й стан та реалізувати розбір `/group` із вибором дня за датою, повтором запиту й `data-model.md: DaySchedule.unknown` (research.md R6); статус `EmergencyShutdowns` до T021 вважати помилкою
- [X] T015 [US1] Під'єднати в `eWidget.js` київське джерело до `loadSchedule` і `mergeSchedule`: `data-model.md: ScheduleCache.group`, пропуск порівнянь і нагадувань для дня `unknown`, кеш за збою або проблеми з адресою, повідомлення «Немає графіка на сьогодні»
- [X] T016 [US1] Додати стани Києва (світло є, відключення, можливе, графіка немає, тривога) для чотирьох розмірів у `tools/preview-states.js` і підставні відповіді Києва в `tools/preview.js`; виправити обрізання підписів у `eWidget.js`

**Checkpoint**: Київський віджет показує звичайний графік; усі тести проходять

---

## Phase 5: User Story 3 - Екстрені відключення в Києві (Priority: P2)

**Goal**: Зрозумілий вигляд режиму, одне сповіщення про початок і одне про повернення графіка

**Independent Test**: 10 оновлень у режимі, потім звичайний графік: E01–E06 у перегляді та рівно два сповіщення

### Tests for User Story 3

- [X] T017 [P] [US3] Створити `tests/emergency.test.js`, частина «стан»: режим із першої відповіді, лише сьогодні, лише завтра, відкидання вже відомого завтра, вихід без «Графік змінено» й закресленої суми, кеш режиму без зв'язку
- [X] T018 [US3] Додати до `tests/emergency.test.js` частину «сповіщення»: одне на 10 оновлень і 4 розміри, повернення з відключеннями та без них, очікування графіка й перехід через північ (FR-021a), повторний початок, видалення нагадувань, вимкнені сповіщення, тихі години
- [X] T019 [US3] Додати до `tests/emergency.test.js` частину «вигляд»: E01–E06 за contracts/widget-behavior.md, жодного часу, відліку, «Завтра» та «Є світло»
- [X] T020 [P] [US3] Доповнити `tests/layout.test.js`: тексти E01–E06 вміщаються на всіх екранах із таблиці розмірів

### Implementation for User Story 3

- [X] T021 [US3] Додати в `eWidget.js` обробку `EmergencyShutdowns`: `data-model.md: DaySchedule.emergency`, відкидання завтра поза `confirmDay`, пропуск порівнянь (research.md R7)
- [X] T022 [US3] Додати в `eWidget.js` переходи `data-model.md: ScheduleCache.emergencyNotified` і два сповіщення за розділом «Нові сповіщення» в contracts/widget-behavior.md; у режимі бажаний список нагадувань порожній
- [X] T023 [US3] Додати в `eWidget.js` ознаку режиму до `buildView` і вигляд E01, E02 середнього віджета
- [X] T024 [US3] Додати в `eWidget.js` вигляд E03 квадратного, E04, E05 прямокутного та E06 маленького віджетів
- [X] T025 [US3] Додати E01–E06 до `tools/preview-states.js`, переглянути у двох темах і виправити знайдене в `eWidget.js`

**Checkpoint**: Режим показано й озвучено правильно; усі тести проходять

---

## Phase 6: User Story 4 - Зрозуміла підказка для неточної адреси (Priority: P3)

**Goal**: Кожна проблема з адресою має своє повідомлення в кожному розмірі

**Independent Test**: Кожен рядок таблиці «Повідомлення» з contracts/widget-behavior.md відтворюється відповідним параметром

### Tests for User Story 4

- [X] T026 [US4] Додати до `tests/kyiv-address.test.js` таблицю повідомлень для кожного `AddressProblem.kind` у чотирьох розмірах; збій зв'язку не дає «не знайдено»; за наявного кешу показується графік; підказка за порожнього параметра
- [X] T027 [P] [US4] Доповнити `tests/layout.test.js` найдовшими підказками та варіантами назв вулиць

### Implementation for User Story 4

- [X] T028 [US4] Реалізувати в `eWidget.js` повідомлення за `data-model.md: AddressProblem.kind` і `data-model.md: AddressProblem.options` для середнього, квадратного та віджетів екрана блокування; оновити підказку «Місця немає» і відповідні очікування в `tests/widget.test.js`, `tests/small-widget.test.js`, `tests/lock-widget.test.js`
- [X] T029 [US4] Додати стани підказок до `tools/preview-states.js` і виправити обрізання в `eWidget.js`

**Checkpoint**: Усі історії працюють; усі тести проходять

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T030 Додати до `tests/shared-state.test.js` віджети обох міст на одному телефоні: окремі дані, сповіщення й нагадування, не більше одного запиту тривог на хвилину для кожного регіону; чотири розміри з різними формами однієї адреси дають одне сповіщення (FR-024); виправити знайдене в `eWidget.js`
- [X] T031 [P] Оновити `README.md`: обидва міста, приклади параметра, ввід і район, екстрені відключення, порада звірити групу із сайтом, `ALERTS_REGION_ID_KYIV`
- [X] T032 [P] Оновити `EWIDGET.md`: прибрати позначку «ще не реалізовано», привести розділи 1, 4, 6, 7, 11, 14–17 у відповідність до коду
- [X] T033 Запустити `node --test` і `tools/preview.js` на екранах 375×812, 390×844, 402×874, 414×896 і 440×956; виконати один живий запит громадської адреси з комп'ютера; записати результат сценаріїв у `specs/003-kyiv-schedule/quickstart.md`
- [X] T034 Користувачу: перевірити на iPhone за розділом 2 і сценаріями 2, 11, 12, 15–17 у `specs/003-kyiv-schedule/quickstart.md`, зокрема звірити групу із сайтом і тривоги Києва; виправити знайдене в `eWidget.js`

**Checkpoint**: Після підтвердження користувача зміни готові до злиття в `main`

---

## Dependencies & Execution Order

```text
Setup (T001) → Foundational (T002–T004) → US2 (T005–T007) → US1 (T008–T016) ─┬─→ US3 (T017–T025) ─┐
                                                                             └─→ US4 (T026–T029) ─┴─→ Polish (T030–T034)
```

- **US2** перевіряється без решти історій.
- **US1** потребує місця з T003–T004; T007 потрібна, щоб два міста не скасовували нагадування.
- **US3** і **US4** потребують джерела з US1, але не одна одної. Обидві змінюють `eWidget.js`, тому виконуються по черзі.
- У кожній історії тести передують реалізації.

### Parallel Opportunities

- Setup і Foundational: T001 і T002 (різні файли).
- US2: T005 і T006.
- US1: T008 і T010; T009 після T008 (той самий файл).
- US3: T017 і T020; T018, T019 після T017.
- US4: T026 і T027.
- Polish: T031 і T032.

## Parallel Example

```text
Start:   tests/fixtures/kyiv.js | tests/place.test.js
US2:     tests/state.test.js | tests/notifications.test.js
US1:     tests/kyiv-address.test.js | tests/kyiv-schedule.test.js
US3:     tests/emergency.test.js | tests/layout.test.js
US4:     tests/kyiv-address.test.js | tests/layout.test.js
Polish:  README.md | EWIDGET.md
```

## Implementation Strategy

- **MVP**: Phase 1–4 (T001–T016): обидва міста зі звичайним графіком.
- **Перше корисне встановлення в Києві**: після Phase 5 (T025), бо 2026-12-26 там діють екстрені відключення, а MVP їх ще не показує.
- **Поставка**: далі підказки, спільна перевірка й документація. Після кожного checkpoint запускаються всі тести.
- **Перевірка на iPhone**: один раз, наприкінці (T034).
