# T2_projectShiftFlow — Система управления рабочими сменами


ShiftFlow — это полноценное веб-приложение для управления рабочими сменами сотрудников. Система поддерживает три роли пользователей: Администратор, Менеджер и Сотрудник, каждая со своими правами доступа.
🚀 Быстрый старт
1. Установка зависимостей
bash
Copy
# Создайте виртуальное окружение
python -m venv venv

# Активируйте его
# Windows:
venv\Scripts\activate
# macOS/Linux:
source venv/bin/activate

# Установите зависимости
pip install -r requirements.txt
2. Запуск приложения
bash
Copy
# Запуск backend (Flask)
python app.py
Сервер запустится на http://localhost:5000
3. Открытие приложения
Перейдите в браузере по адресу: http://localhost:5000
📁 Структура проекта
plain
Copy
shiftflow/
├── app.py              # Flask backend (API + статические файлы)
├── database.py         # SQLAlchemy модели
├── schema.sql          # SQL схема базы данных + seed данные
├── requirements.txt    # Python зависимости
├── index.html         # Главная страница (frontend)
├── style.css          # Стили
├── script.js          # JavaScript логика
└── README.md          # Этот файл
🏗️ Архитектура приложения
Backend (Flask)
Flask — веб-фреймворк
Flask-SQLAlchemy — ORM для работы с базой данных
Flask-JWT-Extended — JWT аутентификация
Flask-CORS — поддержка CORS для разработки
SQLite — база данных (в production можно PostgreSQL)
Frontend
Vanilla JavaScript — без фреймворков
Three.js — 3D анимация фона (aurora effect)
GSAP — анимации интерфейса
CSS3 — современный дизайн с glassmorphism
База данных
users — пользователи (admin, manager, employee)
departments — отделы компании
employees — дополнительная информация о сотрудниках
shifts — рабочие смены
shift_confirmations — история изменений смен
🔐 Роли и доступ
Table
Роль	Возможности
Администратор	Управление пользователями, все отделы, полный доступ
Менеджер	Управление сменами своего отдела, утверждение графиков
Сотрудник	Просмотр своего графика, планирование смен
👤 Тестовые пользователи
Table
Email	Пароль	Роль
admin@shiftflow.ru	password123	Администратор
manager.it@shiftflow.ru	password123	Менеджер (IT отдел)
employee1@shiftflow.ru	password123	Сотрудник
employee2@shiftflow.ru	password123	Сотрудник
📱 Функционал
Личный график (все роли)
Просмотр смен на 2 недели
Добавление/редактирование смен
Типы смен: Утро, День, Вечер, Ночь, Удалённо, Выходной
Экспорт в CSV
Команда (менеджер+)
Просмотр графика всего отдела
Утверждение смен сотрудников
Статистика по загрузке команды
Сотрудники (админ)
Создание/удаление пользователей
Назначение ролей и отделов
Поиск по сотрудникам
🔌 API Endpoints
Аутентификация
plain
Copy
POST   /api/auth/login          # Вход
GET    /api/auth/me             # Текущий пользователь
Пользователи (admin)
plain
Copy
GET    /api/users               # Список пользователей
POST   /api/users               # Создать пользователя
DELETE /api/users/<id>          # Деактивировать пользователя
Смены
plain
Copy
GET    /api/shifts              # Получить смены
POST   /api/shifts              # Создать смену
PUT    /api/shifts/<id>         # Обновить смену
DELETE /api/shifts/<id>         # Отменить смену
Статистика
plain
Copy
GET    /api/stats/my            # Моя статистика
GET    /api/stats/team          # Статистика команды (manager+)
Отделы
plain
Copy
GET    /api/departments         # Список отделов
POST   /api/departments         # Создать отдел (admin)
Экспорт
plain
Copy
GET    /api/export/my           # Экспорт моего графика (CSV)
🎨 Особенности интерфейса
Кастомный курсор — точка с кольцом и эффект свечения
Aurora background — анимированный градиент на Three.js
Glassmorphism — полупрозрачные элементы с blur
Адаптивный дизайн — работает на мобильных устройствах
Toast-уведомления — всплывающие сообщения
⚙️ Конфигурация
В app.py можно изменить:
Python
Copy
app.config['SECRET_KEY'] = 'your-secret-key'        # Секретный ключ Flask
app.config['JWT_SECRET_KEY'] = 'jwt-secret-string'  # Секретный ключ JWT
app.config['JWT_ACCESS_TOKEN_EXPIRES'] = timedelta(hours=24)  # Срок жизни токена
🐳 Docker (опционально)
dockerfile
Copy
FROM python:3.11-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

CMD ["python", "app.py"]
📝 Лицензия
MIT License — свободное использование и модификация.
🐛 Известные проблемы
CORS — в production отключить CORS(app) или настроить конкретные origins
Секретные ключи — в production использовать переменные окружения
SQLite — для production рекомендуется PostgreSQL
📞 Поддержка
При возникновении проблем:
Проверьте, что порт 5000 свободен
Убедитесь, что все зависимости установлены
Проверьте консоль браузера на ошибки JavaScript
Проверьте логи Flask в терминале