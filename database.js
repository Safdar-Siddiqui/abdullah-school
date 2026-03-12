const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.resolve(__dirname, 'db', 'school.db');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error connecting to the database', err.message);
    } else {
        console.log('Connected to the SQLite database.');
        initializeDb();
    }
});

function initializeDb() {
    db.serialize(() => {
        // Admissions Table: for incoming registration requests
        db.run(`CREATE TABLE IF NOT EXISTS admissions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            parent_name TEXT NOT NULL,
            child_name TEXT NOT NULL,
            age INTEGER NOT NULL,
            phone TEXT NOT NULL,
            grade TEXT NOT NULL,
            message TEXT,
            status TEXT DEFAULT 'Pending',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        // Events Table: for dynamic event management
        db.run(`CREATE TABLE IF NOT EXISTS events (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            description TEXT,
            date DATE,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        // Events Media Table
        db.run(`CREATE TABLE IF NOT EXISTS events_media (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            event_id TEXT NOT NULL,
            type TEXT NOT NULL,
            url TEXT NOT NULL,
            FOREIGN KEY (event_id) REFERENCES events(id)
        )`);

        // Notices Table: for saved notices
        db.run(`CREATE TABLE IF NOT EXISTS notices (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            alignment TEXT DEFAULT 'ltr',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        // Students Table: for enrolled students
        db.run(`CREATE TABLE IF NOT EXISTS students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            parent_name TEXT NOT NULL,
            grade TEXT NOT NULL,
            phone TEXT NOT NULL,
            admission_date DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        // Fees Table: for tracking student fees
        db.run(`CREATE TABLE IF NOT EXISTS fees (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL,
            month TEXT NOT NULL,
            amount REAL NOT NULL,
            fee_type TEXT DEFAULT 'Tuition',
            status TEXT DEFAULT 'Unpaid',
            due_date DATE,
            paid_date DATE,
            receipt_number TEXT,
            FOREIGN KEY (student_id) REFERENCES students(id)
        )`);

        // Users Table: for Admin Auth
        db.run(`CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL
        )`, () => {
            // Create default admin if not exists (password: admin123)
            const defaultHash = '$2a$10$X87o.9.F4zXkV1pU/B7hYeIwvq66kGv3x1f5Hq84x6IqMh8fOqNnK';
            db.run(`INSERT OR IGNORE INTO users (username, password_hash) VALUES ('admin', ?)`, [defaultHash]);
        });

        // Attendance Table
        db.run(`CREATE TABLE IF NOT EXISTS attendance (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL,
            date DATE NOT NULL,
            status TEXT NOT NULL,
            FOREIGN KEY (student_id) REFERENCES students(id)
        )`);

        // Courses Table
        db.run(`CREATE TABLE IF NOT EXISTS courses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL,
            course_name TEXT NOT NULL,
            FOREIGN KEY (student_id) REFERENCES students(id)
        )`);
    });
}

// Helper methods for promises
const dbGet = (query, params = []) => new Promise((resolve, reject) => {
    db.get(query, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
    });
});

const dbAll = (query, params = []) => new Promise((resolve, reject) => {
    db.all(query, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
    });
});

const dbRun = (query, params = []) => new Promise((resolve, reject) => {
    db.run(query, params, function (err) {
        if (err) reject(err);
        else resolve(this); // can access this.lastID, this.changes
    });
});

module.exports = {
    db,
    dbGet,
    dbAll,
    dbRun
};
