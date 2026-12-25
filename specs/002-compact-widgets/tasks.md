---

description: "Task list for the square ring widget and lock screen widgets redesign"
---

# Tasks: Квадратний віджет із круглою шкалою та віджети екрана блокування

**Input**: Design documents from `specs/002-compact-widgets/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/widget-sizes.md, quickstart.md, mockup.png

**Tests**: Включено, бо план передбачає автоматичні тести. Тести пишуться до реалізації й спершу мають не проходити.

**Organization**: Задачі згруповано за історіями користувача. Весь робочий код міститься в `Svitlo.if.widget.js`, тому задачі реалізації виконуються послідовно.

**Переробка**: цей список замінює задачі першої версії (T001–T029 в історії Git, коміт `e8285b5`). Вибір розміру, спільний стан і захист середнього віджета з неї вже готові й тут не повторюються.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: можна виконувати паралельно (інший файл, немає незавершених залежностей)
- **[Story]**: історія користувача (US1–US4)
- Посилання виду `data-model.md: Entity.field` вказують на канонічне правило в `specs/002-compact-widgets/data-model.md`

## Phase 1: Setup

**Purpose**: Тестове середовище для прямокутного розміру й фону стека

- [X] T001 Доповнити `tests/helpers/scriptable-mock.js`: метод `presentAccessoryRectangular` із записом показаного розміру, `backgroundImage` стека в підсумку намальованого, облік заокруглених фігур у `shapes`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Вибір прямокутного розміру, нові поля моделі та спільна горизонтальна шкала

**⚠️ CRITICAL**: Історії починаються лише після завершення цієї фази

- [X] T002 [P] Оновити `tests/family.test.js`: `accessoryRectangular` підтримується, `size=rectangular` в URL і `PREVIEW_SIZE`, нові тексти для непідтримуваних розмірів
- [X] T003 [P] Доповнити `tests/view.test.js` полями `timeLeft`, `running`, `tomorrow` для світла, відключення, «завтра», «до завтра» та відсутності відключень
- [X] T004 [P] Створити `tests/lock-widget.test.js` з тестами горизонтальної шкали: 48 рисочок, висоти й відтінки трьох станів, місце позначки о 00:00, 12:00 і 23:59, висота до 15 % віджета (FR-010), окремі відключення по 30 хвилин
- [X] T005 Додати в `Svitlo.if.widget.js` розмір `rectangular` за таблицею WidgetFamily у data-model.md, його перегляд, ширину й висоту в таблиці розмірів (research.md R2) та повідомлення про непідтримувані розміри з contracts/widget-sizes.md
- [X] T006 Доповнити `buildView` у `Svitlo.if.widget.js` полями `data-model.md: View.timeLeft`, `data-model.md: View.running`, `data-model.md: View.tomorrow`, не змінюючи наявних полів
- [X] T007 Додати в `Svitlo.if.widget.js` спільне полотно екрана блокування для будь-якого розміру та горизонтальну шкалу за `data-model.md: BarSegment.slot`, `data-model.md: BarSegment.x`, `data-model.md: BarSegment.style` (research.md R3, R6)

**Checkpoint**: Нові й наявні тести проходять, `tests/medium-unchanged.test.js` не показує різниці

---

## Phase 3: User Story 1 - Квадратний віджет із круглою шкалою (Priority: P1) 🎯 MVP

**Goal**: Кільце доби на весь віджет, стан і час усередині, допоміжні дані по кутах

**Independent Test**: Стани Q01–Q09 у перегляді відповідають макету й contracts/widget-sizes.md у двох темах; стан і час збігаються із середнім віджетом

### Tests for User Story 1

- [X] T008 [P] [US1] Переписати `tests/small-widget.test.js` під стани Q01–Q09: тексти центру й кутів, відсутність шапки, смуги та проміжку часу, 48 рисочок і їхні кольори, кут позначки о 00:00, 06:00 і 18:00, значок тривоги в куті, колір часу, збіг стану із середнім віджетом (FR-003)
- [X] T009 [P] [US1] Оновити `tests/layout.test.js` для квадратного: вміст центру вміщається всередину кільця, написи в кутах не торкаються кільця, усе симетрично на сторонах 155–170

### Implementation for User Story 1

- [X] T010 [US1] Намалювати в `Svitlo.if.widget.js` кільце з позначкою часу за `data-model.md: RingSegment.slot`, `data-model.md: RingSegment.angle`, `data-model.md: RingSegment.style` прозорим зображенням (research.md R4)
- [X] T011 [US1] Скласти в `Svitlo.if.widget.js` центр і кути поверх кільця для станів Q01–Q07 (research.md R5, contracts/widget-sizes.md)
- [X] T012 [US1] Скласти в `Svitlo.if.widget.js` повідомлення без кільця Q08 і Q09 та видалити жовту шапку, смугу й параметри першої версії квадратного віджета, які більше ніде не використовуються
- [X] T013 [US1] Оновити стани квадратного в `tools/preview-states.js` і показ фону стека в `tools/preview.js`, зробити знімок у двох темах, порівняти з `specs/002-compact-widgets/mockup.png` і виправити відмінності

**Checkpoint**: Квадратний віджет працює самостійно; усі тести проходять

---

## Phase 4: User Story 2 - Прямокутний віджет екрана блокування (Priority: P2)

**Goal**: Стан, проміжок часу, відлік і горизонтальна шкала

**Independent Test**: Стани R01–R08 у перегляді відповідають макету й contracts/widget-sizes.md

### Tests for User Story 2

- [X] T014 [US2] Доповнити `tests/lock-widget.test.js` станами R01–R08: тексти рядків, блискавка й перекреслена блискавка, тривога разом зі станом світла, лише непрозорі відтінки сірого, найдовші тексти вміщаються у 157 пунктів, усе в межах віджета

### Implementation for User Story 2

- [X] T015 [US2] Намалювати в `Svitlo.if.widget.js` прямокутний віджет для станів R01–R06 (contracts/widget-sizes.md, research.md R7)
- [X] T016 [US2] Додати в `Svitlo.if.widget.js` повідомлення R07 і R08 без шкали
- [X] T017 [US2] Додати розділ прямокутного віджета на темному, світлому й строкатому тлі до `tools/preview.js` і `tools/preview-states.js`, зробити знімок і порівняти з `specs/002-compact-widgets/mockup.png`

**Checkpoint**: Прямокутний віджет працює самостійно; усі тести проходять

---

## Phase 5: User Story 3 - Маленький віджет екрана блокування (Priority: P3)

**Goal**: Значок стану, час зміни й горизонтальна шкала в найменшій плитці

**Independent Test**: Стани C01–C08 у перегляді відповідають макету; жоден не передається лише кольором

### Tests for User Story 3

- [X] T018 [US3] Перенести потрібні перевірки з `tests/circular-widget.test.js` до `tests/lock-widget.test.js`, переписати їх під C01–C08 (без кільця, зі шкалою, увесь вміст у межах кола діаметром 72) і видалити `tests/circular-widget.test.js`

### Implementation for User Story 3

- [X] T019 [US3] Перемалювати в `Svitlo.if.widget.js` маленький віджет для станів C01–C08 із горизонтальною шкалою та видалити кільце екрана блокування й стандартне кругле тло (research.md R3, R6)
- [X] T020 [US3] Оновити розділ маленького віджета в `tools/preview.js` і `tools/preview-states.js`, зробити знімок і порівняти з `specs/002-compact-widgets/mockup.png`

**Checkpoint**: Усі три нові розміри працюють; усі тести проходять

---

## Phase 6: User Story 4 - Кілька віджетів одночасно (Priority: P4)

**Goal**: Чотири віджети разом не дублюють сповіщень і запитів та показують те саме

**Independent Test**: Одночасний запуск чотирьох розмірів після зміни графіка дає одне сповіщення й один запит тривог

- [X] T021 [US4] Додати прямокутний розмір до сценаріїв `tests/shared-state.test.js`: одночасне й послідовне оновлення, однакові стан, відключення й тривога; виправити знайдене в `Svitlo.if.widget.js`

**Checkpoint**: Усі історії працюють разом

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T022 [P] Оновити `README.md`: чотири розміри, встановлення двох видів на екран блокування, пояснення круглої та горизонтальної шкал, значення `PREVIEW_SIZE`
- [X] T023 [P] Оновити розділи 1, 8, 14 і 15 у `SVITLO_IF.md` під нові розкладки й функції
- [X] T024 Перевірити всі розміри через `tools/preview.js` на екранах 375×812, 390×844, 402×874, 414×896 і 440×956, усунути обрізання у `Svitlo.if.widget.js` і записати результат сценаріїв у `specs/002-compact-widgets/quickstart.md`
- [ ] T025 Користувачу: перевірити квадратний, прямокутний і маленький віджети на iPhone за розділами 2–3 `specs/002-compact-widgets/quickstart.md` і надіслати скриншоти; виправити знайдене у `Svitlo.if.widget.js`

**Checkpoint**: Після підтвердження користувача гілка зливається в `main`

---

## Dependencies & Execution Order

```text
Setup (T001) → Foundational (T002–T007) ─┬─→ US1 (T008–T013) ─┐
                                         ├─→ US2 (T014–T017) ─┼─→ US4 (T021) → Polish (T022–T025)
                                         └─→ US3 (T018–T020) ─┘
```

- **US1**, **US2** і **US3** незалежні одна від одної, але змінюють той самий файл, тому виконуються по черзі.
- **US2** і **US3** використовують шкалу з T007.
- **US4** перевіряє всі розміри разом, тому потребує решти історій.

### Parallel Opportunities

- Foundational: T002, T003 і T004 після T001.
- US1: T008 і T009.
- Polish: T022 і T023.

## Parallel Example

```text
Foundational: tests/family.test.js | tests/view.test.js | tests/lock-widget.test.js
US1:          tests/small-widget.test.js | tests/layout.test.js
US2–US4:      паралельних задач немає (спільний файл тестів)
Polish:       README.md | SVITLO_IF.md
```

## Implementation Strategy

- **MVP**: Phase 1–3 (T001–T013) дають квадратний віджет із круглою шкалою.
- **Поставка**: далі прямокутний, маленький, спільна перевірка й документація. Після кожного checkpoint запускаються всі тести.
- **Перевірка на iPhone**: один раз, для всіх трьох розмірів (T025).
