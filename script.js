/**
 * ShiftFlow - Complete JavaScript Application
 * Frontend logic for employee shift scheduling system
 */

const SF = {
    // ═════════════════════════════════════════════════════════
    // STATE
    // ═════════════════════════════════════════════════════════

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
        teamShifts: [],
    },

    config: {
        apiUrl: 'http://localhost:5000/api',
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

    // ═════════════════════════════════════════════════════════
    // INITIALIZATION
    // ═════════════════════════════════════════════════════════

    init() {
        this.initCursor();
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

    // ═════════════════════════════════════════════════════════
    // API HELPERS
    // ═════════════════════════════════════════════════════════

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

        const response = await fetch(url, config);
        const data = await response.json().catch(() => null);

        if (!response.ok) {
            throw new Error(data?.error || `HTTP ${response.status}`);
        }

        return data;
    },

    // ═════════════════════════════════════════════════════════
    // AUTH
    // ═════════════════════════════════════════════════════════

    async quickLogin(role) {
        const credentials = {
            admin: { email: 'admin@shiftflow.com', password: 'admin123' },
            manager: { email: 'manager@shiftflow.com', password: 'manager123' },
            employee: { email: 'employee@shiftflow.com', password: 'employee123' }
        };

        const cred = credentials[role];
        document.getElementById('loginEmail').value = cred.email;
        document.getElementById('loginPw').value = cred.password;

        await this.doLogin(new Event('submit'));
    },

    async doLogin(e) {
        e.preventDefault();
        const btn = document.getElementById('loginBtn');
        const err = document.getElementById('loginErr');

        btn.classList.add('spin');
        btn.disabled = true;
        err.textContent = '';

        try {
            const data = await this.api('/auth/login', {
                method: 'POST',
                body: {
                    email: document.getElementById('loginEmail').value,
                    password: document.getElementById('loginPw').value
                }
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
            btn.classList.remove('spin');
            btn.disabled = false;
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
        const user = this.state.currentUser;
        document.getElementById('navName').textContent = user.full_name;
        document.getElementById('navRole').textContent = this.getRoleLabel(user.role);
        document.getElementById('navAvatar').textContent = this.getInitials(user.full_name);

        // Show/hide tabs based on role
        if (this.state.isManager) {
            document.getElementById('tabTeam').style.display = 'flex';
        }
        if (this.state.isAdmin) {
            document.getElementById('tabAdmin').style.display = 'flex';
        }
    },

    getRoleLabel(role) {
        const labels = { admin: 'Администратор', manager: 'Менеджер', employee: 'Сотрудник' };
        return labels[role] || role;
    },

    getInitials(name) {
        return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
    },

    // ═════════════════════════════════════════════════════════
    // DATA LOADING
    // ═════════════════════════════════════════════════════════

    async loadInitialData() {
        await Promise.all([
            this.loadDepartments(),
            this.loadMyShifts(),
            this.loadStats()
        ]);

        if (this.state.isManager) {
            await this.loadTeam();
        }
        if (this.state.isAdmin) {
            await this.loadUsers();
        }

        this.renderMySchedule();
    },

    async loadDepartments() {
        try {
            this.state.departments = await this.api('/departments');
            this.populateDeptSelects();
        } catch (err) {
            console.error('Failed to load departments:', err);
        }
    },

    async loadMyShifts() {
        try {
            const start = this.formatDate(this.getWeekStart(this.state.selectedDate));
            const end = this.formatDate(this.getWeekEnd(this.state.selectedDate));
            this.state.shifts = await this.api(`/shifts?start_date=${start}&end_date=${end}`);
        } catch (err) {
            console.error('Failed to load shifts:', err);
        }
    },

    async loadStats() {
        try {
            const stats = await this.api('/stats/my');
            this.renderStats(stats);
        } catch (err) {
            console.error('Failed to load stats:', err);
        }
    },

    async loadTeam() {
        try {
            const start = this.formatDate(new Date());
            const end = this.formatDate(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000));

            // Получаем статистику (список сотрудников)
            const teamStats = await this.api(`/stats/team?start_date=${start}&end_date=${end}`);
            this.state.teamData = teamStats;  // для статистики и списка сотрудников

            // Загружаем смены для каждого сотрудника
            const allShifts = [];
            for (const member of teamStats) {
                const shifts = await this.api(`/shifts?user_id=${member.user_id}&start_date=${start}&end_date=${end}`);
                allShifts.push(...shifts.map(s => ({ ...s, user_id: member.user_id, user_name: member.full_name })));
            }
            this.state.teamShifts = allShifts;

            this.renderTeamGrid();
        } catch (err) {
            console.error('Failed to load team:', err);
        }
    },

    async loadUsers() {
        try {
            this.state.users = await this.api('/users');
            this.renderUsersTable();
        } catch (err) {
            console.error('Failed to load users:', err);
        }
    },

    // ═════════════════════════════════════════════════════════
    // RENDERING
    // ═════════════════════════════════════════════════════════

    renderStats(stats) {
        const container = document.getElementById('myStatPills');
        container.innerHTML = `
      <div class="spill">
        <span class="spill-icon" style="background:${this.config.shiftTypes.day.color}"></span>
        <span class="spill-val">${stats.total_shifts}</span>
        <span class="spill-label">смен</span>
      </div>
      <div class="spill">
        <span class="spill-icon" style="background:${this.config.shiftTypes.evening.color}"></span>
        <span class="spill-val">${stats.total_hours}ч</span>
        <span class="spill-label">всего</span>
      </div>
      <div class="spill">
        <span class="spill-icon" style="background:${this.config.shiftTypes.night.color}"></span>
        <span class="spill-val">${stats.night_shifts}</span>
        <span class="spill-label">ночных</span>
      </div>
      <div class="spill">
        <span class="spill-icon" style="background:${this.config.shiftTypes.remote.color}"></span>
        <span class="spill-val">${stats.remote_shifts || 0}</span>
        <span class="spill-label">удалённо</span>
      </div>
    `;
    },

    renderMySchedule() {
        const grid = document.getElementById('myGrid');
        const weekStart = this.getWeekStart(this.state.selectedDate);
        const days = Array.from({ length: 14 }, (_, i) => {
            const d = new Date(weekStart);
            d.setDate(d.getDate() + i);
            return d;
        });

        // Build header
        let html = '<div class="sg-header" style="grid-template-columns: 160px repeat(14, 1fr);">';
        html += '<div class="sg-head-name">Сотрудник</div>';

        days.forEach((day, idx) => {
            const isToday = this.isSameDay(day, new Date());
            const isWeekend = day.getDay() === 0 || day.getDay() === 6;
            const dayNames = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

            html += `
        <div class="sg-head-day ${isToday ? 'is-today' : ''} ${isWeekend ? 'is-wknd' : ''}">
          <span class="hd-num">${day.getDate()}</span>
          <span class="hd-wd">${dayNames[day.getDay()]}</span>
        </div>
      `;
        });
        html += '</div>';

        // Build row for current user
        html += `<div class="sg-row" style="grid-template-columns: 160px repeat(14, 1fr);">`;
        html += `
      <div class="sg-name-cell">
        <div class="sg-avatar">${this.getInitials(this.state.currentUser.full_name)}</div>
        <div>
          <div class="sg-uname">${this.state.currentUser.full_name}</div>
          <div class="sg-udept">${this.state.currentUser.department || 'Без отдела'}</div>
        </div>
      </div>
    `;

        days.forEach(day => {
            const dateStr = this.formatDate(day);
            const dayShifts = this.state.shifts.filter(s => s.shift_date === dateStr);
            const isToday = this.isSameDay(day, new Date());
            const isWeekend = day.getDay() === 0 || day.getDay() === 6;

            html += `<div class="sg-cell ${isToday ? 'is-today' : ''} ${isWeekend ? 'is-wknd' : ''}" onclick="SF.openShiftModal('${dateStr}')">`;

            if (dayShifts.length > 0) {
                dayShifts.forEach(shift => {
                    const type = this.config.shiftTypes[shift.shift_type] || this.config.shiftTypes.custom;
                    html += `
            <div class="sblock ${shift.shift_type}" onclick="event.stopPropagation(); SF.editShift(${shift.id})">
              <div>${type.label}</div>
              <div class="sb-time">${shift.start_time}-${shift.end_time}</div>
              ${shift.status !== 'confirmed' ? `<div class="sblock-status ${shift.status}"></div>` : ''}
            </div>
          `;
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
        const weekStart = this.getWeekStart(new Date());
        const days = Array.from({ length: 14 }, (_, i) => {
            const d = new Date(weekStart);
            d.setDate(d.getDate() + i);
            return d;
        });

        // Заголовок такой же, как в личном графике
        let html = '<div class="sg-header" style="grid-template-columns: 160px repeat(14, 1fr);">';
        html += '<div class="sg-head-name">Сотрудник</div>';
        days.forEach(day => {
            const isToday = this.isSameDay(day, new Date());
            const isWeekend = day.getDay() === 0 || day.getDay() === 6;
            const dayNames = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
            html += `
            <div class="sg-head-day ${isToday ? 'is-today' : ''} ${isWeekend ? 'is-wknd' : ''}">
                <span class="hd-num">${day.getDate()}</span>
                <span class="hd-wd">${dayNames[day.getDay()]}</span>
            </div>
        `;
        });
        html += '</div>';

        // Для каждого сотрудника
        this.state.teamData.forEach(member => {
            html += `<div class="sg-row" style="grid-template-columns: 160px repeat(14, 1fr);">`;
            html += `
            <div class="sg-name-cell">
                <div class="sg-avatar">${this.getInitials(member.full_name)}</div>
                <div>
                    <div class="sg-uname">${member.full_name}</div>
                    <div class="sg-udept">${member.position}</div>
                </div>
            </div>
        `;

            days.forEach(day => {
                const dateStr = this.formatDate(day);
                const dayShifts = this.state.teamShifts.filter(s => s.user_id === member.user_id && s.shift_date === dateStr);
                const isToday = this.isSameDay(day, new Date());
                const isWeekend = day.getDay() === 0 || day.getDay() === 6;

                html += `<div class="sg-cell ${isToday ? 'is-today' : ''} ${isWeekend ? 'is-wknd' : ''}" onclick="SF.openShiftModal('${dateStr}', ${member.user_id})">`;

                if (dayShifts.length > 0) {
                    dayShifts.forEach(shift => {
                        const type = this.config.shiftTypes[shift.shift_type] || this.config.shiftTypes.custom;
                        html += `
                        <div class="sblock ${shift.shift_type}" onclick="event.stopPropagation(); SF.editShift(${shift.id})">
                            <div>${type.label}</div>
                            <div class="sb-time">${shift.start_time}-${shift.end_time}</div>
                            ${shift.status !== 'confirmed' ? `<div class="sblock-status ${shift.status}"></div>` : ''}
                            ${this.state.isManager ? `<button class="confirm-btn" onclick="event.stopPropagation(); SF.confirmShift(${shift.id})">✓</button>` : ''}
                        </div>
                    `;
                    });
                } else {
                    html += '<div class="add-hint">+</div>';
                }

                html += '</div>';
            });

            html += '</div>';
        });

        grid.innerHTML = html;

        // Обновление статистики команды (как было, только берём из teamData)
        const statsContainer = document.getElementById('teamStatPills');
        const totalHours = this.state.teamData.reduce((sum, m) => sum + m.total_hours, 0);
        const avgLoad = this.state.teamData.length ? Math.round(this.state.teamData.reduce((sum, m) => sum + m.workload_percent, 0) / this.state.teamData.length) : 0;

        statsContainer.innerHTML = `
        <div class="spill">
            <span class="spill-icon" style="background:${this.config.shiftTypes.day.color}"></span>
            <span class="spill-val">${this.state.teamData.length}</span>
            <span class="spill-label">сотрудников</span>
        </div>
        <div class="spill">
            <span class="spill-icon" style="background:${this.config.shiftTypes.evening.color}"></span>
            <span class="spill-val">${Math.round(totalHours)}ч</span>
            <span class="spill-label">всего часов</span>
        </div>
        <div class="spill">
            <span class="spill-icon" style="background:${avgLoad > 80 ? '#ef4444' : '#10b981'}"></span>
            <span class="spill-val">${avgLoad}%</span>
            <span class="spill-label">средняя загрузка</span>
        </div>
    `;
    },

    renderUsersTable() {
        const tbody = document.getElementById('usersBody');
        tbody.innerHTML = this.state.users.map(u => `
      <tr>
        <td>
          <span class="u-av">${this.getInitials(u.full_name)}</span>
          ${u.full_name}
        </td>
        <td>${u.email}</td>
        <td><span class="role-tag ${u.role}">${this.getRoleLabel(u.role)}</span></td>
        <td>${u.department || '—'}</td>
        <td>
          <button class="btn-ghost" onclick="SF.deleteUser(${u.id})" ${u.id === this.state.currentUser.id ? 'disabled' : ''}>
            <svg width="14" height="14" viewBox="0 0 20 20" fill="none"><path d="M15 5L5 15M5 5l10 10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
          </button>
        </td>
      </tr>
    `).join('');
    },

    // ═════════════════════════════════════════════════════════
    // MODAL ACTIONS
    // ═════════════════════════════════════════════════════════

    openShiftModal(dateStr, userId = null) {
        this.state.editingShift = null;
        const modal = document.getElementById('shiftModal');
        const overlay = document.getElementById('shiftOverlay');

        // Set date
        document.getElementById('smDate').value = dateStr || this.formatDate(new Date());
        document.getElementById('smId').value = '';
        document.getElementById('smNote').value = '';
        document.getElementById('smDeleteBtn').style.display = 'none';
        document.getElementById('shiftModalTitle').textContent = 'Добавить смену';

        // Show employee selector for managers
        const empWrap = document.getElementById('smEmployeeWrap');
        if (this.state.isManager && userId) {
            empWrap.style.display = 'flex';
            this.populateEmployeeSelect(userId);
        } else {
            empWrap.style.display = 'none';
        }

        // Reset to default type
        document.getElementById('smType').value = 'day';
        this.onTypeChange();

        modal.classList.add('open');
        overlay.classList.add('open');
        this.updatePreview();
    },

    editShift(shiftId) {
        const shift = this.state.shifts.find(s => s.id === shiftId);
        if (!shift) return;

        this.state.editingShift = shift;
        const modal = document.getElementById('shiftModal');
        const overlay = document.getElementById('shiftOverlay');

        document.getElementById('smId').value = shift.id;
        document.getElementById('smDate').value = shift.shift_date;
        document.getElementById('smType').value = shift.shift_type;
        document.getElementById('smStart').value = shift.start_time;
        document.getElementById('smEnd').value = shift.end_time;
        document.getElementById('smNote').value = shift.note || '';
        document.getElementById('shiftModalTitle').textContent = 'Редактировать смену';
        document.getElementById('smDeleteBtn').style.display = 'inline-flex';

        this.onTypeChange();
        modal.classList.add('open');
        overlay.classList.add('open');
        this.updatePreview();
    },

    closeShiftModal() {
        document.getElementById('shiftModal').classList.remove('open');
        document.getElementById('shiftOverlay').classList.remove('open');
        this.state.editingShift = null;
    },

    onTypeChange() {
        const type = document.getElementById('smType').value;
        const timeRow = document.getElementById('smTimeRow');
        const config = this.config.shiftTypes[type];

        if (type === 'dayoff') {
            timeRow.style.display = 'none';
        } else if (type !== 'custom') {
            timeRow.style.display = 'flex';
            document.getElementById('smStart').value = config.start;
            document.getElementById('smEnd').value = config.end;
        } else {
            timeRow.style.display = 'flex';
        }

        this.updatePreview();
    },

    updatePreview() {
        const type = document.getElementById('smType').value;
        const config = this.config.shiftTypes[type];
        const start = document.getElementById('smStart').value;
        const end = document.getElementById('smEnd').value;

        document.getElementById('pvColor').style.background = config.gradient;
        document.getElementById('pvType').textContent = config.label;

        if (type === 'dayoff') {
            document.getElementById('pvTime').textContent = 'Выходной';
        } else {
            const hours = this.calcHours(start, end);
            document.getElementById('pvTime').textContent = `${start} – ${end} · ${hours}ч`;
        }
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
        if (userId && this.state.isManager) {
            data.user_id = parseInt(userId);
        }

        try {
            if (id) {
                await this.api(`/shifts/${id}`, {
                    method: 'PUT',
                    body: data
                });
                this.toast('Смена обновлена', 'success');
            } else {
                await this.api('/shifts', {
                    method: 'POST',
                    body: data
                });
                this.toast('Смена добавлена', 'success');
            }

            this.closeShiftModal();
            await this.loadMyShifts();
            this.renderMySchedule();
            await this.loadStats();

        } catch (err) {
            this.toast(err.message || 'Ошибка сохранения', 'error');
        }
    },

    async deleteShift() {
        const id = document.getElementById('smId').value;
        if (!id) return;

        if (!confirm('Удалить эту смену?')) return;

        try {
            await this.api(`/shifts/${id}`, { method: 'DELETE' });
            this.toast('Смена удалена', 'success');
            this.closeShiftModal();
            await this.loadMyShifts();
            this.renderMySchedule();
            await this.loadStats();
        } catch (err) {
            this.toast(err.message || 'Ошибка удаления', 'error');
        }
    },

    async confirmShift(shiftId) {
        try {
            await this.api(`/shifts/${shiftId}`, {
                method: 'PUT',
                body: { status: 'confirmed' }
            });
            this.toast('Смена утверждена', 'success');
            await this.loadTeam();  // перезагружаем данные команды
            if (this.state.currentView === 'schedule') {
                await this.loadMyShifts();
                this.renderMySchedule();
            }
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    // ═════════════════════════════════════════════════════════
    // USER MANAGEMENT (Admin)
    // ═════════════════════════════════════════════════════════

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

        if (!data.full_name || !data.email || !data.password) {
            document.getElementById('nuErr').textContent = 'Заполните все обязательные поля';
            return;
        }

        try {
            await this.api('/users', {
                method: 'POST',
                body: data
            });
            this.toast('Сотрудник добавлен', 'success');
            this.closeUserModal();
            await this.loadUsers();
        } catch (err) {
            document.getElementById('nuErr').textContent = err.message;
        }
    },

    async deleteUser(userId) {
        if (!confirm('Удалить пользователя?')) return;

        try {
            await this.api(`/users/${userId}`, { method: 'DELETE' });
            this.toast('Пользователь удалён', 'success');
            await this.loadUsers();
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    filterUsers() {
        const search = document.getElementById('userSearch').value.toLowerCase();
        const rows = document.querySelectorAll('#usersBody tr');
        rows.forEach(row => {
            const text = row.textContent.toLowerCase();
            row.style.display = text.includes(search) ? '' : 'none';
        });
    },

    // ═════════════════════════════════════════════════════════
    // EXPORT
    // ═════════════════════════════════════════════════════════

    async exportMy() {
        try {
            const response = await fetch(`${this.config.apiUrl}/export/my`, {
                headers: { 'Authorization': `Bearer ${this.state.token}` }
            });
            const blob = await response.blob();
            this.downloadBlob(blob, 'my_schedule.csv');
            this.toast('График экспортирован', 'success');
        } catch (err) {
            // Fallback: export from loaded data
            this.exportFromData();
        }
    },

    exportFromData() {
        let csv = 'Дата,Тип,Начало,Конец,Статус,Комментарий';
        this.state.shifts.forEach(s => {
            csv += `${s.shift_date},${s.shift_type},${s.start_time},${s.end_time},${s.status},"${s.note || ''}"
`;
        });
        this.downloadText(csv, 'my_schedule.csv');
        this.toast('График экспортирован', 'success');
    },

    exportTeam() {
        let csv = 'Сотрудник,Должность,Смены,Часы,Загрузка';
        this.state.teamData.forEach(m => {
            csv += `"${m.full_name}","${m.position}",${m.shifts_count},${m.total_hours},${m.workload_percent}%
`;
        });
        this.downloadText(csv, 'team_schedule.csv');
        this.toast('Отчёт по команде экспортирован', 'success');
    },

    downloadBlob(blob, filename) {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        window.URL.revokeObjectURL(url);
    },

    downloadText(text, filename) {
        const blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
        this.downloadBlob(blob, filename);
    },

    // ═════════════════════════════════════════════════════════
    // NAVIGATION
    // ═════════════════════════════════════════════════════════

    setupEventListeners() {
        // Tab switching
        document.querySelectorAll('.ntab').forEach(tab => {
            tab.addEventListener('click', (e) => {
                const view = e.currentTarget.dataset.view;
                this.switchView(view);
            });
        });
    },

    switchView(viewName) {
        // Update tabs
        document.querySelectorAll('.ntab').forEach(t => t.classList.remove('active'));
        document.querySelector(`[data-view="${viewName}"]`)?.classList.add('active');

        // Update views
        document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
        document.getElementById(`view${viewName.charAt(0).toUpperCase() + viewName.slice(1)}`)?.classList.add('active');

        this.state.currentView = viewName;

        // Load view-specific data
        if (viewName === 'team') {
            this.loadTeam();
        } else if (viewName === 'schedule') {
            this.renderMySchedule();
        }
    },

    // ═════════════════════════════════════════════════════════
    // HELPERS
    // ═════════════════════════════════════════════════════════

    populateDeptSelects() {
        const selects = ['deptFilter', 'nuDept'];
        selects.forEach(id => {
            const select = document.getElementById(id);
            if (!select) return;

            // Keep first option
            const firstOption = select.querySelector('option');
            select.innerHTML = '';
            if (firstOption) select.appendChild(firstOption);

            this.state.departments.forEach(dept => {
                const option = document.createElement('option');
                option.value = dept.id;
                option.textContent = dept.name;
                select.appendChild(option);
            });
        });
    },

    populateEmployeeSelect(selectedUserId = null) {
        const select = document.getElementById('smEmployee');
        if (!select) return;

        select.innerHTML = '';
        this.state.teamData.forEach(member => {
            const option = document.createElement('option');
            option.value = member.user_id;
            option.textContent = member.full_name;
            if (member.user_id === selectedUserId) {
                option.selected = true;
            }
            select.appendChild(option);
        });
    },

    // Date helpers
    formatDate(date) {
        const d = new Date(date);
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    },

    getWeekStart(date) {
        const d = new Date(date);
        const day = d.getDay();
        const diff = d.getDate() - day + (day === 0 ? -6 : 1);
        return new Date(d.setDate(diff));
    },

    getWeekEnd(date) {
        const start = this.getWeekStart(date);
        const end = new Date(start);
        end.setDate(end.getDate() + 13);
        return end;
    },

    isSameDay(d1, d2) {
        return d1.getFullYear() === d2.getFullYear() &&
            d1.getMonth() === d2.getMonth() &&
            d1.getDate() === d2.getDate();
    },

    calcHours(start, end) {
        const [h1, m1] = start.split(':').map(Number);
        const [h2, m2] = end.split(':').map(Number);
        let hours = h2 - h1;
        if (hours < 0) hours += 24;
        const mins = m2 - m1;
        return hours + (mins / 60);
    },

    // Toast notifications
    toast(message, type = 'info') {
        const container = document.getElementById('toasts');
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;

        const icons = {
            success: '<svg class="ti" viewBox="0 0 20 20" fill="none"><path d="M4 10l4 4 8-8" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
            error: '<svg class="ti" viewBox="0 0 20 20" fill="none"><path d="M6 6l8 8M14 6l-8 8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
            info: '<svg class="ti" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="7" stroke="currentColor" stroke-width="1.5"/><path d="M10 6v4M10 13v1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
            warn: '<svg class="ti" viewBox="0 0 20 20" fill="none"><path d="M10 4l-6 10h12L10 4z" stroke="currentColor" stroke-width="1.5"/><path d="M10 8v3M10 13v1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>'
        };

        toast.innerHTML = `${icons[type] || icons.info}<span>${message}</span>`;
        container.appendChild(toast);

        setTimeout(() => {
            toast.classList.add('out');
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    },

    // ═════════════════════════════════════════════════════════
    // VISUAL EFFECTS
    // ═════════════════════════════════════════════════════════

    initCursor() {
        const dot = document.getElementById('cursorDot');
        const ring = document.getElementById('cursorRing');
        const glow = document.getElementById('ambientGlow');

        if (!dot || !ring) return;

        let mouseX = 0, mouseY = 0;
        let dotX = 0, dotY = 0;
        let ringX = 0, ringY = 0;

        document.addEventListener('mousemove', (e) => {
            mouseX = e.clientX;
            mouseY = e.clientY;
        });

        const animate = () => {
            dotX += (mouseX - dotX) * 0.2;
            dotY += (mouseY - dotY) * 0.2;
            ringX += (mouseX - ringX) * 0.1;
            ringY += (mouseY - ringY) * 0.1;

            dot.style.left = dotX + 'px';
            dot.style.top = dotY + 'px';
            ring.style.left = ringX + 'px';
            ring.style.top = ringY + 'px';

            if (glow) {
                glow.style.left = mouseX + 'px';
                glow.style.top = mouseY + 'px';
            }

            requestAnimationFrame(animate);
        };
        animate();

        // Hover effect
        const hoverElements = document.querySelectorAll('button, a, input, select, .sg-cell, .sblock');
        hoverElements.forEach(el => {
            el.addEventListener('mouseenter', () => document.body.classList.add('cur-hover'));
            el.addEventListener('mouseleave', () => document.body.classList.remove('cur-hover'));
        });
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

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    SF.init();
});