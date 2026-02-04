function formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    
    if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

function formatClockTime(isoString) {
    if (!isoString) return "--:--";
    const date = new Date(isoString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function showToast(message) {
    let toast = document.getElementById("toast");
    if(!toast) {
        toast = document.createElement("div");
        toast.id = "toast";
        toast.className = "toast";
        document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.className = "toast show";
    setTimeout(() => { toast.className = toast.className.replace("show", ""); }, 3000);
}

function logout() {
    fetch('/api/logout').then(() => window.location.href = 'index.html');
}

function openModal(id) {
    document.getElementById(id).style.display = "block";
}

function closeModal(id) {
    document.getElementById(id).style.display = "none";
}

// Subject colors helper
function getSubjectClass(subject) {
    const s = (subject || '').toLowerCase();
    if(s.includes('math')) return 'subject-maths';
    if(s.includes('phys')) return 'subject-physics';
    if(s.includes('chem')) return 'subject-chemistry';
    return '';
}

function getSubjectDotClass(subject) {
    const s = (subject || '').toLowerCase();
    if(s.includes('math')) return 'dot-maths';
    if(s.includes('phys')) return 'dot-physics';
    if(s.includes('chem')) return 'dot-chemistry';
    return '';
}