'use strict';
const { DEFAULT_SETTINGS, openDb, setSetting } = require('./db');
const { ensureAdminPassword } = require('./auth');
const config = require('./config');

const CITIES = [
  ['almaty', 'Алматы', 'Алматы', 'Almaty'],
  ['astana', 'Астана', 'Астана', 'Astana'],
  ['shymkent', 'Шымкент', 'Шымкент', 'Shymkent'],
  ['karaganda', 'Караганда', 'Қарағанды', 'Karaganda'],
  ['aktobe', 'Актобе', 'Ақтөбе', 'Aktobe'],
  ['taraz', 'Тараз', 'Тараз', 'Taraz'],
  ['pavlodar', 'Павлодар', 'Павлодар', 'Pavlodar'],
  ['oskemen', 'Усть-Каменогорск', 'Өскемен', 'Ust-Kamenogorsk'],
  ['semey', 'Семей', 'Семей', 'Semey'],
  ['atyrau', 'Атырау', 'Атырау', 'Atyrau'],
  ['kyzylorda', 'Кызылорда', 'Қызылорда', 'Kyzylorda'],
  ['aktau', 'Актау', 'Ақтау', 'Aktau'],
  ['kostanay', 'Костанай', 'Қостанай', 'Kostanay'],
  ['petropavlovsk', 'Петропавловск', 'Петропавл', 'Petropavlovsk'],
  ['uralsk', 'Уральск', 'Орал', 'Uralsk'],
  ['turkistan', 'Туркестан', 'Түркістан', 'Turkestan'],
  ['temirtau', 'Темиртау', 'Теміртау', 'Temirtau'],
  ['kokshetau', 'Кокшетау', 'Көкшетау', 'Kokshetau'],
  ['zhanaozen', 'Жанаозен', 'Жаңаөзен', 'Zhanaozen'],
  ['ekibastuz', 'Экибастуз', 'Екібастұз', 'Ekibastuz'],
  ['rudny', 'Рудный', 'Рудный', 'Rudny'],
  ['balkhash', 'Балхаш', 'Балқаш', 'Balkhash'],
  ['taldykorgan', 'Талдыкорган', 'Талдықорған', 'Taldykorgan'],
];

const CATEGORY_NAMES = {
  parter_premium: { ru: 'Партер Премиум', kk: 'Партер Премиум', en: 'Stalls Premium' },
  parter: { ru: 'Партер', kk: 'Партер', en: 'Stalls' },
  balcony: { ru: 'Балкон 1', kk: 'Балкон 1', en: 'Balcony 1' },
  balcony2: { ru: 'Балкон 2', kk: 'Балкон 2', en: 'Balcony 2' },
  vip: { ru: 'VIP', kk: 'VIP', en: 'VIP' },
  standard: { ru: 'Стандарт', kk: 'Стандарт', en: 'Standard' },
  fan: { ru: 'Танцпол', kk: 'Би алаңы', en: 'Dance floor' },
  sector1: { ru: 'Сектор 1', kk: '1 сектор', en: 'Sector 1' },
  sector2: { ru: 'Сектор 2', kk: '2 сектор', en: 'Sector 2' },
  sector3: { ru: 'Сектор 3', kk: '3 сектор', en: 'Sector 3' },
  sector4: { ru: 'Сектор 4', kk: '4 сектор', en: 'Sector 4' },
};

// Hall schemes per category, based on TicketON's real layouts:
// theatre — stalls + two tiers of boxes + VIP box; cinema — rows with VIP rows;
// humour — small 100-seat hall; sport — 4 sectors around the arena + VIP;
// concert — stalls + balcony + dance floor (fan zone) + VIP.
const LAYOUTS = {
  theatre: {
    cats: { parter_premium: 18000, parter: 12000, balcony: 8000, balcony2: 6000, vip: 30000 },
    rows: [
      ...Array.from({ length: 8 }, (_, i) => ({ sector: 'Партер', row: i + 1, label: 'Ряд ' + (i + 1), seats: 14, cat: i < 3 ? 'parter_premium' : 'parter' })),
      ...Array.from({ length: 6 }, (_, b) => Array.from({ length: 2 }, (_, r) => ({ sector: 'Балкон 1 Ложа ' + (b + 1), row: 100 + b * 2 + r + 1, label: 'Ряд ' + (r + 1), seats: 6, cat: 'balcony' }))).flat(),
      ...Array.from({ length: 6 }, (_, b) => Array.from({ length: 2 }, (_, r) => ({ sector: 'Балкон 2 Ложа ' + (b + 1), row: 200 + b * 2 + r + 1, label: 'Ряд ' + (r + 1), seats: 6, cat: 'balcony2' }))).flat(),
      { sector: 'VIP', row: 300, label: 'Ряд 1', seats: 8, cat: 'vip' },
    ],
  },
  cinema: {
    cats: { standard: 2000, vip: 3500 },
    rows: Array.from({ length: 10 }, (_, i) => ({ sector: 'Зал', row: i + 1, label: 'Ряд ' + (i + 1), seats: 16, cat: i < 8 ? 'standard' : 'vip' })),
  },
  humour: {
    cats: { vip: 15000, parter: 10000, balcony: 6000 },
    // 25 tables of 4 seats (bar/club style): first 5 tables VIP, next 10 parter, last 10 balcony
    rows: Array.from({ length: 25 }, (_, t) => ({ sector: 'Стол ' + (t + 1), row: t + 1, label: 'Стол ' + (t + 1), seats: 4, cat: t < 5 ? 'vip' : t < 15 ? 'parter' : 'balcony' })),
  },
  sport: {
    cats: { sector1: 3000, sector2: 4000, sector3: 4000, sector4: 3000, vip: 8000 },
    rows: [
      ...Array.from({ length: 4 }, (_, s) => Array.from({ length: 8 }, (_, r) => ({ sector: 'Сектор ' + (s + 1), row: s * 8 + r + 1, label: 'Ряд ' + (r + 1), seats: 12, cat: 'sector' + (s + 1) }))).flat(),
      ...Array.from({ length: 2 }, (_, r) => ({ sector: 'VIP', row: 100 + r, label: 'Ряд ' + (r + 1), seats: 10, cat: 'vip' })),
    ],
  },
  concert: {
    cats: { parter_premium: 18000, parter: 12000, balcony: 8000, fan: 3000, vip: 25000 },
    rows: [
      ...Array.from({ length: 10 }, (_, i) => ({ sector: 'Партер', row: i + 1, label: 'Ряд ' + (i + 1), seats: 16, cat: i < 3 ? 'parter_premium' : 'parter' })),
      ...Array.from({ length: 6 }, (_, i) => ({ sector: 'Балкон', row: 100 + i, label: 'Ряд ' + (i + 1), seats: 16, cat: 'balcony' })),
      ...Array.from({ length: 8 }, (_, i) => ({ sector: 'Танцпол', row: 200 + i, label: 'Ряд ' + (i + 1), seats: 20, cat: 'fan' })),
      ...Array.from({ length: 2 }, (_, i) => ({ sector: 'VIP', row: 300 + i, label: 'Ряд ' + (i + 1), seats: 10, cat: 'vip' })),
    ],
  },
};

// [city, name, address, hall, layout]
const VENUES = [
  ['almaty', 'Дворец Республики', 'пр. Достык, 56', 'Большой зал', 'concert'],
  ['almaty', 'Театр им. М. Лермонтова', 'ул. Толе би, 109', 'Основная сцена', 'theatre'],
  ['almaty', 'Almaty Theatre', 'пр. Аль-Фараби, 77/8', 'Большой зал', 'theatre'],
  ['almaty', 'Алматы Арена', 'Нуркент микрорайон, 7', 'Арена', 'sport'],
  ['almaty', 'ТЮЗ им. Г. Мусрепова', 'ул. Шаляпина, 15', 'Большая сцена', 'theatre'],
  ['almaty', 'Kinopark 11 IMAX Esentai', 'пр. Аль-Фараби, 77/8', 'IMAX', 'cinema'],
  ['almaty', 'Cinemax Dostyk', 'ул. Достык, 111', 'Зал 1', 'cinema'],
  ['almaty', 'Stand-up Club Almaty', 'ул. Кабанбай батыра, 58', 'Основной зал', 'humour'],
  ['astana', 'Kinopark 8 IMAX Sary-Arka', 'пр. Туран, 24', 'IMAX', 'cinema'],
  ['astana', 'Конгресс-холл', 'ул. Достык, 5', 'Большой зал', 'concert'],
  ['astana', 'Театр им. М. Горького', 'ул. Ж. Омарова, 5', 'Основная сцена', 'theatre'],
  ['astana', 'Барыс Арена', 'пр. Туран, 57', 'Арена', 'sport'],
  ['astana', 'Stand-up Hall Astana', 'ул. Достык, 5', 'Основной зал', 'humour'],
  ['shymkent', 'Театр им. С. Сейфуллина', 'пл. Аль-Фараби, 1', 'Основная сцена', 'theatre'],
  ['shymkent', 'Концертный зал «Шымкент»', 'пр. Тауке хана, 24', 'Зал', 'concert'],
  ['karaganda', 'Театр им. К. Станиславского', 'пр. Бухар-жырау, 32', 'Основная сцена', 'theatre'],
  ['karaganda', 'Stand-up Hall Karaganda', 'пр. Бухар-жырау, 32', 'Основной зал', 'humour'],
  ['aktobe', 'Театр драмы им. Т. Ахтанова', 'ул. Братьев Жубановых, 231', 'Основная сцена', 'theatre'],
  ['atyrau', 'Театр им. М. Махатаева', 'ул. Азаттык, 16', 'Основная сцена', 'theatre'],
  ['kyzylorda', 'Дворец культуры им. А. Токмаганбетова', 'ул. Желтоксан, 1', 'Большой зал', 'concert'],
  ['taraz', 'Дворец культуры «Салтанат»', 'ул. Толе би, 77', 'Большой зал', 'theatre'],
  ['pavlodar', 'Театр им. А. П. Чехова', 'ул. Ломова, 140', 'Основная сцена', 'theatre'],
  ['oskemen', 'Театр им. Жамбыла', 'ул. Казахстан, 109', 'Основная сцена', 'theatre'],
  ['petropavlovsk', 'Театр им. Н. Погодина', 'ул. Конституции, 1', 'Основная сцена', 'theatre'],
  ['uralsk', 'Театр им. А. Островского', 'ул. Дины Нурпеисовой, 17', 'Основная сцена', 'theatre'],
  ['temirtau', 'ДК «Металлург»', 'пр. Металлургов, 25', 'Большой зал', 'theatre'],
  ['kokshetau', 'Бурабай Арена', 'ул. Абылай хана, 1', 'Арена', 'sport'],
  ['zhanaozen', 'ДК «Мунайшы»', 'мкр. Шанырак, 1', 'Большой зал', 'theatre'],
  ['zhanaozen', 'Stand-up Hall Zhanaozen', 'мкр. Шанырак, 1', 'Основной зал', 'humour'],
];

const EVENTS = [
  {
    slug: 'romeo-i-dzhuletta-premiera-almaty', category: 'theatre', city: 'almaty', venue: 'ТЮЗ им. Г. Мусрепова',
    title_ru: 'Ромео и Джульетта. Премьера!', title_kk: 'Ромео мен Джульетта. Премьера!', title_en: 'Romeo and Juliet. Premiere!',
    desc_ru: 'Легендарная трагедия Шекспира в современной постановке Театра юного зрителя им. Г. Мусрепова. История любви, которая сильнее вражды и времени.',
    desc_kk: 'Шекспирдің мәңгілік трагедиясы Г. Мүсрепов атындағы Жастар театрының заманауи қойылымында.',
    desc_en: 'Shakespeare’s timeless tragedy in a modern production by the G. Musrepov Youth Theatre.',
    starts: '2026-12-19T18:30:00+05:00', poster: '/img/posters/romeo.jpg', age: '18+', duration: '2 ч 30 мин', featured: 1,
    prices: { parter: 9000, balcony: 6000 },
  },
  {
    slug: 'balet-shchelkunchik-shymkent', category: 'theatre', city: 'shymkent', venue: 'Театр им. С. Сейфуллина',
    title_ru: 'Балет «Щелкунчик»', title_kk: '«Щелкунчик» балеті', title_en: 'The Nutcracker Ballet',
    desc_ru: 'Новогодняя сказка в сопровождении симфонического оркестра. Классическая хореография, волшебные декорации и атмосфера настоящего праздника.',
    desc_kk: 'Симфониялық оркестр сүйемелдеуіндегі жаңа жылдық ертегі. Классикалық хореография және сиқырлы декорациялар.',
    desc_en: 'A New Year fairy tale with a symphony orchestra, classical choreography and magical scenery.',
    starts: '2026-12-20T19:00:00+05:00', poster: '/img/posters/schelkunchik.jpg', age: '6+', duration: '2 ч 15 мин', featured: 1,
    prices: { parter: 12000, balcony: 8000 },
  },
  {
    slug: 'galym-kaliakbarov-stand-up-astana', category: 'humour', city: 'astana', venue: 'Stand-up Hall Astana',
    title_ru: 'Галым Калиакбаров: сольный stand up концерт', title_kk: 'Ғалым Қалиақбаров: жеке stand up концерті', title_en: 'Galym Kaliakbarov: Solo Stand-up Concert',
    desc_ru: 'Сольный концерт одного из самых популярных стендап-комиков Казахстана. Новые шутки, честные истории и живой диалог с залом.',
    desc_kk: 'Қазақстанның ең танымал стендап-комиктерінің бірінің жеке концерті. Жаңа әзілдер мен залмен тікелей диалог.',
    desc_en: 'A solo show by one of Kazakhstan’s most popular stand-up comedians with new material and live audience interaction.',
    starts: '2026-12-21T20:00:00+05:00', poster: '/img/posters/standup.jpg', age: '18+', duration: '1 ч 30 мин', featured: 1,
    prices: { parter: 14000, balcony: 10000, gallery: 7000 },
  },
  {
    slug: 'ledovoe-shou-chempiony-na-ldu-almaty', category: 'sport', city: 'almaty', venue: 'Алматы Арена',
    title_ru: 'Ледовое шоу «Чемпионы на льду»', title_kk: '«Чемпионы на льду» мұз шоуы', title_en: 'Ice Show “Champions on Ice”',
    desc_ru: 'Окунитесь в мир красоты, грации и спортивных достижений вместе с командой легендарного тренера Этери Тутберидзе. В Алматы долгожданный тур ледового шоу, который обещает стать настоящим праздником для всех любителей фигурного катания.',
    desc_kk: 'Атақты жаттықтырушы Этери Тутберидженің командасымен бірге сұлулық пен спорт жетістіктері әлеміне саяхат жасаңыз.',
    desc_en: 'Step into a world of beauty, grace and sporting achievement with the team of legendary coach Eteri Tutberidze.',
    starts: '2027-04-03T17:00:00+05:00', poster: '/img/posters/ice.png', age: '0+', duration: '2 ч 30 мин', featured: 1,
    prices: { parter: 25000, balcony: 15000, gallery: 8000 },
  },
  {
    slug: 'novogodnie-igrushki-iz-beloy-gliny-almaty', category: 'theatre', city: 'almaty', venue: 'Театр им. М. Лермонтова',
    title_ru: 'Мастер-класс «Новогодние игрушки из белой глины»', title_kk: '«Ақ балшықтан жаңа жылдық ойыншықтар» шеберлік сабағы', title_en: 'Workshop: New Year Toys from White Clay',
    desc_ru: 'Создайте собственные новогодние игрушки из белой глины под руководством опытного мастера. Все материалы включены, готовые работы забираете с собой.',
    desc_kk: 'Тәжірибелі шебердің жетекшілігімен ақ балшықтан өз жаңа жылдық ойыншықтарыңызды жасаңыз. Барлық материалдар кіреді.',
    desc_en: 'Create your own New Year toys from white clay with an experienced craftsperson. All materials included.',
    starts: '2026-12-22T10:40:00+05:00', poster: '/img/posters/clay.jpg', age: '6+', duration: '2 ч', featured: 0,
    prices: { parter: 12000, balcony: 8000 },
  },
  {
    slug: 'art-lekciya-shchelkunchik-almaty', category: 'theatre', city: 'almaty', venue: 'Almaty Theatre',
    title_ru: 'Арт-лекция «Щелкунчик. Больше, чем сказка»', title_kk: '«Щелкунчик. Ертегіден де көп» арт-дәрісі', title_en: 'Art Lecture: The Nutcracker — More Than a Fairy Tale',
    desc_ru: 'История создания балета, скрытые смыслы и музыка Чайковского. Лекция для всех, кто любит искусство и хочет узнать больше о главной новогодней сказке.',
    desc_kk: 'Балеттің жасалу тарихы, жасырын мағыналар және Чайковский музыкасы туралы дәріс.',
    desc_en: 'The history of the ballet, hidden meanings and Tchaikovsky’s music — a lecture for everyone who loves art.',
    starts: '2026-12-24T19:00:00+05:00', poster: '/img/posters/lecture.jpg', age: '12+', duration: '1 ч 30 мин', featured: 0,
    prices: { parter: 12000, balcony: 8000, gallery: 6000 },
  },
  {
    slug: 'jaidarman-top-final-almaty', category: 'concerts', city: 'almaty', venue: 'Дворец Республики',
    title_ru: 'Jaidarman TOP. Финал', title_kk: 'Jaidarman TOP. Финал', title_en: 'Jaidarman TOP. Final',
    desc_ru: 'Большой финальный концерт сезона. Любимые хиты, специальные гости и яркое шоу на главной сцене страны.',
    desc_kk: 'Маусымның үлкен финалдық концерті. Сүйікті хиттер, арнайы қонақтар және жарқын шоу.',
    desc_en: 'The grand season finale: favourite hits, special guests and a spectacular show on the country’s main stage.',
    starts: '2026-12-25T20:00:00+05:00', poster: '/img/posters/jaidarman.jpeg', age: '12+', duration: '2 ч', featured: 1,
    prices: { parter: 18000, balcony: 12000, gallery: 8000 },
  },
  {
    slug: 'novy-god-i-povelitel-gadzhetov-petropavlovsk', category: 'theatre', city: 'petropavlovsk', venue: 'Театр им. Н. Погодина',
    title_ru: 'Новый год и повелитель гаджетов', title_kk: 'Жаңа жыл және гаджеттер әміршісі', title_en: 'New Year and the Lord of Gadgets',
    desc_ru: 'Весёлая новогодняя сказка о том, как важно проводить время с близкими. Яркие костюмы, музыка и подарки для детей.',
    desc_kk: 'Жақындарыңмен уақыт өткізудің маңыздылығы туралы көңілді жаңа жылдық ертегі.',
    desc_en: 'A fun New Year tale about the importance of spending time with loved ones. Bright costumes, music and gifts for children.',
    starts: '2026-12-26T14:00:00+05:00', poster: '/img/posters/gadgets.jpg', age: '0+', duration: '1 ч 10 мин', featured: 0,
    prices: { parter: 5000, balcony: 3000 },
  },
  {
    slug: 'fabrika-chudes-temirtau', category: 'theatre', city: 'temirtau', venue: 'ДК «Металлург»',
    title_ru: 'Фабрика чудес', title_kk: 'Ғажайыптар фабрикасы', title_en: 'The Wonder Factory',
    desc_ru: 'Новогоднее представление для всей семьи с участием Деда Мороза и Снегурочки. Хороводы, конкурсы и сладкие подарки.',
    desc_kk: 'Аяз ата мен Қарша қыздың қатысуымен бүкіл отбасына арналған жаңа жылдық көрініс.',
    desc_en: 'A New Year show for the whole family with Father Frost and the Snow Maiden, games and sweet gifts.',
    starts: '2026-12-27T12:00:00+05:00', poster: '/img/posters/fabrika.jpg', age: '0+', duration: '1 ч', featured: 0,
    prices: { parter: 4000, balcony: 2500 },
  },
  {
    slug: 'hk-arlan-hk-gornyak-kokshetau', category: 'sport', city: 'kokshetau', venue: 'Бурабай Арена',
    title_ru: 'ХК Arlan & ХК Gornyak', title_kk: 'Arlan және Gornyak хоккей клубтары', title_en: 'HC Arlan vs HC Gornyak',
    desc_ru: 'Принципиальный матч регулярного чемпионата. Поддержите любимую команду на трибунах!',
    desc_kk: 'Тұрақты чемпионаттың маңызды матчы. Сүйікті командаңызды трибунадан қолдаңыз!',
    desc_en: 'A key regular-season hockey game. Support your team from the stands!',
    starts: '2026-12-28T19:00:00+05:00', poster: '/img/posters/hockey.jpg', age: '6+', duration: '2 ч 30 мин', featured: 0,
    prices: { parter: 4000, balcony: 2000 },
  },
  {
    slug: 'men-ishpegen-u-bar-ma-abai-uralsk', category: 'theatre', city: 'uralsk', venue: 'Театр им. А. Островского',
    title_ru: 'Мен ішпеген у бар ма? (Абай)', title_kk: 'Мен ішпеген у бар ма? (Абай)', title_en: 'Men Ishpegen U Bar Ma? (Abai)',
    desc_ru: 'Спектакль по произведениям Абая Кунанбаева. Философские размышления о жизни, любви и предназначении человека.',
    desc_kk: 'Абай Құнанбаевтың шығармалары бойынша спектакль. Өмір, махаббат және адам тағдыры туралы философиялық ойлар.',
    desc_en: 'A stage production based on the works of Abai Kunanbayev about life, love and human destiny.',
    starts: '2026-12-29T18:30:00+05:00', poster: '/img/posters/abai.jpg', age: '12+', duration: '2 ч 20 мин', featured: 0,
    prices: { parter: 6000, balcony: 3500 },
  },
  {
    slug: 'bolek-koncert-zhanaozen', category: 'humour', city: 'zhanaozen', venue: 'Stand-up Hall Zhanaozen',
    title_ru: 'Қанат Әлжапбаров, Қайрат Әділгерей және Аманғали Сыпабековтың «БӨЛЕК КОНЦЕРТ» атты әзіл кеші',
    title_kk: 'Қанат Әлжапбаров, Қайрат Әділгерей және Аманғали Сыпабековтың «БӨЛЕК КОНЦЕРТ» атты әзіл кеші',
    title_en: '“Bolek Concert” Comedy Evening with Kanat Alzhapbarov, Kairat Adilgerey and Amangali Sypabekov',
    desc_ru: 'Вечер юмора с участием любимых казахстанских артистов. Хорошее настроение гарантировано.',
    desc_kk: 'Сүйікті қазақстандық әртістердің қатысуымен әзіл-оспақ кеші. Көтеріңкі көңіл-күй кепілді.',
    desc_en: 'An evening of humour with favourite Kazakhstani performers. A great mood guaranteed.',
    starts: '2026-12-30T19:00:00+05:00', poster: '/img/posters/bolek.jpg', age: '16+', duration: '2 ч', featured: 0,
    prices: { parter: 5000, balcony: 3000 },
  },
  {
    slug: 'novogodniy-gala-koncert-astana', category: 'concerts', city: 'astana', venue: 'Конгресс-холл',
    title_ru: 'Новогодний гала-концерт', title_kk: 'Жаңа жылдық гала-концерт', title_en: 'New Year Gala Concert',
    desc_ru: 'Звёзды казахстанской эстрады и симфонический оркестр. Главный новогодний концерт столицы.',
    desc_kk: 'Қазақстан эстрадасының жұлдыздары мен симфониялық оркестр. Елорданың басты жаңа жылдық концерті.',
    desc_en: 'Stars of Kazakhstani pop music and a symphony orchestra. The capital’s main New Year concert.',
    starts: '2026-12-31T20:00:00+05:00', poster: '/img/posters/jaidarman.jpeg', age: '6+', duration: '2 ч 30 мин', featured: 1,
    prices: { parter: 20000, balcony: 14000, gallery: 9000 },
  },
  {
    slug: 'stand-up-vecher-karaganda', category: 'humour', city: 'karaganda', venue: 'Stand-up Hall Karaganda',
    title_ru: 'Стендап-вечер', title_kk: 'Стендап-кеш', title_en: 'Stand-up Evening',
    desc_ru: 'Лучшие комики региона и специальные гости. Живой юмор, импровизация и отличное настроение.',
    desc_kk: 'Аймақтың үздік комиктері мен арнайы қонақтар. Тірі әзіл және импровизация.',
    desc_en: 'The region’s best comedians and special guests. Live humour, improvisation and a great mood.',
    starts: '2027-01-10T19:30:00+05:00', poster: '/img/posters/standup.jpg', age: '18+', duration: '1 ч 30 мин', featured: 0,
    prices: { parter: 8000, balcony: 5000 },
  },
  {
    slug: 'almas-pen-aisha-aktobe', category: 'theatre', city: 'aktobe', venue: 'Театр драмы им. Т. Ахтанова',
    title_ru: 'Спектакль «Алмас пен Айша»', title_kk: '«Алмас пен Айша» спектаклі', title_en: 'Play “Almas and Aisha”',
    desc_ru: 'Лирическая история о любви, верности и выборе. Постановка по мотивам народных преданий.',
    desc_kk: 'Махаббат, адалдық және таңдау туралы лирикалық әңгіме. Халық аңыздарының желісімен қойылым.',
    desc_en: 'A lyrical story about love, loyalty and choice, based on folk legends.',
    starts: '2027-01-15T19:00:00+05:00', poster: '/img/posters/romeo.jpg', age: '12+', duration: '2 ч 10 мин', featured: 0,
    prices: { parter: 7000, balcony: 4500 },
  },
  {
    slug: 'muzyka-velikoy-stepi-kyzylorda', category: 'concerts', city: 'kyzylorda', venue: 'Дворец культуры им. А. Токмаганбетова',
    title_ru: 'Концерт «Музыка Великой степи»', title_kk: '«Ұлы дала музыкасы» концерті', title_en: 'Concert “Music of the Great Steppe”',
    desc_ru: 'Кюи, народные песни и произведения казахстанских композиторов в исполнении фольклорно-этнографического ансамбля.',
    desc_kk: 'Фольклорлық-этнографиялық ансамбль орындауындағы күйлер, халық әндері және қазақстандық композиторлардың туындылары.',
    desc_en: 'Kuis, folk songs and works by Kazakhstani composers performed by a folklore ensemble.',
    starts: '2027-01-20T19:00:00+05:00', poster: '/img/posters/clay.jpg', age: '6+', duration: '2 ч', featured: 0,
    prices: { parter: 6000, balcony: 3500 },
  },
  {
    slug: 'novogodnee-chudo-atyrau', category: 'theatre', city: 'atyrau', venue: 'Театр им. М. Махатаева',
    title_ru: '«Новогоднее чудо»', title_kk: '«Жаңа жылдық ғажайып»', title_en: '“New Year Miracle”',
    desc_ru: 'Волшебная новогодняя история для детей и родителей. Песни, танцы, игры у ёлки и встреча с Дедом Морозом.',
    desc_kk: 'Балалар мен ата-аналарға арналған сиқырлы жаңа жылдық әңгіме. Ән, би, ойындар және Аяз атамен кездесу.',
    desc_en: 'A magical New Year story for children and parents with songs, dances, games and Father Frost.',
    starts: '2026-12-27T16:00:00+05:00', poster: '/img/posters/fabrika.jpg', age: '0+', duration: '1 ч 15 мин', featured: 0,
    prices: { parter: 5000, balcony: 3000 },
  },
  {
    slug: 'duna-chast-tretya-almaty', category: 'cinema', city: 'almaty', venue: 'Kinopark 11 IMAX Esentai',
    title_ru: 'Дюна: Часть третья', title_kk: 'Дюна: Үшінші бөлім', title_en: 'Dune: Part Three',
    desc_ru: 'Продолжение эпической саги о пустынной планете Арракис. Масштабные сражения, политические интриги и борьба за будущее человечества на большом экране в IMAX.',
    desc_kk: 'Арракис шөлді планетасы туралы эпикалық сағаның жалғасы. IMAX экранында ауқымды шайқастар мен саяси интригалар.',
    desc_en: 'The continuation of the epic saga about the desert planet Arrakis, with massive battles and political intrigue on the IMAX screen.',
    starts: '2026-12-19T21:05:00+05:00', poster: '/img/posters/duna3.jpg', age: '12+', duration: '2 ч 45 мин', featured: 1,
    prices: { parter: 2500, balcony: 1800 },
  },
  {
    slug: 'golodnye-igry-rassvet-zhatvy-almaty', category: 'cinema', city: 'almaty', venue: 'Cinemax Dostyk',
    title_ru: 'Голодные игры: Рассвет Жатвы', title_kk: 'Аштық ойындары: Орақ мерекесінің таңы', title_en: 'The Hunger Games: Sunrise on the Reaping',
    desc_ru: 'Новая глава легендарной антиутопии. История о выживании, выборе и цене свободы.',
    desc_kk: 'Аты аңызға айналған антиутопияның жаңа тарауы. Өмір сүру, таңдау және бостандық құны туралы әңгіме.',
    desc_en: 'A new chapter of the legendary dystopia about survival, choice and the price of freedom.',
    starts: '2026-12-20T23:05:00+05:00', poster: '/img/posters/hunger.jpg', age: '12+', duration: '2 ч 30 мин', featured: 0,
    prices: { parter: 2000, balcony: 1500 },
  },
  {
    slug: 'znakomstvo-s-fakerami-novaya-glava-almaty', category: 'cinema', city: 'almaty', venue: 'Kinopark 11 IMAX Esentai',
    title_ru: 'Знакомство с Факерами: Новая глава', title_kk: 'Факерлермен танысу: Жаңа тарау', title_en: 'Meet the Parents: A New Chapter',
    desc_ru: 'Комедия о семейных встречах, неловких ситуациях и больших недоразумениях. Продолжение любимой истории.',
    desc_kk: 'Отбасылық кездесулер, ыңғайсыз жағдайлар және үлкен түсініспеушіліктер туралы комедия.',
    desc_en: 'A comedy about family gatherings, awkward situations and big misunderstandings.',
    starts: '2026-12-21T21:00:00+05:00', poster: '/img/posters/fockers.jpg', age: '16+', duration: '1 ч 50 мин', featured: 0,
    prices: { parter: 2500, balcony: 1800 },
  },
  {
    slug: 'billi-i-mir-magii-almaty', category: 'cinema', city: 'almaty', venue: 'Cinemax Dostyk',
    title_ru: 'Билли и мир магии', title_kk: 'Билли және сиқыр әлемі', title_en: 'Billy and the Magic World',
    desc_ru: 'Приключенческое фэнтези для всей семьи: юный герой открывает мир магии и учится отвечать за свои поступки.',
    desc_kk: 'Бүкіл отбасына арналған шытырман фэнтези: жас кейіпкер сиқыр әлемін ашып, өз әрекеттері үшін жауап беруді үйренеді.',
    desc_en: 'An adventure fantasy for the whole family: a young hero discovers a world of magic and learns responsibility.',
    starts: '2026-12-22T21:25:00+05:00', poster: '/img/posters/billy.jpg', age: '6+', duration: '1 ч 40 мин', featured: 0,
    prices: { parter: 2000, balcony: 1500 },
  },
];

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(value) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seedDatabase(db, { reset = false, now = new Date() } = {}) {
  if (reset) {
    db.exec('PRAGMA foreign_keys = OFF;');
    for (const table of [
      'tickets',
      'order_seats',
      'orders',
      'event_seats',
      'event_prices',
      'events',
      'hall_rows',
      'venue_categories',
      'venues',
      'cities',
      'admin_sessions',
      'audit_log',
    ]) {
      db.exec(`DELETE FROM ${table};`);
    }
    db.exec('PRAGMA foreign_keys = ON;');
  }

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run(key, value);
  }
  ensureAdminPassword(db, config.ADMIN_PASSWORD);

  if (db.prepare('SELECT COUNT(*) AS c FROM cities').get().c > 0) {
    return { seeded: false };
  }

  const nowIso = now.toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const cityIds = {};
    const insertCity = db.prepare('INSERT INTO cities (slug, name_ru, name_kk, name_en, sort) VALUES (?, ?, ?, ?, ?)');
    CITIES.forEach((city, index) => {
      const info = insertCity.run(city[0], city[1], city[2], city[3], index);
      cityIds[city[0]] = Number(info.lastInsertRowid);
    });

    const venueIds = {};
    const insertVenue = db.prepare('INSERT INTO venues (city_id, name, address, hall_name, layout_type, created_at) VALUES (?, ?, ?, ?, ?, ?)');
    const insertVenueCat = db.prepare(
      'INSERT INTO venue_categories (venue_id, code, name_ru, name_kk, name_en, default_price) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const insertRow = db.prepare('INSERT INTO hall_rows (venue_id, sector, row_index, row_label, seats, category_code) VALUES (?, ?, ?, ?, ?, ?)');
    for (const [city, name, address, hall, layout] of VENUES) {
      const layoutDef = LAYOUTS[layout] || LAYOUTS.theatre;
      const venueInfo = insertVenue.run(cityIds[city], name, address, hall, layout, nowIso);
      const venueId = Number(venueInfo.lastInsertRowid);
      venueIds[city + '|' + name] = venueId;
      for (const [code, price] of Object.entries(layoutDef.cats)) {
        const names = CATEGORY_NAMES[code];
        insertVenueCat.run(venueId, code, names.ru, names.kk, names.en, price);
      }
      for (const row of layoutDef.rows) {
        insertRow.run(venueId, row.sector, row.row, row.label, row.seats, row.cat);
      }
    }

    const insertEvent = db.prepare(
      `INSERT INTO events (city_id, venue_id, slug, category, title_ru, title_kk, title_en, description_ru, description_kk,
        description_en, starts_at, poster_path, age_rating, duration, status, featured, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?)`,
    );
    const insertPrice = db.prepare('INSERT INTO event_prices (event_id, category_code, price_kzt) VALUES (?, ?, ?)');
    const insertSeat = db.prepare(
      `INSERT INTO event_seats (event_id, seat_key, sector, row_index, row_label, seat_number, category_code, price_kzt, status, order_id, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
    );
    const rowsByVenue = new Map();
    const catsByVenue = new Map();
    for (const event of EVENTS) {
      const venueId = venueIds[event.city + '|' + event.venue];
      if (!venueId) throw new Error(`Seed: venue not found for ${event.slug}`);
      const info = insertEvent.run(
        cityIds[event.city],
        venueId,
        event.slug,
        event.category,
        event.title_ru,
        event.title_kk,
        event.title_en,
        event.desc_ru,
        event.desc_kk,
        event.desc_en,
        new Date(event.starts).toISOString(),
        event.poster,
        event.age,
        event.duration,
        event.featured ? 1 : 0,
        nowIso,
      );
      const eventId = Number(info.lastInsertRowid);
      if (!catsByVenue.has(venueId)) {
        catsByVenue.set(venueId, db.prepare('SELECT code, default_price FROM venue_categories WHERE venue_id = ?').all(venueId));
      }
      const prices = {};
      for (const c of catsByVenue.get(venueId)) {
        prices[c.code] = event.prices[c.code] !== undefined ? event.prices[c.code] : c.default_price;
      }
      for (const [code, price] of Object.entries(prices)) {
        insertPrice.run(eventId, code, price);
      }
      if (!rowsByVenue.has(venueId)) {
        rowsByVenue.set(venueId, db.prepare('SELECT * FROM hall_rows WHERE venue_id = ? ORDER BY row_index').all(venueId));
      }
      const rand = mulberry32(hashString(event.slug));
      for (const row of rowsByVenue.get(venueId)) {
        const price = prices[row.category_code] ?? 0;
        for (let n = 1; n <= row.seats; n += 1) {
          const blockChance = row.row_index === 1 ? 0.12 : 0.24;
          const blocked = rand() < blockChance;
          insertSeat.run(
            eventId,
            `r${row.row_index}-s${n}`,
            row.sector,
            row.row_index,
            row.row_label,
            n,
            row.category_code,
            price,
            blocked ? 'blocked' : 'free',
            nowIso,
          );
        }
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { seeded: true };
}

if (require.main === module) {
  const reset = process.argv.includes('--reset');
  const db = openDb(config.DB_PATH);
  const result = seedDatabase(db, { reset });
  console.log(result.seeded ? 'Seed complete.' : 'Database already seeded (use --reset to reseed).');
  console.log('Admin password: from ADMIN_PASSWORD env or default "admin123" (change with npm run set-password -- <password>).');
  db.close();
}

module.exports = { seedDatabase, CITIES, VENUES, EVENTS };
