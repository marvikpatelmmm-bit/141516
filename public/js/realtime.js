// Simple polling mechanism since we need to refresh the feed logic
// SSE is set up on server but we can just use a poll for the feed data for simplicity
// and robustness on free tier connections.

function updateFeed() {
    fetch('/api/feed/active')
        .then(res => res.json())
        .then(users => {
            const container = document.getElementById('live-feed-grid');
            if(!container) return; // Not on dashboard
            
            container.innerHTML = '';
            
            users.forEach(user => {
                const isActive = !!user.activeTask;
                const statusClass = isActive ? 'active' : '';
                const dotClass = isActive ? 'dot-active' : 'dot-idle';
                
                let taskInfo = `<div style="font-size:12px; color:var(--text-muted); margin-top:5px;">Idle</div>`;
                
                if (isActive) {
                    const elapsed = formatTime(user.activeTask.elapsed);
                    taskInfo = `
                        <div style="font-size:12px; color:var(--accent-purple); font-weight:bold; margin-top:5px;">${user.activeTask.subject}</div>
                        <div style="font-size:10px; color:var(--text-secondary);">${user.activeTask.task_name}</div>
                        <div style="font-size:14px; font-weight:bold; margin-top:4px;">${elapsed}</div>
                    `;
                }

                const card = document.createElement('div');
                card.className = `user-feed-card ${statusClass}`;
                card.innerHTML = `
                    <div class="feed-status-dot ${dotClass}"></div>
                    <div class="feed-avatar" onclick="window.location.href='profile.html?user=${user.id}'">${user.initial}</div>
                    <div style="font-weight:bold; font-size:14px;">${user.name}</div>
                    ${taskInfo}
                    <div style="margin-top:8px; font-size:10px; border-top:1px solid var(--glass-border); padding-top:4px;">
                        Rate: ${user.stats.successRate}%
                    </div>
                `;
                container.appendChild(card);
            });
        });
}

// Initial call
updateFeed();

// Poll every 5 seconds
setInterval(updateFeed, 5000);

// SSE Connection to keep alive and trigger immediate updates if we wanted
// For this implementation, polling is sufficient for "Live Feed" visual.
const evtSource = new EventSource("/api/stream");
evtSource.onmessage = function(event) {
    // We could trigger updateFeed() here to sync exactly
    // updateFeed(); 
};