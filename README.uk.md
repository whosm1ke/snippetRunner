<div align="center">

<img src="docs/images/icon.png" width="96" alt="">

# Snippet Runner

**Натисніть клавіші. Введіть кілька літер. Команда вже виконана.**

Програма для команд PowerShell, Git Bash, WSL, Node.js, Python і SSH, які ви щоразу набираєте заново.

[![Windows 10 | 11](https://img.shields.io/badge/Windows-10%20%7C%2011-1F5E9E?style=flat-square)](#швидкий-старт)
[![Завантажити](https://img.shields.io/badge/Download-for_Windows-1F5E9E?style=flat-square)](https://github.com/whosm1ke/snippetRunner/releases/latest)
[![Ліцензія: MIT](https://img.shields.io/badge/License-MIT-5C5A54?style=flat-square)](LICENSE)

[English](README.md) · **Українська**

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/images/list-dark.png">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/list-light.png">
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/demo-dark.webp">
  <img src="docs/images/demo-light.webp" width="760" alt="Snippet Runner: слово «health» знаходить команду, Enter виконує її й показує відповідь; слово «dev» запускає сервер, його вивід з’являється наживо">
</picture>

<sub>Це справжня програма в роботі. Команди та їхній вивід на знімках навчальні.</sub>

[Швидкий старт](#швидкий-старт) · [Що вона вміє](#не-лише-список) · [Клавіші](#клавіші) · [Безпека](#перш-ніж-автоматизувати) · [Посібник (англійською)](docs/guide.md)

</div>

---

Snippet Runner тримає ваші команди в одному списку з пошуком, і цей список відкривається з будь-якої програми. Виберіть команду, натисніть Enter, і вивід з’явиться просто під нею. Клацніть повз вікно, і воно сховається, а ті самі клавіші його повернуть.

- **Сім оболонок.** PowerShell, CMD, Git Bash, WSL, Node.js, Python і SSH на інший комп’ютер.
- **Запускає сама, якщо треба.** За розкладом, коли змінюється файл або коли просить інша програма.
- **Усе лишається на комп’ютері.** Без облікового запису, хмари й телеметрії.

Інтерфейс програми англійський.

## Не лише список

<table>
  <tr>
    <td align="center" valign="top" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/form-dark.png"><img src="docs/images/form-light.png" width="410" alt="Команда питає значення «environment» перед запуском"></picture><br><b>Питає те, що змінюється.</b> Напишіть у команді <code>{{host}}</code>, і програма питатиме його щоразу. Збережіть значення один раз, і воно підставиться саме.</td>
    <td align="center" valign="top" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/results-dark.png"><img src="docs/images/results-light.png" width="410" alt="Результати конвеєра: тести й збірка готові, далі програма чекає на дозвіл"></picture><br><b>Показує, чим скінчився кожен крок.</b> Код виходу, час і вивід, одразу. Можна вказати, що має бути у виводі: запуск без цього вважається невдалим.</td>
  </tr>
  <tr>
    <td align="center" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/pipeline-dark.png"><img src="docs/images/pipeline-light.png" width="410" alt="Конвеєр: після успішних тестів іде збірка, після невдалих — повідомлення"></picture><br><b>Конвеєри.</b> Намалюйте, що буде далі: тести пройшли — збирати; не пройшли — написати команді; перед викладенням — дочекатися вашого дозволу.</td>
    <td align="center" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/schedule-dark.png"><img src="docs/images/schedule-light.png" width="410" alt="Розклад: що і коли запускається саме"></picture><br><b>Розклад.</b> Кожні кілька хвилин, щодня або за виразом cron. На одному екрані видно все, що запускається саме, найближче — згори.</td>
  </tr>
  <tr>
    <td align="center" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-dark.png"><img src="docs/images/editor-light.png" width="410" alt="Редактор команди"></picture><br><b>Усе в одній формі.</b> Кілька кроків, фонові процеси, змінні середовища, права адміністратора, що запускати до і після.</td>
    <td align="center" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/history-dark.png"><img src="docs/images/history-light.png" width="410" alt="Історія запусків"></picture><br><b>Історія.</b> Останні 100 запусків із виводом. Пошук дивиться і в сам вивід.</td>
  </tr>
</table>

А ще: групи команд, що запускаються разом; сервери для розробки з кнопками Start, Stop і Restart; палітра команд; перевірка бібліотеки на поламані команди; імпорт з історії термінала; спільні бібліотеки; темна й світла теми з вашим кольором. Усе це описує [посібник](docs/guide.md) (англійською).

## Швидкий старт

1. Завантажте `SnippetRunner-Setup-….exe` з [останнього випуску](https://github.com/whosm1ke/snippetRunner/releases/latest) і запустіть.
2. Натисніть <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>Пробіл</kbd>. Якщо ці клавіші вже зайняла інша програма, працюватимуть <kbd>Alt</kbd> <kbd>Пробіл</kbd>.
3. Введіть `cpu` і натисніть <kbd>Enter</kbd>. Під командою з’являться п’ять процесів, які найбільше навантажують процесор.

У програмі вже є 42 готові команди для git, npm, docker, мережі, системи й файлів. Будь-яку можна змінити або видалити.

> [!NOTE]
> Інсталятор поки не має платного цифрового підпису, тож Windows може показати «Система Windows захистила ваш ПК». Натисніть **Докладніше → Виконати в будь-якому разі**. Якщо не хочете нічого встановлювати, візьміть `SnippetRunner-….exe` без «Setup»: він працює одразу, але сам не оновлюється.

<details>
<summary><b>Запустити з коду</b></summary>

<br>

Потрібні [Node.js](https://nodejs.org) і Git.

```powershell
git clone https://github.com/whosm1ke/snippetRunner
```

```powershell
cd snippetRunner
```

```powershell
npm install
```

```powershell
npm start
```

Програма запускається прихованою, біля годинника. Клавіші ті самі.

</details>

### Ваша перша команда

Натисніть <kbd>Ctrl</kbd> <kbd>N</kbd> і заповніть три поля:

| Поле | Наприклад |
|---|---|
| Name | Ping a host |
| Tag | network |
| Command | `Test-Connection {{host}} -Count 4` |

Збережіть, натисніть <kbd>Enter</kbd>, і програма спитає адресу.

## Клавіші

| Клавіші | Що роблять |
|---|---|
| <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>Пробіл</kbd> | Показати або сховати вікно з будь-якої програми. Змінити можна в Settings → Behavior |
| <kbd>↑</kbd> <kbd>↓</kbd> | Рухатися списком |
| <kbd>Enter</kbd> | Запустити відкриту команду |
| <kbd>1</kbd> … <kbd>9</kbd> | Запустити одну з перших дев’яти, якщо ви не пишете в полі |
| <kbd>Ctrl</kbd> <kbd>K</kbd> | Знайти будь-яку команду чи екран |
| <kbd>Ctrl</kbd> <kbd>N</kbd> | Нова команда |
| <kbd>Ctrl</kbd> <kbd>C</kbd> | Скопіювати відкриту команду |
| <kbd>Ctrl</kbd> <kbd>D</kbd> | Продублювати її |
| <kbd>Ctrl</kbd> <kbd>P</kbd> | Закріпити або відкріпити її |
| <kbd>Ctrl</kbd> <kbd>H</kbd> | Історія |
| <kbd>Esc</kbd> | Закрити відкрите, а потім сховати вікно |

## Перш ніж автоматизувати

> [!IMPORTANT]
> Snippet Runner виконує саме те, що ви написали, одразу й без запитань. Зокрема `Remove-Item`, зокрема за розкладом і за сигналом іншої програми. Так зроблено навмисно: команди ваші. Чужу команду прочитайте, перш ніж запускати.

- **Права адміністратора** програма ніколи не бере мовчки: Windows питає щоразу. Запуск за розкладом їх не отримує.
- **Секретні змінні** зашифровані на диску вашим обліковим записом Windows і приховані в історії.
- **Сервер для інших програм** вимкнений, доки ви його не ввімкнете. Він відповідає лише цьому комп’ютеру і лише з правильним ключем.
- **Мережа** потрібна для перевірки оновлень і для бібліотек, на які ви підписалися. Решта — це ваші власні команди.

Ваші дані лежать у `%APPDATA%\snippet-runner` у звичайних файлах JSON. **Settings → Data** зберігає всі команди в один файл.

## Розробка

```powershell
npm test
```

```powershell
npm run typecheck
```

Щоб зібрати інсталятор і переносну програму в `dist`:

```powershell
npm run build
```

Це Electron із TypeScript і React. `src/main` виконує команди й зберігає файли, `src/renderer` — вікно, `src/preload` — єдиний місток між ними, `src/shared` — типи й логіка, спільні для обох. Будову і причини рішень пояснює [CLAUDE.md](CLAUDE.md) (англійською).

## Ліцензія

[MIT](LICENSE)
