# Implementation Plan: Виправлення дизайну віджетів Android

**Branch**: `005-android-app` | **Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md)

## Summary

Віджет малюється карткою з пропорціями iPhone по центру виділених клітинок, а не на всю площу. Кожен рядок центрується цілком, вільне місце ділиться рівно. Шрифт один для всіх віджетів, а проміжки між літерами більше не залежать від округлення. Розмір і шрифт користувач вибрав за [прикладами](./examples/).

## Technical Context

**Language/Version**: Kotlin, наявний проєкт `android/`

**Primary Dependencies**: `Canvas`, `RemoteViews`; нових бібліотек немає. Новий ресурс: шрифт Google Sans (OFL)

**Storage**: без змін

**Testing**: `WidgetLayoutTest` і `WidgetHostTest` на емуляторі, `:core:test`, `node --test`

**Target Platform**: Android 10+ (API 29–37)

**Project Type**: mobile-app

**Performance Goals**: малювання віджета не повільніше, ніж зараз

**Constraints**: до 2 млн пікселів на зображення; два шрифтові файли разом до 200 КБ; файли iPhone не змінюються

**Scale/Scope**: 4 віджети, 2 теми, 11 станів; екрани застосунку поза обсягом

## Constitution Check

Конституція проєкту — незаповнений шаблон, тому обов'язкових перевірок немає. Після проєктування: без нових модулів і залежностей, порушень немає.

## Project Structure

### Documentation (this feature)

```text
specs/006-android-widget-design/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md
├── contracts/widget-layout.md    # розміри, відступи, шрифт
├── examples/                     # prototype.html і зображення для вибору
└── checklists/requirements.md
```

### Source Code (repository root)

```text
android/app/src/main/
├── kotlin/io/github/jalexsir/ewidget/app/
│   ├── render/Fonts.kt             # Google Sans для віджетів, висота великих літер
│   ├── render/Painter.kt           # шрифт, точні проміжки, базова лінія, контур
│   ├── render/WidgetRenderer.kt    # картка, шапка, центрування, чотири розкладки
│   ├── render/TimelineRenderer.kt  # лише якщо потрібні видимі межі шкали
│   └── widget/WidgetUpdater.kt     # вид віджета, розмір картки, зображення без розтягування
└── res/
    ├── font/                       # Google Sans, звичайний і жирний
    ├── layout/widget.xml, layout-night/widget.xml
    └── drawable-nodpi/preview_*.png
android/app/src/androidTest/.../render/WidgetLayoutTest.kt   # розмір, центр, відступи, галерея
```

**Structure Decision**: Змінюється наявний малювальник. `Painter` і `TimelineRenderer` спільні з екраном застосунку, тому нові правила шрифту вмикаються лише для віджетів.

## Порядок робіт

1. 👤 Користувач вибирає розмір (А або Б) і шрифт (1 або 2). До цього код не змінюється.
2. Шрифт і точні проміжки між літерами.
3. Розмір картки та вибір розкладки.
4. «Графік», потім «Кільце», «Рядок», «Малий».
5. Тести, нові зображення для списку віджетів, знімки з емулятора.
6. 👤 Згода користувача на справжні знімки, потім випуск.

## Ризики

| Ризик | Дія |
|---|---|
| На сітці з 5 колонок віджет на 4 клітинки вужчий, тому текст дрібніший | Віджет можна розтягнути на всю ширину; перевірити читабельність на емуляторі |
| Шрифт із вибраними літерами втратить цифри однакової ширини | Перевірити тестом; запасний варіант — повна кирилична частина шрифту |
| Лаунчер Samsung або Xiaomi додає власне тло чи заокруглення | Перевірка в друзів під час пробного випуску (005, T057) |
