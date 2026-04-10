/**
 * ShiftFlow - Complete JavaScript Application
 * Frontend logic for employee shift scheduling system
 */

const SF = {
    state: {
        currentUser: null,
        token: localStorage.getItem('sf_token'),
        shifts: [],
        users: [],
        departments: [],
        currentView: 'schedule',
        selectedDate: new Date(),
        editingShift: null,
        isManager: false,
        isAdmin: false,
        teamData: [],
        mode: '2week'
    },

    config: {
        apiUrl: window.location.origin + '/api',
        shiftTypes: {
            morning: { label: 'Утро', start: '06:00', end: '14:00', color: '#f59e0b', gradient: 'linear-gradient(135deg,#b45309,#f59e0b)' },
            day: { label: 'День', start: '08:00', end: '17:00', color: '#3b82f6', gradient: 'linear-gradient(135deg,#1d4ed8,#3b82f6)' },
            evening: { label: 'Вечер', start: '14:00', end: '22:00', color: '#8b5cf6', gradient: 'linear-gradient(135deg,#5b21b6,#8b5cf6)' },
            night: { label: 'Ночь', start: '22:00', end: '06:00', color: '#1e293b', gradient: 'linear-gradient(135deg,#0f172a,#1e293b)' },
            remote: { label: 'Удалённо', start: '09:00', end: '18:00', color: '#10b981', gradient: 'linear-gradient(135deg,#065f46,#10b981)' },
            dayoff: { label: 'Выходной', start: '00:00', end: '00:00', color: '#374151', gradient: 'rgba(55,65,81,.6)' },
            custom: { label: 'Своя смена', start: '09:00', end: '18:00', color: '#06b6d4', gradient: 'linear-gradient(135deg,#0e7490,#06b6d4)' }
        }
    },

    init() {
        this.initAurora();
        this.checkAuth();
        this.setupEventListeners();
    },

    async checkAuth() {
        if (this.state.token) {
            try {
                const user = await this.api('/auth/me');
                this.state.currentUser = user;
                this.setRoleFlags();
                this.showApp();
                this.loadInitialData();
            } catch (err) {
                this.logout();
            }
        }
    },

    setRoleFlags() {
        const role = this.state.currentUser?.role;
        this.state.isAdmin = role === 'admin';
        this.state.isManager = role === 'manager' || role === 'admin';
    },

    async api(endpoint, options = {}) {
        const url = this.config.apiUrl + endpoint;
        const config = {
            headers: {
                'Content-Type': 'application/json',
                ...(this.state.token && { 'Authorization': `Bearer ${this.state.token}` })
            },
            ...options
        };
        if (config.body && typeof config.body === 'object') {
            config.body = JSON.stringify(config.body);
        }
        try {
            const response = await fetch(url, config);
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
            return data;
        } catch (error) {
            console.error('API Error:', error);
            this.toast(error.message || 'Ошибка сети', 'error');
            throw error;
        }
    },

    async quickLogin(role) {
        const creds = {
            admin: { email: 'admin@shiftflow.ru', password: 'password123' },
            manager: { email: 'manager.it@shiftflow.ru', password: 'password123' },
            employee: { email: 'employee1@shiftflow.ru', password: 'password123' }
        };
        const c = creds[role];
        document.getElementById('loginEmail').value = c.email;
        document.getElementById('loginPw').value = c.password;
        await this.doLogin(new Event('submit'));
    },

    async doLogin(e) {
        e.preventDefault();
        const btn = document.getElementById('loginBtn');
        const err = document.getElementById('loginErr');
        btn.classList.add('spin'); btn.disabled = true; err.textContent = '';
        try {
            const data = await this.api('/auth/login', {
                method: 'POST',
                body: { email: document.getElementById('loginEmail').value, password: document.getElementById('loginPw').value }
            });
            this.state.token = data.access_token;
            localStorage.setItem('sf_token', data.access_token);
            this.state.currentUser = data.user;
            this.setRoleFlags();
            this.showApp();
            this.loadInitialData();
        } catch (error) {
            err.textContent = 'Неверный email или пароль';
        } finally {
            btn.classList.remove('spin'); btn.disabled = false;
        }
    },

    logout() {
        this.state.token = null;
        this.state.currentUser = null;
        localStorage.removeItem('sf_token');
        location.reload();
    },

    showApp() {
        document.getElementById('loginScreen').classList.add('out');
        setTimeout(() => {
            document.getElementById('loginScreen').classList.add('hidden');
            document.getElementById('appShell').classList.remove('hidden');
            this.updateNav();
        }, 500);
    },

    updateNav() {
        const u = this.state.currentUser;
        document.getElementById('navName').textContent = u.full_name;
        document.getElementById('navRole').textContent = this.getRoleLabel(u.role);
        document.getElementById('navAvatar').textContent = this.getInitials(u.full_name);
        if (this.state.isManager) {
            document.getElementById('tabTeam').style.display = 'flex';
            document.getElementById('tabReports').style.display = 'flex';
        }
        if (this.state.isAdmin) document.getElementById('tabAdmin').style.display = 'flex';
    },

    getRoleLabel(r) { return { admin:'Администратор', manager:'Менеджер', employee:'Сотрудник' }[r] || r; },
    getInitials(n) { return n.split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2); },

    async loadInitialData() {
        await Promise.all([this.loadDepartments(), this.loadMyShifts(), this.loadStats()]);
        if (this.state.isManager) await this.loadTeam();
        if (this.state.isAdmin) await this.loadUsers();
        this.renderMySchedule();
    },

    async loadDepartments() {
        try { this.state.departments = await this.api('/departments'); this.populateDeptSelects(); } catch(e){}
    },
    async loadMyShifts() {
        try {
            const {start, end} = this.getDateRange();
            this.state.shifts = await this.api(`/shifts?start_date=${start}&end_date=${end}`);
        } catch(e){}
    },
    async loadStats() {
        try { this.renderStats(await this.api('/stats/my')); } catch(e){}
    },
    async loadTeam() {
        try {
            const {start, end} = this.getDateRange();
            this.state.teamData = await this.api(`/stats/team?start_date=${start}&end_date=${end}`);
            this.renderTeamGrid();
        } catch(e){}
    },
    async loadUsers() {
        try { this.state.users = await this.api('/users'); this.renderUsersTable(); } catch(e){}
    },

    getDateRange() {
        const d = new Date(this.state.selectedDate);
        const start = new Date(d);
        let end = new Date(d);
        if (this.state.mode === '2week') {
            start.setDate(d.getDate() - d.getDay() + 1);
            end.setDate(start.getDate() + 13);
        } else if (this.state.mode === 'week') {
            start.setDate(d.getDate() - d.getDay() + 1);
            end.setDate(start.getDate() + 6);
        } else {
            start.setDate(1);
            end = new Date(start.getFullYear(), start.getMonth()+1, 0);
        }
        return { start: this.formatDate(start), end: this.formatDate(end) };
    },

    setMode(mode) {
        this.state.mode = mode;
        document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
        document.querySelector(`.mode-btn[data-mode="${mode}"]`).classList.add('active');
        this.loadMyShifts().then(() => this.renderMySchedule());
        if (this.state.currentView === 'team') this.loadTeam();
        if (this.state.currentView === 'reports') this.renderReports();
    },

    renderStats(stats) {
        const c = document.getElementById('myStatPills');
        c.innerHTML = `
            <div class="spill"><span class="spill-icon" style="background:${this.config.shiftTypes.day.color}"></span><span class="spill-val">${stats.total_shifts}</span><span class="spill-label">смен</span></div>
            <div class="spill"><span class="spill-icon" style="background:${this.config.shiftTypes.evening.color}"></span><span class="spill-val">${stats.total_hours}ч</span><span class="spill-label">всего</span></div>
            <div class="spill"><span class="spill-icon" style="background:${this.config.shiftTypes.night.color}"></span><span class="spill-val">${stats.night_shifts}</span><span class="spill-label">ночных</span></div>
            <div class="spill"><span class="spill-icon" style="background:${this.config.shiftTypes.remote.color}"></span><span class="spill-val">${stats.remote_shifts||0}</span><span class="spill-label">удалённо</span></div>
        `;
    },

    renderMySchedule() {
        const grid = document.getElementById('myGrid');
        const {start, end} = this.getDateRange();
        const days = this.getDaysArray(start, end);
        let html = `<div class="sg-header" style="grid-template-columns: 160px repeat(${days.length}, 1fr);">`;
        html += '<div class="sg-head-name">Сотрудник</div>';
        days.forEach(day => {
            const isToday = this.isSameDay(day, new Date());
            const isWeekend = day.getDay()===0||day.getDay()===6;
            html += `<div class="sg-head-day ${isToday?'is-today':''} ${isWeekend?'is-wknd':''}"><span class="hd-num">${day.getDate()}</span><span class="hd-wd">${['Вс','Пн','Вт','Ср','Чт','Пт','Сб'][day.getDay()]}</span></div>`;
        });
        html += '</div>';

        html += `<div class="sg-row" style="grid-template-columns: 160px repeat(${days.length}, 1fr);">`;
        html += `<div class="sg-name-cell"><div class="sg-avatar">${this.getInitials(this.state.currentUser.full_name)}</div><div><div class="sg-uname">${this.state.currentUser.full_name}</div><div class="sg-udept">${this.state.currentUser.department||'Без отдела'}</div></div></div>`;
        days.forEach(day => {
            const dateStr = this.formatDate(day);
            const dayShifts = this.state.shifts.filter(s => s.shift_date === dateStr);
            // Сортируем по времени начала
            dayShifts.sort((a, b) => a.start_time.localeCompare(b.start_time));
            const isToday = this.isSameDay(day, new Date());
            const isWeekend = day.getDay()===0||day.getDay()===6;
            html += `<div class="sg-cell ${isToday?'is-today':''} ${isWeekend?'is-wknd':''}" onclick="SF.openShiftModal('${dateStr}')">`;
            if (dayShifts.length) {
                dayShifts.forEach(shift => {
                    const type = this.config.shiftTypes[shift.shift_type] || this.config.shiftTypes.custom;
                    html += `<div class="sblock ${shift.shift_type}" onclick="event.stopPropagation(); SF.editShift(${shift.id})"><div>${type.label}</div><div class="sb-time">${shift.start_time}-${shift.end_time}</div>${shift.status!=='confirmed'?`<div class="sblock-status ${shift.status}"></div>`:''}</div>`;
                });
            } else {
                html += '<div class="add-hint">+</div>';
            }
            html += '</div>';
        });
        html += '</div>';
        grid.innerHTML = html;
    },

    renderTeamGrid() {
        const grid = document.getElementById('teamGrid');
        const {start, end} = this.getDateRange();
        const days = this.getDaysArray(start, end);
        let html = `<div class="sg-header" style="grid-template-columns: 160px repeat(${days.length}, 1fr);">`;
        html += '<div class="sg-head-name">Сотрудник</div>';
        days.forEach(day => {
            const isToday = this.isSameDay(day, new Date());
            const isWeekend = day.getDay()===0||day.getDay()===6;
            html += `<div class="sg-head-day ${isToday?'is-today':''} ${isWeekend?'is-wknd':''}"><span class="hd-num">${day.getDate()}</span><span class="hd-wd">${['Вс','Пн','Вт','Ср','Чт','Пт','Сб'][day.getDay()]}</span></div>`;
        });
        html += '</div>';

        this.state.teamData.forEach(member => {
            html += `<div class="sg-row" style="grid-template-columns: 160px repeat(${days.length}, 1fr);">`;
            html += `<div class="sg-name-cell"><div class="sg-avatar">${this.getInitials(member.full_name)}</div><div><div class="sg-uname">${member.full_name}</div><div class="sg-udept">${member.position}</div></div></div>`;
            days.forEach(day => {
                const dateStr = this.formatDate(day);
                const dayShifts = (member.shifts || []).filter(s => s.shift_date === dateStr);
                // Сортируем по времени
                dayShifts.sort((a, b) => a.start_time.localeCompare(b.start_time));
                const isToday = this.isSameDay(day, new Date());
                const isWeekend = day.getDay()===0||day.getDay()===6;
                html += `<div class="sg-cell ${isToday?'is-today':''} ${isWeekend?'is-wknd':''}" onclick="SF.openShiftModal('${dateStr}', ${member.user_id})">`;
                if (dayShifts.length) {
                    dayShifts.forEach(shift => {
                        const type = this.config.shiftTypes[shift.shift_type] || this.config.shiftTypes.custom;
                        html += `<div class="sblock ${shift.shift_type}" onclick="event.stopPropagation(); SF.editShift(${shift.id})"><div>${type.label}</div><div class="sb-time">${shift.start_time}-${shift.end_time}</div></div>`;
                    });
                } else {
                    html += '<div class="add-hint">+</div>';
                }
                html += '</div>';
            });
            html += '</div>';
        });
        grid.innerHTML = html;

        const totalHours = this.state.teamData.reduce((s,m) => s + m.total_hours, 0);
        const avgLoad = this.state.teamData.length ? Math.round(this.state.teamData.reduce((s,m) => s + m.workload_percent, 0) / this.state.teamData.length) : 0;
        document.getElementById('teamStatPills').innerHTML = `
            <div class="spill"><span class="spill-icon" style="background:${this.config.shiftTypes.day.color}"></span><span class="spill-val">${this.state.teamData.length}</span><span class="spill-label">сотрудников</span></div>
            <div class="spill"><span class="spill-icon" style="background:${this.config.shiftTypes.evening.color}"></span><span class="spill-val">${Math.round(totalHours)}ч</span><span class="spill-label">всего часов</span></div>
            <div class="spill"><span class="spill-icon" style="background:${avgLoad>80?'#ef4444':'#10b981'}"></span><span class="spill-val">${avgLoad}%</span><span class="spill-label">средняя загрузка</span></div>
        `;
    },

    renderUsersTable() {
        const tbody = document.getElementById('usersBody');
        tbody.innerHTML = this.state.users.map(u => `
            <tr><td><span class="u-av">${this.getInitials(u.full_name)}</span>${u.full_name}</td><td>${u.email}</td><td><span class="role-tag ${u.role}">${this.getRoleLabel(u.role)}</span></td><td>${u.department||'—'}</td>
            <td><button class="btn-ghost" onclick="SF.deleteUser(${u.id})" ${u.id===this.state.currentUser.id?'disabled':''}><svg width="14" height="14" viewBox="0 0 20 20"><path d="M15 5L5 15M5 5l10 10" stroke="currentColor" stroke-width="1.8"/></svg></button></td></tr>
        `).join('');
    },

    async renderReports() {
        try {
            const {start, end} = this.getDateRange();
            const report = await this.api(`/reports/summary?start=${start}&end=${end}`);
            const ctx1 = document.getElementById('reportChart1')?.getContext('2d');
            const ctx2 = document.getElementById('reportChart2')?.getContext('2d');
            if (window.reportChart1) window.reportChart1.destroy();
            if (window.reportChart2) window.reportChart2.destroy();
            if (ctx1) {
                window.reportChart1 = new Chart(ctx1, {
                    type: 'line',
                    data: { labels: report.daily_labels, datasets: [{ label: 'Часы', data: report.daily_hours, borderColor: '#7c3aed', tension: 0.2 }] },
                    options: { responsive: true, plugins: { legend: { labels: { color: '#f0f0fa' } } }, scales: { x: { ticks: { color: '#f0f0fa' } }, y: { ticks: { color: '#f0f0fa' } } } }
                });
            }
            if (ctx2) {
                window.reportChart2 = new Chart(ctx2, {
                    type: 'bar',
                    data: { labels: report.employee_names, datasets: [{ label: 'Часы', data: report.employee_hours, backgroundColor: '#3b82f6' }] },
                    options: { responsive: true, plugins: { legend: { labels: { color: '#f0f0fa' } } }, scales: { x: { ticks: { color: '#f0f0fa' } }, y: { ticks: { color: '#f0f0fa' } } } }
                });
            }
        } catch(e) { console.error(e); }
    },

    getDaysArray(startStr, endStr) {
        const start = new Date(startStr);
        const end = new Date(endStr);
        const arr = [];
        for (let d = new Date(start); d <= end; d.setDate(d.getDate()+1)) arr.push(new Date(d));
        return arr;
    },

    formatDate(d) { const date = new Date(d); return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`; },
    isSameDay(d1,d2) { return d1.getFullYear()===d2.getFullYear() && d1.getMonth()===d2.getMonth() && d1.getDate()===d2.getDate(); },
    calcHours(s,e) { const [h1,m1]=s.split(':').map(Number); const [h2,m2]=e.split(':').map(Number); let h = h2-h1; if(h<0) h+=24; return h + (m2-m1)/60; },

    openShiftModal(dateStr, userId=null) {
        this.state.editingShift = null;
        document.getElementById('smDate').value = dateStr || this.formatDate(new Date());
        document.getElementById('smId').value = '';
        document.getElementById('smNote').value = '';
        document.getElementById('smDeleteBtn').style.display = 'none';
        document.getElementById('shiftModalTitle').textContent = 'Добавить смену';

        const empWrap = document.getElementById('smEmployeeWrap');
        if (this.state.isManager) {
            empWrap.style.display = 'flex';
            this.populateEmployeeSelect(userId);
        } else {
            empWrap.style.display = 'none';
        }

        document.getElementById('smType').value = 'day';
        this.onTypeChange();
        document.getElementById('shiftModal').classList.add('open');
        document.getElementById('shiftOverlay').classList.add('open');
        this.updatePreview();
    },

    editShift(id) {
        const shift = this.state.shifts.find(s=>s.id===id) || this.state.teamData.flatMap(m=>m.shifts||[]).find(s=>s.id===id);
        if(!shift) return;
        this.state.editingShift = shift;
        document.getElementById('smId').value = shift.id;
        document.getElementById('smDate').value = shift.shift_date;
        document.getElementById('smType').value = shift.shift_type;
        document.getElementById('smStart').value = shift.start_time;
        document.getElementById('smEnd').value = shift.end_time;
        document.getElementById('smNote').value = shift.note || '';
        document.getElementById('shiftModalTitle').textContent = 'Редактировать смену';
        document.getElementById('smDeleteBtn').style.display = 'inline-flex';
        this.onTypeChange();
        document.getElementById('shiftModal').classList.add('open');
        document.getElementById('shiftOverlay').classList.add('open');
        this.updatePreview();
    },

    closeShiftModal() {
        document.getElementById('shiftModal').classList.remove('open');
        document.getElementById('shiftOverlay').classList.remove('open');
    },

    onTypeChange() {
        const type = document.getElementById('smType').value;
        const row = document.getElementById('smTimeRow');
        const cfg = this.config.shiftTypes[type];
        if (type==='dayoff') row.style.display='none';
        else if (type!=='custom') { row.style.display='flex'; document.getElementById('smStart').value=cfg.start; document.getElementById('smEnd').value=cfg.end; }
        else row.style.display='flex';
        this.updatePreview();
    },

    updatePreview() {
        const type = document.getElementById('smType').value;
        const cfg = this.config.shiftTypes[type];
        const start = document.getElementById('smStart').value;
        const end = document.getElementById('smEnd').value;
        document.getElementById('pvColor').style.background = cfg.gradient;
        document.getElementById('pvType').textContent = cfg.label;
        document.getElementById('pvTime').textContent = type==='dayoff' ? 'Выходной' : `${start} – ${end} · ${this.calcHours(start,end)}ч`;
    },

    async saveShift() {
        const id = document.getElementById('smId').value;
        const data = {
            shift_date: document.getElementById('smDate').value,
            shift_type: document.getElementById('smType').value,
            start_time: document.getElementById('smStart').value,
            end_time: document.getElementById('smEnd').value,
            note: document.getElementById('smNote').value
        };
        const userId = document.getElementById('smEmployee')?.value;
        if (userId && this.state.isManager) data.user_id = parseInt(userId);
        try {
            if (id) await this.api(`/shifts/${id}`, { method:'PUT', body:data });
            else await this.api('/shifts', { method:'POST', body:data });
            this.toast(id?'Смена обновлена':'Смена добавлена', 'success');
            this.closeShiftModal();
            await this.loadMyShifts();
            this.renderMySchedule();
            await this.loadStats();
            if (this.state.isManager) await this.loadTeam();
        } catch(e) { this.toast(e.message, 'error'); }
    },

    async deleteShift() {
        const id = document.getElementById('smId').value;
        if (!id) return;
        if (!confirm('Удалить смену?')) return;
        try {
            await this.api(`/shifts/${id}`, { method:'DELETE' });
            this.toast('Смена удалена', 'success');
            this.closeShiftModal();
            await this.loadMyShifts();
            this.renderMySchedule();
            await this.loadStats();
            if (this.state.isManager) await this.loadTeam();
        } catch(e) { this.toast(e.message, 'error'); }
    },

    openUserModal() {
        document.getElementById('userModal').classList.add('open');
        document.getElementById('userOverlay').classList.add('open');
        this.populateDeptSelects();
    },
    closeUserModal() {
        document.getElementById('userModal').classList.remove('open');
        document.getElementById('userOverlay').classList.remove('open');
    },
    async saveUser() {
        const data = {
            full_name: document.getElementById('nuName').value,
            email: document.getElementById('nuEmail').value,
            role: document.getElementById('nuRole').value,
            department_id: document.getElementById('nuDept').value || null,
            password: document.getElementById('nuPw').value
        };
        if (!data.full_name || !data.email || !data.password) { document.getElementById('nuErr').textContent='Заполните поля'; return; }
        try {
            await this.api('/users', { method:'POST', body:data });
            this.toast('Сотрудник добавлен', 'success');
            this.closeUserModal();
            await this.loadUsers();
        } catch(e) { document.getElementById('nuErr').textContent = e.message; }
    },
    async deleteUser(id) {
        if (!confirm('Удалить?')) return;
        try {
            await this.api(`/users/${id}`, { method:'DELETE' });
            this.toast('Пользователь удалён', 'success');
            await this.loadUsers();
        } catch(e) { this.toast(e.message, 'error'); }
    },
    filterUsers() {
        const s = document.getElementById('userSearch').value.toLowerCase();
        document.querySelectorAll('#usersBody tr').forEach(r => r.style.display = r.textContent.toLowerCase().includes(s) ? '' : 'none');
    },

    async exportMy() {
        try {
            const res = await fetch(`${this.config.apiUrl}/export/my`, { headers: { Authorization: `Bearer ${this.state.token}` } });
            const blob = await res.blob();
            this.downloadBlob(blob, 'my_schedule.csv');
            this.toast('Экспортировано', 'success');
        } catch { this.exportFromData(); }
    },
    exportFromData() {
        let csv = 'Дата,Тип,Начало,Конец,Статус,Комментарий\n';
        this.state.shifts.forEach(s => csv += `${s.shift_date},${s.shift_type},${s.start_time},${s.end_time},${s.status},"${s.note||''}"\n`);
        this.downloadText(csv, 'my_schedule.csv');
    },
    exportTeam() {
        let csv = 'Сотрудник,Должность,Смены,Часы,Загрузка\n';
        this.state.teamData.forEach(m => csv += `"${m.full_name}","${m.position}",${m.shifts_count},${m.total_hours},${m.workload_percent}%\n`);
        this.downloadText(csv, 'team_schedule.csv');
    },
    downloadBlob(blob, name) { const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; a.click(); URL.revokeObjectURL(a.href); },
    downloadText(text, name) { this.downloadBlob(new Blob([text], {type:'text/csv;charset=utf-8;'}), name); },

    setupEventListeners() {
        document.querySelectorAll('.ntab').forEach(t => t.addEventListener('click', e => this.switchView(e.currentTarget.dataset.view)));
    },
    switchView(view) {
        document.querySelectorAll('.ntab').forEach(t => t.classList.remove('active'));
        document.querySelector(`[data-view="${view}"]`).classList.add('active');
        document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
        document.getElementById(`view${view.charAt(0).toUpperCase()+view.slice(1)}`).classList.add('active');
        this.state.currentView = view;
        if (view==='team') this.loadTeam();
        else if (view==='schedule') this.renderMySchedule();
        else if (view==='reports') this.renderReports();
    },

    populateDeptSelects() {
        ['deptFilter','nuDept'].forEach(id => {
            const sel = document.getElementById(id); if(!sel) return;
            const first = sel.querySelector('option');
            sel.innerHTML = ''; if(first) sel.appendChild(first);
            this.state.departments.forEach(d => { const o = document.createElement('option'); o.value=d.id; o.textContent=d.name; sel.appendChild(o); });
        });
    },
    populateEmployeeSelect(selId=null) {
        const sel = document.getElementById('smEmployee'); if(!sel) return;
        sel.innerHTML = '';
        this.state.teamData.forEach(m => { const o = document.createElement('option'); o.value=m.user_id; o.textContent=m.full_name; if(m.user_id===selId) o.selected=true; sel.appendChild(o); });
    },

    toast(msg, type='info') {
        const cont = document.getElementById('toasts');
        const toast = document.createElement('div'); toast.className = `toast ${type}`;
        const icons = { success:'<svg class="ti" viewBox="0 0 20 20"><path d="M4 10l4 4 8-8" stroke="currentColor" stroke-width="2"/></svg>', error:'<svg class="ti" viewBox="0 0 20 20"><path d="M6 6l8 8M14 6l-8 8" stroke="currentColor" stroke-width="2"/></svg>' };
        toast.innerHTML = (icons[type]||icons.info) + `<span>${msg}</span>`;
        cont.appendChild(toast);
        setTimeout(() => { toast.classList.add('out'); setTimeout(() => toast.remove(), 300); }, 3000);
    },

    initAurora() {
        const canvas = document.getElementById('auroraCanvas');
        if (!canvas || !window.THREE) return;

        const scene = new THREE.Scene();
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        const renderer = new THREE.WebGLRenderer({ canvas, alpha: true });

        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

        const geometry = new THREE.PlaneGeometry(2, 2);

        const vertexShader = `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position, 1.0);
          }
        `;

        const fragmentShader = `
          uniform float uTime;
          varying vec2 vUv;

          vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
          vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
          vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); }
          vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

          float snoise(vec3 v) {
            const vec2 C = vec2(1.0/6.0, 1.0/3.0);
            const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
            vec3 i = floor(v + dot(v, C.yyy));
            vec3 x0 = v - i + dot(i, C.xxx);
            vec3 g = step(x0.yzx, x0.xyz);
            vec3 l = 1.0 - g;
            vec3 i1 = min(g.xyz, l.zxy);
            vec3 i2 = max(g.xyz, l.zxy);
            vec3 x1 = x0 - i1 + C.xxx;
            vec3 x2 = x0 - i2 + C.yyy;
            vec3 x3 = x0 - D.yyy;
            i = mod289(i);
            vec4 p = permute(permute(permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0))
              + i.y + vec4(0.0, i1.y, i2.y, 1.0))
              + i.x + vec4(0.0, i1.x, i2.x, 1.0));
            float n_ = 0.142857142857;
            vec3 ns = n_ * D.wyz - D.xzx;
            vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
            vec4 x_ = floor(j * ns.z);
            vec4 y_ = floor(j - 7.0 * x_);
            vec4 x = x_ *ns.x + ns.yyyy;
            vec4 y = y_ *ns.x + ns.yyyy;
            vec4 h = 1.0 - abs(x) - abs(y);
            vec4 b0 = vec4(x.xy, y.xy);
            vec4 b1 = vec4(x.zw, y.zw);
            vec4 s0 = floor(b0)*2.0 + 1.0;
            vec4 s1 = floor(b1)*2.0 + 1.0;
            vec4 sh = -step(h, vec4(0.0));
            vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
            vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
            vec3 p0 = vec3(a0.xy, h.x);
            vec3 p1 = vec3(a0.zw, h.y);
            vec3 p2 = vec3(a1.xy, h.z);
            vec3 p3 = vec3(a1.zw, h.w);
            vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
            p0 *= norm.x;
            p1 *= norm.y;
            p2 *= norm.z;
            p3 *= norm.w;
            vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
            m = m * m;
            return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
          }

          void main() {
            vec2 uv = vUv;
            float t = uTime * 0.15;

            float n1 = snoise(vec3(uv * 2.0, t)) * 0.5 + 0.5;
            float n2 = snoise(vec3(uv * 3.0 + 100.0, t * 0.8)) * 0.5 + 0.5;
            float n3 = snoise(vec3(uv * 1.5 + 200.0, t * 1.2)) * 0.5 + 0.5;

            vec3 color1 = vec3(0.486, 0.227, 0.929);
            vec3 color2 = vec3(0.145, 0.388, 0.922);
            vec3 color3 = vec3(0.024, 0.714, 0.831);

            vec3 finalColor = mix(color1, color2, n1);
            finalColor = mix(finalColor, color3, n2 * 0.5);
            finalColor = mix(finalColor, vec3(0.024, 0.024, 0.039), n3 * 0.3);

            float alpha = 0.4 + n1 * 0.3;

            gl_FragColor = vec4(finalColor, alpha);
          }
        `;

        const material = new THREE.ShaderMaterial({
            vertexShader,
            fragmentShader,
            uniforms: { uTime: { value: 0 } },
            transparent: true
        });

        const mesh = new THREE.Mesh(geometry, material);
        scene.add(mesh);

        const clock = new THREE.Clock();

        const animate = () => {
            material.uniforms.uTime.value = clock.getElapsedTime();
            renderer.render(scene, camera);
            requestAnimationFrame(animate);
        };
        animate();

        window.addEventListener('resize', () => {
            renderer.setSize(window.innerWidth, window.innerHeight);
        });
    }
};

document.addEventListener('DOMContentLoaded', () => SF.init());