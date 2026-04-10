-- ═══════════════════════════════════════════════════════════
-- ShiftFlow Database Schema
-- SQLite/PostgreSQL совместимая схема
-- ═══════════════════════════════════════════════════════════

-- Удаление таблиц если существуют (для пересоздания)
DROP TABLE IF EXISTS shift_confirmations;
DROP TABLE IF EXISTS shifts;
DROP TABLE IF EXISTS employees;
DROP TABLE IF EXISTS departments;
DROP TABLE IF EXISTS users;

-- ═══════════════════════════════════════════════════════════
-- ТАБЛИЦА: Подразделения/Отделы
-- ═══════════════════════════════════════════════════════════
CREATE TABLE departments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(100) NOT NULL UNIQUE,
    code VARCHAR(20) UNIQUE,
    color VARCHAR(7) DEFAULT '#6366f1',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ═══════════════════════════════════════════════════════════
-- ТАБЛИЦА: Пользователи (все роли)
-- ═══════════════════════════════════════════════════════════
CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,  -- bcrypt hash
    full_name VARCHAR(100) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'manager', 'employee')),
    avatar_url VARCHAR(255),
    is_active BOOLEAN DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Индексы для быстрого поиска
    INDEX idx_users_email (email),
    INDEX idx_users_role (role)
);

-- ═══════════════════════════════════════════════════════════
-- ТАБЛИЦА: Сотрудники (доп. инфо к users)
-- ═══════════════════════════════════════════════════════════
CREATE TABLE employees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    department_id INTEGER,
    employee_code VARCHAR(20) UNIQUE,
    phone VARCHAR(20),
    position VARCHAR(100),
    max_weekly_hours INTEGER DEFAULT 40,
    preferred_shift_types VARCHAR(255),  -- JSON: ["morning", "day"]
    hire_date DATE,
    
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
    
    INDEX idx_employees_dept (department_id)
);

-- ═══════════════════════════════════════════════════════════
-- ТАБЛИЦА: Смены (основная таблица графика)
-- ═══════════════════════════════════════════════════════════
CREATE TABLE shifts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    department_id INTEGER,
    
    -- Дата и время смены
    shift_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    
    -- Тип смены (для быстрой фильтрации и цветов)
    shift_type VARCHAR(20) CHECK (shift_type IN (
        'morning',   -- 06:00-14:00
        'day',       -- 08:00-17:00
        'evening',   -- 14:00-22:00
        'night',     -- 22:00-06:00
        'remote',    -- удалёнка
        'dayoff',    -- выходной
        'custom'     -- произвольное время
    )),
    
    -- Статус смены
    status VARCHAR(20) DEFAULT 'planned' CHECK (status IN (
        'planned',    -- запланирована сотрудником
        'pending',    -- на согласовании
        'confirmed',  -- утверждена менеджером
        'rejected',   -- отклонена
        'completed',  -- отработана
        'cancelled'   -- отменена
    )),
    
    -- Мета-информация
    note TEXT,
    created_by INTEGER,  -- кто создал (для менеджеров)
    confirmed_by INTEGER, -- кто утвердил
    confirmed_at TIMESTAMP,
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Связи
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (confirmed_by) REFERENCES users(id) ON DELETE SET NULL,
    
    -- Индексы для производительности
    INDEX idx_shifts_user_date (user_id, shift_date),
    INDEX idx_shifts_date (shift_date),
    INDEX idx_shifts_dept (department_id),
    INDEX idx_shifts_status (status)
);

-- ═══════════════════════════════════════════════════════════
-- ТАБЛИЦА: История подтверждений/изменений
-- ═══════════════════════════════════════════════════════════
CREATE TABLE shift_confirmations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shift_id INTEGER NOT NULL,
    action VARCHAR(20) NOT NULL CHECK (action IN ('created', 'updated', 'confirmed', 'rejected', 'cancelled')),
    performed_by INTEGER NOT NULL,
    performed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    comment TEXT,
    
    FOREIGN KEY (shift_id) REFERENCES shifts(id) ON DELETE CASCADE,
    FOREIGN KEY (performed_by) REFERENCES users(id) ON DELETE CASCADE,
    
    INDEX idx_confirmations_shift (shift_id)
);

-- ═══════════════════════════════════════════════════════════
-- ТРИГГЕРЫ для автоматического обновления updated_at
-- ═══════════════════════════════════════════════════════════
CREATE TRIGGER IF NOT EXISTS trg_users_updated 
AFTER UPDATE ON users
BEGIN
    UPDATE users SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_employees_updated 
AFTER UPDATE ON employees
BEGIN
    UPDATE employees SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_shifts_updated 
AFTER UPDATE ON shifts
BEGIN
    UPDATE shifts SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

-- ═══════════════════════════════════════════════════════════
-- НАЧАЛЬНЫЕ ДАННЫЕ (Seed data)
-- ═══════════════════════════════════════════════════════════

-- Отделы
INSERT INTO departments (name, code, color) VALUES 
    ('IT Отдел', 'IT', '#6366f1'),
    ('HR Отдел', 'HR', '#ec4899'),
    ('Продажи', 'SALES', '#f59e0b'),
    ('Бухгалтерия', 'ACC', '#10b981');

-- Пароли захешированы bcrypt (в реальности использовать bcrypt)
-- Пароль для всех тестовых: 'password123'
-- Хеш: $2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewKyNiAYMyzJ/I5e

-- Администратор
INSERT INTO users (email, password_hash, full_name, role) VALUES 
    ('admin@shiftflow.ru', '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewKyNiAYMyzJ/I5e', 'Администратор Системы', 'admin');

-- Менеджеры
INSERT INTO users (email, password_hash, full_name, role) VALUES 
    ('manager.it@shiftflow.ru', '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewKyNiAYMyzJ/I5e', 'Иванов Иван Петрович', 'manager'),
    ('manager.hr@shiftflow.ru', '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewKyNiAYMyzJ/I5e', 'Петрова Мария Сергеевна', 'manager');

-- Сотрудники
INSERT INTO users (email, password_hash, full_name, role) VALUES 
    ('employee1@shiftflow.ru', '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewKyNiAYMyzJ/I5e', 'Сидоров Алексей Викторович', 'employee'),
    ('employee2@shiftflow.ru', '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewKyNiAYMyzJ/I5e', 'Козлова Елена Дмитриевна', 'employee'),
    ('employee3@shiftflow.ru', '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewKyNiAYMyzJ/I5e', 'Новиков Дмитрий Андреевич', 'employee');

-- Привязка сотрудников к отделам
INSERT INTO employees (user_id, department_id, employee_code, position, max_weekly_hours) VALUES
    (1, 1, 'ADM001', 'Системный администратор', 40),
    (2, 1, 'MGR001', 'Руководитель IT', 40),
    (3, 2, 'MGR002', 'Руководитель HR', 40),
    (4, 1, 'DEV001', 'Разработчик', 40),
    (5, 2, 'HR001', 'HR-специалист', 40),
    (6, 1, 'DEV002', 'DevOps инженер', 40);

-- Тестовые смены (для демонстрации)
-- Сегодня +/- 7 дней
INSERT INTO shifts (user_id, department_id, shift_date, start_time, end_time, shift_type, status, note) VALUES
    (4, 1, date('now'), '08:00', '17:00', 'day', 'confirmed', 'Обычный рабочий день'),
    (4, 1, date('now', '+1 day'), '08:00', '17:00', 'day', 'planned', NULL),
    (4, 1, date('now', '+2 days'), '14:00', '22:00', 'evening', 'planned', NULL),
    (5, 2, date('now'), '09:00', '18:00', 'remote', 'confirmed', 'Удалённая работа'),
    (6, 1, date('now'), '06:00', '14:00', 'morning', 'pending', 'Утренняя смена');