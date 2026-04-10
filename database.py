#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
SQLAlchemy Models for ShiftFlow
"""

from flask_sqlalchemy import SQLAlchemy
from datetime import datetime, timedelta

db = SQLAlchemy()

class User(db.Model):
    __tablename__ = 'users'
    
    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(255), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    full_name = db.Column(db.String(100), nullable=False)
    role = db.Column(db.String(20), nullable=False)  # admin, manager, employee
    avatar_url = db.Column(db.String(255))
    is_active = db.Column(db.Boolean, default=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    last_login = db.Column(db.DateTime)
    
    # Relationships - ИСПРАВЛЕНО: явно указан foreign_keys
    employee = db.relationship('Employee', backref='user', uselist=False)
    shifts = db.relationship(
        'Shift', 
        backref='user', 
        lazy='dynamic',
        foreign_keys='Shift.user_id'  # <-- Явно указано, что связь через user_id
    )
    # Дополнительные relationships для created_by и confirmed_by
    created_shifts = db.relationship(
        'Shift',
        backref='creator_user',
        lazy='dynamic',
        foreign_keys='Shift.created_by'
    )
    confirmed_shifts = db.relationship(
        'Shift',
        backref='confirmer_user',
        lazy='dynamic',
        foreign_keys='Shift.confirmed_by'
    )
    
    def to_dict(self):
        return {
            'id': self.id,
            'email': self.email,
            'full_name': self.full_name,
            'role': self.role,
            'avatar_url': self.avatar_url,
            'is_active': self.is_active,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'department_id': self.employee.department_id if self.employee else None,
            'position': self.employee.position if self.employee else None,
            'employee_code': self.employee.employee_code if self.employee else None
        }

class Department(db.Model):
    __tablename__ = 'departments'
    
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), unique=True, nullable=False)
    code = db.Column(db.String(20), unique=True)
    color = db.Column(db.String(7), default='#6366f1')
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationships
    employees = db.relationship('Employee', backref='department', lazy='dynamic')
    shifts = db.relationship('Shift', backref='department', lazy='dynamic')
    
    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'code': self.code,
            'color': self.color
        }

class Employee(db.Model):
    __tablename__ = 'employees'
    
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), unique=True, nullable=False)
    department_id = db.Column(db.Integer, db.ForeignKey('departments.id'))
    employee_code = db.Column(db.String(20), unique=True)
    phone = db.Column(db.String(20))
    position = db.Column(db.String(100))
    max_weekly_hours = db.Column(db.Integer, default=40)
    preferred_shift_types = db.Column(db.String(255))  # JSON string
    hire_date = db.Column(db.Date)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    def to_dict(self):
        return {
            'id': self.id,
            'user_id': self.user_id,
            'department_id': self.department_id,
            'employee_code': self.employee_code,
            'full_name': self.user.full_name if self.user else None,
            'email': self.user.email if self.user else None,
            'phone': self.phone,
            'position': self.position,
            'department': self.department.name if self.department else None
        }

class Shift(db.Model):
    __tablename__ = 'shifts'
    
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    department_id = db.Column(db.Integer, db.ForeignKey('departments.id'), index=True)
    
    shift_date = db.Column(db.Date, nullable=False, index=True)
    start_time = db.Column(db.Time, nullable=False)
    end_time = db.Column(db.Time, nullable=False)
    
    shift_type = db.Column(db.String(20))  # morning, day, evening, night, remote, dayoff, custom
    status = db.Column(db.String(20), default='planned')  # planned, pending, confirmed, rejected, completed, cancelled
    
    note = db.Column(db.Text)
    created_by = db.Column(db.Integer, db.ForeignKey('users.id'))
    confirmed_by = db.Column(db.Integer, db.ForeignKey('users.id'))
    confirmed_at = db.Column(db.DateTime)
    
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationships - ИСПРАВЛЕНО: убраны дублирующие backref для creator/confirmer
    confirmations = db.relationship('ShiftConfirmation', backref='shift', lazy='dynamic')
    # creator/confirmer теперь через backref из User (creator_user/confirmer_user)
    
    @property
    def duration_hours(self):
        """Calculate shift duration in hours"""
        start = datetime.combine(self.shift_date, self.start_time)
        end = datetime.combine(self.shift_date, self.end_time)
        if end < start:  # Night shift crosses midnight
            end += timedelta(days=1)
        return (end - start).total_seconds() / 3600
    
    def to_dict(self):
        return {
            'id': self.id,
            'user_id': self.user_id,
            'user_name': self.user.full_name if self.user else None,
            'department_id': self.department_id,
            'department_name': self.department.name if self.department else None,
            'shift_date': self.shift_date.isoformat() if self.shift_date else None,
            'start_time': self.start_time.strftime('%H:%M') if self.start_time else None,
            'end_time': self.end_time.strftime('%H:%M') if self.end_time else None,
            'shift_type': self.shift_type,
            'status': self.status,
            'duration_hours': round(self.duration_hours, 1),
            'note': self.note,
            'created_by': self.created_by,
            'confirmed_by': self.confirmed_by,
            'confirmed_at': self.confirmed_at.isoformat() if self.confirmed_at else None,
            'created_at': self.created_at.isoformat() if self.created_at else None
        }

class ShiftConfirmation(db.Model):
    __tablename__ = 'shift_confirmations'
    
    id = db.Column(db.Integer, primary_key=True)
    shift_id = db.Column(db.Integer, db.ForeignKey('shifts.id'), nullable=False, index=True)
    action = db.Column(db.String(20), nullable=False)  # created, updated, confirmed, rejected, cancelled
    performed_by = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    performed_at = db.Column(db.DateTime, default=datetime.utcnow)
    comment = db.Column(db.Text)
    
    # Relationships
    performer = db.relationship('User', foreign_keys=[performed_by], uselist=False)
    
    def to_dict(self):
        return {
            'id': self.id,
            'shift_id': self.shift_id,
            'action': self.action,
            'performed_by': self.performed_by,
            'performer_name': self.performer.full_name if self.performer else None,
            'performed_at': self.performed_at.isoformat() if self.performed_at else None,
            'comment': self.comment
        }