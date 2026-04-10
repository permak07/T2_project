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
from datetime import datetime, timedelta, timezone, date, time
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

# Enable CORS for all domains
CORS(app, resources={
    r"/api/*": {
        "origins": ["http://localhost:5000", "http://127.0.0.1:5000", "*"],
        "methods": ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        "allow_headers": ["Content-Type", "Authorization"]
    }
})

jwt = JWTManager(app)
db.init_app(app)

# JWT Error handlers for debugging
@jwt.invalid_token_loader
def invalid_token_callback(error):
    print("❌ JWT invalid_token_loader:", error) 
    return jsonify({'error': 'Invalid token', 'details': str(error)}), 422

@jwt.unauthorized_loader
def missing_token_callback(error):
    return jsonify({'error': 'Missing token', 'details': str(error)}), 422

@jwt.expired_token_loader
def expired_token_callback(jwt_header, jwt_payload):
    return jsonify({'error': 'Token expired'}), 401

# ═══════════════════════════════════════════════════════════
# DATABASE INIT
# ═══════════════════════════════════════════════════════════

def init_db():
    with app.app_context():
        db.create_all()
        
        # Create admin user if not exists
        if not User.query.filter_by(email='admin@shiftflow.com').first():
            admin = User(
                email='admin@shiftflow.com',
                password_hash=generate_password_hash('admin123'),
                full_name='Administrator',
                role='admin',
                is_active=True
            )
            db.session.add(admin)
            db.session.commit()
            print("Created admin user: admin@shiftflow.com / admin123")
        
        print("Database initialized!")

# Initialize on startup
with app.app_context():
    init_db()

# ═══════════════════════════════════════════════════════════
# TEMPORARY: SEED USERS ENDPOINT
# ═══════════════════════════════════════════════════════════

@app.route('/api/seed-users', methods=['GET'])
def seed_users():
    """Create test users: manager and employee"""
    try:
        # First ensure we have a department
        dept = Department.query.first()
        if not dept:
            dept = Department(name='IT Department', code='IT', color='#3b82f6')
            db.session.add(dept)
            db.session.flush()
            print(f"Created department: {dept.name} (ID: {dept.id})")
        
        users_data = [
            {
                'email': 'manager@shiftflow.com', 
                'password': 'manager123', 
                'full_name': 'Manager User', 
                'role': 'manager',
                'department_id': dept.id,
                'position': 'Team Lead'
            },
            {
                'email': 'employee@shiftflow.com', 
                'password': 'employee123', 
                'full_name': 'Employee User', 
                'role': 'employee',
                'department_id': dept.id,
                'position': 'Developer'
            },
        ]
        
        created = []
        for data in users_data:
            existing = User.query.filter_by(email=data['email']).first()
            if not existing:
                user = User(
                    email=data['email'],
                    password_hash=generate_password_hash(data['password']),
                    full_name=data['full_name'],
                    role=data['role'],
                    is_active=True
                )
                db.session.add(user)
                db.session.flush()
                
                # Create Employee record
                emp = Employee(
                    user_id=user.id,
                    department_id=data['department_id'],
                    position=data['position'],
                    max_weekly_hours=40
                )
                db.session.add(emp)
                
                created.append({
                    'email': data['email'],
                    'password': data['password'],
                    'role': data['role'],
                    'full_name': data['full_name']
                })
        
        db.session.commit()
        
        return jsonify({
            'success': True,
            'created': created,
            'message': 'Test users created successfully',
            'existing_admin': {
                'email': 'admin@shiftflow.com',
                'password': 'admin123',
                'role': 'admin'
            }
        })
    
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500

@app.route('/api/list-users', methods=['GET'])
def list_users():
    """List all users for debugging"""
    users = User.query.all()
    return jsonify([{
        'id': u.id,
        'email': u.email,
        'full_name': u.full_name,
        'role': u.role,
        'is_active': u.is_active
    } for u in users])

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

@app.route('/api/auth/login', methods=['POST'])
def login():
    data = request.get_json()
    email = data.get('email', '').lower().strip()
    password = data.get('password', '')
    
    print(f"Login attempt: {email}")  # Debug
    
    user = User.query.filter_by(email=email, is_active=True).first()
    
    if not user:
        print(f"User not found: {email}")
        return jsonify({'error': 'Invalid credentials'}), 401
    
    if not check_password_hash(user.password_hash, password):
        print(f"Wrong password for: {email}")
        return jsonify({'error': 'Invalid credentials'}), 401
    
    # Update last login
    user.last_login = datetime.now(timezone.utc)
    db.session.commit()
    
    access_token = create_access_token(identity=str(user.id))
    
    print(f"Login successful: {email} (ID: {user.id}, Role: {user.role})")
    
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
    dept_filter = request.args.get('department')
    role_filter = request.args.get('role')
    search = request.args.get('search', '').lower()
    
    query = User.query
    
    if role_filter:
        query = query.filter_by(role=role_filter)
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
    
    # Validation
    required = ['email', 'password', 'full_name', 'role']
    for field in required:
        if not data.get(field):
            return jsonify({'error': f'{field} is required'}), 400
    
    if User.query.filter_by(email=data['email'].lower()).first():
        return jsonify({'error': 'Email already exists'}), 409
    
    # Create user
    user = User(
        email=data['email'].lower().strip(),
        password_hash=generate_password_hash(data['password']),
        full_name=data['full_name'],
        role=data['role'],
        avatar_url=data.get('avatar_url')
    )
    db.session.add(user)
    db.session.flush()
    
    # Create employee record if role is employee or manager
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
    
    # Filters
    user_id = request.args.get('user_id', type=int)
    department_id = request.args.get('department_id', type=int)
    start_date = request.args.get('start_date')
    end_date = request.args.get('end_date')
    status = request.args.get('status')
    
    query = Shift.query
    
    # Role-based filtering
    if user.role == 'employee':
        query = query.filter_by(user_id=user.id)
    elif user.role == 'manager':
        manager_emp = Employee.query.filter_by(user_id=user.id).first()
        if manager_emp and manager_emp.department_id:
            query = query.filter_by(department_id=manager_emp.department_id)
    
    # Apply additional filters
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
    
    # Преобразуем строки в нужные типы
    try:
        shift_date = datetime.strptime(data['shift_date'], '%Y-%m-%d').date()
        start_time = datetime.strptime(data['start_time'], '%H:%M').time()
        end_time = datetime.strptime(data['end_time'], '%H:%M').time()
    except (KeyError, ValueError) as e:
        return jsonify({'error': f'Invalid date/time format: {str(e)}'}), 400

    # ... (проверки ролей и пересечений, без изменений) ...

    shift = Shift(
        user_id=int(target_user_id),   # на всякий случай приводим к int
        department_id=data.get('department_id'),
        shift_date=shift_date,
        start_time=start_time,
        end_time=end_time,
        shift_type=data.get('shift_type', 'custom'),
        status='planned' if user.role == 'employee' else 'confirmed',
        note=data.get('note'),
        created_by=int(current_user_id)
    )
    
    db.session.add(shift)
    db.session.flush()
    
    # Add confirmation record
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
    
    # Check permissions
    if user.role == 'employee' and shift.user_id != current_user_id:
        return jsonify({'error': 'Cannot edit others shifts'}), 403
    
    data = request.get_json()
    
    # Update fields
    for field in ['shift_date', 'start_time', 'end_time', 'shift_type', 'note']:
        if field in data:
            setattr(shift, field, data[field])
            
    if 'shift_date' in data:
        shift.shift_date = datetime.strptime(data['shift_date'], '%Y-%m-%d').date()
    if 'start_time' in data:
        shift.start_time = datetime.strptime(data['start_time'], '%H:%M').time()
    if 'end_time' in data:
        shift.end_time = datetime.strptime(data['end_time'], '%H:%M').time()

    # Status changes
    if 'status' in data:
        old_status = shift.status
        shift.status = data['status']
        
        if data['status'] == 'confirmed':
            shift.confirmed_by = current_user_id
            shift.confirmed_at = datetime.now(timezone.utc)
        
        # Log the change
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
    
    # Check permissions
    if user.role == 'employee' and shift.user_id != current_user_id:
        return jsonify({'error': 'Cannot delete others shifts'}), 403
    
    # Soft delete by cancelling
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
    
    # Get date range (default: current month)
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
    
    # Weekly breakdown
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
@manager_required   # менеджер или админ
def get_team_stats():
    current_user_id = get_jwt_identity()
    user = User.query.get(current_user_id)

    # Для админа – берём все отделы, для менеджера – свой
    if user.role == 'admin':
        # Админ видит всех сотрудников (все отделы)
        employees = Employee.query.all()
    else:
        manager_emp = Employee.query.filter_by(user_id=current_user_id).first()
        if not manager_emp:
            return jsonify({'error': 'Manager record not found'}), 404
        employees = Employee.query.filter_by(department_id=manager_emp.department_id).all()

    start_date = request.args.get('start_date', datetime.now().strftime('%Y-%m-%d'))
    end_date = request.args.get('end_date', (datetime.now() + timedelta(days=14)).strftime('%Y-%m-%d'))

    stats = []
    for emp in employees:
        user_shifts = Shift.query.filter(
            Shift.user_id == emp.user_id,
            Shift.shift_date >= start_date,
            Shift.shift_date <= end_date,
            Shift.status.in_(['planned', 'confirmed'])
        ).all()

        total_hours = sum([s.duration_hours for s in user_shifts])

        stats.append({
            'user_id': emp.user_id,
            'full_name': emp.user.full_name,
            'position': emp.position,
            'shifts_count': len(user_shifts),
            'total_hours': round(total_hours, 1),
            'max_hours': emp.max_weekly_hours * 2,
            'workload_percent': min(100, round((total_hours / (emp.max_weekly_hours * 2)) * 100, 1))
        })

    return jsonify(stats)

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
    
    # Generate CSV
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
# MAIN
# ═══════════════════════════════════════════════════════════

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)