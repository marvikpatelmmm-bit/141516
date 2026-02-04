let activeTaskId = null;
let activeTaskStartTime = null;
let timerInterval = null;

document.addEventListener('DOMContentLoaded', () => {
    loadTasks();
    addInputRow(); // Add first row to plan modal
    checkActiveTask();
});

// --- Task Management ---

async function loadTasks() {
    const res = await fetch('/api/tasks/today');
    const tasks = await res.json();
    renderTasks(tasks);
    updateDayStats(tasks);
    loadDashTimeline();
}

function renderTasks(tasks) {
    const container = document.getElementById('todo-list');
    container.innerHTML = '';
    
    if (tasks.length === 0) {
        container.innerHTML = '<div class="empty-state" style="text-align:center; padding:20px; color:var(--text-muted)">No tasks planned today.</div>';
        return;
    }

    tasks.forEach(task => {
        const div = document.createElement('div');
        div.className = 'task-card';
        if (task.status === 'completed_ontime') div.style.borderLeft = '4px solid var(--accent-green)';
        if (task.status === 'completed_delayed') div.style.borderLeft = '4px solid var(--accent-orange)';
        if (task.status === 'in_progress') div.style.borderLeft = '4px solid var(--accent-purple)';

        let buttonHtml = '';
        if (task.status === 'pending') {
            buttonHtml = `<button onclick="startTask(${task.id})" class="btn-primary" style="padding:6px 12px; font-size:12px">Start</button>`;
        } else if (task.status === 'in_progress') {
            buttonHtml = `<span style="color:var(--accent-purple); font-size:12px">▶ In Progress</span>`;
        } else {
            buttonHtml = `<span style="color:var(--text-muted); font-size:12px">✓ Done (${task.actual_minutes}m)</span>`;
        }

        div.innerHTML = `
            <div class="task-meta">
                <span class="subject-tag ${getSubjectClass(task.subject)}">${task.subject || 'General'}</span>
                <span>${task.estimated_minutes} min</span>
            </div>
            <h4>${task.task_name}</h4>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px;">
                <span style="font-size:12px; color:var(--text-muted)">${task.status.replace('_', ' ')}</span>
                ${buttonHtml}
            </div>
        `;
        container.appendChild(div);
    });
}

function updateDayStats(tasks) {
    const done = tasks.filter(t => t.status.startsWith('completed')).length;
    const ontime = tasks.filter(t => t.status === 'completed_ontime').length;
    const delayed = tasks.filter(t => t.status === 'completed_delayed').length;
    
    document.getElementById('stat-done').textContent = done;
    document.getElementById('stat-ontime').textContent = ontime;
    document.getElementById('stat-delayed').textContent = delayed;
}

// --- Dashboard Timeline ---

async function loadDashTimeline() {
    const userRes = await fetch('/api/current-user');
    const user = await userRes.json();
    const res = await fetch(`/api/users/${user.id}/tasks/date/today`);
    const tasks = await res.json();
    
    const container = document.getElementById('dash-timeline');
    if (tasks.length === 0) {
        container.innerHTML = '<div class="empty-state">No study activity recorded today.</div>';
        return;
    }

    container.innerHTML = '';
    tasks.forEach(task => {
        const entry = document.createElement('div');
        entry.className = 'timeline-entry';
        
        const startStr = formatClockTime(task.started_at);
        const endStr = task.completed_at ? formatClockTime(task.completed_at) : 'Active';
        
        let statusTag = '';
        if (task.status === 'completed_ontime') statusTag = '<span class="timeline-status status-on-time">On Time</span>';
        else if (task.status === 'completed_delayed') statusTag = '<span class="timeline-status status-delayed">Delayed</span>';
        else if (task.status === 'in_progress') statusTag = '<span class="timeline-status status-active">Studying</span>';

        entry.innerHTML = `
            <div class="timeline-dot ${getSubjectDotClass(task.subject)}"></div>
            <div class="timeline-content">
                <div class="timeline-time">${startStr} — ${endStr}</div>
                <div class="timeline-task">${task.task_name} ${statusTag}</div>
            </div>
        `;
        container.appendChild(entry);
    });
}

// --- Active Task Timer ---

async function checkActiveTask() {
    const res = await fetch(`/api/current-user`);
    if(res.ok) {
        const user = await res.json();
        const activeRes = await fetch(`/api/users/${user.id}/tasks/active`);
        const task = await activeRes.json();
        
        if (task) {
            startLocalTimer(task);
        } else {
            document.getElementById('focus-controls').style.display = 'none';
            document.getElementById('no-active-msg').style.display = 'block';
            document.querySelector('.ring-progress').style.strokeDashoffset = 565; // Reset ring
            document.getElementById('timer-display').textContent = '00:00';
            document.getElementById('timer-subject').textContent = 'NO ACTIVE';
            document.getElementById('timer-task').textContent = 'TASK';
        }
    }
}

async function startTask(id) {
    const res = await fetch(`/api/tasks/${id}/start`, { method: 'POST' });
    if (res.ok) {
        loadTasks(); // Refresh list & timeline
        checkActiveTask(); // Start timer
        showToast('Task started!');
    }
}

async function completeCurrentTask() {
    if (!activeTaskId) return;
    const res = await fetch(`/api/tasks/${activeTaskId}/complete`, { method: 'POST' });
    if (res.ok) {
        const data = await res.json();
        stopLocalTimer();
        loadTasks(); // Refresh list & timeline
        checkActiveTask(); // Clear timer UI
        showToast(`Task completed! Status: ${data.status}`);
    }
}

function startLocalTimer(task) {
    activeTaskId = task.id;
    activeTaskStartTime = new Date(task.started_at).getTime();
    
    document.getElementById('focus-controls').style.display = 'block';
    document.getElementById('no-active-msg').style.display = 'none';
    document.getElementById('timer-subject').textContent = task.subject || 'STUDY';
    document.getElementById('timer-task').textContent = task.task_name;
    document.getElementById('timer-estimate').textContent = `/ ${task.estimated_minutes}:00`;

    if (timerInterval) clearInterval(timerInterval);
    
    const ring = document.querySelector('.ring-progress');
    const circumference = 565; // 2 * pi * 90

    timerInterval = setInterval(() => {
        const now = Date.now();
        const diff = Math.floor((now - activeTaskStartTime) / 1000);
        document.getElementById('timer-display').textContent = formatTime(diff);

        // Ring progress logic (inverse, fills up to estimate)
        const estSeconds = task.estimated_minutes * 60;
        let progress = diff / estSeconds;
        if (progress > 1) progress = 1; // Cap visual at 100% or allow loop?
        
        const offset = circumference - (progress * circumference);
        ring.style.strokeDashoffset = offset;
        
        // Color shift if overdue
        if (diff > estSeconds) {
            ring.style.stroke = 'var(--accent-orange)';
        } else {
            ring.style.stroke = 'var(--accent-purple)';
        }
    }, 1000);
}

function stopLocalTimer() {
    if (timerInterval) clearInterval(timerInterval);
    activeTaskId = null;
}

// --- Plan Modal ---

function openPlanModal() { openModal('plan-modal'); }

function addInputRow() {
    const container = document.getElementById('task-inputs');
    const div = document.createElement('div');
    div.className = 'task-entry-row';
    div.innerHTML = `
        <input type="text" placeholder="Task Name" class="t-name" required style="flex:2">
        <select class="t-subject" style="flex:1">
            <option value="Maths">Maths</option>
            <option value="Physics">Physics</option>
            <option value="Chemistry">Chemistry</option>
        </select>
        <select class="t-time" style="flex:1">
            <option value="30">30 min</option>
            <option value="45">45 min</option>
            <option value="60">1 hr</option>
            <option value="90">1.5 hr</option>
            <option value="120">2 hr</option>
        </select>
        <button class="btn-remove" onclick="this.parentElement.remove()">×</button>
    `;
    container.appendChild(div);
}

async function savePlan() {
    const rows = document.querySelectorAll('.task-entry-row');
    const tasks = [];
    rows.forEach(row => {
        const name = row.querySelector('.t-name').value;
        if(name) {
            tasks.push({
                task_name: name,
                subject: row.querySelector('.t-subject').value,
                estimated_minutes: parseInt(row.querySelector('.t-time').value)
            });
        }
    });

    if (tasks.length === 0) return;

    const res = await fetch('/api/tasks/batch-add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tasks })
    });

    if(res.ok) {
        closeModal('plan-modal');
        loadTasks();
        // Clear inputs
        document.getElementById('task-inputs').innerHTML = '';
        addInputRow();
        showToast('Tasks added successfully');
    }
}

// --- End Day ---
function openEndDayModal() { openModal('end-day-modal'); }

async function submitEndDay() {
    const data = {
        maths_problems: parseInt(document.getElementById('sum-math').value) || 0,
        physics_problems: parseInt(document.getElementById('sum-phys').value) || 0,
        chemistry_problems: parseInt(document.getElementById('sum-chem').value) || 0,
        topics_covered: document.getElementById('sum-topics').value,
        total_study_hours: parseFloat(document.getElementById('sum-hours').value) || 0,
        notes: document.getElementById('sum-notes').value,
        self_rating: parseInt(document.getElementById('sum-rating').value) || 3
    };

    const res = await fetch('/api/summary/end-day', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
    });

    if (res.ok) {
        closeModal('end-day-modal');
        showToast('Day Summary Saved!');
    } else {
        showToast('Error saving summary or already saved.');
    }
}