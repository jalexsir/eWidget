---

description: "Task list for the square and lock screen widgets"
---

# Tasks: Квадратний віджет і віджет екрана блокування

**Input**: Design documents from `specs/002-compact-widgets/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/widget-sizes.md, quickstart.md

**Tests**: Включено, бо план передбачає автоматичні тести. Тести пишуться до реалізації й спершу мають не проходити.

**Organization**: Задачі згруповано за історіями користувача. Весь робочий код міститься в `Svitlo.if.widget.js`, тому задачі реалізації виконуються послідовно.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: можна виконувати паралельно (інший файл, немає незавершених залежностей)
- **[Story]**: історія користувача (US1–US3)
- Посилання виду `data-model.md: Entity.field` вказують на канонічне правило в `specs/002-compact-widgets/data-model.md`

## Phase 1: Setup

**Purpose**: Тестове середовище для нових розмірів і захист середнього віджета від змін

- [X] T001 Доповнити підставні API в `tests/helpers/scriptable-mock.js`: опція `family` для `config.widgetFamily`, `config.runsInAccessoryWidget`, методи `presentSmall` і `presentAccessoryCircular` із записом показаного розміру, властивість `addAccessoryWidgetBackground`
- [X] T002 [P] Зафіксувати вигляд середнього віджета до змін у `tests/medium-unchanged.test.js`: порівняння дерева кожного стану з `tools/preview-states.js` зі збереженим зразком `tests/fixtures/medium-snapshot.json`, створеним із поточного коду (FR-004)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Вибір розміру, спільна модель і безпечний спільний стан

**⚠️ CRITICAL**: Історії починаються лише після завершення цієї фази. Спільний стан тут, бо вже другий віджет може дублювати сповіщення.

- [X] T003 [P] Написати тести вибору розміру в `tests/family.test.js`: кожен рядок таблиці WidgetFamily, розмір з URL, хибне значення, непідтримувані розміри без мережевих запитів, `size` без ключа в URL дотику
- [X] T004 [P] Написати тести спільного стану в `tests/shared-state.test.js`: два запуски, чиї відповіді графіка надходять одночасно, дають одну подію; однакова зміна дає однаковий ідентифікатор, різні зміни різні; паралельні запуски роблять один запит тривог; збій запиту тривог не скидає попередню тривогу
- [X] T005 [P] Доповнити `tests/view.test.js` полями моделі: `title`, `countdown`, `nextChange`, `soon` для світла, відключення, «завтра», «до завтра», кінця доби та відсутності відключень
- [X] T006 Реалізувати в `Svitlo.if.widget.js` визначення розміру за таблицею WidgetFamily у data-model.md, поле `PREVIEW_SIZE` у `CONFIG`, параметр `size` в URL дотику та показ відповідного перегляду (research.md R1, R8)
- [X] T007 Доповнити `buildView` у `Svitlo.if.widget.js` полями `data-model.md: View.title`, `data-model.md: View.countdown`, `data-model.md: View.nextChange`, `data-model.md: View.soon`, не змінюючи наявних полів
- [X] T008 Зробити спільний стан безпечним у `Svitlo.if.widget.js` за розділами «Порядок роботи зі спільним станом» та «Ідентифікатор сповіщення про зміну» в data-model.md (research.md R7)
- [X] T009 Додати в `Svitlo.if.widget.js` повідомлення для непідтримуваних розмірів, зокрема один рядок для `accessoryInline` (contracts/widget-sizes.md «Непідтримувані розміри»)

**Checkpoint**: Усі наявні й нові тести проходять, `tests/medium-unchanged.test.js` не показує різниці

---

## Phase 3: User Story 1 - Квадратний віджет на головному екрані (Priority: P1) 🎯 MVP

**Goal**: Стан світла, найближче відключення, відлік і шкала на сьогодні у малому віджеті

**Independent Test**: Стани Q01–Q09 у перегляді відповідають contracts/widget-sizes.md у двох темах; стан і час збігаються із середнім віджетом

### Tests for User Story 1

- [X] T010 [P] [US1] Написати тести станів Q01–Q09 у `tests/small-widget.test.js`: обов'язкові тексти, відсутність суми, «Змінено», «Завтра» і «Потім …», кольори часу під час тривоги, збіг статусу й періоду із середнім віджетом (FR-003)
- [X] T011 [P] [US1] Доповнити `tests/layout.test.js` квадратним розміром: найменша ширина й висота вмісту на екранах 155–170, поля від 12, діод під значком стану

### Implementation for User Story 1

- [X] T012 [US1] Узагальнити шкалу в `Svitlo.if.widget.js`: ширина, поля та крок підписів 3 або 6 годин параметрами; для середнього віджета значення лишаються ті самі
- [X] T013 [US1] Скласти у `Svitlo.if.widget.js` шапку квадратного віджета: звичайну, тривоги та непідтвердженої тривоги (contracts/widget-sizes.md Q01, Q05–Q07)
- [X] T014 [US1] Скласти у `Svitlo.if.widget.js` основний блок: назва, час, відлік, шкала на сьогодні; стан без відключень із малим орнаментом (Q01–Q04; research.md R6)
- [X] T015 [US1] Скласти у `Svitlo.if.widget.js` екрани повідомлень квадратного віджета з переносом рядків (Q08, Q09)
- [X] T016 [US1] Додати розділ квадратного віджета до `tools/preview.js` і `tools/preview-states.js`, зробити знімок у двох темах, усунути обрізання й несиметричність

**Checkpoint**: Квадратний віджет працює самостійно; усі тести проходять

---

## Phase 4: User Story 2 - Найменший віджет екрана блокування (Priority: P2)

**Goal**: Кругла шкала доби, значок стану й час зміни на екрані блокування

**Independent Test**: Стани C01–C09 у перегляді розрізняються у відтінках сірого й відповідають contracts/widget-sizes.md

### Tests for User Story 2

- [X] T017 [P] [US2] Написати тести в `tests/circular-widget.test.js`: стани C01–C09, 48 поділок і їхні стилі, кут позначки о 00:00, 06:00 і 18:00, окремі відключення по 30 хвилин, лише непрозорі відтінки сірого, усі точки в межах круга на розмірах 72 і 76

### Implementation for User Story 2

- [X] T018 [US2] Доповнити в `Svitlo.if.widget.js` таблицю розмірів діаметром круглого віджета (research.md R2)
- [X] T019 [US2] Намалювати в `Svitlo.if.widget.js` кільце доби та позначку часу за `data-model.md: RingSegment.slot`, `data-model.md: RingSegment.angle`, `data-model.md: RingSegment.style` (research.md R3–R5)
- [X] T020 [US2] Намалювати в `Svitlo.if.widget.js` центр: контури блискавки, перекресленої блискавки, знака питання, наявні ракету й дрон, а під ними час, «зараз» або нічого (C01–C07)
- [X] T021 [US2] Скласти у `Svitlo.if.widget.js` круглий віджет одним зображенням із `addAccessoryWidgetBackground` та короткими повідомленнями без кільця (C08, C09)
- [X] T022 [US2] Додати розділ круглого віджета на темному, світлому й строкатому тлі до `tools/preview.js` і `tools/preview-states.js`, зробити знімок і виправити нерозбірливі місця

**Checkpoint**: Обидва нові розміри працюють; усі тести проходять

---

## Phase 5: User Story 3 - Кілька віджетів одночасно (Priority: P3)

**Goal**: Три віджети разом не дублюють сповіщень і запитів та показують те саме

**Independent Test**: Одночасний запуск трьох розмірів зі спільними файлами після зміни графіка дає одне сповіщення й один запит тривог

### Tests for User Story 3

- [ ] T023 [US3] Доповнити `tests/shared-state.test.js` наскрізними сценаріями трьох розмірів: послідовне й одночасне оновлення, однакові стан, період і тривога, нагадування без дублікатів, «Змінено» в середньому віджеті після того, як зміну першим помітив інший розмір

### Implementation for User Story 3

- [ ] T024 [US3] Усунути в `Svitlo.if.widget.js` розбіжності, знайдені в T023, зокрема повторне планування нагадувань під час одночасних запусків

**Checkpoint**: Усі історії працюють разом

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T025 [P] Доповнити `README.md`: встановлення квадратного віджета й віджета екрана блокування, `PREVIEW_SIZE`, що означає кругла шкала
- [ ] T026 [P] Доповнити `SVITLO_IF.md` новими розмірами й функціями та прибрати обмеження «лише середній» у `specs/001-outage-alert-widget/spec.md` з посиланням на `specs/002-compact-widgets/spec.md`
- [ ] T027 Перевірити всі розміри через `tools/preview.js` на екранах 375×812, 390×844, 402×874, 414×896 і 440×956 та усунути обрізання у `Svitlo.if.widget.js`
- [ ] T028 Пройти сценарії `specs/002-compact-widgets/quickstart.md`, які можна виконати на комп'ютері, і записати там результат
- [ ] T029 Користувачу: перевірити квадратний і круглий віджети на iPhone за розділами 2–3 `specs/002-compact-widgets/quickstart.md`, надіслати скриншоти; виправити знайдене у `Svitlo.if.widget.js`

**Checkpoint**: Після підтвердження користувача гілка зливається в `main`

---

## Dependencies & Execution Order

```text
Setup (T001–T002) → Foundational (T003–T009) ─┬─→ US1 (T010–T016) ─┐
                                              └─→ US2 (T017–T022) ─┴─→ US3 (T023–T024) → Polish (T025–T029)
```

- **US1** і **US2** незалежні одна від одної, але змінюють той самий файл, тому виконуються по черзі.
- **US3** перевіряє всі розміри разом, тому потребує US1 і US2. Її основу закладено в T008.
- T002 виконується до будь-якої зміни `Svitlo.if.widget.js`.
- T012 має завершитися до T014.

### Parallel Opportunities

- Setup: T002 паралельно з T001.
- Foundational: T003, T004, T005 після T001.
- US1: T010 і T011. US2: T017 можна писати разом із ними.
- Polish: T025 і T026.

## Parallel Example

```text
Foundational: tests/family.test.js | tests/shared-state.test.js | tests/view.test.js
US1:          tests/small-widget.test.js | tests/layout.test.js
US2:          лише tests/circular-widget.test.js
US3:          паралельних задач немає
```

## Implementation Strategy

- **MVP**: Phase 1–3 (T001–T016) дають готовий квадратний віджет.
- **Поставка**: далі круглий віджет, спільна перевірка й документація. Після кожного checkpoint запускаються всі тести.
- **Перевірка на iPhone**: один раз, для обох розмірів (T029).
