---

description: "Task list for the eWidget Android app and its alert server"
---

# Tasks: Застосунок eWidget для Android

**Input**: Design documents from `specs/005-android-app/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/app-ui.md, contracts/alert-server.md, contracts/push-message.md, contracts/parity.md, quickstart.md

**Tests**: Включено, бо план передбачає звірку з `eWidget.js`, а SC-003, SC-006 і SC-011 інакше не довести. Тести пишуться до реалізації й спершу мають не проходити.

**Organization**: Задачі згруповано за історіями користувача. Фази 1–7 дають версію 1, фази 8–9 — версію 2.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: можна виконувати паралельно (інші файли, немає незавершених залежностей)
- **[Story]**: історія користувача (US1–US5)
- **👤**: потрібна дія або дозвіл користувача
- Посилання виду `data-model.md: Entity.field` вказують на канонічне правило в `specs/005-android-app/data-model.md`

## Phase 1: Setup

**Purpose**: Проєкт збирається, а ризик із малюванням віджетів перевірено

- [X] T001 Створити гілку `005-android-app` від `main` і закомітити `specs/005-android-app/`
- [X] T002 👤 Встановити Node.js і переконатися, що наявні тести `tests/` проходять через `node --test` — *2026-12-28: користувач встановив Node.js 26.15.1, 417 тестів проходять; образ емулятора API 29 вирішено не завантажувати*
- [X] T003 Створити Gradle-проєкт: `android/settings.gradle.kts`, `android/build.gradle.kts`, `android/gradle/libs.versions.toml`, `android/gradlew`, `android/gradlew.bat`, `android/core/build.gradle.kts` (чистий Kotlin/JVM), `android/app/build.gradle.kts` з версіями research.md R1, ідентифікатором `io.github.jalexsir.ewidget`, `minSdk 26` і збірками `apk` та `play` (R8). Якщо набір версій не сумісний, записати робочий набір у `specs/005-android-app/research.md`
- [X] T004 [P] Додати в `.gitignore` теки збирання Android, `local.properties`, `google-services.json`, `*.jks`, `*.keystore`, `server/.env*`, ключ Firebase і файл стану сервера
- [X] T005 Створити `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/MainActivity.kt` і `android/app/src/main/res/values/strings.xml`: порожній екран на весь екран, вимкнене резервне копіювання (FR-009, FR-010), значок «жовта блискавка на темному тлі» в `android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml`
- [ ] T006 Перевірити research.md R3 пробним віджетом у `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/widget/ProbeWidget.kt`: два зображення, `layout` і `layout-night`, зміна теми й розміру на API 29 і 37. Результат записати в `specs/005-android-app/research.md`, пробний код видалити — *API 37 перевірено 2026-12-28; API 29 локально не перевіряємо: автотести в GitHub і телефони друзів (T057)*

**Checkpoint**: Обидві збірки встановлюються на емулятор; спосіб малювання підтверджено

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Логіка графіка на Kotlin збігається з `eWidget.js`

**⚠️ CRITICAL**: Історії починаються лише після завершення цієї фази

- [X] T007 Створити `android/tools/export-vectors.js` за contracts/parity.md: усі сім файлів прикладів і всі обов'язкові випадки в `android/core/src/test/resources/vectors/`; `eWidget.js` і `tests/helpers/` лише читати. Повторний запуск має давати ті самі файли
- [X] T008 Створити `android/core/src/test/kotlin/io/github/jalexsir/ewidget/core/VectorsTest.kt`: читає кожен файл прикладів, порівнює точно й показує назву випадку та перше розходження; спершу не проходить
- [X] T009 [P] Реалізувати київський час, дати й формати в `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/time/KyivTime.kt` (приклади `time`)
- [X] T010 [P] Описати моделі в `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/schedule/ScheduleState.kt`: `data-model.md: ScheduleState.placeId`, `data-model.md: ScheduleState.checkedAt`, `data-model.md: ScheduleState.today`, `data-model.md: ScheduleState.tomorrow`, `data-model.md: Day.date` і 48 станів `Day`
- [X] T011 [P] Реалізувати визначення міста в `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/place/Place.kt` за `data-model.md: Place.city`, `data-model.md: Place.input`, `data-model.md: Place.id`. Усе, що залежить від міста (назва, підпис, джерело, регіон, сайт), зібрати в інтерфейсі `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/place/City.kt` (FR-033)
- [X] T012 Реалізувати розбір адреси й види помилок у `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/place/AddressParser.kt` (приклади `address`; після T011)
- [X] T013 Реалізувати розбір відповіді Франківська, клітинки, періоди й суми в `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/schedule/IfSchedule.kt` і `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/schedule/Periods.kt` (приклади `schedule`; після T009, T010)
- [X] T014 Реалізувати пошук адреси, подвійне підтвердження групи, розбір днів і екстрені відключення Києва в `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/schedule/KyivSchedule.kt` з мережею через інтерфейс; збережене визначення — `AddressRef` з data-model.md (після T012, T013)
- [X] T015 Реалізувати об'єднання з новими даними, північ, підтвердження зникнення, «Зараз буде», «Змінено», екстрений режим і події в `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/schedule/ScheduleMerger.kt` (приклади `sequence`; після T013, T014)
- [X] T016 [P] Реалізувати розбір відповіді дзеркала в `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/alert/AlertParser.kt` (приклади `alert`)
- [X] T017 Реалізувати модель вигляду й усі тексти в `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/view/ViewState.kt` і `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/view/ViewBuilder.kt`, зокрема опис для програм читання з екрана (приклади `view`; після T015, T016)
- [X] T018 [P] Створити `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/data/JsonStore.kt`: атомарний запис, пошкоджений файл дорівнює відсутньому, одна послідовна черга змін для застосунку, віджетів і фону; тест у `android/app/src/test/kotlin/io/github/jalexsir/ewidget/app/data/JsonStoreTest.kt`
- [X] T019 [P] Створити `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/data/HttpClient.kt`: тайм-аути, повтори, обмеження розміру, час із заголовка `Date`; без адреси й параметрів у журналі

**Checkpoint**: `:core:test` проходить на всіх прикладах v1.09 і новіших

---

## Phase 3: User Story 1 - Перше налаштування і графік на весь екран (Priority: P1) 🎯 MVP

**Goal**: Ввести чергу чи адресу й бачити графік на весь екран

**Independent Test**: quickstart.md, розділ 2

### Tests for User Story 1

- [X] T020 [P] [US1] Тест налаштувань і зміни місця в `android/app/src/test/kotlin/io/github/jalexsir/ewidget/app/data/SettingsRepositoryTest.kt`: типові значення, межі, видалення даних старого місця
- [X] T021 [P] [US1] Тест екрана налаштування в `android/app/src/androidTest/kotlin/io/github/jalexsir/ewidget/app/ui/SetupScreenTest.kt`: кожне повідомлення з contracts/app-ui.md, текст у полі лишається, повторне натискання неможливе

### Implementation for User Story 1

- [X] T022 [US1] Реалізувати `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/data/SettingsRepository.kt` за `data-model.md: Settings.version`, `data-model.md: Settings.place`, `data-model.md: Settings.themeColor`; рівно одне місце (FR-004a)
- [X] T023 [US1] Реалізувати `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/data/ScheduleRepository.kt`: завантаження обох міст, збереження стану й `AddressRef`, один запит за раз (після T022)
- [X] T024 [P] [US1] Реалізувати шкалу, лінійку, підписи тривалості, маркер, індикатор і орнамент у `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/render/TimelineRenderer.kt` і `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/render/OrnamentRenderer.kt` та кольори тем у `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/render/Palette.kt` за EWIDGET.md, розділи 8–9; їх використають екран і віджети
- [X] T025 [US1] Створити екран налаштування `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/ui/SetupScreen.kt` за contracts/app-ui.md: приклади, напис про два міста (FR-033), помилки, вибір вулиці дотиком, порада звірити чергу чи групу
- [X] T026 [US1] Створити екран графіка `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/ui/ScheduleScreen.kt` і `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/ui/ScheduleViewModel.kt`: усі стани, оновлення щохвилини, потягнути для перевірки, шапка під системними панелями, прокручування на малих екранах, підписи для програм читання (FR-011 – FR-014, FR-029; після T023, T024)
- [X] T027 [US1] Створити `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/ui/SettingsScreen.kt`: місце, колір, версія; переходи в `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/MainActivity.kt`
- [ ] T028 [US1] Пройти quickstart.md, розділ 2, на API 29 і 37 в обох темах та з найбільшим шрифтом; виправити знайдене в `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/ui/` — *API 37 перевірено 2026-12-28; API 29 локально не перевіряємо: автотести в GitHub і телефони друзів (T057)*

**Checkpoint**: Застосунок корисний без віджетів

---

## Phase 4: User Story 5 - iPhone працює як раніше (Priority: P1)

**Goal**: Зміни Android не зачіпають користувачів iPhone

**Independent Test**: `git diff main -- eWidget.js eWidget-loader.js` порожній, `node --test` проходить

- [X] T029 [P] [US5] Створити `.github/workflows/android.yml`: запуск для змін у `android/`, `eWidget.js`, `tests/helpers/`; тести `core` та `app`, lint, тести на емуляторі окремим завданням, повторне створення прикладів із показом різниці. Незалежні частини — окремими паралельними завданнями; `.github/workflows/tests.yml` не змінювати
- [X] T030 [US5] Перевірити в `eWidget-loader.js` і `specs/004-auto-update-loader/contracts/github-source.md`, що однаковий текст модуля з новою ревізією не змінює версії й не дає сповіщення; за потреби додати випадок у `tests/loader-update.test.js`, не змінюючи скриптів

**Checkpoint**: Незмінність скриптів перевіряється автоматично

---

## Phase 5: User Story 2 - Віджети на головному екрані (Priority: P1)

**Goal**: Чотири віджети, які вчасно змінюють стан і показують тривогу з власної перевірки телефона

**Independent Test**: quickstart.md, розділ 3

### Tests for User Story 2

- [X] T031 [P] [US2] Тест вибору розкладки й вміщення в `android/app/src/androidTest/kotlin/io/github/jalexsir/ewidget/app/render/WidgetLayoutTest.kt`: межі з contracts/app-ui.md, усі стани, обидві теми, шрифт 100% і 200%, обмеження розміру зображення
- [X] T032 [P] [US2] Тест правил тривоги в `android/core/src/test/kotlin/io/github/jalexsir/ewidget/core/AlertStateTest.kt`: кожен рядок таблиць прийняття й застарівання, зокрема пропущений відбій перед новою тривогою того самого рівня, з data-model.md, розділ `AlertState`
- [X] T033 [P] [US2] Тест планування в `android/core/src/test/kotlin/io/github/jalexsir/ewidget/core/WakePlanTest.kt`: найближча межа, північ, застарівання тривоги, минулий час, переведення годинника

### Implementation for User Story 2

- [X] T034 [P] [US2] Реалізувати прийняття стану, рішення про сповіщення й застарівання в `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/alert/AlertState.kt` за `data-model.md: AlertState.city`, `data-model.md: AlertState.level`, `data-model.md: AlertState.since`, `data-model.md: AlertState.checkedAt`, `data-model.md: AlertState.lastFailureAt`
- [X] T035 [P] [US2] Реалізувати вибір наступного пробудження в `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/schedule/WakePlan.kt`
- [X] T036 [P] [US2] Реалізувати значки тривог і стану в `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/render/IconRenderer.kt` та кільце в `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/render/RingRenderer.kt`
- [X] T037 [US2] Реалізувати чотири розкладки в `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/render/WidgetRenderer.kt` за contracts/app-ui.md і EWIDGET.md, розділи 8 і 17.2, з порядком приховування другорядного (після T024, T036)
- [X] T038 [US2] Створити провайдери в `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/widget/WidgetProviders.kt`, спільне оновлення в `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/widget/WidgetUpdater.kt`, описи в `android/app/src/main/res/xml/`, розкладки в `android/app/src/main/res/layout/widget.xml` і `android/app/src/main/res/layout-night/widget.xml`: опис для програм читання, дотик, стан без місця (після T037)
- [X] T039 [US2] Реалізувати власну перевірку тривог у `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/data/AlertRepository.kt`: дзеркало без ключа, щохвилини у відкритому застосунку, вік знімка, 429, час відбою за правилом `AlertState.since` (FR-023d; після T034)
- [X] T040 [US2] Реалізувати `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/background/RefreshWorker.kt` (кожні 15 хв, лише з мережею) і `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/background/AlarmScheduler.kt` з `SCHEDULE_EXACT_ALARM` та запасним неточним будильником (R4; після T035)
- [X] T041 [US2] Реалізувати `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/background/SystemEventsReceiver.kt`: перезавантаження, оновлення застосунку, зміна часу й поясу, надання дозволу на точний час
- [X] T042 [US2] Додати пояснення дозволу на точний час у `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/ui/PermissionPrompts.kt` за `data-model.md: Settings.exactAlarmAsked` і розділ «Стан» у `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/ui/SettingsScreen.kt` (FR-030)
- [X] T043 [US2] Показати тривогу, «Перевірено ГГ:ХХ», попередження FR-024 і перегляд тривоги в `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/ui/ScheduleScreen.kt` та `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/ui/SettingsScreen.kt` (після T036, T039)
- [ ] T044 [US2] Пройти quickstart.md, розділ 3, на API 29 і 37, зокрема з примусовим сном емулятора; виміряти SC-005 і записати результат у `specs/005-android-app/research.md` — *API 37 перевірено 2026-12-28; API 29 локально не перевіряємо: автотести в GitHub і телефони друзів (T057)*

**Checkpoint**: Віджети працюють без відкриття застосунку й без мережі

---

## Phase 6: User Story 3 - Сповіщення та нагадування (Priority: P2)

**Goal**: Одне сповіщення на подію графіка й чинні нагадування

**Independent Test**: quickstart.md, розділ 4

### Tests for User Story 3

- [X] T045 [P] [US3] Тест текстів, повторів, тихих годин і нагадувань у `android/core/src/test/kotlin/io/github/jalexsir/ewidget/core/NoticePlanTest.kt`: приклади `sequence`, кілька віджетів, перезавантаження, зміна місця зі скасуванням нагадувань, екстрений режим

### Implementation for User Story 3

- [X] T046 [US3] Реалізувати вибір подій і нагадувань у `android/core/src/main/kotlin/io/github/jalexsir/ewidget/core/schedule/NoticePlan.kt` за `data-model.md: Settings.scheduleNotices`, `data-model.md: Settings.reminders`, `data-model.md: Settings.reminderMinutes`, `data-model.md: Settings.quietFrom`, `data-model.md: Settings.quietTo`
- [X] T047 [US3] Реалізувати канали графіка й показ сповіщень у `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/notify/Notifier.kt`; надіслане зберігати до показу, щоб подія не повторювалася
- [X] T048 [US3] Додати нагадування в `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/background/AlarmScheduler.kt` із повторною перевіркою за чинним графіком у момент показу (після T046, T047)
- [X] T049 [US3] Додати запит дозволу на сповіщення за `data-model.md: Settings.noticesAsked` в `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/ui/PermissionPrompts.kt` та керування сповіщеннями, нагадуваннями й тихими годинами в `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/ui/SettingsScreen.kt` (FR-026)
- [X] T050 [US3] Додати в налагоджувальну збірку «Пробні дані» у `android/app/src/debug/kotlin/io/github/jalexsir/ewidget/app/debug/SampleData.kt` і пройти quickstart.md, розділ 4

**Checkpoint**: Уся поведінка графіка iPhone є на Android

---

## Phase 7: Випуск версії 1

**Purpose**: Підписаний APK для друзів

- [X] T051 [P] Реалізувати перевірку нового випуску в `android/app/src/apk/kotlin/io/github/jalexsir/ewidget/app/update/UpdateChecker.kt` і порожню заміну в `android/app/src/play/kotlin/io/github/jalexsir/ewidget/app/update/UpdateChecker.kt` за `data-model.md: UpdateState.checkedAt`, `data-model.md: UpdateState.latest`, `data-model.md: UpdateState.notifiedVersion`; враховувати лише випуски `android-v*`; рядок у `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/ui/SettingsScreen.kt` (FR-031)
- [X] T052 [P] Реалізувати «Поділитися діагностикою» в `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/ui/Diagnostics.kt` і тест, що в тексті немає адреси, черги й групи, у `android/app/src/test/kotlin/io/github/jalexsir/ewidget/app/ui/DiagnosticsTest.kt` (FR-032)
- [X] T053 [P] Написати `android/README.md`: встановлення APK, дозволи, фонова робота на Samsung і Xiaomi, збирання; додати посилання на нього в `README.md`
- [X] T054 👤 Створити ключ підпису за інструкцією в `android/README.md`, зберегти у двох місцях і додати до секретів GitHub; ключ і пароль не надсилати в чат — *2026-12-28: ключ і секрети створено, підпис випуску перевірено; другу копію ключа зберігає користувач*
- [X] T055 Додати в `.github/workflows/android.yml` випуск підписаного APK за міткою `android-v*`; без секретів збирання не падає, а лише не підписує (після T054)
- [ ] T056 Повний прохід `specs/005-android-app/quickstart.md`, розділи 1–4 і 6; перевірити встановлення нової версії поверх старої; виправити знайдене — *API 37 і випускна збірка перевірені 2026-12-28; лишилися API 29 (GitHub і T057) та iPhone*
- [ ] T057 👤 Опублікувати попередній випуск `android-v1.0` з гілки; друзі користуються ним тиждень щонайменше на Samsung і Xiaomi й називають стан світла з віджета (SC-008); відгуки записати в `specs/005-android-app/research.md`, виправити знайдене — *попередній випуск опубліковано 2026-12-28; чекаємо на відгуки друзів*
- [ ] T058 👤 Після згоди користувача відкрити запит на злиття `005-android-app` у `main`, злити й опублікувати остаточний випуск версії 1; на iPhone перевірити `specs/005-android-app/quickstart.md`, розділ 6

**Checkpoint**: Версія 1 у друзів

---

## Phase 8: User Story 4 - Повітряні тривоги без запізнення (Priority: P2)

**Goal**: Тривога й відбій приходять за секунди, спершу із заглушкою

**Independent Test**: quickstart.md, розділ 5, у режимі `MODE=test`

### Tests for User Story 4

- [X] T059 [P] [US4] Тести стану сервера в `server/test/state.test.js`: перехід рівнів, старий знімок, збій, перезапуск із файлом і без нього, повтор після збою FCM
- [X] T060 [P] [US4] Тести WebHook у `server/test/webhook.test.js` за contracts/alert-server.md: коди відповідей, підроблена подія, невідомий регіон, об'єднання подій
- [X] T061 [P] [US4] Тести дзеркала в `server/test/mirror.test.js`: ліміт запитів, 429, старий знімок, запасне джерело; звірка рівнів із прикладами `android/core/src/test/resources/vectors/alert.json`
- [X] T062 [P] [US4] Тести повідомлення й `/health` у `server/test/push.test.js` і `server/test/health.test.js`: усі поля contracts/push-message.md; режим `test` ніколи не надсилає у справжні теми; секретів немає в журналі та відповіді
- [X] T063 [P] [US4] Доповнити `android/core/src/test/kotlin/io/github/jalexsir/ewidget/core/AlertStateTest.kt`: повтор, старе, чуже місто, стан старший за 10 хв, запасна перевірка до й після 30 хв

### Implementation for User Story 4

- [X] T064 [P] [US4] Реалізувати `server/src/config.js`: змінні з contracts/alert-server.md, безпечне типове `MODE=test`, зрозуміла помилка без значень секретів
- [X] T065 [P] [US4] Реалізувати `server/src/mirror.js`: запити, бюджет, вік та індекс знімка, розбір рівня, запасний офіційний API
- [X] T066 [P] [US4] Реалізувати `server/src/fcm.js`: підпис через `node:crypto`, кеш токена, повтори з найновішим станом
- [X] T067 [US4] Реалізувати `server/src/state.js` за `data-model.md: CityState.level`, `data-model.md: CityState.since`, `data-model.md: CityState.snapshotIndex`, `data-model.md: CityState.checkedAt`, `data-model.md: CityState.published` з атомарним файлом
- [X] T068 [US4] Реалізувати `server/src/webhook.js`, `server/src/health.js` і `server/src/index.js`: таймер 10 с, повтори 2, 4 і 8 с, лише `127.0.0.1`, коректна зупинка (після T064–T067)
- [X] T069 [US4] Створити заглушку `server/dev/simulator.js` з усіма командами contracts/alert-server.md і перевірити з нею сервер без Firebase
- [X] T070 [P] [US4] Створити `server/bin/push-sample.js` і `server/bin/subscribe.js`; друга команда лише показує дію, доки власник не підтвердить
- [X] T071 [P] [US4] Написати інструкцію зі створення проєкту Firebase в `server/README.md`: де покласти `google-services.json` і ключ сервера
- [X] T072 👤 [US4] Створити проєкт Firebase за `server/README.md`; файли покласти на комп'ютер, а не в чат чи репозиторій
- [X] T073 [US4] Додати Firebase в `android/app/build.gradle.kts` так, щоб без `google-services.json` застосунок збирався й працював із запасною перевіркою; у `.github/workflows/android.yml` брати файл із секретів GitHub і зупиняти випуск від `android-v2.0`, якщо його немає
- [X] T074 [US4] Реалізувати `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/push/AlertMessagingService.kt` і `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/push/TopicSubscription.kt` за contracts/push-message.md: підписка на місто, повтор після збою, `alerts-test` лише в налагоджувальній збірці (після T034, T073)
- [X] T075 [US4] Реалізувати канали й сповіщення про тривогу в `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/notify/AlertNotifier.kt` за `data-model.md: Settings.alertNotices`, `data-model.md: Settings.alertSound`, `data-model.md: AlertState.notified`; два власні звуки з вільною ліцензією або створені самостійно в `android/app/src/main/res/raw/` (FR-023c, FR-023h – FR-023j)
- [X] T076 [US4] Додати перемикачі, попередження про запізнення й стан миттєвих повідомлень у `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/ui/SettingsScreen.kt` та `android/app/src/main/kotlin/io/github/jalexsir/ewidget/app/ui/Diagnostics.kt`
- [X] T077 [US4] Пройти таблицю quickstart.md, розділ 5, на емуляторі API 37 із заглушкою; скриптом за хвилину-дві зробити 20+ замірів затримки й записати їх у `specs/005-android-app/research.md`. Якщо 95% не вкладаються в 30 с, перейти на адресну доставку (plan.md, «Ризики»)

**Checkpoint**: Повний шлях працює на комп'ютері, справжнього сервера ще немає

---

## Phase 9: Polish і випуск версії 2

**Purpose**: Справжній сервер, WebHook і випуск

- [X] T078 [P] Створити `server/deploy/ewidget-alerts.service` з обмеженнями contracts/alert-server.md і `server/deploy/Caddyfile.example`; доповнити `server/README.md` розгортанням наново, оновленням, відкатом і монітором із повідомленням у Telegram (FR-023f, FR-023g)
- [ ] T079 👤 Користувач повідомляє, що сервер Oracle, домен і ключ готові; розгорнути за `server/README.md` у режимі `test`, секрети вписує користувач. Перевірити, що другий проєкт працює як раніше — *сервер розгорнуто 2026-12-29 у режимі `test`; лишилося впевнитися, що другий проєкт працює як раніше (V01)*
- [ ] T080 👤 З'ясувати, чи вільна підписка ключа та чи дозволяють умови передавати дані іншим; після згоди виконати `server/bin/subscribe.js add` — *2026-12-30 новий ключ працює, підписку додано (V06); лишилося підтвердити V05*
- [ ] T081 Порівняти справжні події з припущеннями research.md R6, зберегти очищені приклади в `server/test/fixtures/webhook-events.json`, уточнити `server/src/webhook.js` і тести
- [ ] T082 👤 Налаштувати монітор `/health` із Telegram за `server/README.md`; зупинити сервер і переконатися, що повідомлення надійшло — *2026-12-29 монітор працює, сповіщення йдуть на пошту, не в Telegram; листи про зупинку й відновлення прийшли (V02)*
- [ ] T083 Увімкнути `MODE=live` після дозволу користувача; під час справжньої тривоги порівняти час у дзеркалі та на телефоні друга й записати в `specs/005-android-app/research.md` (SC-009 – SC-011)
- [ ] T084 [P] Оновити `android/README.md`, `EWIDGET.md` (розділ про Android і сервер, без зміни опису iPhone) і статус у `specs/005-android-app/spec.md` — *зроблено для наявного; після T083 уточнити розділ «Що й куди надсилається»*
- [ ] T085 Повний прохід `specs/005-android-app/quickstart.md`; перевірити репозиторій та історію гілки на секрети; `node --test` і тести Android проходять
- [ ] T086 👤 Після згоди користувача злити версію 2 у `main` і опублікувати `android-v2.0`; друзі на Samsung і Xiaomi перевіряють тривогу й відбій

---

## Що залишилося перевірити (стан на 2026-12-29)

Перевірено: HTTPS і `/health` ззовні, закритий порт 8787, пробні тривога й відбій із сервера на емулятор, відмова 401 для непідписаної події, `node --test` (419 тестів).

### Можна зараз, без ключа

- [X] V01 👤 Другий проєкт на сервері працює як раніше (T079) — *2026-12-31 підтвердив власник*
- [X] V02 👤 Після зупинки служби `ewidget-alerts` довше ніж на 5 хвилин приходить лист від монітора, після запуску — лист про відновлення (T082) — *2026-12-29 обидва листи прийшли*
- [X] V03 Журнал служби за добу: чи зникли збої дзеркала о рівній годині після тайм-ауту 8 с і чи лишилися збої в інший час, причина яких невідома — *2026-12-31 збої лишилися лише біля рівної години, до 42 с; research.md R11*
- [X] V04 Решта таблиці quickstart.md, розділ 5: сон емулятора, звук і сповіщення вимкнено, повторна тривога, режим польоту, зупинений сервер; 20+ замірів затримки (T077, SC-009) — *2026-12-31 пройдено зі справжнім Firebase, research.md R10*

### Коли надійде новий ключ

- [X] V05 👤 Ключ не використовує інший проєкт, а умови дозволяють передавати дані іншим (T080) — *2026-12-31 підтвердив власник*
- [X] V06 👤 `subscribe.js add` відповідає 2xx (T080) — *2026-12-30 відповідь 200; перша спроба одразу після іншого запиту з цим ключем дала 429*
- [X] V07 Запасний офіційний API відповідає з новим ключем, коли дзеркало мовчить понад 60 с — *2026-12-31 працює, research.md R12*

### Під час першої справжньої тривоги

- [X] V08 `lastEvent` у `/health` стає числом, а в журналі немає «подію відхилено»: справжній підпис збігається з описаним — *2026-12-30 під час справжньої тривоги й справжнього відбою події прийнято, підпис збігся, регіони розпізнано*
- [ ] V09 Поля, рівні й регіони подій збігаються з research.md R6, для Івано-Франківська — регіони 632, 68 і 13 (T081) — *2026-12-31 поля, рівні й час справжніх подій збіглися, приклади й тест додано; події Києва приходять; лишилися Івано-Франківськ і область, research.md R12*
- [ ] V10 Тривога й відбій приходять на емулятор по одному разу й лише для вибраного міста (SC-011)
- [ ] V11 Після V08 і V09 вирішити, чи брати стан із підписаної події, коли дзеркало мовчить

### Перед випуском 2.0

- [ ] V12 👤 Секрет `GOOGLE_SERVICES_JSON` додано в GitHub; випускна збірка отримує повідомлення
- [ ] V13 👤 Після дозволу на `MODE=live` порівняти час тривоги в дзеркалі та на телефоні друга (T083, SC-009 – SC-011)
- [ ] V14 Повний прохід quickstart.md і пошук секретів у репозиторії та історії (T085) — *2026-12-31 пошук секретів: 78 комітів, нічого не знайдено; повний прохід лишився*
- [ ] V15 👤 Друзі на Samsung і Xiaomi перевіряють тривогу й відбій (T086)

### Залишки версії 1

- [ ] V16 👤 Відгуки друзів, зокрема з Android 10 (API 29), Samsung і Xiaomi (T057)
- [ ] V17 👤 iPhone після злиття: quickstart.md, розділ 6 (T058)

---

## Dependencies & Execution Order

```text
Setup ─► Foundational ─► US1 ─► US2 ─► US3 ─► Випуск 1 ─► Випуск 2
                          └─► US5 ────────────►┘             ▲
                                  US2, US3 ─► US4 ───────────┘
```

- **US1** залежить лише від Phase 2.
- **US5** перевіряється після появи першого коду Android; T029 можна почати відразу після Phase 2.
- **US2** використовує шкалу (T024) і сховища (T022, T023) з US1.
- **US3** використовує будильники (T040) з US2.
- **US4**: серверна частина (T059–T062, T064–T071) залежить лише від Phase 2 і може йти паралельно з версією 1; частина телефона потребує US2 і дозволу на сповіщення (T049).
- **Потребують користувача**: T002, T054, T057, T058, T072, T079, T080, T082, T083, T086. Phase 9 чекає на сервер; решта від нього не залежить.

### Parallel Opportunities

- **Phase 2**: T009, T010, T011, T016, T018, T019
- **US1**: T020, T021, T024
- **US2**: T031–T033, потім T034–T036
- **Випуск 1**: T051–T053
- **US4**: T059–T063, потім T064–T066, T070, T071

### Parallel Example: User Story 4

```text
Task: "Реалізувати server/src/config.js"
Task: "Реалізувати server/src/mirror.js"
Task: "Реалізувати server/src/fcm.js"
```

---

## Implementation Strategy

1. **MVP**: Phase 1–3. Застосунок із графіком на весь екран; зупинитися й перевірити на емуляторі.
2. **Версія 1**: US5, US2, US3 і випуск для друзів. Сервер і Firebase не потрібні.
3. **Версія 2**: US4 із заглушкою, потім справжній сервер, коли користувач його підготує.

Після кожної задачі або логічної групи — окремий коміт у гілці. У `main` лише T058 і T086. На кожному Checkpoint можна зупинитися з робочим застосунком. Перед публікацією в Google Play окремо обговорити дозвіл джерел даних і обліковий запис розробника.
