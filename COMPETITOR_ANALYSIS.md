# Анализ конкурентов и источники данных

Документ фиксирует, что болит у пользователей Авито / Циан / ДомКлик / Яндекс.Недвижимости / Этажей (по отзывам в RuStore и на отзовиках) и что из этого реализовано в `find_home`.

## 1. Отзывы: частые жалобы

Собраны публичные отзывы из RuStore (Циан 4.5/8312, Авито 4.7/1 858 646, Яндекс.Недвижимость, Этажи, M2, ДомКлик.Ипотека) и отзовиков (Otzovik, irecommend).

| Боль пользователей | Как закрыто в `find_home` |
|---|---|
| Вал спам-звонков и «слив» номера после регистрации/просмотра | Агрегатор без регистрации и без сбора телефонов: контакты только на сайте-источнике. В каталоге и карточке объявления — явная плашка «Без звонков и спама», в модалке — памятка по безопасности. |
| Фейковые, устаревшие и уже проданные объявления | ДомКлик отдаёт `publishedDate` / `updatedDate` — показываем дату обновления и бейдж «Свежее» (до 7 дней). Для ДомКлика выводим отметку «Проверено Росреестром» (`isRosreestrApproved`) и «от собственника» / агентство. |
| Дубли объявлений на разных площадках и внутри одной | Дедупликация по нормализованному адресу + цене + комнатности + площади; при склейке объединяются фото, фичи и даты. Дубли внутри выдачи источника тоже отсекаются по id. |
| Непрозрачные цены, «непонятно, дорого или нет» | В выдаче считается медиана цены за м²; объявления дешевле медианы на 7%+ получают бейдж «−N% к медиане». Добавлена сортировка «Цена за м² ↑» и фильтр по источнику. |
| Заглушки в интерфейсе, нерабочая пагинация, сломанный переключатель сетка/список | Реальная постраничная навигация (12 на странице, кнопки «Назад/Вперёд», номера страниц), рабочий переключатель «Сетка/Список», сортировка «Сначала свежие» по дате, а не по id. |
| Неудобный поиск студий и падежи городов | Отдельный фильтр «Студия» (0 комнат), распознавание «студия/студию» в чате, корректное склонение коротких городов («в Уфе», «в Казани», «в Перми»). |
| Узкий список городов в фильтрах | В селекторе города все 58 городов из `CITY_DB` (раньше было 24). |
| Реклама, навязчивые баннеры | В приложении нет рекламных блоков; карточки ведут прямо на оригинал. |

## 2. API источников (подход reverse-api-engineer)

Парсеры лежат в `web/api/_lib/providers/` и подключаются в `web/api/_lib/parser.js` (`fetchAllSources` → `/api/search`, `/api/parse`, `/api/chat`).

| Источник | Что используем | Файл |
|---|---|---|
| **ДомКлик** | `GET https://bff-search-web.domclick.ru/api/suggester/v1?text=<город>&searched_types=cities` → guid города, затем `GET /api/offers/v1?address=<guid>&deal_type=sale&category=living&offer_type=flat&limit=20&offset=N` (2 страницы = 40 объявлений). BFF не требует Qrator-cookie. Поля: `price`, `squarePrice`, `objectInfo`, `house`, `address.displayName`, `address.subways`, `flatComplex`, `photos`, `seller`, `publishedDate/updatedDate`, `isRosreestrApproved`, `isOwner`. | `providers/domclick.js` |
| **Циан** | SSR-выдача `https://<sub>.cian.ru/kupit-kvartiru/`: без выполнения JS достаём сбалансированный JSON из `_cianConfig['frontend-serp']` → `key:"initialState"` → `results.offers[]` (id, roomsCount, totalArea, floorNumber/building.floorsCount, bargainTerms.priceRur, geo.address/userInput/jk, photos, description, category). При отсутствии `initialState` — фоллбэк на разбор HTML `data-mark="MainPrice"`. | `providers/cian.js` |
| **Авито** | SSR-HTML `https://www.avito.ru/<slug>/kvartiry/prodam`: карточки `[data-marker="item"]` (data-item-id, schema.org Product: itemprop=url/name/price, item-address, item-photo). При антиботе (429/439/captcha) источник помечается `ok:false`, остальные работают. | `providers/avito.js` |
| **M2.ru** | HTML новостроек `https://m2.ru/<slug>/novostroyki/` (карточки ЖК и диапазоны цен по комнатности). | `parser.js` (`parseM2`) |
| **Дом.РФ** | REST `https://api.domrf.ru/v1/listings` (DNS хоста нестабилен — best-effort). | `parser.js` (`parseDomRf`) |

Дополнительно: `GET /api/diag?city=novosibirsk` — диагностика доступности каждого источника из текущего рантайма (Vercel serverless / локально): время ответа, `ok`, `count`/`error`, пример объявления. Используется, чтобы понять, какие площадки доступны с IP Vercel (локально Циан/Авито/Дом.РФ блокируются, ДомКлик и M2 работают).

Новые поля объявления (опциональные): `id`, `sourceId`, `images`, `pricePerMeter`, `publishedAt`, `updatedAt`, `isOwner`, `verified`, `lat`, `lon`, `jk`, `subway`.
