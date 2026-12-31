# Сервер тривог eWidget

Стежить за тривогою в Києві та Івано-Франківську й миттєво повідомляє застосунок для Android. Віджету для iPhone сервер не потрібен.

```text
Ukraine Alarm ─ подія ─► сервер ─► перевірка в дзеркалі siren.pp.ua ─► Firebase ─► телефони
                 таймер 10 с ─┘
```

Подія лише пришвидшує перевірку: стан завжди підтверджує дзеркало, тому підроблена подія нічого не змінить. Про користувачів сервер не знає нічого.

Потрібен Node.js 20+, пакетів немає. Усі налаштування: [угода](../specs/005-android-app/contracts/alert-server.md#налаштування-файл-середовища-доступ-лише-власника).

## Перевірка на комп'ютері

У двох терміналах, з кореня репозиторію:

```bash
node server/dev/simulator.js
node --env-file=server/dev/simulator.env server/src/index.js
```

У першому вводьте команди: `red kyiv`, `none kyiv`, `yellow if --lag 5`, `--forged if`, `--down`. Без ключа Firebase повідомлення лише пишуться в журнал сервера.

Тести: `node --test`.

## Firebase (один раз)

1. На [console.firebase.google.com](https://console.firebase.google.com) створіть проєкт. Google Analytics **вимкніть**: застосунок обіцяє, що аналітики немає.
2. Додайте застосунок Android з назвою пакета `io.github.jalexsir.ewidget`. Завантажте `google-services.json` і покладіть у `android/app/`. Git його не бачить.
3. Project settings → Cloud Messaging: **Firebase Cloud Messaging API (V1)** має бути увімкнено.
4. Project settings → Service accounts → **Generate new private key**. Цей файл дає право надсилати повідомлення всім користувачам: збережіть його поза репозиторієм і нікому не надсилайте, зокрема в чат.
5. Для випусків додайте вміст `google-services.json` до секретів GitHub під назвою `GOOGLE_SERVICES_JSON`.

Перевірка з налагоджувальною збіркою застосунку на емуляторі з Google Play:

```bash
GOOGLE_APPLICATION_CREDENTIALS=<шлях до ключа> node server/bin/push-sample.js kyiv red
GOOGLE_APPLICATION_CREDENTIALS=<шлях до ключа> node server/bin/push-sample.js kyiv none
```

Команда надсилає лише в тестові теми, які чує тільки налагоджувальна збірка.

## Розгортання на Oracle

Потрібні: сервер з Ubuntu, доменна назва, що вказує на нього, і HTTPS-проксі. Якщо для другого проєкту вже працює Caddy або nginx, використайте його; двох проксі на одних портах бути не може.

```bash
# 1. Node.js 20+ і код
node --version
sudo git clone https://github.com/jalexsir/eWidget.git /opt/ewidget-alerts

# 2. Окремий користувач і таємні файли
sudo useradd --system --no-create-home --shell /usr/sbin/nologin ewidget-alerts
sudo install -d -m 750 -o root -g ewidget-alerts /etc/ewidget-alerts
sudo install -m 640 -o root -g ewidget-alerts firebase-key.json /etc/ewidget-alerts/firebase-key.json
sudo install -m 600 /dev/null /etc/ewidget-alerts/env
sudoedit /etc/ewidget-alerts/env

# 3. Служба
sudo cp /opt/ewidget-alerts/server/deploy/ewidget-alerts.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now ewidget-alerts
journalctl -u ewidget-alerts -n 20
```

Вміст `/etc/ewidget-alerts/env`:

```ini
MODE=test
HOOK_SECRET=<результат openssl rand -hex 32>
GOOGLE_APPLICATION_CREDENTIALS=/etc/ewidget-alerts/firebase-key.json
PUBLIC_URL=https://<домен>
UKRAINE_ALARM_KEY=<ваш ключ>
WEBHOOK_PUBLIC_KEY=/etc/ewidget-alerts/webhook-public.pem
WEBHOOK_TRUST=off
```

Публічний ключ для перевірки подій завантажте в браузері: [webhook-public.pem](https://api.ukrainealarm.com/webhook-public.pem). Він не таємний, але без цього файла приберіть рядок `WEBHOOK_PUBLIC_KEY`: сервер працюватиме за перевіркою дзеркала.

Якщо `node` не в `/usr/bin`, виправте шлях у файлі служби (`which node`).

4. Додайте до проксі блок із [`deploy/Caddyfile.example`](deploy/Caddyfile.example) зі своїм доменом. Порти 80 і 443 мають бути відкриті **і** в Oracle (Security List), **і** на самому сервері. Порт 8787 назовні не відкривайте.
5. Відкрийте `https://<домен>/health`: має бути `"status":"ok"`.
6. Перевірте, що другий проєкт працює як раніше.

### Підписка на події

Без неї сервер теж працює: сам перевіряє дзеркало кожні 10 секунд. Перед підпискою з'ясуйте, чи не використовує цей ключ інший проєкт: його підписка може зникнути.

```bash
sudo systemd-run --pty --quiet -p EnvironmentFile=/etc/ewidget-alerts/env /usr/bin/node /opt/ewidget-alerts/server/bin/subscribe.js add
```

Ключ дозволяє один запит на хвилину: якщо відповідь `429`, зачекайте хвилину й повторіть. Команда покаже, що зробить, і чекатиме на «так». Скасувати: `remove`.

### Довіра до подій

`WEBHOOK_TRUST=off` (типово): подія лише запускає негайну перевірку дзеркала. `WEBHOOK_TRUST=on`: подія з правильним підписом одразу змінює стан і надсилає повідомлення, а дзеркало кожні 10 секунд його звіряє. Для `on` потрібен `WEBHOOK_PUBLIC_KEY`, інакше служба не запуститься.

Вмикайте лише після звірки полів справжніх подій. Щоб повернути попередню поведінку, поставте `off` і перезапустіть службу.

### Справжні тривоги

Коли все перевірено, замініть `MODE=test` на `MODE=live` і перезапустіть: `sudo systemctl restart ewidget-alerts`. Відтоді повідомлення отримують усі користувачі.

### Лист про збій

Сервер не може повідомити про власну зупинку, тому за ним стежить безкоштовний зовнішній монітор, напр. [UptimeRobot](https://uptimerobot.com):

1. Монітор типу **Keyword**: адреса `https://<домен>/health`, перевірка кожні 5 хвилин, сигнал, якщо в тексті **немає** `"status":"ok"`.
2. Додайте сповіщення на свою пошту.
3. Перевірте: `sudo systemctl stop ewidget-alerts`, дочекайтеся повідомлення, потім `start`.

### Оновлення й відкат

```bash
cd /opt/ewidget-alerts
sudo git fetch && sudo git log --oneline HEAD..origin/main -- server
sudo git checkout --detach origin/main && sudo systemctl restart ewidget-alerts
curl -s https://<домен>/health
```

Відкат: `sudo git checkout --detach <попередній коміт>` і перезапуск. Стан тривог лишається в `/var/lib/ewidget-alerts`, тому перезапуск не дає зайвих повідомлень.

### Звідки приходять дані

У `/health`: `source` — хто підтвердив стан міста, дзеркало (`mirror`) чи офіційний API (`official`); `lastEvent` — скільки секунд тому прийшла остання подія webhook; `trusted` — чи змінюють події стан; `corrected` — скільки разів дзеркало скасувало стан із події. Після перезапуску лік починається знову.

```bash
sudo journalctl -u ewidget-alerts --since today --no-pager -o cat | grep -E "подія|webhook|джерело|відхилено|виправила"
```

«Джерело webhook» — стан змінила сама подія. «Виявлено через webhook» — дзеркало перевірено завдяки події, «виявлено плановою перевіркою» — під час перевірки кожні 10 секунд. «Звірка виправила» — дзеркало понад хвилину показувало інше, ніж подія; якщо таке повторюється, вимкніть `WEBHOOK_TRUST`.

Рядок «подія:» містить лише вид, рівень, регіон і час. У `MODE=test` записуються події всіх регіонів, у `live` — лише Києва та Івано-Франківська.

### Якщо щось не так

| `/health` | Що це означає |
|---|---|
| `degraded`, `missed` ≥ 3 | Події не надходять: перевірте підписку й адресу. Тривоги працюють за перевіркою кожні 10 с |
| `degraded`, `missed` < 3 | Дзеркало не відповідає, діє офіційний API |
| `down`, `fcm: failed` | Firebase не приймає: перевірте ключ і чи ввімкнено API (V1) |
| `down` | Стан міста не підтверджено понад 2 хвилини; подробиці в `journalctl -u ewidget-alerts` |
