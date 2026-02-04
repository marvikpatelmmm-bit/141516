let currentProfileId = null;

document.addEventListener('DOMContentLoaded', async () => {
    // Check if we are viewing ourself or someone else
    const urlParams = new URLSearchParams(window.location.search);
    const viewUserId = urlParams.get('user');
    
    let targetId;
    if (viewUserId) {
        targetId = viewUserId;
    } else {
        const userRes = await fetch('/api/current-user');
        const user = await userRes.json();
        targetId = user.id;
    }

    currentProfileId = targetId;
    loadProfile(targetId);
    
    // Set default date to today for timeline
    const datePicker = document.getElementById('timeline-date-picker');
    const today = new Date().toISOString().split('T')[0];
    datePicker.value = today;
    
    loadTimeline(targetId, today);
    
    datePicker.addEventListener('change', (e) => {
        loadTimeline(currentProfileId, e.target.value);
    });
});

async function loadProfile(userId) {
    const res = await fetch(`/api/users/${userId}/profile`);
    if (!res.ok) {
        document.querySelector('.profile-container').innerHTML = 'User not found';
        return;
    }
    const data = await res.json();
    
    // Header
    document.getElementById('p-name').textContent = data.user.name;
    document.getElementById('p-username').textContent = '@' + data.user.username;
    document.getElementById('p-avatar').textContent = data.user.letter;
    document.getElementById('p-joined').textContent = new Date(data.user.joined).toLocaleDateString();

    // Stats
    document.getElementById('s-hours').textContent = data.stats.hours;
    document.getElementById('s-problems').textContent = data.stats.problems;
    document.getElementById('s-rate').textContent = data.stats.successRate + '%';

    // Subject Bars
    const max = Math.max(data.subjects.maths, data.subjects.physics, data.subjects.chemistry, 1);
    const container = document.getElementById('subject-bars');
    container.innerHTML = `
        ${createBar('Maths', data.subjects.maths, max, 'var(--accent-orange)')}
        ${createBar('Physics', data.subjects.physics, max, 'var(--accent-purple)')}
        ${createBar('Chemistry', data.subjects.chemistry, max, 'var(--accent-green)')}
    `;

    // History
    const historyList = document.getElementById('history-list');
    historyList.innerHTML = '';
    data.history.forEach(day => {
        const div = document.createElement('div');
        div.className = 'history-card';
        div.innerHTML = `
            <div class="history-header">
                <strong>${new Date(day.summary_date).toDateString()}</strong>
                <span class="rating-stars">${'⭐'.repeat(day.self_rating)}</span>
            </div>
            <div style="font-size:13px; color:var(--text-secondary); margin-bottom:5px;">
                Solved: M:${day.maths_problems} | P:${day.physics_problems} | C:${day.chemistry_problems}
            </div>
            <div style="font-size:13px; color:var(--text-secondary);">
                <em>"${day.notes || 'No notes'}"</em>
            </div>
        `;
        historyList.appendChild(div);
    });
}

async function loadTimeline(userId, date) {
    const container = document.getElementById('profile-timeline');
    container.innerHTML = '<div class="empty-state">Loading timeline...</div>';
    
    const res = await fetch(`/api/users/${userId}/tasks/date/${date}`);
    const tasks = await res.json();
    
    if (tasks.length === 0) {
        container.innerHTML = '<div class="empty-state">No recorded activity for this date.</div>';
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

function createBar(label, value, max, color) {
    const pct = (value / max) * 100;
    return `
        <div class="bar-container">
            <div class="bar-label">
                <span>${label}</span>
                <span>${value}</span>
            </div>
            <div class="bar-track">
                <div class="bar-fill" style="width: ${pct}%; background: ${color}"></div>
            </div>
        </div>
    `;
}