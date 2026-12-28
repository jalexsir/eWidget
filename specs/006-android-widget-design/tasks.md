# Tasks: Виправлення дизайну віджетів Android

**Input**: Design documents from `specs/006-android-widget-design/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/widget-layout.md, quickstart.md

**Tests**: Потрібні: SC-002 – SC-005 вимірюються автоматично. Тест пишеться до зміни й спершу не проходить.

**Organization**: За історіями зі spec.md. Зразок вигляду: `examples/prototype.html`, варіант А, Google Sans.

## Скорочення шляхів

- `RENDER` = `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/render`
- `WIDGET` = `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/widget`
- `TEST` = `android/app/src/androidTest/kotlin/io/github/jalexsir/ewidget/app`
- `RES` = `android/app/src/main/res`
- 👤 — потрібне рішення користувача

---

## Phase 1: Setup

- [X] T001 Зафіксувати вихідний стан: за quickstart.md, розділ 2, запустити наявні тести й записати результат у `specs/006-android-widget-design/research.md`; зберегти знімки чинних віджетів у `specs/006-android-widget-design/examples/before/`
- [X] T002 [P] Додати Google Sans, звичайний (400) і жирний (700), зменшений до потрібних літер, у `RES/font/google_sans_regular.ttf` і `RES/font/google_sans_bold.ttf` (research.md R4); разом до 200 КБ. Якщо у зменшеному файлі немає `tnum`, узяти повну латинську й кириличну частину
- [X] T003 [P] Додати текст ліцензії OFL у `android/licenses/GoogleSans-OFL.txt` і в застосунок `RES/raw/google_sans_ofl.txt`

---

## Phase 2: Foundational

**⚠️ Блокує US2, US3 і US4**: без точної ширини тексту центрування не виміряти.

- [X] T004 Додати в `RENDER/Painter.kt` необов'язковий набір шрифтів (data-model.md: `Шрифт.звичайний`, `Шрифт.жирний`), `LINEAR_TEXT_FLAG`, `HINTING_OFF` і `tnum`, малювання від базової лінії, висоту великих літер із самого шрифту та чіткий контур. Екран застосунку (`ui/ScheduleScreen.kt`, `ui/SetupScreen.kt`) без цього набору малює, як раніше
- [X] T005 Передати шрифти в `RENDER/WidgetRenderer.kt` і `WIDGET/WidgetUpdater.kt`; порівняти знімок із `examples/before/` і записати в `specs/006-android-widget-design/research.md` R3, чи зникли нерівні проміжки між літерами

**Checkpoint**: старі розкладки малюються новим шрифтом, наявні тести проходять.

---

## Phase 3: User Story 1 - Побачити приклади й вибрати вигляд (Priority: P1)

**Goal**: Користувач вибирає вигляд до зміни коду й погоджує справжні знімки до випуску.

**Independent Test**: В `examples/` є чотири віджети, дві теми, 11 станів, порівняння з iPhone і два шрифти; вибір записано у spec.md.

- [X] T006 [US1] Підготувати макети й порівняння в `specs/006-android-widget-design/examples/`
- [X] T007 [US1] 👤 Отримати вибір і записати у `specs/006-android-widget-design/spec.md` — *розмір як на iPhone, Google Sans, 2026-12-28*

Погодження справжніх знімків (FR-004) — T025, бо спершу потрібні US2 – US4.

---

## Phase 4: User Story 2 - Охайний основний віджет (Priority: P1) 🎯 MVP

**Goal**: «Графік» не більший, ніж на iPhone, з рівним центруванням і відступами.

**Independent Test**: На місці 374×210 dp картка не ширша за 88% екрана, пропорції 329:155, усі центри в межах 1%.

### Tests for User Story 2

- [X] T008 [US2] Додати в `TEST/render/WidgetLayoutTest.kt` перевірку розміру картки на місцях 374×210, 276×220, 329×155 і 250×110 та вибору розкладки за видом віджета (SC-002); замінити `layoutFollowsTheContract`
- [X] T009 [US2] Додати в `TEST/render/WidgetLayoutTest.kt` для всіх станів «Графіка» перевірку центрів, протилежних відступів, спільних базових ліній шапки й рівних проміжків (SC-003, SC-004, FR-009 – FR-012)
- [X] T010 [P] [US2] Змінити в `TEST/widget/WidgetHostTest.kt` перевірку розтягування: картка зберігає пропорції, стоїть по центру, навколо прозоро, зображення не масштабується (FR-007, FR-008, FR-015)

### Implementation for User Story 2

- [X] T011 [US2] Додати в `RENDER/WidgetRenderer.kt` вид віджета й розмір картки за `data-model.md: Вид віджета`, `data-model.md: Картка.базовий розмір`, `data-model.md: Картка.найбільша частка екрана` і `data-model.md: Картка.масштаб`
- [X] T012 [US2] У `WIDGET/WidgetUpdater.kt` визначати вид за провайдером, брати `data-model.md: Місце.ширина й висота` від лаунчера, передавати ширину екрана й створювати зображення точно в пікселях картки з її щільністю
- [X] T013 [P] [US2] У `RES/layout/widget.xml` і `RES/layout-night/widget.xml` показувати зображення по центру без масштабування; дотик діє на все місце
- [X] T014 [US2] Переробити шапку «Графіка» в `RENDER/WidgetRenderer.kt` за contracts/widget-layout.md, зокрема шапку з тривогою, «Київ» і закреслену суму
- [X] T015 [US2] Переробити основну частину «Графіка» й повідомлення в `RENDER/WidgetRenderer.kt`: рядок часу центрується цілком, проміжки рівні, без тіні, контур для дронової тривоги у світлій темі (FR-009, FR-012, FR-016)
- [X] T016 [US2] Відновити в `RENDER/WidgetRenderer.kt` порядок приховування для великого системного шрифту й перевірити шрифт 1, 1,3 і 2 (SC-005)

**Checkpoint**: «Графік» відповідає `examples/light.png` і `examples/dark.png`; решта віджетів працює.

---

## Phase 5: User Story 3 - Звичний чіткий шрифт (Priority: P2)

**Goal**: Усі тексти віджетів чіткі й намальовані Google Sans.

**Independent Test**: Тест підтверджує літери й ширину цифр; на знімках із різною щільністю краї чіткі.

- [X] T017 [P] [US3] Створити `TEST/render/WidgetFontTest.kt`: у шрифті є всі українські літери й знаки з текстів віджетів, цифри мають однакову ширину, ширина тексту пропорційна розміру (FR-014)
- [X] T018 [US3] Зробити знімки зі щільністю 2, 2,625 і 3,5, порівняти краї літер і виправити знайдене в `RENDER/Painter.kt` (FR-015)

---

## Phase 6: User Story 4 - Решта віджетів у тому самому стилі (Priority: P2)

**Goal**: «Кільце», «Рядок» і «Малий» мають ті самі правила, що й «Графік».

**Independent Test**: Чотири віджети на одному екрані відповідають `examples/compact.png`.

- [X] T019 [US4] Поширити перевірки T008 і T009 на «Кільце», «Рядок» і «Малий» у `TEST/render/WidgetLayoutTest.kt`, разом зі зняттям обмеження після розтягування
- [X] T020 [US4] Переробити «Кільце» в `RENDER/WidgetRenderer.kt`: група тексту в центрі, кутові елементи на рівних відступах, жоден текст не торкається трикутника часу
- [X] T021 [US4] Переробити «Рядок» і «Малий» в `RENDER/WidgetRenderer.kt`, зокрема тривогу, «завтра», непідтверджену тривогу, екстрені відключення й повідомлення
- [X] T022 [US4] Оновити `RES/drawable-nodpi/preview_ring.png`, `preview_row.png`, `preview_schedule.png` і `preview_tiny.png` галереєю з `WidgetLayoutTest` (FR-018)

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T023 Пройти quickstart.md, розділ 2: усі тести, lint, порожня різниця `eWidget.js` і `eWidget-loader.js` з 171a4bd; перевірити, що екран застосунку не змінився
- [X] T024 Пройти quickstart.md, розділ 3, на емуляторі: обидві теми, розтягування, найбільший шрифт, сітка з 5 колонок; покласти знімки в `specs/006-android-widget-design/examples/after/` — *5 колонок перевірено лише тестом на розмірі 276×220, не на справжньому лаунчері*
- [X] T025 👤 Показати користувачеві `examples/after/` поруч із «до» та iPhone; урахувати зауваження й отримати згоду (FR-004, SC-001). Без неї випуску немає — *вигляд погоджено 2026-12-28*
- [X] T026 [P] Оновити посилання й опис розкладки в `specs/005-android-app/contracts/app-ui.md`, `android/README.md` та `EWIDGET.md`, розділ 19
- [ ] T027 👤 Під час пробного випуску (005, T057) показати старий і новий вигляд щонайменше 5 людям, зокрема із Samsung і Xiaomi; записати відповіді в `specs/006-android-widget-design/research.md` (SC-006)

---

## Dependencies & Execution Order

- **Phase 1**: T001 – T003 незалежні; T001 зробити до будь-якої зміни коду.
- **Phase 2**: T004 після T002; T005 після T004.
- **US1**: виконано, крім остаточної згоди T025.
- **US2**: після Phase 2. T008 – T010 → T011 → T012 → T014 → T015 → T016; T013 разом із T012.
- **US3**: після Phase 2, не залежить від US2.
- **US4**: після T011 і T012, бо використовує ту саму картку.
- **Phase 7**: після US2 – US4. T025 після T024, T027 після T025.

### Parallel Opportunities

- T001, T002, T003 — різні файли.
- T010 і T013 — поруч із T008, T011.
- T017 — поруч з усією US2.
- T026 — поруч із T024.
- Решта змінює `WidgetRenderer.kt` або `WidgetLayoutTest.kt`, тому виконується по черзі.

```text
US2: T010 (WidgetHostTest.kt) | T008 (WidgetLayoutTest.kt) | T017 (WidgetFontTest.kt)
```

## Implementation Strategy

1. **MVP**: Phase 1, Phase 2 і US2 — основний віджет виправлено. Зупинитися й порівняти знімок із макетом.
2. Додати US3 і US4.
3. Зробити справжні знімки, отримати згоду, лише потім випускати.
