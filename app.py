#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ShiftFlow Backend API
Flask + SQLAlchemy + SQLite
"""

from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from flask_jwt_extended import JWTManager, create_access_token, jwt_required, get_jwt_identity
from werkzeug.security import generate_password_hash, check_password_hash
from datetime import datetime, timedelta
from functools import wraps
import os
import json

from database import db, User, Department, Employee, Shift, ShiftConfirmation

# ═══════════════════════════════════════════════════════════
# CONFIGURATION
# ═══════════════════════════════════════════════════════════

app = Flask(__name__, static_folder='.')
app.config['SECRET_KEY'] = 'your-secret-key-change-in-production'
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///shiftflow.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
app.config['JWT_SECRET_KEY'] = 'jwt-secret-string-change-in-production'
app.config['JWT_ACCESS_TOKEN_EXPIRES'] = timedelta(hours=24)

CORS(app, supports_credentials=True)
jwt = JWTManager(app)
db.init_app(app)

# ═══════════════════════════════════════════════════════════
# DECORATORS
# ═══════════════════════════════════════════════════════════

def admin_required(fn):
    @wraps(fn)
    @jwt_required()
    def wrapper(*args, **kwargs):
        current_user_id = get_jwt_identity()
        user = User.query.get(current_user_id)
        if not user or user.role != 'admin':
            return jsonify({'error': 'Admin access required'}), 403
        return fn(*args, **kwargs)
    return wrapper

def manager_required(fn):
    @wraps(fn)
    @jwt_required()
    def wrapper(*args, **kwargs):
        current_user_id = get_jwt_identity()
        user = User.query.get(current_user_id)
        if not user or user.role not in ['admin', 'manager']:
            return jsonify({'error': 'Manager access required'}), 403
        return fn(*args, **kwargs)
    return wrapper

# ═══════════════════════════════════════════════════════════
# AUTH ROUTES
# ═══════════════════════════════════════════════════════════

@app.route('/api/auth/login', methods=['POST', 'OPTIONS'])
def login():
    if request.method == 'OPTIONS':
        return '', 200
    data = request.get_json()
    email = data.get('email', '').lower().strip()
    password = data.get('password', '')

    user = User.query.filter_by(email=email, is_active=True).first()

    if not user or not check_password_hash(user.password_hash, password):
        return jsonify({'error': 'Invalid credentials'}), 401

    user.last_login = datetime.utcnow()
    db.session.commit()

    access_token = create_access_token(identity=user.id)
    return jsonify({
        'access_token': access_token,
        'user': user.to_dict()
    })

@app.route('/api/auth/me', methods=['GET'])
@jwt_required()
def get_current_user():
    current_user_id = get_jwt_identity()
    user = User.query.get_or_404(current_user_id)
    return jsonify(user.to_dict())

# ═══════════════════════════════════════════════════════════
# USER ROUTES (Admin only)
# ═══════════════════════════════════════════════════════════

@app.route('/api/users', methods=['GET'])
@admin_required
def get_users():
    search = request.args.get('search', '').lower()
    query = User.query
    if search:
        query = query.filter(
            db.or_(
                User.full_name.ilike(f'%{search}%'),
                User.email.ilike(f'%{search}%')
            )
        )
    users = query.all()
    return jsonify([u.to_dict() for u in users])

@app.route('/api/users', methods=['POST'])
@admin_required
def create_user():
    data = request.get_json()
    required = ['email', 'password', 'full_name', 'role']
    for field in required:
        if not data.get(field):
            return jsonify({'error': f'{field} is required'}), 400

    if User.query.filter_by(email=data['email'].lower()).first():
        return jsonify({'error': 'Email already exists'}), 409

    user = User(
        email=data['email'].lower().strip(),
        password_hash=generate_password_hash(data['password']),
        full_name=data['full_name'],
        role=data['role'],
        avatar_url=data.get('avatar_url')
    )
    db.session.add(user)
    db.session.flush()

    if data['role'] in ['employee', 'manager']:
        emp = Employee(
            user_id=user.id,
            department_id=data.get('department_id'),
            employee_code=data.get('employee_code'),
            phone=data.get('phone'),
            position=data.get('position'),
            max_weekly_hours=data.get('max_weekly_hours', 40)
        )
        db.session.add(emp)

    db.session.commit()
    return jsonify(user.to_dict()), 201

@app.route('/api/users/<int:user_id>', methods=['DELETE'])
@admin_required
def delete_user(user_id):
    user = User.query.get_or_404(user_id)
    user.is_active = False
    db.session.commit()
    return jsonify({'message': 'User deactivated'})

# ═══════════════════════════════════════════════════════════
# DEPARTMENT ROUTES
# ═══════════════════════════════════════════════════════════

@app.route('/api/departments', methods=['GET'])
@jwt_required()
def get_departments():
    depts = Department.query.all()
    return jsonify([d.to_dict() for d in depts])

@app.route('/api/departments', methods=['POST'])
@admin_required
def create_department():
    data = request.get_json()
    dept = Department(
        name=data['name'],
        code=data.get('code'),
        color=data.get('color', '#6366f1')
    )
    db.session.add(dept)
    db.session.commit()
    return jsonify(dept.to_dict()), 201

# ═══════════════════════════════════════════════════════════
# SHIFT ROUTES
# ═══════════════════════════════════════════════════════════

@app.route('/api/shifts', methods=['GET'])
@jwt_required()
def get_shifts():
    current_user_id = get_jwt_identity()
    user = User.query.get(current_user_id)

    user_id = request.args.get('user_id', type=int)
    department_id = request.args.get('department_id', type=int)
    start_date = request.args.get('start_date')
    end_date = request.args.get('end_date')
    status = request.args.get('status')

    query = Shift.query

    if user.role == 'employee':
        query = query.filter_by(user_id=user.id)
    elif user.role == 'manager':
        manager_emp = Employee.query.filter_by(user_id=user.id).first()
        if manager_emp and manager_emp.department_id:
            query = query.filter_by(department_id=manager_emp.department_id)

    if user_id and user.role != 'employee':
        query = query.filter_by(user_id=user_id)
    if department_id and user.role == 'admin':
        query = query.filter_by(department_id=department_id)
    if start_date:
        query = query.filter(Shift.shift_date >= start_date)
    if end_date:
        query = query.filter(Shift.shift_date <= end_date)
    if status:
        query = query.filter_by(status=status)

    shifts = query.order_by(Shift.shift_date, Shift.start_time).all()
    return jsonify([s.to_dict() for s in shifts])

@app.route('/api/shifts', methods=['POST'])
@jwt_required()
def create_shift():
    current_user_id = get_jwt_identity()
    user = User.query.get(current_user_id)
    data = request.get_json()

    target_user_id = data.get('user_id', current_user_id)

    # Права доступа
    if user.role == 'employee' and target_user_id != current_user_id:
        return jsonify({'error': 'Cannot create shifts for others'}), 403

    if user.role == 'manager':
        target_emp = Employee.query.filter_by(user_id=target_user_id).first()
        manager_emp = Employee.query.filter_by(user_id=current_user_id).first()
        if target_emp and manager_emp and target_emp.department_id != manager_emp.department_id:
            return jsonify({'error': 'Cannot create shifts for other departments'}), 403

    shift_date = datetime.strptime(data['shift_date'], '%Y-%m-%d').date()
    start_time = datetime.strptime(data['start_time'], '%H:%M').time()
    end_time = datetime.strptime(data['end_time'], '%H:%M').time()

    # Проверка наложения только для сотрудников
    if user.role == 'employee':
        start_dt = datetime.combine(shift_date, start_time)
        end_dt = datetime.combine(shift_date, end_time)
        if end_time < start_time:
            end_dt += timedelta(days=1)

        existing = Shift.query.filter(
            Shift.user_id == target_user_id,
            Shift.shift_date == shift_date,
            Shift.status != 'cancelled'
        ).all()

        for s in existing:
            s_start = datetime.combine(s.shift_date, s.start_time)
            s_end = datetime.combine(s.shift_date, s.end_time)
            if s.end_time < s.start_time:
                s_end += timedelta(days=1)
            if max(start_dt, s_start) < min(end_dt, s_end):
                return jsonify({'error': 'Shift overlaps with existing shift'}), 409

    # Определение department_id
    department_id = data.get('department_id')
    if not department_id:
        emp = Employee.query.filter_by(user_id=target_user_id).first()
        department_id = emp.department_id if emp else None

    shift = Shift(
        user_id=target_user_id,
        department_id=department_id,
        shift_date=shift_date,
        start_time=start_time,
        end_time=end_time,
        shift_type=data.get('shift_type', 'custom'),
        status='planned' if user.role == 'employee' else 'confirmed',
        note=data.get('note'),
        created_by=current_user_id
    )

    db.session.add(shift)
    db.session.flush()

    conf = ShiftConfirmation(
        shift_id=shift.id,
        action='created',
        performed_by=current_user_id,
        comment='Shift created via web app'
    )
    db.session.add(conf)
    db.session.commit()

    return jsonify(shift.to_dict()), 201

@app.route('/api/shifts/<int:shift_id>', methods=['PUT'])
@jwt_required()
def update_shift(shift_id):
    current_user_id = get_jwt_identity()
    user = User.query.get(current_user_id)
    shift = Shift.query.get_or_404(shift_id)

    if user.role == 'employee' and shift.user_id != current_user_id:
        return jsonify({'error': 'Cannot edit others shifts'}), 403

    data = request.get_json()
    for field in ['shift_date', 'start_time', 'end_time', 'shift_type', 'note']:
        if field in data:
            setattr(shift, field, data[field])

    if 'status' in data:
        old_status = shift.status
        shift.status = data['status']
        if data['status'] == 'confirmed':
            shift.confirmed_by = current_user_id
            shift.confirmed_at = datetime.utcnow()

        conf = ShiftConfirmation(
            shift_id=shift.id,
            action=data['status'],
            performed_by=current_user_id,
            comment=f'Status changed from {old_status} to {data["status"]}'
        )
        db.session.add(conf)

    db.session.commit()
    return jsonify(shift.to_dict())

@app.route('/api/shifts/<int:shift_id>', methods=['DELETE'])
@jwt_required()
def delete_shift(shift_id):
    current_user_id = get_jwt_identity()
    user = User.query.get(current_user_id)
    shift = Shift.query.get_or_404(shift_id)

    if user.role == 'employee' and shift.user_id != current_user_id:
        return jsonify({'error': 'Cannot delete others shifts'}), 403

    shift.status = 'cancelled'
    conf = ShiftConfirmation(
        shift_id=shift.id,
        action='cancelled',
        performed_by=current_user_id,
        comment='Shift cancelled'
    )
    db.session.add(conf)
    db.session.commit()
    return jsonify({'message': 'Shift cancelled'})

# ═══════════════════════════════════════════════════════════
# STATS & REPORTS
# ═══════════════════════════════════════════════════════════

@app.route('/api/stats/my', methods=['GET'])
@jwt_required()
def get_my_stats():
    current_user_id = get_jwt_identity()
    start_date = request.args.get('start_date', datetime.now().replace(day=1).strftime('%Y-%m-%d'))
    end_date = request.args.get('end_date', (datetime.now().replace(day=1) + timedelta(days=32)).replace(day=1).strftime('%Y-%m-%d'))

    shifts = Shift.query.filter(
        Shift.user_id == current_user_id,
        Shift.shift_date >= start_date,
        Shift.shift_date < end_date,
        Shift.status.in_(['planned', 'confirmed', 'completed'])
    ).all()

    total_shifts = len(shifts)
    total_hours = sum([s.duration_hours for s in shifts])
    night_shifts = len([s for s in shifts if s.shift_type == 'night'])
    remote_shifts = len([s for s in shifts if s.shift_type == 'remote'])

    weekly_hours = {}
    for s in shifts:
        week = s.shift_date.isocalendar()[1]
        weekly_hours[week] = weekly_hours.get(week, 0) + s.duration_hours

    return jsonify({
        'total_shifts': total_shifts,
        'total_hours': round(total_hours, 1),
        'night_shifts': night_shifts,
        'remote_shifts': remote_shifts,
        'weekly_hours': weekly_hours,
        'average_daily': round(total_hours / 30, 1) if total_hours > 0 else 0
    })

@app.route('/api/stats/team', methods=['GET'])
@manager_required
def get_team_stats():
    current_user_id = get_jwt_identity()
    user = User.query.get(current_user_id)

    department_id = request.args.get('department_id', type=int)
    start_date = request.args.get('start_date', datetime.now().strftime('%Y-%m-%d'))
    end_date = request.args.get('end_date', (datetime.now() + timedelta(days=14)).strftime('%Y-%m-%d'))

    query = Employee.query
    if user.role == 'manager':
        manager_emp = Employee.query.filter_by(user_id=current_user_id).first()
        if not manager_emp:
            return jsonify([])
        query = query.filter_by(department_id=manager_emp.department_id)
    elif user.role == 'admin':
        if department_id:
            query = query.filter_by(department_id=department_id)
    else:
        return jsonify([])

    employees = query.all()
    stats = []
    for emp in employees:
        user_shifts = Shift.query.filter(
            Shift.user_id == emp.user_id,
            Shift.shift_date >= start_date,
            Shift.shift_date <= end_date,
            Shift.status.in_(['planned', 'confirmed'])
        ).all()
        total_hours = sum([s.duration_hours for s in user_shifts])
        max_hours = emp.max_weekly_hours * 2 if emp.max_weekly_hours else 80
        stats.append({
            'user_id': emp.user_id,
            'full_name': emp.user.full_name,
            'position': emp.position,
            'shifts_count': len(user_shifts),
            'total_hours': round(total_hours, 1),
            'max_hours': max_hours,
            'workload_percent': min(100, round((total_hours / max_hours) * 100, 1)) if max_hours else 0,
            'shifts': [s.to_dict() for s in user_shifts]
        })
    return jsonify(stats)

@app.route('/api/reports/summary', methods=['GET'])
@jwt_required()
def reports_summary():
    current_user_id = get_jwt_identity()
    user = User.query.get(current_user_id)

    start_str = request.args.get('start')
    end_str = request.args.get('end')
    if not start_str or not end_str:
        return jsonify({'error': 'start and end required'}), 400

    start_date = datetime.strptime(start_str, '%Y-%m-%d').date()
    end_date = datetime.strptime(end_str, '%Y-%m-%d').date()

    if user.role == 'admin':
        users = User.query.filter_by(role='employee').all()
    elif user.role == 'manager':
        emp = Employee.query.filter_by(user_id=user.id).first()
        if not emp:
            return jsonify({'error': 'Manager not linked to department'}), 400
        users = User.query.join(Employee).filter(
            Employee.department_id == emp.department_id,
            User.role == 'employee'
        ).all()
    else:
        users = [user]

    daily_labels = []
    daily_hours = []
    employee_names = []
    employee_hours = []

    current = start_date
    while current <= end_date:
        daily_labels.append(current.strftime('%d.%m'))
        total = 0
        for u in users:
            shifts = Shift.query.filter(
                Shift.user_id == u.id,
                Shift.shift_date == current,
                Shift.status.in_(['confirmed', 'completed'])
            ).all()
            total += sum(s.duration_hours for s in shifts)
        daily_hours.append(round(total, 1))
        current += timedelta(days=1)

    for u in users:
        employee_names.append(u.full_name)
        total = 0
        shifts = Shift.query.filter(
            Shift.user_id == u.id,
            Shift.shift_date >= start_date,
            Shift.shift_date <= end_date,
            Shift.status.in_(['confirmed', 'completed'])
        ).all()
        total = sum(s.duration_hours for s in shifts)
        employee_hours.append(round(total, 1))

    return jsonify({
        'daily_labels': daily_labels,
        'daily_hours': daily_hours,
        'employee_names': employee_names,
        'employee_hours': employee_hours
    })

# ═══════════════════════════════════════════════════════════
# EXPORT ROUTES
# ═══════════════════════════════════════════════════════════

@app.route('/api/export/my', methods=['GET'])
@jwt_required()
def export_my_schedule():
    current_user_id = get_jwt_identity()
    start_date = request.args.get('start_date')
    end_date = request.args.get('end_date')

    query = Shift.query.filter_by(user_id=current_user_id)
    if start_date:
        query = query.filter(Shift.shift_date >= start_date)
    if end_date:
        query = query.filter(Shift.shift_date <= end_date)

    shifts = query.order_by(Shift.shift_date).all()

    import csv
    import io

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(['Дата', 'Тип', 'Начало', 'Конец', 'Часы', 'Статус', 'Комментарий'])

    for s in shifts:
        writer.writerow([
            s.shift_date.strftime('%Y-%m-%d'),
            s.shift_type,
            s.start_time.strftime('%H:%M'),
            s.end_time.strftime('%H:%M'),
            s.duration_hours,
            s.status,
            s.note or ''
        ])

    output.seek(0)
    return output.getvalue(), 200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename=my_schedule.csv'
    }

# ═══════════════════════════════════════════════════════════
# STATIC FILES
# ═══════════════════════════════════════════════════════════

@app.route('/')
def index():
    return send_from_directory('.', 'index.html')

@app.route('/<path:path>')
def static_files(path):
    return send_from_directory('.', path)

# ═══════════════════════════════════════════════════════════
# ERROR HANDLERS
# ═══════════════════════════════════════════════════════════

@app.errorhandler(404)
def not_found(e):
    return jsonify({'error': 'Not found'}), 404

@app.errorhandler(500)
def server_error(e):
    return jsonify({'error': 'Internal server error'}), 500

# ═══════════════════════════════════════════════════════════
# INITIALIZATION & SEED
# ═══════════════════════════════════════════════════════════

def seed_database():
    """Создаёт тестовых пользователей, если база пуста."""
    from werkzeug.security import generate_password_hash

    with app.app_context():
        if User.query.count() > 0:
            return

        password_hash = generate_password_hash('password123')

        dept_it = Department(name='IT Отдел', code='IT', color='#6366f1')
        dept_hr = Department(name='HR Отдел', code='HR', color='#ec4899')
        dept_sales = Department(name='Продажи', code='SALES', color='#f59e0b')
        dept_acc = Department(name='Бухгалтерия', code='ACC', color='#10b981')
        db.session.add_all([dept_it, dept_hr, dept_sales, dept_acc])
        db.session.flush()

        admin = User(
            email='admin@shiftflow.ru',
            password_hash=password_hash,
            full_name='Администратор Системы',
            role='admin'
        )
        db.session.add(admin)

        mgr_it = User(
            email='manager.it@shiftflow.ru',
            password_hash=password_hash,
            full_name='Иванов Иван Петрович',
            role='manager'
        )
        db.session.add(mgr_it)
        db.session.flush()
        db.session.add(Employee(
            user_id=mgr_it.id,
            department_id=dept_it.id,
            employee_code='MGR001',
            position='Руководитель IT',
            max_weekly_hours=40
        ))

        mgr_hr = User(
            email='manager.hr@shiftflow.ru',
            password_hash=password_hash,
            full_name='Петрова Мария Сергеевна',
            role='manager'
        )
        db.session.add(mgr_hr)
        db.session.flush()
        db.session.add(Employee(
            user_id=mgr_hr.id,
            department_id=dept_hr.id,
            employee_code='MGR002',
            position='Руководитель HR',
            max_weekly_hours=40
        ))

        emp1 = User(
            email='employee1@shiftflow.ru',
            password_hash=password_hash,
            full_name='Сидоров Алексей Викторович',
            role='employee'
        )
        db.session.add(emp1)
        db.session.flush()
        db.session.add(Employee(
            user_id=emp1.id,
            department_id=dept_it.id,
            employee_code='DEV001',
            position='Разработчик',
            max_weekly_hours=40
        ))

        emp2 = User(
            email='employee2@shiftflow.ru',
            password_hash=password_hash,
            full_name='Козлова Елена Дмитриевна',
            role='employee'
        )
        db.session.add(emp2)
        db.session.flush()
        db.session.add(Employee(
            user_id=emp2.id,
            department_id=dept_hr.id,
            employee_code='HR001',
            position='HR-специалист',
            max_weekly_hours=40
        ))

        emp3 = User(
            email='employee3@shiftflow.ru',
            password_hash=password_hash,
            full_name='Новиков Дмитрий Андреевич',
            role='employee'
        )
        db.session.add(emp3)
        db.session.flush()
        db.session.add(Employee(
            user_id=emp3.id,
            department_id=dept_it.id,
            employee_code='DEV002',
            position='DevOps инженер',
            max_weekly_hours=40
        ))

        db.session.commit()
        print("✅ Тестовые пользователи созданы.")

if __name__ == '__main__':
    with app.app_context():
        db.create_all()
        seed_database()
    app.run(debug=False, host='0.0.0.0', port=5000)
