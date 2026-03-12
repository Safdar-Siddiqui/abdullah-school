const express = require('express');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = 'super-secret-abdullah-key';

// Crash Handlers
process.on('uncaughtException', (err) => console.error('CRITICAL UNCAUGHT EXCEPTION:', err));
process.on('unhandledRejection', (err) => console.error('CRITICAL UNHANDLED REJECTION:', err));

// --- Debug Logger ---
app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
    next();
});

// --- Middleware ---
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// --- BASE ROUTES ---
app.get('/ping', (req, res) => res.send('pong'));

// ==========================================
// API Endpoints: Auth
// ==========================================
app.post('/api/login', async (req, res) => {
    try {
        console.log('Login attempt:', req.body.username);
        const { username, password } = req.body;
        const user = await db.dbGet('SELECT * FROM users WHERE username = ?', [username]);
        if (!user) return res.status(401).json({ success: false, message: 'Invalid credentials' });
        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) return res.status(401).json({ success: false, message: 'Invalid credentials' });
        const token = jwt.sign({ username: user.username }, JWT_SECRET, { expiresIn: '8h' });
        res.json({ success: true, token });
    } catch (e) {
        console.error('Login Error:', e);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

// Admin Auth Middleware
const authenticateAdmin = (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.split(' ')[1];
        jwt.verify(token, JWT_SECRET, (err, user) => {
            if (err) {
                console.log('Token verification failed');
                return res.sendStatus(403);
            }
            req.user = user;
            next();
        });
    } else {
        console.log('No auth header found');
        res.sendStatus(401);
    }
};

// ==========================================
// API Endpoints: Admissions
// ==========================================
app.get('/api/admissions', authenticateAdmin, async (req, res) => {
    try {
        console.log('Fetching admissions...');
        const admissions = await db.dbAll(`SELECT * FROM admissions ORDER BY created_at DESC`);
        res.json(admissions);
    } catch (error) {
        console.error('Fetch Admissions Error:', error);
        res.status(500).json([]);
    }
});

app.post('/api/admissions', async (req, res) => {
    try {
        const { parent_name, child_name, age, phone, grade, message } = req.body;
        const result = await db.dbRun(
            `INSERT INTO admissions (parent_name, child_name, age, phone, grade, message) VALUES (?, ?, ?, ?, ?, ?)`,
            [parent_name, child_name, age, phone, grade, message]
        );
        res.status(201).json({ success: true, message: 'Submitted', id: result.lastID });
    } catch (error) {
        console.error('Post Admission Error:', error);
        res.status(500).json({ success: false });
    }
});

app.post('/api/admissions/:id/approve', authenticateAdmin, async (req, res) => {
    try {
        const id = req.params.id;
        const admission = await db.dbGet(`SELECT * FROM admissions WHERE id = ?`, [id]);
        if (!admission) return res.status(404).json({ success: false, message: 'Not found' });

        const sResult = await db.dbRun(
            `INSERT INTO students (name, parent_name, grade, phone) VALUES (?, ?, ?, ?)`,
            [admission.child_name, admission.parent_name, admission.grade, admission.phone]
        );

        await db.dbRun(`UPDATE admissions SET status = 'Approved' WHERE id = ?`, [id]);

        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + 10);
        const month = dueDate.toLocaleString('default', { month: 'long', year: 'numeric' });

        await db.dbRun(
            `INSERT INTO fees (student_id, month, amount, due_date, fee_type) VALUES (?, ?, ?, ?, ?)`,
            [sResult.lastID, month, 5000, dueDate.toISOString().split('T')[0], 'Admission']
        );

        res.json({ success: true });
    } catch (e) {
        console.error('Approve Error:', e);
        res.status(500).json({ success: false });
    }
});

// ==========================================
// API Endpoints: Fees
// ==========================================
app.get('/api/fees', authenticateAdmin, async (req, res) => {
    try {
        console.log('Fetching fees...');
        let query = `
            SELECT fees.*, students.name, students.grade 
            FROM fees 
            JOIN students ON fees.student_id = students.id 
        `;
        const params = [];
        if (req.query.student_id) {
            query += ` WHERE fees.student_id = ? `;
            params.push(req.query.student_id);
        }
        query += ` ORDER BY fees.due_date DESC `;
        const fees = await db.dbAll(query, params);
        res.json(fees);
    } catch (e) {
        console.error('Fetch Fees Error:', e);
        res.status(500).json([]);
    }
});

app.post('/api/fees/manual', authenticateAdmin, async (req, res) => {
    try {
        const { student_id, items, month, due_date } = req.body;
        // items is an array of { type, amount }
        for (const item of items) {
            await db.dbRun(
                `INSERT INTO fees (student_id, month, amount, fee_type, due_date) VALUES (?, ?, ?, ?, ?)`,
                [student_id, month, item.amount, item.type, due_date]
            );
        }
        res.json({ success: true });
    } catch (e) {
        console.error('Manual Fee Error:', e);
        res.status(500).json({ success: false });
    }
});

app.post('/api/fees/pay-online', async (req, res) => {
    try {
        const { student_name, parent_name, roll_no } = req.body;
        const student = await db.dbGet(
            `SELECT id FROM students WHERE id = ? AND LOWER(name) LIKE LOWER(?) AND LOWER(parent_name) LIKE LOWER(?)`,
            [parseInt(roll_no), `%${student_name.trim()}%`, `%${parent_name.trim()}%`]
        );

        if (!student) {
            return res.status(404).json({ success: false, message: 'Student record not found. Please check Roll No and Name.' });
        }

        const fee = await db.dbGet(`SELECT * FROM fees WHERE student_id = ? AND status = 'Unpaid' ORDER BY due_date ASC LIMIT 1`, [student.id]);
        if (!fee) return res.status(400).json({ success: false, message: 'No unpaid fees found for this student.' });

        await db.dbRun(`UPDATE fees SET status = 'Paid', paid_date = ? WHERE id = ?`, [new Date().toISOString().split('T')[0], fee.id]);
        res.json({ success: true, message: 'Payment successful!' });
    } catch (err) {
        console.error('Pay Online Error:', err);
        res.status(500).json({ success: false, message: 'Server error during payment.' });
    }
});

app.post('/api/fees/pay/:id', authenticateAdmin, async (req, res) => {
    try {
        const receiptNo = 'REC-' + Date.now().toString().slice(-6);
        await db.dbRun(`UPDATE fees SET status = 'Paid', paid_date = ?, receipt_number = ? WHERE id = ?`,
            [new Date().toISOString().split('T')[0], receiptNo, req.params.id]);
        res.json({ success: true, receipt_number: receiptNo });
    } catch (e) { res.status(500).json({ success: false }); }
});

app.get('/api/challan/:id', authenticateAdmin, async (req, res) => {
    try {
        const fee = await db.dbGet(`
            SELECT fees.*, students.name as student_name, students.parent_name, students.grade 
            FROM fees JOIN students ON fees.student_id = students.id 
            WHERE fees.id = ?`, [req.params.id]);
        if (!fee) return res.status(404).json({ success: false });
        res.json({ success: true, data: fee });
    } catch (e) { res.status(500).json({ success: false }); }
});

// ==========================================
// API Endpoints: Students
// ==========================================
app.get('/api/students', authenticateAdmin, async (req, res) => {
    try {
        const search = req.query.search;
        let query = `SELECT * FROM students`;
        const params = [];
        if (search) {
            query += ` WHERE name LIKE ? OR id LIKE ? OR phone LIKE ?`;
            params.push(`%${search}%`, `%${search}%`, `%${search}%`);
        }
        query += ` ORDER BY id DESC`;
        const students = await db.dbAll(query, params);
        res.json(students);
    } catch (e) { res.status(500).json([]); }
});

app.get('/api/students/:id', authenticateAdmin, async (req, res) => {
    try {
        console.log('Fetching student profile:', req.params.id);
        const s = await db.dbGet(`SELECT * FROM students WHERE id = ?`, [req.params.id]);
        if (!s) return res.status(404).json({ success: false });
        const fees = await db.dbAll(`SELECT * FROM fees WHERE student_id = ? ORDER BY due_date DESC`, [s.id]);
        const att = await db.dbAll(`SELECT * FROM attendance WHERE student_id = ? ORDER BY date DESC LIMIT 30`, [s.id]);
        const courses = await db.dbAll(`SELECT * FROM courses WHERE student_id = ?`, [s.id]);
        res.json({ success: true, data: { ...s, fees, attendance: att, courses } });
    } catch (e) {
        console.error('Fetch Student Detail Error:', e);
        res.status(500).json({ success: false });
    }
});

// ==========================================
// API Endpoints: Attendance
// ==========================================
app.get('/api/attendance', authenticateAdmin, async (req, res) => {
    try {
        const { date, grade } = req.query;
        if (!date || !grade) return res.status(400).json({ success: false, message: 'Date and Grade required' });

        // Get all students in that grade
        const students = await db.dbAll(`SELECT id, name FROM students WHERE grade = ? ORDER BY name ASC`, [grade]);

        // Get attendance for those students on that date
        const attendance = await db.dbAll(`SELECT student_id, status FROM attendance WHERE date = ? AND student_id IN (SELECT id FROM students WHERE grade = ?)`, [date, grade]);

        // Map attendance status to students
        const attendanceMap = {};
        attendance.forEach(a => { attendanceMap[a.student_id] = a.status; });

        const result = students.map(s => ({
            id: s.id,
            name: s.name,
            status: attendanceMap[s.id] || 'Present' // Default to Present if not marked
        }));

        res.json(result);
    } catch (e) {
        console.error('Fetch Attendance Error:', e);
        res.status(500).json([]);
    }
});

app.post('/api/attendance', authenticateAdmin, async (req, res) => {
    try {
        const { date, records } = req.body; // records is an array of { student_id, status }
        if (!date || !records) return res.status(400).json({ success: false, message: 'Date and records required' });

        for (const record of records) {
            // Upsert strategy: DELETE then INSERT
            await db.dbRun(`DELETE FROM attendance WHERE student_id = ? AND date = ?`, [record.student_id, date]);
            await db.dbRun(`INSERT INTO attendance (student_id, date, status) VALUES (?, ?, ?)`, [record.student_id, date, record.status]);
        }

        res.json({ success: true });
    } catch (e) {
        console.error('Save Attendance Error:', e);
        res.status(500).json({ success: false });
    }
});

// ==========================================
// API Endpoints: Events
// ==========================================
app.get('/api/events', async (req, res) => {
    try {
        const events = await db.dbAll(`SELECT * FROM events ORDER BY date DESC`);
        res.json(events);
    } catch (e) { res.status(500).json([]); }
});

app.post('/api/events', authenticateAdmin, async (req, res) => {
    try {
        const { id, title, description, date } = req.body;
        await db.dbRun(`INSERT INTO events (id, title, description, date) VALUES (?, ?, ?, ?)`, [id, title, description, date]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ success: false }); }
});

app.delete('/api/events/:id', authenticateAdmin, async (req, res) => {
    try {
        await db.dbRun(`DELETE FROM events WHERE id = ?`, [req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ success: false }); }
});

// ==========================================
// API Endpoints: Notices
// ==========================================
app.get('/api/notices', authenticateAdmin, async (req, res) => {
    try {
        const notices = await db.dbAll(`SELECT * FROM notices ORDER BY created_at DESC`);
        res.json(notices);
    } catch (e) { res.status(500).json([]); }
});

app.post('/api/notices', authenticateAdmin, async (req, res) => {
    try {
        const { title, content, alignment } = req.body;
        await db.dbRun(`INSERT INTO notices (title, content, alignment) VALUES (?, ?, ?)`, [title, content, alignment]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ success: false }); }
});

app.get('/api/events/:id/media', async (req, res) => {
    try {
        const media = await db.dbAll(`SELECT * FROM events_media WHERE event_id = ? ORDER BY id DESC`, [req.params.id]);
        res.json(media);
    } catch (err) { res.status(500).json([]); }
});

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(__dirname, 'public', 'uploads')),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const upload = multer({ storage });

app.post('/api/events/:id/media', authenticateAdmin, upload.single('media'), async (req, res) => {
    try {
        const fileUrl = '/uploads/' + req.file.filename;
        const type = req.file.mimetype.startsWith('video') ? 'video' : 'image';
        await db.dbRun(`INSERT INTO events_media (event_id, type, url) VALUES (?, ?, ?)`, [req.params.id, type, fileUrl]);
        res.json({ success: true, url: fileUrl });
    } catch (e) { res.status(500).json({ success: false }); }
});

// --- Static and Catch-all ---
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'public', 'uploads')));

app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// 404 Handler
app.use((req, res) => {
    console.log(`404 - NOT FOUND: ${req.method} ${req.url}`);
    res.status(404).send('Not Found');
});

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
