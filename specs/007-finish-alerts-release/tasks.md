---
description: "Task list for finishing instant alerts and releasing Android version 2.0"
---

# Tasks: Завершення миттєвих тривог і випуск версії 2.0

**Input**: Design documents from `/specs/007-finish-alerts-release/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/alert-source.md](./contracts/alert-source.md), [quickstart.md](./quickstart.md)

**Tests**: Входять, бо FR-004 і FR-009 вимагають автоматичних перевірок. Тести нової поведінки пишуться до коду й спершу мають падати.

**Organization**: За історіями користувача. V-номери — пункти «Що залишилося перевірити» з [005/tasks.md](../005-android-app/tasks.md).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: можна виконувати паралельно: інші файли, немає незавершених залежностей
- **[Story]**: історія зі spec.md
- **👤**: потрібна дія або дозвіл власника. Claude готує команди, але не має доступу до сервера й секретів
- **⏳**: залежить від справжньої тривоги або інших людей

---

## Phase 1: Setup

**Purpose**: Гілка без тимчасового коду

- [X] T001 Створити гілку `007-finish-alerts-release` від `main`, зберігши незакомічені зміни власника; `node --test server/test` проходить; у `server/src/config.js` лише `if` і `kyiv` (FR-007)

---

## Phase 2: Foundational

**Purpose**: Якомога раніше почати збір справжніх подій. Поведінка сервера ще не змінюється

- [X] T002 Додати в `server/test/webhook.test.js` тести запису події: лише дозволені поля з research.md R5, обрізання, назви невідомих полів, немає `reason`, підпису й адреси; чужий регіон записується в `test` і не записується в `live`, стану не змінює
- [X] T003 Реалізувати запис події в `server/src/webhook.js` за contracts/alert-source.md, «Журнал»; режим передати з `server/src/service.js` (залежить від T002)
- [X] T004 👤 Розгорнути гілку на сервері в `MODE=test` за `server/README.md`, «Оновлення й відкат»; прибрати з `/etc/ewidget-alerts/env` рядок тимчасового міста, якщо він там є; `/health` показує лише `if` і `kyiv`, у журналі з'являються рядки «подія:» — *2026-12-31 розгорнуто 4839259*

**Checkpoint**: Приклади подій збираються, доки пишеться решта

---

## Phase 3: User Story 1 - Довіра до тривоги (Priority: P1) 🎯 MVP

**Goal**: Підписана подія одразу дає тривогу або відбій, дзеркало звіряє, сповіщення одне й лише для свого міста

**Independent Test**: quickstart.md, розділи 1 – 3: із заглушкою та емулятором, без справжнього сервера

### Tests for User Story 1

- [X] T005 [P] [US1] Тести розбору за регіонами в `server/test/mirror.test.js`: тривога району й області у відповіді для громади; невідомий `regionId` зараховано громаді; те саме для списку офіційного API
- [X] T006 [P] [US1] Тести переходів у `server/test/state.test.js` за таблицею data-model.md, «Переходи»: відбій одного з двох регіонів, невідомий регіон, старіша подія, захист 60 с і його кінець, тривога після `eventAt`, перезапуск, файл версії 1 без `regions`
- [X] T007 [P] [US1] Тести довіри в `server/test/webhook.test.js` за research.md R2: кожна умова окремо, `WEBHOOK_TRUST=off`, непідписана подія, не `AIR`, суперечливі `status` і рівні, давній `createdAt`; `on` без ключа не запускає сервер
- [X] T008 [P] [US1] Наскрізні тести в новому `server/test/trust.test.js` зі світом `server/testing/world.js`: тривога й відбій, коли обидва джерела мовчать; одне повідомлення від події та дзеркала; звірка ловить пропущену подію та виправляє розбіжність; `checkedAt` лише зростає
- [X] T009 [P] [US1] Тести захисту 60 с у `android/core/src/test/kotlin/io/github/jalexsir/ewidget/core/AlertStateTest.kt`: відсталий знімок не дає відбою й повторної тривоги; після 60 с діє власна перевірка; нова тривога після `pushedAt` приймається; старий файл без поля читається

### Implementation for User Story 1

- [X] T010 [P] [US1] Додати `WEBHOOK_TRUST` у `server/src/config.js` за contracts/alert-source.md, «Налаштування»
- [X] T011 [P] [US1] Повертати рівень і час кожного регіону в `server/src/mirror.js` для дзеркала й офіційного API (T005)
- [X] T012 [US1] Реалізувати стан за регіонами в `server/src/state.js`: `data-model.md: CityState.level`, `data-model.md: CityState.since`, `data-model.md: CityState.checkedAt`, `data-model.md: CityState.published`, `data-model.md: CityState.snapshotIndex`, `data-model.md: CityState.snapshotAt`, `data-model.md: CityState.regions[id].level`, `data-model.md: CityState.regions[id].since`, `data-model.md: CityState.regions[id].eventAt`, `data-model.md: CityState.regions[id].heldFrom` (T006, T011)
- [X] T013 [US1] Розбирати подію й визначати довіру в `server/src/webhook.js`: `data-model.md: Подія webhook.status`, `data-model.md: Подія webhook.regionId`, `data-model.md: Подія webhook.alarmType`, `data-model.md: Подія webhook.alertLevel`, `data-model.md: Подія webhook.activeAlertLevels`, `data-model.md: Подія webhook.createdAt` (T007, T010)
- [X] T014 [US1] З'єднати частини в `server/src/service.js`: довірена подія → стан → FCM без очікування дзеркала; інша подія свого міста → чинна серія перевірок; `trusted`, `corrected` у `server/src/health.js` за `data-model.md: Health.checked` і contracts/alert-source.md (T008, T012, T013)
- [X] T015 [P] [US1] Додати `data-model.md: AlertState.pushedAt` і правило 60 с у `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/alert/AlertState.kt` (T009)
- [X] T016 [US1] Оновити `server/dev/simulator.js`, `server/dev/simulator.env` і `server/test/simulator.test.js` за contracts/alert-source.md, «Заглушка»; додати `server/dev/webhook-public.pem` у `.gitignore` (T014)
- [X] T017 [US1] Запустити всі тести з quickstart.md, розділ 1, і пройти таблицю розділу 2 із заглушкою; виправити знайдене в `server/src/` (T015, T016)
- [X] T018 [US1] Пройти таблицю `specs/005-android-app/quickstart.md`, розділ 5, на емуляторі API 37 і додаткові перевірки quickstart.md, розділ 3; результати записати в `specs/005-android-app/research.md` (V04, T077; T017) — *2026-12-31 пройдено зі справжнім Firebase, research.md R10*
- [X] T019 [US1] Написати `server/dev/measure-push.js` за research.md R7 і зробити 20+ замірів, половину уві сні; результати й частку до 30 с записати в `specs/005-android-app/research.md` (SC-001; T018) — *2026-12-31 24 із 24 до 30 с; ще 2 затримало обмеження Firebase на часті повідомлення*
- [X] T020 [US1] Оновити `server/README.md`: `WEBHOOK_TRUST`, нові поля `/health`, рядки журналу, відкат (T014)
- [X] T021 👤 [US1] Розгорнути нову логіку на сервері з `MODE=test` і `WEBHOOK_TRUST=off` за `server/README.md`; `/health` — `ok`, `trusted: false` (T017, T020) — *2026-12-31 `ok`, `trusted: false`*
- [ ] T022 👤 ⏳ [US1] Надіслати Claude рядки «подія:» з журналу; звірити поля з data-model.md, «Подія webhook», для громади, району й області; виправити `server/src/webhook.js`, зберегти очищені приклади з регіонами Києва та Івано-Франківська в `server/test/fixtures/webhook-events.json` і перевіряти їх у `server/test/webhook.test.js` (V09, T081; T004, T013) — *2026-12-31 поля, рівні й час справжніх подій збіглися, приклади й тест додано; події Києва приходять; лишилися Івано-Франківськ і область, research.md R12*
- [X] T023 👤 [US1] Перевірити офіційний API на сервері за research.md R6 і повернути `MIRROR_URL`; результат записати в `specs/005-android-app/research.md` (V07; T021) — *2026-12-31 обидва міста з `official`, потім знову `mirror`*
- [ ] T024 👤 ⏳ [US1] Після згоди власника розгорнути виправлення T022, увімкнути `WEBHOOK_TRUST=on` у `MODE=test` і під час тривоги в Києві або Івано-Франківську впевнитися: джерело webhook, на емуляторі одна тривога й один відбій лише для вибраного міста, `corrected` не зростає; записати в `specs/005-android-app/research.md` (V10, V11; T018, T022) — *2026-12-31 довіру ввімкнено в `test`; 2027-01-01 тривога й відбій у Києві пройшли на сервері через webhook, `corrected` 0; лишилося підтвердити сповіщення на емуляторі*

**Checkpoint**: Миттєві тривоги доведено, звичайні користувачі ще нічого не отримують

---

## Phase 4: User Story 2 - Випуск 2.0 для друзів (Priority: P2)

**Goal**: Версія 2.0 встановлюється поверх 1.1 і отримує справжні тривоги

**Independent Test**: quickstart.md, розділ 5, на емуляторі та телефонах друзів

- [X] T025 [US2] Підняти `appVersion` до `2.0` в `android/app/build.gradle.kts`; усі тести проходять (T015) — *2026-12-31, versionCode 2000*
- [X] T026 [US2] Перевірити файли й усю історію репозиторію на секрети: ключі, таємну адресу, `google-services.json`, домен сервера; знахідки показати власникові без значень, результат записати в `specs/005-android-app/tasks.md` (V14, SC-007) — *2026-12-31 78 комітів: секретів немає, єдиний збіг — вигадане значення для заглушки*
- [X] T027 👤 [US2] Додати секрет `GOOGLE_SERVICES_JSON` у GitHub за `server/README.md` (V12) — *2026-12-31 додав власник; перевірить збірка випуску (V12)*
- [ ] T028 👤 [US2] Після згоди власника опублікувати з гілки мітку `android-v2.0`; `.github/workflows/android.yml` проходить повністю, випуск позначено попереднім (T024 – T027)
- [ ] T029 [US2] Встановити APK 2.0 поверх 1.1 на емулятор: місто, налаштування й віджети збережено; результат записати в `specs/005-android-app/research.md` (SC-006; T028)
- [ ] T030 👤 [US2] Після явного дозволу власника ввімкнути `MODE=live` за `server/README.md`; до цього виконано T023, T024, T033 – T035 (FR-008). Якщо подій Івано-Франківська ще не було, попередити власника (T029)
- [ ] T031 👤 ⏳ [US2] Друзі на Samsung і Xiaomi підтверджують тривогу й відбій у 2.0; час на телефоні порівняти з дзеркалом і записати в `specs/005-android-app/research.md` (V12, V13, V15, SC-002, SC-004; T030)

**Checkpoint**: Версія 2.0 працює на справжніх телефонах

---

## Phase 5: User Story 3 - Спокій власника сервера (Priority: P2)

**Goal**: Сервер стабільний, другий проєкт працює, користування ключем дозволене

**Independent Test**: quickstart.md, розділ 4, рядки V01 і V03, та підтвердження умов ключа

- [X] T032 [P] [US3] Замінити Telegram на пошту в `server/README.md`, у `specs/005-android-app/spec.md` (FR-023f), `specs/005-android-app/contracts/alert-server.md` і `specs/005-android-app/quickstart.md` (research.md R9)
- [X] T033 👤 [US3] Надати журнал служби за добу; порахувати збої за видом і часом, назвати причини або записати їх невідомими в `specs/005-android-app/research.md` (V03; T004) — *2026-12-31 44 збої, усі біля рівної години; research.md R11*
- [X] T034 👤 [US3] Перевірити, що другий проєкт працює як раніше; позначити в `specs/005-android-app/tasks.md` (V01, T079; T004) — *2026-12-31 підтвердив власник*
- [X] T035 👤 [US3] Підтвердити, що ключ не використовує інший проєкт, а умови дозволяють передавати дані іншим; позначити в `specs/005-android-app/tasks.md` (V05, T080) — *2026-12-31 підтвердив власник*

**Checkpoint**: Перешкод для справжнього режиму з боку сервера немає

---

## Phase 6: User Story 4 - Хвости версії 1 (Priority: P3)

**Goal**: Зібрано підтвердження з Android 10, Samsung, Xiaomi та iPhone

**Independent Test**: quickstart.md, розділ 6. Випуску 2.0 не затримує

- [X] T036 [P] [US4] Скласти для друзів коротке повідомлення з переліком запитань quickstart.md, розділ 6, у `specs/007-finish-alerts-release/feedback.md`, без імен у відповідях
- [ ] T037 👤 ⏳ [US4] Зібрати відгуки, зокрема з Android 10, Samsung і Xiaomi, і думки щонайменше 5 людей про вигляд; записати в `specs/005-android-app/research.md` і `specs/006-android-widget-design/research.md`; помилки виправляти в окремій гілці від `main` (V16; T027 у 006; T036)
- [ ] T038 👤 [US4] Запустити скрипт на iPhone за `specs/005-android-app/quickstart.md`, розділ 6; результат записати в `specs/005-android-app/tasks.md` (V17, T058)

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T039 [P] Перенести зміни з `specs/007-finish-alerts-release/contracts/alert-source.md` і data-model.md у `specs/005-android-app/contracts/alert-server.md`, `specs/005-android-app/data-model.md`, FR-023b у `specs/005-android-app/spec.md` і R6 у `specs/005-android-app/research.md`
- [X] T040 [P] Оновити `EWIDGET.md`, розділ 19, і `android/README.md`, «Що й куди надсилається», для версії 2.0 (FR-016, T084)
- [ ] T041 Впевнитися, що `git diff main -- eWidget.js eWidget-loader.js` порожній, а всі тести з quickstart.md проходять (FR-017)
- [ ] T042 👤 Після згоди власника злити гілку в `main` і зробити випуск остаточним за research.md R8; перевести сервер на `main` за `server/README.md`, «Оновлення й відкат», і перевірити `/health`; повторити T038 на iPhone (T031, T039 – T041; T086)
- [ ] T043 Позначити пункти в `specs/005-android-app/tasks.md` і `specs/006-android-widget-design/tasks.md` з датою й результатом; для невиконаних записати причину (FR-015, SC-005)

---

## Dependencies & Execution Order

```text
T001 ─► T002–T004 ─┬─► US1: код T005–T017 ─► емулятор T018–T019 ─┐
                   ├─► US1: справжні події T022 ─────────────────┼─► T024 ─► US2 T028–T029 ─► T030 ─► T031 ─► T042
                   └─► US3: T033, T034; окремо T032, T035 ───────────────────────────────────┘
US4 (T036–T038) — паралельно, випуску не затримує
```

- US2 залежить від US1, а справжній режим (T030) — ще й від US3.
- US3 і US4 не залежать від нового коду.
- T043 оновлюється після кожної перевірки, а не лише наприкінці.

### Parallel Opportunities

- **US1, тести**: T005 – T009 — п'ять різних файлів.
- **US1, код**: T010, T011 і T015 разом; далі T012 і T013.
- **US3**: T032 і T035 будь-коли; T033 і T034 після доби роботи.
- **US4**: T036 і T038 будь-коли.
- **Документація**: T039 і T040 разом після T022.

```text
Приклад для US1:
  T005 server/test/mirror.test.js
  T006 server/test/state.test.js
  T007 server/test/webhook.test.js
  T009 android/core/src/test/…/AlertStateTest.kt
```

---

## Implementation Strategy

### MVP First (US1)

1. T001 – T004: чиста гілка й збір подій.
2. T005 – T019: логіка, тести, емулятор — без участі власника.
3. T021 – T024: сервер у тестовому режимі.
4. **Зупинитися й перевірити**: тривоги доведено, користувачі нічого не отримують.

### Incremental Delivery

1. US1 + US3 → можна вмикати справжній режим.
2. US2 → попередній випуск, друзі, остаточний випуск.
3. US4 → відгуки, коли надійдуть.

**Відкат у будь-який момент**: `WEBHOOK_TRUST=off` або `MODE=test` і перезапуск служби.
