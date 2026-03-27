const express = require('express');
const Database = require('better-sqlite3');
const cors = require('cors');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const bcrypt = require('bcrypt');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// База данных
const db = new Database('goldpaper.db');

// Настройка multer для приёма файлов (храним в памяти, не на диск)
const storage = multer.memoryStorage();
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

app.use(express.json());
app.use(cors({ origin: true, credentials: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Сессии
app.use(session({
  store: new SQLiteStore({ db: 'sessions.db', dir: __dirname }),
  secret: process.env.SESSION_SECRET || 'goldpaper-secret-key',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 24 }
}));

// Инициализация БД (таблицы)
function initDB() {
  // users
  db.exec(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT DEFAULT 'user',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // categories
  db.exec(`CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    slug TEXT UNIQUE NOT NULL
  )`);

  // wallpapers (теперь с BLOB)
  db.exec(`CREATE TABLE IF NOT EXISTS wallpapers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    image_data BLOB,
    image_url TEXT,          -- для внешних ссылок (можно NULL)
    mime_type TEXT,
    category_id INTEGER,
    views INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
  )`);

  // ratings
  db.exec(`CREATE TABLE IF NOT EXISTS ratings (
    user_id INTEGER,
    wallpaper_id INTEGER,
    rating INTEGER CHECK(rating BETWEEN 1 AND 5),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, wallpaper_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (wallpaper_id) REFERENCES wallpapers(id) ON DELETE CASCADE
  )`);

  // favorites
  db.exec(`CREATE TABLE IF NOT EXISTS favorites (
    user_id INTEGER,
    wallpaper_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, wallpaper_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (wallpaper_id) REFERENCES wallpapers(id) ON DELETE CASCADE
  )`);

  // Категории по умолчанию
  const catCount = db.prepare('SELECT COUNT(*) as c FROM categories').get().c;
  if (catCount === 0) {
    const insert = db.prepare('INSERT INTO categories (name, slug) VALUES (?, ?)');
    insert.run('Архитектура', 'architecture');
    insert.run('Текстуры', 'textures');
    insert.run('Аниме', 'anime');
    insert.run('Абстракция', 'abstraction');
    console.log('✅ Категории добавлены');
  }

  // Тестовый админ
  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (userCount === 0) {
    const hash = bcrypt.hashSync('admin123', 10);
    db.prepare('INSERT INTO users (username, email, password, role) VALUES (?, ?, ?, ?)')
      .run('admin', 'admin@goldpaper.ru', hash, 'admin');
    console.log('✅ Админ: admin / admin123');
  }

  // Несколько примеров обоев (внешние ссылки, чтобы сразу было не пусто)
  const wpCount = db.prepare('SELECT COUNT(*) as c FROM wallpapers').get().c;
  if (wpCount === 0) {
    const abstractCat = db.prepare('SELECT id FROM categories WHERE slug = ?').get('abstraction');
    if (abstractCat) {
      const insert = db.prepare('INSERT INTO wallpapers (title, image_url, category_id) VALUES (?, ?, ?)');
      insert.run('Пример 1', 'https://images.pexels.com/photos/1054218/pexels-photo-1054218.jpeg', abstractCat.id);
      insert.run('Пример 2', 'https://images.pexels.com/photos/1261728/pexels-photo-1261728.jpeg', abstractCat.id);
      console.log('✅ Добавлены примеры обоев (внешние)');
    }
  }
}
initDB();

// Middleware
function isAuthenticated(req, res, next) {
  if (req.session.userId) return next();
  res.status(401).json({ error: 'Unauthorized' });
}
function isAdmin(req, res, next) {
  if (req.session.userId && req.session.role === 'admin') return next();
  res.status(403).json({ error: 'Forbidden' });
}

// ========== API ==========

// Auth
app.post('/api/auth/register', async (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !email || !password) return res.status(400).json({ error: 'Все поля обязательны' });
  try {
    const existing = db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(username, email);
    if (existing) return res.status(400).json({ error: 'Пользователь уже существует' });
    const hash = bcrypt.hashSync(password, 10);
    const info = db.prepare('INSERT INTO users (username, email, password) VALUES (?, ?, ?)').run(username, email, hash);
    req.session.userId = info.lastInsertRowid;
    req.session.username = username;
    req.session.role = 'user';
    res.json({ id: info.lastInsertRowid, username, role: 'user' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !bcrypt.compareSync(password, user.password)) return res.status(401).json({ error: 'Неверные данные' });
  req.session.userId = user.id;
  req.session.username = user.username;
  req.session.role = user.role;
  res.json({ id: user.id, username: user.username, role: user.role });
});

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy();
  res.json({ status: 'ok' });
});

app.get('/api/user/me', (req, res) => {
  if (!req.session.userId) return res.json(null);
  res.json({ id: req.session.userId, username: req.session.username, role: req.session.role });
});

// Категории
app.get('/api/categories', (req, res) => {
  const categories = db.prepare('SELECT id, name, slug FROM categories ORDER BY name').all();
  res.json(categories);
});

// Получение обоев (список)
app.get('/api/wallpapers', (req, res) => {
  const { category, limit = 20, offset = 0 } = req.query;
  let sql = `
    SELECT w.id, w.title, w.mime_type,
    (w.image_data IS NOT NULL) as has_image,
    w.image_url,
    c.name as category_name,
    COALESCE(avg(r.rating), 0) as avg_rating,
    COUNT(r.rating) as ratings_count
    FROM wallpapers w
    LEFT JOIN categories c ON w.category_id = c.id
    LEFT JOIN ratings r ON w.id = r.wallpaper_id
  `;
  const params = [];
  if (category) {
    sql += ` WHERE c.slug = ?`;
    params.push(category);
  }
  sql += ` GROUP BY w.id ORDER BY w.created_at DESC LIMIT ? OFFSET ?`;
  params.push(limit, offset);

  const wallpapers = db.prepare(sql).all(...params);

  if (req.session.userId) {
    for (const wp of wallpapers) {
      const rating = db.prepare('SELECT rating FROM ratings WHERE user_id = ? AND wallpaper_id = ?')
        .get(req.session.userId, wp.id);
      wp.user_rating = rating ? rating.rating : null;
      const fav = db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND wallpaper_id = ?')
        .get(req.session.userId, wp.id);
      wp.is_favorite = !!fav;
    }
  }
  res.json(wallpapers);
});

// Отдача изображения (BLOB)
app.get('/api/images/:id', (req, res) => {
  const wallpaper = db.prepare('SELECT image_data, mime_type FROM wallpapers WHERE id = ?').get(req.params.id);
  if (!wallpaper || !wallpaper.image_data) {
    return res.status(404).send('Image not found');
  }
  res.set('Content-Type', wallpaper.mime_type);
  res.send(wallpaper.image_data);
});

// Загрузка нового обоя (админ) – сохраняем в BLOB
app.post('/api/wallpapers', isAdmin, upload.single('image'), (req, res) => {
  const { title, category_id } = req.body;
  if (!title || !category_id || !req.file) {
    return res.status(400).json({ error: 'Заполните все поля' });
  }
  const stmt = db.prepare(`
    INSERT INTO wallpapers (title, image_data, mime_type, category_id)
    VALUES (?, ?, ?, ?)
  `);
  const info = stmt.run(title, req.file.buffer, req.file.mimetype, category_id);
  res.json({ id: info.lastInsertRowid, title });
});

// Оценка
app.post('/api/wallpapers/:id/rate', isAuthenticated, (req, res) => {
  const wallpaperId = req.params.id;
  const { rating } = req.body;
  if (!rating || rating < 1 || rating > 5) return res.status(400).json({ error: 'Рейтинг от 1 до 5' });
  db.prepare(`INSERT INTO ratings (user_id, wallpaper_id, rating) VALUES (?, ?, ?)
    ON CONFLICT(user_id, wallpaper_id) DO UPDATE SET rating = excluded.rating`)
    .run(req.session.userId, wallpaperId, rating);
  res.json({ status: 'ok' });
});

// Избранное
app.get('/api/favorites', isAuthenticated, (req, res) => {
  const favs = db.prepare(`
    SELECT w.id, w.title, w.mime_type, (w.image_data IS NOT NULL) as has_image, w.image_url
    FROM favorites f
    JOIN wallpapers w ON f.wallpaper_id = w.id
    WHERE f.user_id = ?
    ORDER BY f.created_at DESC
  `).all(req.session.userId);
  res.json(favs);
});

app.post('/api/favorites/:id', isAuthenticated, (req, res) => {
  const wallpaperId = req.params.id;
  try {
    db.prepare('INSERT INTO favorites (user_id, wallpaper_id) VALUES (?, ?)').run(req.session.userId, wallpaperId);
    res.json({ status: 'added' });
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT') res.json({ status: 'already' });
    else throw err;
  }
});

app.delete('/api/favorites/:id', isAuthenticated, (req, res) => {
  db.prepare('DELETE FROM favorites WHERE user_id = ? AND wallpaper_id = ?').run(req.session.userId, req.params.id);
  res.json({ status: 'removed' });
});

// Запуск
app.listen(PORT, () => {
  console.log(`🚀 Сервер запущен на порту ${PORT}`);
});