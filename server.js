const express = require('express');
const session = require('express-session');
const bcrypt = require('bcrypt');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// Ensure database file exists
const DB_PATH = './jee_study.db';
const dbExists = fs.existsSync(DB_PATH);
const db = new sqlite3.Database(DB_PATH, (err) => {
    if (err) {
        console.error('Database connection error:', err);
    } else {
        console.log('Connected to SQLite database.');
        initDatabase();
    }
});

function initDatabase() {
    db.serialize(() => {
        // Users table
        db.run(`CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            name TEXT NOT NULL,
            profile_picture TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            current_streak INTEGER DEFAULT 0,
            best_streak INTEGER DEFAULT 0,
            last_active_date DATE
        )`);

        // Tasks table
        db.run(`CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            task_name TEXT NOT NULL,
            subject TEXT,
            estimated_minutes INTEGER NOT NULL,
            actual_minutes INTEGER,
            status TEXT DEFAULT 'pending',
            started_at DATETIME,
            completed_at DATETIME,
            task_date DATE NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )`);

        // Daily summaries table
        db.run(`CREATE TABLE IF NOT EXISTS daily_summaries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            summary_date DATE NOT NULL,
            maths_problems INTEGER DEFAULT 0,
            physics_problems INTEGER DEFAULT 0,
            chemistry_problems INTEGER DEFAULT 0,
            topics_covered TEXT,
            total_study_hours REAL DEFAULT 0,
            notes TEXT,
            self_rating INTEGER,
            tasks_completed INTEGER DEFAULT 0,
            tasks_total INTEGER DEFAULT 0,
            success_rate REAL DEFAULT 0,
            ended_at DATETIME,
            FOREIGN KEY (user_id) REFERENCES users(id),
            UNIQUE(user_id, summary_date)
        )`);

        // Active sessions table
        db.run(`CREATE TABLE IF NOT EXISTS active_sessions (
            user_id INTEGER PRIMARY KEY,
            active_task_id INTEGER,
            last_seen DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id),
            FOREIGN KEY (active_task_id) REFERENCES tasks(id)
        )`);
    });
}

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));

app.use(session({
    secret: 'jee-study-secret-key-prod',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false, maxAge: 30 * 24 * 60 * 60 * 1000 } // 30 days
}));

// Auth Middleware
function requireAuth(req, res, next) {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Not authenticated' });
    }
    next();
}

// --- API ROUTES ---

// Auth
app.post('/api/register', async (req, res) => {
    const { username, password, name } = req.body;
    if (!username || !password || !name) return res.status(400).json({ error: 'All fields required' });

    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        db.run(`INSERT INTO users (username, password, name, profile_picture) VALUES (?, ?, ?, ?)`, 
            [username, hashedPassword, name, name.charAt(0).toUpperCase()], 
            function(err) {
                if (err) {
                    return res.status(400).json({ error: 'Username already exists' });
                }
                req.session.userId = this.lastID;
                req.session.userName = name;
                res.json({ success: true, userId: this.lastID });
            }
        );
    } catch (err) {
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    db.get(`SELECT * FROM users WHERE username = ?`, [username], async (err, user) => {
        if (err || !user) return res.status(401).json({ error: 'Invalid credentials' });
        
        const match = await bcrypt.compare(password, user.password);
        if (match) {
            req.session.userId = user.id;
            req.session.userName = user.name;
            res.json({ success: true, userId: user.id });
        } else {
            res.status(401).json({ error: 'Invalid credentials' });
        }
    });
});

app.get('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ success: true });
});

app.get('/api/current-user', requireAuth, (req, res) => {
    db.get('SELECT id, name, username, profile_picture FROM users WHERE id = ?', [req.session.userId], (err, row) => {
        if (err) return res.status(500).json({error: err.message});
        res.json(row);
    });
});

// Tasks
app.post('/api/tasks/batch-add', requireAuth, (req, res) => {
    const { tasks } = req.body; // Array of objects
    const userId = req.session.userId;
    const stmt = db.prepare(`INSERT INTO tasks (user_id, task_name, subject, estimated_minutes, task_date) VALUES (?, ?, ?, ?, DATE('now'))`);
    
    db.serialize(() => {
        tasks.forEach(task => {
            stmt.run(userId, task.task_name, task.subject, task.estimated_minutes);
        });
        stmt.finalize((err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true });
        });
    });
});

app.get('/api/tasks/today', requireAuth, (req, res) => {
    const userId = req.session.userId;
    db.all(`SELECT * FROM tasks WHERE user_id = ? AND task_date = DATE('now') ORDER BY created_at ASC`, [userId], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.get('/api/users/:userId/tasks/date/:date', requireAuth, (req, res) => {
    const { userId, date } = req.params;
    const dateVal = date === 'today' ? "DATE('now')" : `'${date}'`;
    db.all(`SELECT * FROM tasks WHERE user_id = ? AND task_date = ${dateVal} AND started_at IS NOT NULL ORDER BY started_at ASC`, [userId], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/tasks/:id/start', requireAuth, (req, res) => {
    const taskId = req.params.id;
    const userId = req.session.userId;
    const now = new Date().toISOString();

    db.serialize(() => {
        // Stop any currently active task for this user
        db.run(`DELETE FROM active_sessions WHERE user_id = ?`, [userId]);
        
        // Update task status
        db.run(`UPDATE tasks SET status = 'in_progress', started_at = ? WHERE id = ? AND user_id = ?`, [now, taskId, userId]);
        
        // Create new active session
        db.run(`INSERT INTO active_sessions (user_id, active_task_id) VALUES (?, ?)`, [userId, taskId], (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true, started_at: now });
        });
    });
});

app.post('/api/tasks/:id/complete', requireAuth, (req, res) => {
    const taskId = req.params.id;
    const userId = req.session.userId;
    const now = new Date().toISOString();

    db.get(`SELECT started_at, estimated_minutes FROM tasks WHERE id = ?`, [taskId], (err, task) => {
        if (err || !task) return res.status(404).json({ error: 'Task not found' });
        if (!task.started_at) return res.status(400).json({ error: 'Task not started' });

        const start = new Date(task.started_at);
        const end = new Date();
        const actualMinutes = Math.round((end - start) / 60000);
        
        // Determine if on time (allowing 5 min buffer)
        const status = actualMinutes <= (task.estimated_minutes + 5) ? 'completed_ontime' : 'completed_delayed';

        db.serialize(() => {
            db.run(`UPDATE tasks SET status = ?, completed_at = ?, actual_minutes = ? WHERE id = ?`, 
                [status, now, actualMinutes, taskId]);
            db.run(`DELETE FROM active_sessions WHERE user_id = ?`, [userId], (err) => {
                if (err) return res.status(500).json({ error: err.message });
                res.json({ success: true, actual_minutes: actualMinutes, status });
            });
        });
    });
});

app.get('/api/users/:userId/tasks/active', requireAuth, (req, res) => {
    const query = `
        SELECT t.* 
        FROM active_sessions s
        JOIN tasks t ON s.active_task_id = t.id
        WHERE s.user_id = ?
    `;
    db.get(query, [req.params.userId], (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(row || null);
    });
});


// Feed & Realtime
app.get('/api/feed/active', requireAuth, (req, res) => {
    // Get all users
    db.all(`SELECT id, name, profile_picture FROM users`, [], (err, users) => {
        if (err) return res.status(500).json({ error: err.message });
        
        // Get active sessions
        const query = `
            SELECT s.user_id, t.id as task_id, t.task_name, t.subject, t.started_at, t.estimated_minutes
            FROM active_sessions s
            JOIN tasks t ON s.active_task_id = t.id
        `;
        
        db.all(query, [], (err, activeTasks) => {
            if (err) return res.status(500).json({ error: err.message });

            // Get daily stats for each user (Tasks completed today)
            const statsQuery = `
                SELECT user_id, 
                    COUNT(CASE WHEN status='completed_ontime' THEN 1 END) as ontime,
                    COUNT(CASE WHEN status='completed_delayed' THEN 1 END) as delayed,
                    COUNT(*) as total
                FROM tasks 
                WHERE task_date = DATE('now') AND status LIKE 'completed%'
                GROUP BY user_id
            `;

            db.all(statsQuery, [], (err, stats) => {
                if(err) return res.status(500).json({ error: err.message });

                const feed = users.map(user => {
                    const active = activeTasks.find(t => t.user_id === user.id);
                    const userStats = stats.find(s => s.user_id === user.id) || { ontime: 0, delayed: 0, total: 0 };
                    
                    // Calculate elapsed if active
                    let elapsed = 0;
                    if (active) {
                        const start = new Date(active.started_at).getTime();
                        elapsed = Math.floor((Date.now() - start) / 1000); // seconds
                    }

                    return {
                        id: user.id,
                        name: user.name,
                        initial: user.profile_picture,
                        activeTask: active ? {
                            ...active,
                            elapsed: elapsed
                        } : null,
                        stats: {
                            ontime: userStats.ontime,
                            delayed: userStats.delayed,
                            total: userStats.total,
                            successRate: userStats.total > 0 ? Math.round((userStats.ontime / userStats.total) * 100) : 0
                        }
                    };
                });
                res.json(feed);
            });
        });
    });
});

app.get('/api/stream', requireAuth, (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    
    // Initial data
    const sendData = () => {
        // Reuse the logic from /api/feed/active mostly, but internally
        // To save code, client will poll or we use simple keep alive here
        // For simplicity in this structure, we'll let client poll via /api/feed/active
        // or just send a 'tick' event
        res.write(`data: {"type":"tick"}\n\n`);
    };

    const interval = setInterval(sendData, 5000);

    req.on('close', () => {
        clearInterval(interval);
    });
});

// Summary & Profile
app.post('/api/summary/end-day', requireAuth, (req, res) => {
    const { 
        maths_problems, physics_problems, chemistry_problems, 
        topics_covered, notes, self_rating, total_study_hours 
    } = req.body;
    
    const userId = req.session.userId;
    const date = new Date().toISOString().split('T')[0];

    db.all(`SELECT status FROM tasks WHERE user_id = ? AND task_date = ?`, [userId, date], (err, tasks) => {
        if(err) return res.status(500).json({ error: err.message });
        
        const completed = tasks.filter(t => t.status.startsWith('completed')).length;
        const total = tasks.length;
        const successRate = total > 0 ? (completed / total) * 100 : 0;

        // Insert summary
        const stmt = db.prepare(`
            INSERT INTO daily_summaries (
                user_id, summary_date, maths_problems, physics_problems, chemistry_problems,
                topics_covered, notes, self_rating, tasks_completed, tasks_total, 
                success_rate, total_study_hours, ended_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        `);
        
        stmt.run(userId, date, maths_problems, physics_problems, chemistry_problems, 
            topics_covered, notes, self_rating, completed, total, successRate, total_study_hours,
            (err) => {
                if (err) return res.status(500).json({ error: 'Summary already exists for today' });
                
                // Update streak logic here (simplified)
                res.json({ success: true });
            }
        );
    });
});

app.get('/api/users/:userId/profile', requireAuth, (req, res) => {
    const userId = req.params.userId;
    
    db.get(`SELECT * FROM users WHERE id = ?`, [userId], (err, user) => {
        if (err || !user) return res.status(404).json({error: 'User not found'});
        
        // Get summaries
        db.all(`SELECT * FROM daily_summaries WHERE user_id = ? ORDER BY summary_date DESC LIMIT 7`, [userId], (err, summaries) => {
            if(err) return res.status(500).json({error: err.message});
            
            // Calculate totals
            let totalHours = 0;
            let totalProblems = 0;
            let tasksDone = 0;
            let tasksTotal = 0;
            
            // Subject wise (simplified aggregation)
            let mathsP = 0, physicsP = 0, chemP = 0;

            summaries.forEach(s => {
                totalHours += s.total_study_hours;
                totalProblems += (s.maths_problems + s.physics_problems + s.chemistry_problems);
                tasksDone += s.tasks_completed;
                tasksTotal += s.tasks_total;
                mathsP += s.maths_problems;
                physicsP += s.physics_problems;
                chemP += s.chemistry_problems;
            });

            const overallSuccess = tasksTotal > 0 ? Math.round((tasksDone/tasksTotal)*100) : 0;

            res.json({
                user: { id: user.id, name: user.name, username: user.username, joined: user.created_at, letter: user.profile_picture },
                stats: {
                    hours: totalHours.toFixed(1),
                    problems: totalProblems,
                    tasksDone,
                    successRate: overallSuccess
                },
                subjects: {
                    maths: mathsP,
                    physics: physicsP,
                    chemistry: chemP
                },
                history: summaries
            });
        });
    });
});

app.get('/api/leaderboard/:period', requireAuth, (req, res) => {
    const period = req.params.period; // 'weekly', 'monthly', 'alltime'
    let dateFilter = "";
    
    if (period === 'weekly') {
        dateFilter = "AND summary_date >= date('now', '-7 days')";
    } else if (period === 'monthly') {
        dateFilter = "AND summary_date >= date('now', '-30 days')";
    }

    const query = `
        SELECT u.id, u.name, u.profile_picture,
            SUM(s.total_study_hours) as hours,
            SUM(s.maths_problems + s.physics_problems + s.chemistry_problems) as problems,
            AVG(s.success_rate) as success_rate,
            SUM(s.tasks_completed) as tasks_done,
            SUM(s.tasks_total) as tasks_total
        FROM users u
        LEFT JOIN daily_summaries s ON u.id = s.user_id
        WHERE 1=1 ${dateFilter}
        GROUP BY u.id
    `;
    
    db.all(query, [], (err, rows) => {
        if(err) return res.status(500).json({ error: err.message });
        res.json(rows.map(r => ({
            ...r,
            hours: r.hours || 0,
            problems: r.problems || 0,
            success_rate: Math.round(r.success_rate || 0),
            tasks_done: r.tasks_done || 0
        })));
    });
});

app.get('/', (req, res) => {
    if (req.session.userId) {
        res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
    } else {
        res.sendFile(path.join(__dirname, 'public', 'index.html'));
    }
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
});