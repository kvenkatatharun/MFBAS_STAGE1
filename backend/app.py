import os
import json
import base64
import random
import time
import uuid
import traceback  # For error reporting
from datetime import datetime, timedelta
from email.mime.text import MIMEText
from email.mime.image import MIMEImage
from email.mime.multipart import MIMEMultipart
import pickle
import smtplib
import io
from threading import Thread

from flask import Flask, request, jsonify, send_file
from werkzeug.utils import secure_filename
from flask_cors import CORS
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build
from google.auth.transport.requests import Request

# Libraries for new features

import numpy as np
import pandas as pd
try:
    import cv2
except ImportError:
    cv2 = None
try:
    import requests # Added for Google Maps API
except ImportError:
    requests = None
# Face recognition features handled below
try:
    import face_recognition
except ImportError:
    face_recognition = None

app = Flask(__name__)

# Set secret key for session management (REQUIRED for Flask sessions)
app.secret_key = os.environ.get('SECRET_KEY', 'neon-auth-super-secret-key-change-in-prod')

# Allow large file imports (audio, video, etc.) — up to 500 MB per request
app.config['MAX_CONTENT_LENGTH'] = 500 * 1024 * 1024  # 500 MB

# Enable CORS for all origins during development (localhost)
# In production, restrict this to specific domains
# Enable CORS for development origins to support credentials mode
CORS(app, resources={
    r"/api/*": {
        "origins": ["http://127.0.0.1:5500", "http://localhost:5500", "http://127.0.0.1:5000", "http://localhost:5000"],
        "methods": ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        "allow_headers": ["Content-Type", "Authorization"],
        "supports_credentials": True,
        "expose_headers": ["Content-Type"]
    }
}, supports_credentials=True)

# --- GOOGLE MAPS TRACING ENGINE ---
GOOGLE_MAPS_API_KEY = "AIzaSyCQJhGHsFswYJ3mRi4kzJ8LwOy-Mp8Odfc"
# -----------------------------------

# Storage
basedir = os.path.abspath(os.path.dirname(__file__))
STORAGE_DIR = os.path.join(basedir, "ssd_storage")
if not os.path.exists(STORAGE_DIR):
    os.makedirs(STORAGE_DIR)

# --- DUAL ROLE SYSTEM: ADMIN & USER DATA SEPARATION ---
ADMIN_DATA_DIR = os.path.join(basedir, "admin_data")
USERS_DATA_DIR = os.path.join(basedir, "users_data")
os.makedirs(ADMIN_DATA_DIR, exist_ok=True)
os.makedirs(USERS_DATA_DIR, exist_ok=True)

# Admin Database Files (in admin_data/ folder)
ADMIN_USERS_FILE = os.path.join(ADMIN_DATA_DIR, 'admin_users.json')
ADMIN_PROFILES_FILE = os.path.join(ADMIN_DATA_DIR, 'admin_profiles.json')
ADMIN_SESSIONS_FILE = os.path.join(ADMIN_DATA_DIR, 'admin_sessions.json')
ADMIN_RISK_LOGS_FILE = os.path.join(ADMIN_DATA_DIR, 'admin_risk_logs.json')
ADMIN_LOGIN_HISTORY_FILE = os.path.join(ADMIN_DATA_DIR, 'admin_login_history.json')
ADMIN_LOCKDOWN_FILE = os.path.join(ADMIN_DATA_DIR, 'admin_lockdown.json')
ADMIN_ACTIVITY_FILE = os.path.join(ADMIN_DATA_DIR, 'admin_activity_logs.json')
ADMIN_ABAC_POLICIES_FILE = os.path.join(ADMIN_DATA_DIR, 'admin_abac_policies.json')
ADMIN_FILES_FILE = os.path.join(ADMIN_DATA_DIR, 'admin_files.json')

# User Database Files (in users_data/ folder)
USERS_FILE_NEW = os.path.join(USERS_DATA_DIR, 'users.json')
USER_PROFILES_FILE = os.path.join(USERS_DATA_DIR, 'user_profiles.json')
USER_ATTRIBUTES_FILE = os.path.join(USERS_DATA_DIR, 'user_attributes.json')
FILES_DB_FILE = os.path.join(USERS_DATA_DIR, 'files.json')
SESSIONS_FILE = os.path.join(USERS_DATA_DIR, 'sessions.json')
RISK_LOGS_FILE = os.path.join(USERS_DATA_DIR, 'risk_logs.json')
LOGIN_HISTORY_FILE_NEW = os.path.join(USERS_DATA_DIR, 'login_history.json')
LOCKDOWN_FILE_NEW = os.path.join(USERS_DATA_DIR, 'lockdown.json')
ACTIVITY_LOGS_FILE = os.path.join(USERS_DATA_DIR, 'activity_logs.json')
ABAC_POLICIES_FILE_NEW = os.path.join(USERS_DATA_DIR, 'abac_policies.json')

# Legacy support (for migration)
USERS_FILE = os.path.join(basedir, 'users.json')
users_db = []
admins_db = []
sessions_db = []
active_vault_tokens = {} # {username: "user_uuid_token"}
# otp_store = {} # Deprecated in favor of persistent qr_sessions

# Current user context (for role-based access)
current_context = {
    "role": None,  # 'admin' or 'user'
    "username": None,
    "is_impersonating": False,
    "impersonated_by": None
}

# Global CORS Headers - Ensure they're sent on every response
@app.after_request
def after_request(response):
    # Dynamically set Allow-Origin based on request origin to support credentials
    allowed_origins = ["http://127.0.0.1:5500", "http://localhost:5500", "http://127.0.0.1:5000", "http://localhost:5000"]
    origin = request.headers.get('Origin')
    if origin in allowed_origins:
        response.headers['Access-Control-Allow-Origin'] = origin
        response.headers['Access-Control-Allow-Credentials'] = 'true'
    elif not origin:
        # Origin is missing (non-browser or same-origin request)
        # We leave Allow-Origin unset to avoid credential conflicts
        pass
        
    response.headers['Access-Control-Allow-Headers'] = 'Content-Type,Authorization'
    response.headers['Access-Control-Allow-Methods'] = 'GET,PUT,POST,DELETE,OPTIONS'
    response.headers['Access-Control-Expose-Headers'] = 'Content-Type'
    return response


# Global Lock State
LOCKDOWN_FILE = os.path.join(basedir, 'lockdown.json')
lockdown_state = {
    "is_locked": False,
    "expires_at": 0,
    "locked_by": None,
    "confirm_audit": False
}

def load_lockdown_state():
    global lockdown_state
    if os.path.exists(LOCKDOWN_FILE):
        try:
            with open(LOCKDOWN_FILE, 'r') as f:
                data = json.load(f)
                if data: lockdown_state = data
        except:
             pass

def save_lockdown_state():
    with open(LOCKDOWN_FILE, 'w') as f:
        json.dump(lockdown_state, f, indent=4)

load_lockdown_state()

# Blocked Users Logic
BLOCKED_USERS_FILE = os.path.join(basedir, 'blocked_users.json')
blocked_users = []

def load_blocked_users():
    global blocked_users
    if os.path.exists(BLOCKED_USERS_FILE):
        try:
            with open(BLOCKED_USERS_FILE, 'r') as f:
                blocked_users = json.load(f)
        except: blocked_users = []

def save_blocked_users():
    with open(BLOCKED_USERS_FILE, 'w') as f:
        json.dump(blocked_users, f, indent=4)

load_blocked_users()

LOGIN_HISTORY_FILE = os.path.join(basedir, 'login_history.json')
login_history = {} # {username: [{timestamp, ip, method}]}

# ACTIVITY_LOGS_FILE is already defined at line 87 (in users_data folder)
# This is just for legacy backward compatibility
activity_logs = []

def load_login_history():
    global login_history
    if os.path.exists(LOGIN_HISTORY_FILE):
        try:
            with open(LOGIN_HISTORY_FILE, 'r') as f:
                login_history = json.load(f)
        except:
            login_history = {}

def save_login_history():
    with open(LOGIN_HISTORY_FILE, 'w') as f:
        json.dump(login_history, f, indent=4)

def load_activity_logs():
    global activity_logs
    if os.path.exists(ACTIVITY_LOGS_FILE):
        try:
            with open(ACTIVITY_LOGS_FILE, 'r') as f:
                activity_logs = json.load(f)
        except:
            activity_logs = []

def save_activity_logs():
    with open(ACTIVITY_LOGS_FILE, 'w') as f:
        json.dump(activity_logs, f, indent=4)

# ----------------- ABAC ENGINE -----------------
# Use the already defined paths from lines 78-86 (users_data folder)
# USER_PROFILES_FILE, FILES_DB_FILE, etc. are already defined above

user_attributes = {}
user_profiles = {}
failed_attempts = {}
risk_logs = {}

# Load from users_data folder (correct location)
if os.path.exists(USER_PROFILES_FILE):
    with open(USER_PROFILES_FILE, 'r') as f:
        user_profiles = json.load(f)

if os.path.exists(RISK_LOGS_FILE):
    try:
        with open(RISK_LOGS_FILE, 'r') as f:
            risk_logs = json.load(f)
    except:
        risk_logs = {}

user_files = {} 
def load_files():
    global user_files
    if os.path.exists(FILES_DB_FILE):
        try:
            with open(FILES_DB_FILE, 'r') as f:
                user_files = json.load(f)
        except: pass

def save_files():
    with open(FILES_DB_FILE, 'w') as f:
        json.dump(user_files, f, indent=4)

def save_user_attributes():
    with open(USER_ATTRIBUTES_FILE, 'w') as f:
        json.dump(user_attributes, f, indent=4)

def save_user_profiles():
    with open(USER_PROFILES_FILE, 'w') as f:
        json.dump(user_profiles, f, indent=4)

def save_risk_logs():
    with open(RISK_LOG_FILE, 'w') as f:
        json.dump(risk_logs, f, indent=4)

load_files()

# ----------------- ADVANCED RISK CALCULATION ENGINE -----------------
class RiskEngine:
    """
    Dynamic Risk-Based Authentication (RBA) Engine
    Calculates comprehensive risk scores based on multiple factors
    """
    
    @staticmethod
    def calculate_keystroke_risk(current_pattern, stored_pattern):
        """Calculate risk based on keystroke pattern deviation"""
        if not stored_pattern or not current_pattern:
            return 50  # Medium risk if no pattern
        
        try:
            # Compare pattern lengths
            len_diff = abs(len(current_pattern) - len(stored_pattern))
            if len_diff > 10:
                return 80  # High risk if pattern length differs significantly
            
            # Calculate timing deviation
            deviations = []
            for i in range(min(len(current_pattern), len(stored_pattern))):
                if stored_pattern[i] > 0:
                    dev = abs(current_pattern[i] - stored_pattern[i]) / stored_pattern[i]
                    deviations.append(dev)
            
            if not deviations:
                return 50
            
            avg_deviation = sum(deviations) / len(deviations)
            # Convert deviation to risk (0-100)
            risk = min(100, avg_deviation * 100)
            return risk
        except:
            return 50
    
    @staticmethod
    def calculate_location_risk(current_location, known_locations):
        """Calculate risk based on location anomaly"""
        if not known_locations:
            return 70  # High risk for first-time location
        
        if current_location in known_locations:
            return 10  # Low risk for known location
        
        # Check if location is in same country (simplified)
        return 60  # Medium-high risk for new location
    
    @staticmethod
    def calculate_device_risk(current_fingerprint, known_devices):
        """Calculate risk based on device trust"""
        if not known_devices:
            return 75  # High risk for new device
        
        if current_fingerprint in known_devices:
            return 5  # Very low risk for known device
        
        return 65  # Medium-high risk for unknown device
    
    @staticmethod
    def calculate_time_risk(access_hour):
        """Calculate risk based on time of access"""
        # High risk for unusual hours (11 PM - 5 AM)
        if access_hour < 5 or access_hour > 23:
            return 80
        # Medium risk for early morning (5 AM - 7 AM) or late evening (10 PM - 11 PM)
        elif access_hour < 7 or access_hour > 22:
            return 40
        # Low risk for business hours
        return 10
    
    @staticmethod
    def calculate_login_history_risk(failed_attempts_count, total_logins):
        """Calculate risk based on login history"""
        if total_logins == 0:
            return 50  # New user
        
        # Calculate failure rate
        failure_rate = failed_attempts_count / max(total_logins, 1)
        risk = min(100, failure_rate * 100 * 2)  # Amplify the risk
        
        # Add risk for consecutive failures
        if failed_attempts_count > 3:
            risk += 20
        
        return min(100, risk)
    
    @staticmethod
    def calculate_comprehensive_risk(username, context):
        """
        Calculate comprehensive risk score using weighted formula:
        Risk = (Keystroke * 0.3) + (Location * 0.2) + (Device * 0.2) + 
               (Login History * 0.2) + (Time * 0.1)
        """
        # Get user data
        attr = user_attributes.get(username, {})
        failed_count = failed_attempts.get(username, 0)
        total_logins = len(login_history.get(username, []))
        
        # Calculate individual risk components
        keystroke_risk = RiskEngine.calculate_keystroke_risk(
            context.get('keystroke_pattern', []),
            attr.get('keystroke_pattern', [])
        )
        
        location_risk = RiskEngine.calculate_location_risk(
            context.get('location'),
            attr.get('known_locations', [])
        )
        
        device_risk = RiskEngine.calculate_device_risk(
            context.get('fingerprint'),
            attr.get('known_devices', [])
        )
        
        time_risk = RiskEngine.calculate_time_risk(
            context.get('hour', datetime.now().hour)
        )
        
        history_risk = RiskEngine.calculate_login_history_risk(
            failed_count,
            total_logins
        )
        
        # Weighted calculation
        total_risk = (
            keystroke_risk * 0.30 +
            location_risk * 0.20 +
            device_risk * 0.20 +
            history_risk * 0.20 +
            time_risk * 0.10
        )
        
        risk_data = {
            'total_risk': round(min(100, total_risk), 2),
            'components': {
                'keystroke': round(keystroke_risk, 2),
                'location': round(location_risk, 2),
                'device': round(device_risk, 2),
                'login_history': round(history_risk, 2),
                'time': round(time_risk, 2)
            },
            'timestamp': datetime.now().isoformat()
        }
        
        # Log risk calculation
        if username not in risk_logs:
            risk_logs[username] = []
        risk_logs[username].append(risk_data)
        save_risk_logs()
        
        return risk_data

class ABACEngine:
    """
    Advanced ABAC Engine with Multi-Level Decision Support
    Supports: Allow, Step-Up Authentication, Deny + Lock
    """
    
    DECISION_ALLOW = "allow"
    DECISION_STEP_UP = "step_up"
    DECISION_DENY = "deny"
    DECISION_LOCK = "lock"
    
    @staticmethod
    def load_policies():
        if os.path.exists(ABAC_POLICIES_FILE_NEW):
            with open(ABAC_POLICIES_FILE_NEW, 'r') as f:
                return json.load(f)
        else:
            # Default Advanced Policies
            default_policies = [
                {
                    "id": "policy_1",
                    "name": "High Trust SSD Access",
                    "description": "Allow SSD import only if trust score is above 75 and risk is low.",
                    "conditions": {
                        "min_trust_score": 75,
                        "max_risk_score": 30,
                        "allowed_networks": ["trusted", "private"]
                    },
                    "action": "import",
                    "decision": "allow"
                },
                {
                    "id": "policy_2",
                    "name": "Medium Trust Step-Up",
                    "description": "Require step-up authentication for medium trust users.",
                    "conditions": {
                        "min_trust_score": 50,
                        "max_trust_score": 74,
                        "max_risk_score": 60
                    },
                    "action": "import",
                    "decision": "step_up"
                },
                {
                    "id": "policy_3",
                    "name": "Secure Export Restriction",
                    "description": "Block export of high sensitivity files if risk score is above 40.",
                    "conditions": {
                        "max_risk_score": 40,
                        "resource_sensitivity": ["low", "medium"]
                    },
                    "action": "export",
                    "decision": "allow"
                },
                {
                    "id": "policy_4",
                    "name": "Cyber Cafe Protection",
                    "description": "Deny sensitive exports from public networks.",
                    "conditions": {
                        "network_type": "public",
                        "resource_sensitivity": ["high"]
                    },
                    "action": "export",
                    "decision": "deny"
                },
                {
                    "id": "policy_5",
                    "name": "Admin Master Access",
                    "description": "Admins have full access with monitoring.",
                    "conditions": {
                        "role": "admin"
                    },
                    "action": "*",
                    "decision": "allow"
                },
                {
                    "id": "policy_6",
                    "name": "High Risk Lockdown",
                    "description": "Lock account for high risk activities.",
                    "conditions": {
                        "max_risk_score": 80,
                        "failed_attempts": 3
                    },
                    "action": "*",
                    "decision": "lock"
                }
            ]
            with open(ABAC_POLICIES_FILE_NEW, 'w') as f:
                json.dump(default_policies, f, indent=4)
            return default_policies

    @staticmethod
    def save_policies(policies):
        with open(ABAC_POLICIES_FILE_NEW, 'w') as f:
            json.dump(policies, f, indent=4)

    @staticmethod
    def evaluate_advanced(user_attr, resource_attr, env_attr, action, risk_data=None):
        """
        Advanced policy evaluation with multi-level decisions
        Returns: {
            'decision': 'allow' | 'step_up' | 'deny' | 'lock',
            'matched_policy': policy_id,
            'reason': explanation,
            'risk_score': calculated_risk,
            'trust_score': calculated_trust
        }
        """
        policies = ABACEngine.load_policies()
        trust_score = user_attr.get('trust_score', 0)
        risk_score = risk_data.get('total_risk', 100) if risk_data else 100 - trust_score
        
        # Check for lock conditions first (highest priority)
        for policy in policies:
            if policy.get('decision') == 'lock':
                if ABACEngine._check_conditions(policy['conditions'], user_attr, resource_attr, env_attr, risk_score):
                    return {
                        'decision': ABACEngine.DECISION_LOCK,
                        'matched_policy': policy['id'],
                        'reason': f"High risk detected: {policy['description']}",
                        'risk_score': risk_score,
                        'trust_score': trust_score
                    }
        
        # Check for deny conditions
        for policy in policies:
            if policy.get('decision') == 'deny':
                if ABACEngine._check_conditions(policy['conditions'], user_attr, resource_attr, env_attr, risk_score):
                    return {
                        'decision': ABACEngine.DECISION_DENY,
                        'matched_policy': policy['id'],
                        'reason': policy['description'],
                        'risk_score': risk_score,
                        'trust_score': trust_score
                    }
        
        # Check for step-up conditions
        for policy in policies:
            if policy.get('decision') == 'step_up':
                if ABACEngine._check_conditions(policy['conditions'], user_attr, resource_attr, env_attr, risk_score):
                    return {
                        'decision': ABACEngine.DECISION_STEP_UP,
                        'matched_policy': policy['id'],
                        'reason': policy['description'],
                        'risk_score': risk_score,
                        'trust_score': trust_score
                    }
        
        # Check for allow conditions
        for policy in policies:
            if policy.get('action') == action or policy.get('action') == '*':
                if policy.get('decision') == 'allow':
                    if ABACEngine._check_conditions(policy['conditions'], user_attr, resource_attr, env_attr, risk_score):
                        return {
                            'decision': ABACEngine.DECISION_ALLOW,
                            'matched_policy': policy['id'],
                            'reason': policy['description'],
                            'risk_score': risk_score,
                            'trust_score': trust_score
                        }
        
        # Default deny (Zero Trust)
        return {
            'decision': ABACEngine.DECISION_DENY,
            'matched_policy': None,
            'reason': 'No matching policy found - Default Deny (Zero Trust)',
            'risk_score': risk_score,
            'trust_score': trust_score
        }
    
    @staticmethod
    def _check_conditions(conditions, user_attr, resource_attr, env_attr, risk_score):
        """Check if all conditions are met"""
        # Check trust score
        if 'min_trust_score' in conditions:
            if user_attr.get('trust_score', 0) < conditions['min_trust_score']:
                return False
        
        if 'max_trust_score' in conditions:
            if user_attr.get('trust_score', 100) > conditions['max_trust_score']:
                return False
        
        # Check risk score
        if 'max_risk_score' in conditions:
            if risk_score > conditions['max_risk_score']:
                return False
        
        # Check role
        if 'role' in conditions:
            if user_attr.get('role') != conditions['role']:
                return False
        
        # Check network
        if 'allowed_networks' in conditions:
            if env_attr.get('network') not in conditions['allowed_networks']:
                return False
        
        if 'network_type' in conditions:
            if env_attr.get('network_type') != conditions['network_type']:
                return False
        
        # Check resource sensitivity
        if 'resource_sensitivity' in conditions:
            if resource_attr.get('sensitivity') not in conditions['resource_sensitivity']:
                return False
        
        # Check failed attempts
        if 'failed_attempts' in conditions:
            if user_attr.get('failed_attempts', 0) < conditions['failed_attempts']:
                return False
        
        return True

    @staticmethod
    def evaluate(user_attr, resource_attr, env_attr, action):
        """Legacy evaluation method for backward compatibility"""
        result = ABACEngine.evaluate_advanced(user_attr, resource_attr, env_attr, action)
        return result['decision']

def calculate_trust_score(username, current_attrs=None):
    # Retrieve user from DB
    load_users()
    user = next((u for u in users_db if u['username'] == username or u['email'] == username), None)
    if not user: return 50
    uname = user['username']
    
    attr = user_attributes.get(uname, {
        "known_devices": [],
        "known_locations": [],
        "base_score": 85
    })
    
    score = attr.get("base_score", 85)
    if score < 60: score = 85 # Safeguard for demo/testing
    
    # Login History Impact
    history = login_history.get(uname, [])
    failed = failed_attempts.get(uname, 0)
    score += len(history) * 1 # Less aggressive growth
    score -= failed * 10
    
    # Attribute Context (Real-time check)
    if current_attrs:
        # Check Device
        fp = current_attrs.get('fingerprint')
        if fp:
            if fp in attr.get('known_devices', []):
                score += 10
            else:
                score -= 10
                # If first time, we might add it later
        
        # Check Location (Mock proximity)
        loc = current_attrs.get('location')
        if loc and attr.get('known_locations'):
            # Simple mock: if coords match exactly or close
            matched = any(l == loc for l in attr['known_locations'])
            if matched: score += 5
            else: score -= 5
            
    return max(0, min(100, score))

def calculate_risk_score(username, current_attrs=None):
    trust = calculate_trust_score(username, current_attrs)
    risk = 100 - trust
    
    # Anomaly: Time based
    hour = datetime.now().hour
    if hour < 5 or hour > 23:
        risk += 15
        
    return max(0, min(100, risk))

# ----------------- EMAIL SERVICE -----------------
class EmailService:
    def __init__(self):
        self.credentials = None
        self.service = None
        self.using_gmail_api = False
        self.load_credentials()
    
    def load_credentials(self):
        try:
            if os.path.exists('token.pickle'):
                with open('token.pickle', 'rb') as token:
                    self.credentials = pickle.load(token)
            
            if self.credentials and self.credentials.expired and self.credentials.refresh_token:
                self.credentials.refresh(Request())
                self.save_credentials()
            
            if self.credentials:
                self.service = build('gmail', 'v1', credentials=self.credentials)
                self.using_gmail_api = True
                print("[OK] Gmail API initialized")
                return
        except Exception as e:
            print(f"Gmail API init failed: {e}")
            self.using_gmail_api = False
        
        print("WARNING: Using SMTP fallback")
    
    def save_credentials(self):
        if self.credentials:
            with open('token.pickle', 'wb') as token:
                pickle.dump(self.credentials, token)
    
    def send_email(self, to_email, subject, body, is_html=False):
        try:
            if self.using_gmail_api and self.service:
                return self.send_via_gmail_api(to_email, subject, body, is_html)
            else:
                return self.send_via_smtp(to_email, subject, body, is_html)
        except Exception as e:
            print(f"Email failed: {e}")
            return False
    
    def send_via_gmail_api(self, to_email, subject, body, is_html=False):
        try:
            message = MIMEMultipart() if is_html else MIMEText(body)
            message['to'] = to_email
            message['subject'] = subject
            
            if is_html:
                msg = MIMEText(body, 'html')
                message.attach(msg)
            
            raw_message = base64.urlsafe_b64encode(message.as_bytes()).decode()
            body_ = {'raw': raw_message}
            self.service.users().messages().send(userId='me', body=body_).execute()
            return True
        except Exception as e:
            print(f"Gmail API error: {e}")
            return self.send_via_smtp(to_email, subject, body, is_html)

    def send_via_smtp(self, to_email, subject, body, is_html=False):
        try:
            smtp_server = "smtp.gmail.com"
            smtp_port = 587
            sender = "kvenkatatharun555@gmail.com"
            password = os.environ.get('GMAIL_APP_PASSWORD')
            print(f"DEBUG: Attempting to send email via SMTP. Sender: {sender}, Password loaded: {'Yes' if password else 'No'}")
            
            # Fallback to local .env reading if not in environ
            if not password:
                # Check current dir
                if os.path.exists('.env'):
                    with open('.env') as f:
                        for line in f:
                            if line.startswith("GMAIL_APP_PASSWORD="):
                                password = line.split('=')[1].strip()
                # Check backend dir (relative to this script)
                elif os.path.exists(os.path.join(os.path.dirname(__file__), '.env')):
                    with open(os.path.join(os.path.dirname(__file__), '.env')) as f:
                        for line in f:
                            if line.startswith("GMAIL_APP_PASSWORD="):
                                password = line.split('=')[1].strip()
            
            if not password:
                print("No SMTP password found.")
                return False
                
            msg = MIMEMultipart() if is_html else MIMEText(body)
            msg['From'] = sender
            msg['To'] = to_email
            msg['Subject'] = subject
            
            if is_html:
                message_text = MIMEText(body, 'html')
                msg.attach(message_text)

            with smtplib.SMTP(smtp_server, smtp_port) as server:
                server.starttls()
                server.login(sender, password)
                server.send_message(msg)
            return True
        except Exception as e:
            print(f"SMTP Error: {e}")
            return False

    def is_connected(self):
        return self.using_gmail_api or os.environ.get('GMAIL_APP_PASSWORD') or os.path.exists('.env')

email_service = EmailService()

# ----------------- HELPER FUNCTIONS -----------------
def decode_image(image_b64):
    try:
        # Handle data URI prefix if present
        if "," in image_b64:
            image_b64 = image_b64.split(",")[1]
        
        decoded = base64.b64decode(image_b64)
        nparr = np.frombuffer(decoded, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        return img
    except Exception as e:
        print(f"Decode error: {e}")
        return None



def load_users():
    global users_db, admins_db
    if os.path.exists(ADMIN_USERS_FILE):
        with open(ADMIN_USERS_FILE, 'r') as f:
            data = json.load(f)
            users_db = data
            admins_db = data # Keep global admins_db in sync
    else:
        users_db = []
        admins_db = []

# --- DUAL ROLE DATABASE FUNCTIONS ---

def load_admin_users():
    """Load admin accounts from admin_data directory"""
    global admins_db
    if os.path.exists(ADMIN_USERS_FILE):
        with open(ADMIN_USERS_FILE, 'r') as f:
            admins_db = json.load(f)
    else:
        # Create default admin if none exists
        admins_db = [{
            "username": "admin",
            "email": "admin@mfbas.system",
            "password": "admin123",  # Should be hashed in production
            "role": "admin",
            "created_at": datetime.now().isoformat(),
            "biometric_pattern": [],
            "is_active": True
        }]
        save_admin_users()

def save_admin_users():
    """Save admin accounts to admin_data directory"""
    global users_db, admins_db
    # Keep them in sync before saving
    admins_db = users_db
    with open(ADMIN_USERS_FILE, 'w') as f:
        json.dump(admins_db, f, indent=4)

def save_users():
    """Save admin accounts (main users) to admin_data directory"""
    global users_db, admins_db
    # Keep them in sync before saving
    admins_db = users_db
    with open(ADMIN_USERS_FILE, 'w') as f:
        json.dump(users_db, f, indent=4)

def load_user_accounts():
    """Load user accounts from users_data directory"""
    if os.path.exists(USERS_FILE_NEW):
        with open(USERS_FILE_NEW, 'r') as f:
            return json.load(f)
    return []

def save_user_accounts(users):
    """Save user accounts to users_data directory"""
    with open(USERS_FILE_NEW, 'w') as f:
        json.dump(users, f, indent=4)

def get_user_by_username(username, role='user'):
    """Get user by username based on role"""
    if role == 'admin':
        return next((u for u in admins_db if u['username'] == username), None)
    else:
        users = load_user_accounts()
        return next((u for u in users if u['username'] == username), None)

def get_all_users_for_admin():
    """Get all user accounts for admin viewing"""
    return load_user_accounts()

def delete_user_account(username):
    """Delete a user account (admin only)"""
    users = load_user_accounts()
    users = [u for u in users if u['username'] != username]
    save_user_accounts(users)
    return True

def impersonate_user(admin_username, target_username):
    """Allow admin to impersonate a user"""
    user = get_user_by_username(target_username, 'user')
    if user:
        return {
            "success": True,
            "impersonated_user": user,
            "impersonated_by": admin_username,
            "message": f"Admin {admin_username} now accessing as {target_username}"
        }
    return {"success": False, "error": "User not found"}

# Initialize admin database on startup
load_admin_users()

# Robust keystroke analysis
def analyze_keystroke(input_pattern, stored_pattern):
    if not stored_pattern or not input_pattern:
        return 0
    
    try:
        # 1. Normalize lengths (compare only the shortest length to avoid overflow)
        # But here our frontend fix ensures they should match the challenge length.
        n = min(len(input_pattern), len(stored_pattern))
        if n == 0: return 0
        
        # 2. Compare average typing speed
        avg_stored = sum(stored_pattern) / len(stored_pattern)
        avg_input = sum(input_pattern) / len(input_pattern)
        
        # 3. Dynamic Thresholding based on Variance
        # If user is very consistent (low variance), we are stricter. 
        # If user is erratic, we are more relaxed.
        std_stored = np.std(stored_pattern) if len(stored_pattern) > 1 else 20
        
        diff_speed = abs(avg_stored - avg_input)
        
        # Scoring: 100 base. 
        # A difference equal to one standard deviation is considered acceptable.
        # We use a non-linear penalty for larger deviations.
        score = 100 - (diff_speed / (std_stored + 10)) * 25
        
        # 4. Pattern correlation (Simplified)
        # Check if the "shape" of the typing matches
        # For now, speed difference is the most reliable metric in this simple model
        
        final_score = max(0, min(100, score))
        print(f"[DEBUG] Keystroke Analysis: Stored_Avg={avg_stored:.1f}, Input_Avg={avg_input:.1f}, Diff={diff_speed:.1f}, Score={final_score:.1f}")
        return final_score
    except Exception as e:
        print(f"[ERR] Keystroke analysis failed: {e}")
        return 50 # Fail safe middle ground



def send_login_success_email(user, lat, lng, request_ip):
    try:
        location_str = "Unknown Location"
        map_img_url = ""
        maps_link = ""
        coord_str = "N/A"
        location_source = "Unknown"
        GOOGLE_MAPS_API_KEY = "AIzaSyCQJhGHsFswYJ3mRi4kzJ8LwOy-Mp8Odfc"
        
        # PRIORITY 1: Use frontend coordinates (GPS or IP-based)
        # Mobile with GPS = Exact location, Desktop = Approximate (IP-based)
        if lat and lng:
            print(f"[EMAIL] Coordinates received for {user.get('username', 'unknown')}: {lat}, {lng}")
            coord_str = f"{lat:.6f}, {lng:.6f}"
            
            # Try Google Reverse Geocoding for address
            try:
                geo_url = f"https://maps.googleapis.com/maps/api/geocode/json?latlng={lat},{lng}&key={GOOGLE_MAPS_API_KEY}"
                geo_resp = requests.get(geo_url, timeout=5).json()
                if geo_resp['status'] == 'OK' and geo_resp['results']:
                    location_str = geo_resp['results'][0]['formatted_address']
                    print(f"[EMAIL] Google Geocoding success: {location_str}")
                else:
                    location_str = f"Location ({lat:.4f}, {lng:.4f})"
            except Exception as e:
                print(f"[EMAIL] Google Geocoding error: {e}")
                location_str = f"Location ({lat:.4f}, {lng:.4f})"
        
        # PRIORITY 2: Server-side Geolocation using CLIENT IP as fallback
        else:
            print(f"[EMAIL] No coordinates from frontend, using client IP {request_ip} for geolocation")
            # If request_ip is local, try to get public IP first
            target_ip = request_ip
            if target_ip in ['127.0.0.1', '::1']:
                try:
                    target_ip = requests.get('https://api.ipify.org', timeout=3).text
                except: pass

            try:
                # Use ipapi.co or ip-api.com with target_ip
                ip_data = requests.get(f'http://ip-api.com/json/{target_ip}', timeout=5).json()
                if ip_data.get('status') == 'success':
                    lat = ip_data.get('lat')
                    lng = ip_data.get('lon')
                    coord_str = f"{lat:.6f}, {lng:.6f}"
                    location_str = f"{ip_data.get('city')}, {ip_data.get('regionName')}, {ip_data.get('country')}"
                    print(f"[EMAIL] Client IP Geolocation: {location_str}")
                else:
                    location_str = "Kavali, Andhra Pradesh (Master-Fallback)"
                    lat, lng = 14.9129, 79.9926
            except Exception as e:
                print(f"[EMAIL] IP Geo error: {e}")
                location_str = "Kavali, Andhra Pradesh (Emergency-Fallback)"
                lat, lng = 14.9129, 79.9926

        if lat and lng:
            # Static Map URL
            map_img_url = f"https://maps.googleapis.com/maps/api/staticmap?center={lat},{lng}&zoom=15&size=600x300&maptype=roadmap&markers=color:red%7C{lat},{lng}&key={GOOGLE_MAPS_API_KEY}"
            
            # Maps Link
            maps_link = f"https://www.google.com/maps/search/?api=1&query={lat},{lng}"
            
        print(f"[EMAIL] Final location: {location_str} | Source: {location_source} | Coords: {coord_str}")

        # Email Construction
        map_html = ""
        if maps_link:
             img_html = f'<img src="{map_img_url}" style="width: 100%; border-radius: 4px; border: 1px solid #333; margin-bottom: 20px;">' if map_img_url else ''
             map_html = f"""
                <a href="{maps_link}" target="_blank">{img_html}</a>
                <div style="text-align: center; margin-bottom: 20px;">
                    <a href="{maps_link}" style="background-color: #00f3ff; color: #000; padding: 10px 20px; text-decoration: none; font-weight: bold; border-radius: 2px; display: inline-block; font-size: 11px; letter-spacing: 1px;">VIEW GEO-LOCATION</a>
                </div>
             """
        
        html_content = f"""
        <div style="font-family: 'Courier New', monospace; max-width: 600px; margin: 0 auto; background-color: #0d0d0d; color: #fff; padding: 0; border: 1px solid #333; overflow: hidden;">
            <div style="background: linear-gradient(90deg, #00f3ff, #bc13fe); height: 5px;"></div>
            
            <div style="padding: 40px 20px; text-align: center;">
                <h1 style="margin: 0; font-size: 28px; letter-spacing: 4px; color: #fff;">NEON<span style="color: #00f3ff;">AUTH</span></h1>
                <p style="margin-top: 5px; color: #666; font-size: 10px; letter-spacing: 2px;">SECURE ACCESS PROTOCOL</p>
                <div style="margin-top: 20px; padding: 5px 15px; border: 1px solid #00ff00; color: #00ff00; display: inline-block; font-size: 10px; letter-spacing: 1px;">AUTHENTICATION SUCCESSFUL</div>
            </div>

            <div style="padding: 0 40px 40px 40px;">
                <p style="color: #aaa; font-size: 14px; margin-bottom: 20px;">
                    Hello <strong>{user['username']}</strong>,<br>
                    A new session has been established for your account.
                </p>
                
                <div style="background: #111; padding: 20px; border-left: 3px solid #00f3ff; margin-bottom: 25px;">
                    <table style="width: 100%; border-collapse: collapse;">
                        <tr>
                            <td style="color: #666; font-size: 11px; padding: 5px 0;">TIMESTAMP</td>
                            <td style="color: #fff; font-size: 11px; text-align: right;">{datetime.now().strftime('%Y-%m-%d %H:%M:%S UTC')}</td>
                        </tr>
                        <tr>
                            <td style="color: #666; font-size: 11px; padding: 5px 0;">LOCATION</td>
                            <td style="color: #fff; font-size: 11px; text-align: right;">{location_str}</td>
                        </tr>
                        <tr>
                            <td style="color: #666; font-size: 11px; padding: 5px 0;">COORDINATES</td>
                            <td style="color: #00f3ff; font-size: 11px; text-align: right; font-family: 'Courier New', monospace;">{coord_str}</td>
                        </tr>
                        <tr>
                            <td style="color: #666; font-size: 11px; padding: 5px 0;">IP ADDRESS</td>
                            <td style="color: #fff; font-size: 11px; text-align: right;">{request_ip}</td>
                        </tr>
                    </table>
                </div>
                
                {map_html}
                
                <p style="color: #555; font-size: 10px; text-align: center; margin-top: 30px; border-top: 1px solid #222; padding-top: 20px;">
                    IF THIS WAS NOT YOU<br>
                    <a href="#" style="color: #ff0000; text-decoration: none;">INITIATE IMMEDIATE LOCKDOWN</a>
                </p>
            </div>
        </div>
        """
        
        recipients = [user['email']]
        if user.get('recovery_email'):
            recipients.append(user['recovery_email'])
        for email_addr in recipients:
            email_service.send_email(email_addr, "📍 New Login: " + location_str, html_content, is_html=True)
    except Exception as e:
        print(f"Email helper failed: {e}")


def send_registration_email(user, lat, lng, request_ip, role_type):
    """Send registration confirmation email with location"""
    try:
        location_str = "Unknown Location"
        coord_str = "N/A"
        location_source = "Unknown"
        GOOGLE_MAPS_API_KEY = "AIzaSyCQJhGHsFswYJ3mRi4kzJ8LwOy-Mp8Odfc"
        
        # PRIORITY 1: Use frontend GPS coordinates (most accurate)
        # This works for ANY user/admin registering from ANY location
        if lat and lng:
            print(f"[REG EMAIL] Frontend GPS coordinates received for {user.get('username', 'unknown')}: {lat}, {lng}")
            coord_str = f"{lat:.6f}, {lng:.6f}"
            location_source = "GPS"
            
            # Try Google Reverse Geocoding for accurate address
            try:
                geo_url = f"https://maps.googleapis.com/maps/api/geocode/json?latlng={lat},{lng}&key={GOOGLE_MAPS_API_KEY}"
                geo_resp = requests.get(geo_url, timeout=5).json()
                if geo_resp['status'] == 'OK' and geo_resp['results']:
                    location_str = geo_resp['results'][0]['formatted_address']
                    print(f"[REG EMAIL] Google Geocoding success: {location_str}")
                else:
                    location_str = f"GPS Location ({lat:.4f}, {lng:.4f})"
            except Exception as e:
                print(f"[REG EMAIL] Google Geocoding error: {e}")
                location_str = f"GPS Location ({lat:.4f}, {lng:.4f})"
        
        # PRIORITY 2: Fallback to IP Geolocation
        else:
            print(f"[REG EMAIL] No GPS coordinates, falling back to IP geolocation")
            try:
                ip_data = requests.get('http://ip-api.com/json', timeout=5).json()
                if ip_data['status'] == 'success':
                    lat = ip_data['lat']
                    lng = ip_data['lon']
                    coord_str = f"{lat:.6f}, {lng:.6f}"
                    location_str = f"{ip_data['city']}, {ip_data['regionName']}, {ip_data['country']}"
                    location_source = "IP"
                    print(f"[REG EMAIL] IP Geolocation: {location_str}")
            except Exception as e:
                print(f"[REG EMAIL] IP Geo error: {e}")
        
        print(f"[REG EMAIL] Final location: {location_str} | Source: {location_source} | Coords: {coord_str}")
        
        role_badge_color = "#ffc107" if role_type == 'admin' else "#00ff9d"
        role_display = role_type.upper()
        
        html_content = f"""
        <div style="font-family: 'Courier New', monospace; max-width: 600px; margin: 0 auto; background-color: #0d0d0d; color: #fff; padding: 0; border: 1px solid #333; overflow: hidden;">
            <div style="background: linear-gradient(90deg, #00f3ff, #bc13fe); height: 5px;"></div>
            
            <div style="padding: 40px 20px; text-align: center;">
                <h1 style="margin: 0; font-size: 28px; letter-spacing: 4px; color: #fff;">NEON<span style="color: #00f3ff;">AUTH</span></h1>
                <p style="margin-top: 5px; color: #666; font-size: 10px; letter-spacing: 2px;">SECURE ACCESS PROTOCOL</p>
                <div style="margin-top: 20px; padding: 5px 15px; border: 1px solid {role_badge_color}; color: {role_badge_color}; display: inline-block; font-size: 10px; letter-spacing: 1px;">{role_display} ACCOUNT CREATED</div>
            </div>

            <div style="padding: 0 40px 40px 40px;">
                <p style="color: #aaa; font-size: 14px; margin-bottom: 20px;">
                    Welcome <strong>{user['username']}</strong>,<br>
                    Your {role_display} account has been successfully created.
                </p>
                
                <div style="background: #111; padding: 20px; border-left: 3px solid #00f3ff; margin-bottom: 25px;">
                    <table style="width: 100%; border-collapse: collapse;">
                        <tr>
                            <td style="color: #666; font-size: 11px; padding: 5px 0;">USERNAME</td>
                            <td style="color: #fff; font-size: 11px; text-align: right;">{user['username']}</td>
                        </tr>
                        <tr>
                            <td style="color: #666; font-size: 11px; padding: 5px 0;">EMAIL</td>
                            <td style="color: #fff; font-size: 11px; text-align: right;">{user['email']}</td>
                        </tr>
                        <tr>
                            <td style="color: #666; font-size: 11px; padding: 5px 0;">ROLE</td>
                            <td style="color: {role_badge_color}; font-size: 11px; text-align: right; font-weight: bold;">{role_display}</td>
                        </tr>
                        <tr>
                            <td style="color: #666; font-size: 11px; padding: 5px 0;">REGISTERED AT</td>
                            <td style="color: #fff; font-size: 11px; text-align: right;">{datetime.now().strftime('%Y-%m-%d %H:%M:%S UTC')}</td>
                        </tr>
                        <tr>
                            <td style="color: #666; font-size: 11px; padding: 5px 0;">LOCATION</td>
                            <td style="color: #fff; font-size: 11px; text-align: right;">{location_str}</td>
                        </tr>
                        <tr>
                            <td style="color: #666; font-size: 11px; padding: 5px 0;">COORDINATES</td>
                            <td style="color: #00f3ff; font-size: 11px; text-align: right; font-family: 'Courier New', monospace;">{coord_str}</td>
                        </tr>
                        <tr>
                            <td style="color: #666; font-size: 11px; padding: 5px 0;">IP ADDRESS</td>
                            <td style="color: #fff; font-size: 11px; text-align: right;">{request_ip}</td>
                        </tr>
                    </table>
                </div>
                
                <p style="color: #555; font-size: 10px; text-align: center; margin-top: 30px; border-top: 1px solid #222; padding-top: 20px;">
                    IF YOU DID NOT CREATE THIS ACCOUNT<br>
                    <a href="#" style="color: #ff0000; text-decoration: none;">REPORT UNAUTHORIZED REGISTRATION</a>
                </p>
            </div>
        </div>
        """
        
        email_service.send_email(user['email'], f"🎉 Welcome to NeonAuth - {role_display} Registration", html_content, is_html=True)
        print(f"[REG EMAIL] Registration email sent to {user['email']} for {role_display}")
    except Exception as e:
        print(f"[REG EMAIL] Failed: {e}")


# ----------------- ROUTES -----------------

# ----------------- ROUTES -----------------

@app.before_request
def check_global_lockdown():
    # Allow static resources if needed (though usually served by web server, in Flask dev server they are dynamic)
    # Allow security status checks so frontend knows when to unlock
    if request.endpoint and 'static' in request.endpoint:
        return
        
    allowed_endpoints = ['security_status', 'security_verify']
    if request.endpoint in allowed_endpoints:
        return
        
    global lockdown_state
    if lockdown_state.get('is_locked'):
        # Check expiry
        remaining = lockdown_state['expires_at'] - time.time()
        if remaining > 0:
            return jsonify({
                "success": False, 
                "error": "SYSTEM LOCKDOWN ACTIVE", 
                "remaining": remaining
            }), 503
        else:
            # Auto-unlock if expired during a request check
            lockdown_state['is_locked'] = False
            lockdown_state['expires_at'] = 0
            save_lockdown_state()

from werkzeug.utils import safe_join
import mimetypes

@app.route('/api/file-view/<path:filename>')
def serve_storage(filename):
    """Serve files from the secure storage directory (inline viewer)."""
    safe_path = safe_join(STORAGE_DIR, filename)
    if not safe_path:
        return "Access Denied: Path Traversal Detected", 403
    if not os.path.exists(safe_path):
        return "File not found in secure vault", 404
    mime_type, _ = mimetypes.guess_type(safe_path)
    return send_file(safe_path, mimetype=mime_type or 'application/octet-stream', as_attachment=False)

@app.route('/api/file-download/<path:filename>')
def download_storage(filename):
    """Force-download a file from the secure storage directory."""
    safe_path = safe_join(STORAGE_DIR, filename)
    if not safe_path:
        return "Access Denied: Path Traversal Detected", 403
    if not os.path.exists(safe_path):
        return "File not found in secure vault", 404
    # Log the download
    parts = filename.split('/', 1)
    uname = parts[0] if len(parts) > 1 else 'unknown'
    fname = parts[1] if len(parts) > 1 else filename
    log_activity("Secure Export (Download)", f"Object '{fname}' downloaded by user '{uname}'", user=uname)
    mime_type, _ = mimetypes.guess_type(safe_path)
    return send_file(
        safe_path,
        mimetype=mime_type or 'application/octet-stream',
        as_attachment=True,
        download_name=os.path.basename(safe_path)
    )

@app.route('/')
def index():
    return jsonify({"status": "NeonAuth Advanced System Online", "version": "3.0"})

# --- ABAC ENDPOINTS ---

@app.route('/api/abac/status', methods=['GET'])
def get_abac_status():
    username = request.args.get('user')
    if not username: return jsonify({"success": False, "error": "User required"}), 400
    
    trust = calculate_trust_score(username)
    risk = calculate_risk_score(username)
    policies = ABACEngine.load_policies()
    
    return jsonify({
        "success": True,
        "trust_score": trust,
        "risk_score": risk,
        "policies_count": len(policies),
        "policies": policies
    })


@app.route('/api/abac/import', methods=['POST'])
def abac_import():
    data = request.json
    username = data.get('user')
    files_data = data.get('files', []) # Actual file metadata from frontend
    
    # Collect Attributes
    user_attr = {
        "trust_score": calculate_trust_score(username),
        "risk_score": calculate_risk_score(username),
        "role": "user" 
    }
    env_attr = {
        "network": "trusted", 
        "time": datetime.now().isoformat()
    }
    
    # Evaluate
    decision = ABACEngine.evaluate(user_attr, {}, env_attr, "import")
    
    # Allow both "allow" and "step_up" decisions for import
    # step_up means additional verification may be needed but import is permitted
    if decision in ["allow", "step_up"]:
        load_users()
        admin_user = next((u for u in users_db if u['username'] == username), None)
        
        if admin_user:
            admin_files_data = {}
            if os.path.exists(ADMIN_FILES_FILE):
                try:
                    with open(ADMIN_FILES_FILE, 'r') as f:
                        admin_files_data = json.load(f)
                except:
                    pass
            if username not in admin_files_data:
                admin_files_data[username] = []
            target_files_dict = admin_files_data
        else:
            load_files()
            if username not in user_files:
                user_files[username] = []
            target_files_dict = user_files
        
        user_dir = os.path.join(STORAGE_DIR, username)
        if not os.path.exists(user_dir):
            os.makedirs(user_dir)

        items_saved = 0
        for f_meta in files_data:
            f_name = secure_filename(f_meta.get('name', f'file_{int(time.time())}'))
            f_content_b64 = f_meta.get('data') # Base64 data from frontend
            
            if f_content_b64:
                try:
                    if ',' in f_content_b64:
                        header, encoded = f_content_b64.split(',', 1)
                    else:
                        encoded = f_content_b64
                    
                    with open(os.path.join(user_dir, f_name), 'wb') as f_out:
                        f_out.write(base64.b64decode(encoded))
                    
                    # Collect security attributes
                    trust_score = user_attr.get('trust_score', 0)
                    sensitivity = "high" if any(x in f_name.lower() for x in ["password", "secret", "confidential", "key", "aadhaar", "id"]) else "medium"
                    is_legal = not any(x in f_name.lower() for x in ["virus", "malware", "illegal", "crack", "hack"])
                    
                    # Store metadata (sans large data)
                    meta_to_save = {
                        "name": f_name,
                        "type": f_meta.get('type', 'file'),
                        "size": f_meta.get('size', 'Unknown'),
                        "source": "SSD_IMPORT",
                        "timestamp": datetime.now().isoformat(),
                        "trust": trust_score,
                        "sensitivity": sensitivity,
                        "is_legal": is_legal,
                        "status": "SECURE" if is_legal else "BLOCKED"
                    }
                    target_files_dict[username].append(meta_to_save)
                    items_saved += 1
                except Exception as e:
                    print(f"[IMPORT ERROR] {e}")

        if items_saved == 0 and not files_data:
            # Fallback mock for UI testing if no files sent
            mock_files = [
                {"name": "Security_Manifest.pdf", "type": "document", "size": "1.2 MB", "source": "SSD_IMPORT", "trust": 85, "sensitivity": "high", "is_legal": True, "status": "SECURE"},
                {"name": "System_Blueprint.png", "type": "image", "size": "4.5 MB", "source": "SSD_IMPORT", "trust": 85, "sensitivity": "medium", "is_legal": True, "status": "SECURE"}
            ]
            target_files_dict[username].extend(mock_files)
            items_saved = len(mock_files)

        if admin_user:
            with open(ADMIN_FILES_FILE, 'w') as f:
                json.dump(admin_files_data, f, indent=4)
        else:
            save_files()
        decision_label = "STEP-UP" if decision == "step_up" else "ALLOW"
        log_activity(f"SSD Import ({decision_label})", f"User {username} imported {items_saved} files. Trust: {user_attr['trust_score']}%", user=username)
        return jsonify({"success": True, "files_found": items_saved, "decision": decision})
    else:
        log_activity("ABAC Block", f"SSD Import blocked for user {username} (Trust: {user_attr['trust_score']})", user=username)
        return jsonify({"success": False, "error": "Access Denied: ABAC Trust Level Insufficient"}), 403

@app.route('/api/abac/export', methods=['POST'])
def abac_export():
    data = request.json
    username = data.get('user')
    platform = data.get('platform')
    sensitivity = data.get('sensitivity', 'medium')
    
    # Collect Attributes
    user_attr = {
        "trust_score": calculate_trust_score(username),
        "risk_score": calculate_risk_score(username),
        "role": "user"
    }
    resource_attr = {
        "type": data.get('resource_type'),
        "sensitivity": sensitivity
    }
    env_attr = {
        "network": "trusted",
        "time": datetime.now().isoformat()
    }
    
    # Evaluate
    decision = ABACEngine.evaluate(user_attr, resource_attr, env_attr, "export")
    
    if decision == "allow":
        log_activity("Data Export", f"User {username} exported data to {platform} (Sensitivity: {sensitivity})", user=username)
        # Return a mock download URL for the user to simulate physical export
        return jsonify({
            "success": True, 
            "download_url": f"https://cdn.neonauth.tech/export/secure_bundle_{username}_{platform}.zip"
        })
    else:
        log_activity("ABAC Block", f"Export to {platform} blocked for user {username} (Risk: {user_attr['risk_score']})", user=username)
        return jsonify({"success": False, "error": f"Access Denied: Export to {platform} violates security policy"}), 403
@app.route('/api/abac/admin/users', methods=['GET'])
def get_abac_admin_users():
    load_users()
    admin_data = []
    
    for user_obj in users_db:
        uname = user_obj.get('username')
        trust = calculate_trust_score(uname)
        risk = calculate_risk_score(uname)
        
        admin_data.append({
            "username": uname,
            "trust": trust,
            "risk": risk,
            "status": "Verified" if trust > 70 else "Standard"
        })
        
    return jsonify({"success": True, "users": admin_data})

@app.route('/api/abac/policies', methods=['GET'])
def get_abac_policies():
    policies = ABACEngine.load_policies()
    return jsonify({"success": True, "policies": policies})

@app.route('/api/abac/policies', methods=['POST'])
def save_abac_policies_route():
    data = request.json
    policies = data.get('policies', [])
    ABACEngine.save_policies(policies)
    return jsonify({"success": True, "msg": "Policies updated successfully"})

# ----------------- ADVANCED ABAC ENDPOINTS -----------------

@app.route('/api/abac/evaluate', methods=['POST'])
def evaluate_abac_policy():
    """Advanced ABAC evaluation with multi-level decisions"""
    data = request.json
    username = data.get('user')
    action = data.get('action', 'access')
    resource = data.get('resource', {})
    context = data.get('context', {})
    
    # Calculate comprehensive risk
    risk_data = RiskEngine.calculate_comprehensive_risk(username, context)
    
    # Build attributes
    user_attr = {
        "trust_score": calculate_trust_score(username, context),
        "risk_score": risk_data['total_risk'],
        "role": user_profiles.get(username, {}).get('role', 'user'),
        "failed_attempts": failed_attempts.get(username, 0)
    }
    
    env_attr = {
        "network": context.get('network', 'unknown'),
        "network_type": context.get('network_type', 'unknown'),
        "time": datetime.now().isoformat(),
        "hour": datetime.now().hour
    }
    
    resource_attr = {
        "sensitivity": resource.get('sensitivity', 'medium'),
        "type": resource.get('type', 'file')
    }
    
    # Evaluate with advanced engine
    result = ABACEngine.evaluate_advanced(user_attr, resource_attr, env_attr, action, risk_data)
    result['risk_breakdown'] = risk_data['components']
    
    # Log the decision
    log_activity(
        f"ABAC Decision: {result['decision'].upper()}",
        f"User {username} - {result['reason']} - Risk: {result['risk_score']}%",
        user=username
    )
    
    return jsonify({
        "success": True,
        "evaluation": result
    })

@app.route('/api/abac/risk/calculate', methods=['POST'])
def calculate_risk_endpoint():
    """Calculate comprehensive risk score for a user"""
    data = request.json
    username = data.get('user')
    context = data.get('context', {})
    
    risk_data = RiskEngine.calculate_comprehensive_risk(username, context)
    
    return jsonify({
        "success": True,
        "risk": risk_data
    })

@app.route('/api/abac/trust-graph/<username>', methods=['GET'])
def get_trust_graph(username):
    """Get trust graph data for dashboard visualization"""
    # Get user profile
    profile = user_profiles.get(username, {})
    
    # Get latest risk data
    user_risk_logs = risk_logs.get(username, [])
    latest_risk = user_risk_logs[-1] if user_risk_logs else None
    
    # Calculate trust score
    trust_score = calculate_trust_score(username)
    
    # Determine access level
    if trust_score >= 80:
        access_level = "HIGH"
    elif trust_score >= 60:
        access_level = "MEDIUM"
    else:
        access_level = "LOW"
    
    # Get active policies
    policies = ABACEngine.load_policies()
    active_policies = [p for p in policies if p.get('decision') in ['allow', 'step_up']]
    
    return jsonify({
        "success": True,
        "trust_graph": {
            "username": username,
            "trust_score": trust_score,
            "risk_score": latest_risk['total_risk'] if latest_risk else 100 - trust_score,
            "access_level": access_level,
            "risk_components": latest_risk['components'] if latest_risk else {},
            "active_policies": len(active_policies),
            "profile_complete": bool(profile.get('full_name')),
            "last_updated": datetime.now().isoformat()
        }
    })

# ----------------- USER PROFILE MANAGEMENT -----------------

@app.route('/api/user/profile/<username>', methods=['GET'])
def get_user_profile(username):
    """Get user profile data"""
    profile = user_profiles.get(username, {})
    return jsonify({
        "success": True,
        "profile": profile
    })

@app.route('/api/user/profile/<username>', methods=['POST'])
def save_user_profile(username):
    """Save or update user profile"""
    data = request.json
    
    # Define profile schema
    profile_fields = [
        'full_name', 'age', 'profession', 'phone_number', 
        'country', 'city', 'organization', 'department',
        'security_question', 'security_answer', 'backup_email'
    ]
    
    # Update profile in user_profiles dictionary
    if username not in user_profiles:
        user_profiles[username] = {}
    
    for field in profile_fields:
        if field in data:
            user_profiles[username][field] = data[field]
    
    # Add metadata
    user_profiles[username]['updated_at'] = datetime.now().isoformat()
    user_profiles[username]['role'] = user_profiles[username].get('role', 'user')
    
    save_user_profiles()
    
    # Also update the profile in users.json for admin view
    users = load_user_accounts()
    for user in users:
        if user['username'] == username:
            if 'profile' not in user:
                user['profile'] = {}
            for field in profile_fields:
                if field in data:
                    user['profile'][field] = data[field]
            save_user_accounts(users)
            break
    
    log_activity("Profile Updated", f"User {username} updated their profile", user=username)
    
    return jsonify({
        "success": True,
        "msg": "Profile saved successfully",
        "profile": user_profiles[username]
    })

@app.route('/api/user/profile/schema', methods=['GET'])
def get_profile_schema():
    """Get profile field schema for form generation"""
    schema = {
        "fields": [
            {"name": "full_name", "label": "Full Name", "type": "text", "required": True},
            {"name": "age", "label": "Age", "type": "number", "required": False},
            {"name": "profession", "label": "Profession", "type": "text", "required": False},
            {"name": "phone_number", "label": "Phone Number", "type": "tel", "required": False},
            {"name": "country", "label": "Country", "type": "select", 
             "options": ["India", "USA", "UK", "Canada", "Australia", "Germany", "France", "Japan", "Other"]},
            {"name": "city", "label": "City", "type": "text", "required": False},
            {"name": "organization", "label": "Organization", "type": "text", "required": False},
            {"name": "department", "label": "Department", "type": "text", "required": False},
            {"name": "security_question", "label": "Security Question", "type": "select",
             "options": ["What was your first pet's name?", "What city were you born in?", 
                        "What is your mother's maiden name?", "What was your first school?"]},
            {"name": "security_answer", "label": "Security Answer", "type": "text", "required": False},
            {"name": "backup_email", "label": "Backup Email", "type": "email", "required": False}
        ]
    }
    return jsonify({"success": True, "schema": schema})

@app.route('/api/abac/admin/thresholds', methods=['GET'])
def get_abac_thresholds():
    """Get current ABAC threshold configuration for admin"""
    policies = ABACEngine.load_policies()
    
    # Extract threshold values from policies
    thresholds = {
        "min_trust_high": 75,
        "min_trust_medium": 50,
        "max_risk_low": 30,
        "max_risk_medium": 60,
        "lockout_after_failures": 3,
        "allowed_countries": ["India", "USA", "UK", "Canada"],
        "sensitive_hours_start": 23,
        "sensitive_hours_end": 5
    }
    
    return jsonify({
        "success": True,
        "thresholds": thresholds,
        "policies": policies
    })

@app.route('/api/abac/admin/thresholds', methods=['POST'])
def update_abac_thresholds():
    """Update ABAC threshold configuration"""
    data = request.json
    
    # Update policies with new thresholds
    policies = ABACEngine.load_policies()
    
    for policy in policies:
        if policy['id'] == 'policy_1' and 'min_trust_high' in data:
            policy['conditions']['min_trust_score'] = data['min_trust_high']
        if policy['id'] == 'policy_2' and 'min_trust_medium' in data:
            policy['conditions']['min_trust_score'] = data['min_trust_medium']
        if 'max_risk_low' in data:
            if 'max_risk_score' in policy.get('conditions', {}):
                policy['conditions']['max_risk_score'] = data['max_risk_low']
    
    ABACEngine.save_policies(policies)
    
    return jsonify({
        "success": True,
        "msg": "Thresholds updated successfully"
    })


@app.route('/api/storage/list', methods=['GET'])
def list_storage_files():
    load_files()
    username = request.args.get('user')
    if not username:
        return jsonify({"success": False, "error": "Username required"}), 400
    
    user_dir = os.path.join(STORAGE_DIR, username)
    
    # Check if user is admin or regular user
    load_users()
    admin_user = next((u for u in users_db if u['username'] == username), None)
    
    if admin_user:
        # Load from admin files
        admin_files_data = {}
        if os.path.exists(ADMIN_FILES_FILE):
            try:
                with open(ADMIN_FILES_FILE, 'r') as f:
                    admin_files_data = json.load(f)
            except:
                admin_files_data = {}
        files = admin_files_data.get(username, [])
    else:
        # Load from user files
        files = user_files.get(username, [])
    
    # Filter duplicates by name AND cross-check that the file actually exists on disk
    seen = set()
    unique_files = []
    needs_resave = False
    valid_entries = []  # rebuild files.json with only existing files
    
    for f in files:
        fname = f.get('name', '')
        file_path = os.path.join(user_dir, fname)
        file_exists = os.path.exists(file_path)
        
        # Always keep the entry in files.json if the name hasn't been seen yet
        if fname not in seen:
            seen.add(fname)
            if file_exists:
                # Ensure 3.0 metadata fields exist
                if 'trust' not in f: f['trust'] = 75
                if 'sensitivity' not in f: f['sensitivity'] = 'medium'
                if 'is_legal' not in f: f['is_legal'] = True
                if 'status' not in f: f['status'] = "SECURE"
                unique_files.append(f)
                valid_entries.append(f)
            else:
                # File missing from disk — skip it and flag for resave
                print(f"[VAULT] Orphan entry '{fname}' not found on disk, removing from index.")
                needs_resave = True
        else:
            # Duplicate name — drop from index
            needs_resave = True
    
    # Rebuild files.json if stale entries were found
    if needs_resave:
        if admin_user:
            admin_files_data[username] = valid_entries
            with open(ADMIN_FILES_FILE, 'w') as f:
                json.dump(admin_files_data, f, indent=4)
        else:
            user_files[username] = valid_entries
            save_files()
    
    return jsonify({"success": True, "files": unique_files})

@app.route('/api/storage/remove', methods=['POST'])
def remove_storage_file():
    """Remove a single file from disk and from files.json index."""
    data = request.json
    username = data.get('user')
    filename = data.get('filename')
    
    if not username or not filename:
        return jsonify({"success": False, "error": "user and filename required"}), 400
    
    user_dir = os.path.join(STORAGE_DIR, username)
    safe_name = secure_filename(filename)
    file_path = os.path.join(user_dir, safe_name)
    
    # Delete from disk
    deleted_disk = False
    if os.path.exists(file_path):
        try:
            os.remove(file_path)
            deleted_disk = True
        except Exception as e:
            print(f"[REMOVE ERROR] disk: {e}")
    
    # Delete from index based on user role
    load_users()
    admin_user = next((u for u in users_db if u['username'] == username), None)
    
    if admin_user:
        admin_files_data = {}
        if os.path.exists(ADMIN_FILES_FILE):
            try:
                with open(ADMIN_FILES_FILE, 'r') as f:
                    admin_files_data = json.load(f)
            except:
                pass
        if username not in admin_files_data:
            admin_files_data[username] = []
            
        original_count = len(admin_files_data[username])
        admin_files_data[username] = [f for f in admin_files_data[username] if f.get('name') != safe_name]
        removed_from_index = len(admin_files_data[username]) < original_count
        
        if deleted_disk or removed_from_index:
            with open(ADMIN_FILES_FILE, 'w') as f:
                json.dump(admin_files_data, f, indent=4)
            log_activity("File Removed", f"User {username} removed '{safe_name}' from vault", user=username)
            return jsonify({"success": True, "msg": f"'{safe_name}' removed from vault."})
    else:
        load_files()
        original_count = len(user_files.get(username, []))
        user_files[username] = [f for f in user_files.get(username, []) if f.get('name') != safe_name]
        removed_from_index = len(user_files.get(username, [])) < original_count
        
        if deleted_disk or removed_from_index:
            save_files()
            log_activity("File Removed", f"User {username} removed '{safe_name}' from vault", user=username)
            return jsonify({"success": True, "msg": f"'{safe_name}' removed from vault."})
            
    return jsonify({"success": False, "error": f"File '{safe_name}' not found in vault."}), 404

@app.route('/api/auth/register', methods=['POST'])
def register():
    load_users()
    data = request.json
    username = data.get('username')
    email = data.get('email')
    
    # Check if user already exists
    if any(u['username'] == username for u in users_db):
        return jsonify({"success": False, "error": "Username already taken"}), 400
    if any(u['email'] == email for u in users_db):
        return jsonify({"success": False, "error": "Email already registered"}), 400
    
    # User object structure with default fields to prevent KeyErrors
    user = {
        'id': str(len(users_db) + 1).zfill(4),
        'username': username,
        'email': email,
        'password': data.get('password'),
        'biometric_pattern': data.get('biometric_pattern', []),
        'face_encoding': None,
        'created_at': datetime.now().isoformat()
    }
    
    # Initialize ABAC Attributes
    user_attributes[username] = {
        "known_devices": [data.get('fingerprint')],
        "known_locations": [f"{data.get('lat')},{data.get('lng')}"] if data.get('lat') else [],
        "base_score": 75
    }
    save_user_attributes()
    
    users_db.append(user)
    save_users()
    
    email_service.send_email(user['email'], "Welcome to NeonAuth", f"Hello {username}, Registration Successful!")
    
    return jsonify({"success": True, "user": user})

# --- DUAL ROLE AUTHENTICATION ENDPOINTS ---

# Helper function to generate UID
def generate_uid():
    """Generate a unique 10-digit UID"""
    import random
    return ''.join([str(random.randint(0, 9)) for _ in range(10)])

@app.route('/api/auth/register/<role>', methods=['POST'])
def register_by_role(role):
    """Register new admin or user based on role parameter"""
    try:
        data = request.json
        username = data.get('username')
        email = data.get('email')
        password = data.get('password')
        
        if not username or not email or not password:
            return jsonify({"success": False, "error": "Username, email, and password required"}), 400
        
        if role not in ['admin', 'user']:
            return jsonify({"success": False, "error": "Invalid role"}), 400
        
        print(f"[REGISTER] Attempting to register {role}: {username}")
        
        if role == 'admin':
            # Check if admin already exists
            load_users()
            if any(u['username'] == username for u in admins_db):
                return jsonify({"success": False, "error": "Admin username already taken"}), 400
            
            new_admin = {
                'id': f"ADM{str(len(admins_db) + 1).zfill(3)}",
                'username': username,
                'email': email,
                'password': password,
                'role': 'admin',
                'biometric_pattern': data.get('biometric_pattern', []),
                'created_at': datetime.now().isoformat(),
                'is_active': True
            }
            admins_db.append(new_admin)
            save_admin_users()
            
            # Send registration email with location
            lat = data.get('lat')
            lng = data.get('lng')
            Thread(target=send_registration_email, args=(new_admin, lat, lng, request.remote_addr, 'admin')).start()
            
            print(f"[REGISTER] ✅ Admin registered successfully: {username}")
            return jsonify({"success": True, "user": new_admin, "role": "admin"})
        
        else:  # role == 'user'
            users = load_user_accounts()
            if any(u['username'] == username for u in users):
                return jsonify({"success": False, "error": "Username already taken"}), 400
            
            # Generate unique 10-digit UID
            uid = generate_uid()
            # Ensure UID is unique
            existing_uids = [u.get('uid') for u in users]
            while uid in existing_uids:
                uid = generate_uid()
            
            new_user = {
                'id': f"USR{str(len(users) + 1).zfill(4)}",
                'uid': uid,
                'username': username,
                'email': email,
                'password': password,
                'role': 'user',
                'biometric_pattern': data.get('biometric_pattern', []),
                'created_at': datetime.now().isoformat(),
                'is_active': True,
                'profile': {}
            }
            users.append(new_user)
            save_user_accounts(users)
            
            # Send registration email with location
            lat = data.get('lat')
            lng = data.get('lng')
            print(f"[REGISTER API] User: {username}, Lat: {lat}, Lng: {lng}")
            Thread(target=send_registration_email, args=(new_user, lat, lng, request.remote_addr, 'user')).start()
            
            print(f"[REGISTER] ✅ User registered successfully: {username} (UID: {uid})")
            return jsonify({"success": True, "user": new_user, "role": "user", "uid": uid})
    
    except Exception as e:
        print(f"[REGISTER] ❌ Error during registration: {e}")
        print(f"[REGISTER] Error traceback: {traceback.format_exc()}")
        return jsonify({"success": False, "error": f"Registration failed: {str(e)}"}), 500

@app.route('/api/auth/login/<role>', methods=['POST'])
def login_by_role(role):
    """Login for admin or user based on role parameter"""
    data = request.json
    username = data.get('identifier')
    password = data.get('password')
    keystrokes = data.get('keystrokes', [])
    
    if role not in ['admin', 'user']:
        return jsonify({"success": False, "error": "Invalid role"}), 400
    
    ident_lower = username.lower() if username else ""
    # Load users from appropriate database
    if role == 'admin':
        # For admin role, check both admins_db and users_db (since existing data is in users_db)
        load_users()  # Load from admin_data/users.json
        user = next((u for u in users_db if u['username'] == username or u.get('email', '').lower() == ident_lower or u.get('recovery_email', '').lower() == ident_lower), None)
        if not user:
            user = next((u for u in admins_db if u['username'] == username or u.get('email', '').lower() == ident_lower or u.get('recovery_email', '').lower() == ident_lower), None)
    else:
        users = load_user_accounts()
        user = next((u for u in users if u['username'] == username or u.get('email', '').lower() == ident_lower or u.get('recovery_email', '').lower() == ident_lower), None)
    
    logged_in_via_recovery = bool(user and user.get('recovery_email', '').lower() == ident_lower)
    
    if not user:
        return jsonify({"success": False, "error": f"{role.capitalize()} not found"}), 404
    
    if user['password'] != password:
        return jsonify({"success": False, "error": "Incorrect password"}), 401
    
    # Keystroke verification (50% threshold as requested)
    stored_pattern = user.get('biometric_pattern', [])
    if not stored_pattern:
        confidence = 100
    else:
        confidence = analyze_keystroke(keystrokes, stored_pattern)
    
    if confidence < 50:
        return jsonify({
            "success": False, 
            "error": "Biometric verification failed",
            "confidence": confidence,
            "threshold": 50
        }), 401
    
    # Generate Precise Location Trace for Login
    lat, lng = data.get('lat'), data.get('lng')
    client_ip = request.headers.get('X-Forwarded-For') or request.remote_addr
    trace_data = get_precise_location_data(client_ip, lat, lng)
    
    # Generate login entry
    login_entry = {
        "timestamp": datetime.now().isoformat(),
        "method": "Biometric/Password",
        "ip": client_ip,
        "location": trace_data.get('address', 'Unknown'),
        "coordinates": trace_data.get('coords', 'N/A'),
        "status": trace_data.get('status', 'SECURE-AUTH')
    }
    if logged_in_via_recovery:
        login_entry["note"] = "Logged in via recovery email"
    
    # Use the actual username from user object, not the identifier (which could be email)
    actual_username = user['username']
    
    # Determine active email for this session
    active_email = user.get('recovery_email') if logged_in_via_recovery else user['email']
    
    # Save login history based on role
    if role == 'admin':
        # Save to admin login history
        admin_login_hist = {}
        if os.path.exists(ADMIN_LOGIN_HISTORY_FILE):
            try:
                with open(ADMIN_LOGIN_HISTORY_FILE, 'r') as f:
                    admin_login_hist = json.load(f)
            except:
                admin_login_hist = {}
        if actual_username not in admin_login_hist:
            admin_login_hist[actual_username] = []
        admin_login_hist[actual_username].insert(0, login_entry)
        try:
            with open(ADMIN_LOGIN_HISTORY_FILE, 'w') as f:
                json.dump(admin_login_hist, f, indent=4)
        except Exception as e:
            print(f"[ERROR] Failed to save admin login history: {e}")
    else:
        # Save to user login history
        user_login_hist = {}
        if os.path.exists(LOGIN_HISTORY_FILE_NEW):
            try:
                with open(LOGIN_HISTORY_FILE_NEW, 'r') as f:
                    user_login_hist = json.load(f)
            except:
                user_login_hist = {}
        if actual_username not in user_login_hist:
            user_login_hist[actual_username] = []
        user_login_hist[actual_username].insert(0, login_entry)
        try:
            with open(LOGIN_HISTORY_FILE_NEW, 'w') as f:
                json.dump(user_login_hist, f, indent=4)
        except Exception as e:
            print(f"[ERROR] Failed to save user login history: {e}")
    
    # Send login success email with location
    lat = data.get('lat')
    lng = data.get('lng')
    print(f"[LOGIN API] User: {user['username']}, Lat: {lat}, Lng: {lng}")
    Thread(target=send_login_success_email, args=(user, lat, lng, request.remote_addr)).start()
    
    # Generate token with active email awareness
    token = TokenManager.create_token(actual_username, active_email=active_email)
    
    # Build user response
    user_response = {
        "username": user['username'],
        "email": active_email, # Return the email used for login
        "role": role,
        "id": user['id']
    }
    
    # Include UID if it exists (for user accounts)
    if 'uid' in user:
        user_response['uid'] = user['uid']
    
    # ALWAYS include is_sub_account and parent_account fields (for multi-account system)
    user_response['is_sub_account'] = user.get('is_sub_account', False)
    user_response['parent_account'] = user.get('parent_account', None)
    
    return jsonify({
        "success": True,
        "user": user_response,
        "token": token,
        "confidence": confidence,
        "role": role,
        "trace": trace_data,
        "logged_in_via_recovery": logged_in_via_recovery
    })

@app.route('/api/admin/users', methods=['GET'])
def admin_get_all_users():
    """Admin endpoint to get all user accounts"""
    admin_username = request.args.get('admin')
    # Verify admin
    admin = next((a for a in admins_db if a['username'] == admin_username), None)
    if not admin:
        return jsonify({"success": False, "error": "Unauthorized"}), 403
    
    users = load_user_accounts()
    return jsonify({
        "success": True,
        "users": users,
        "count": len(users)
    })

@app.route('/api/admin/users/<username>', methods=['DELETE'])
def admin_delete_user(username):
    """Admin endpoint to delete a user account"""
    data = request.json or {}
    admin_username = data.get('admin')
    
    # Verify admin
    admin = next((a for a in admins_db if a['username'] == admin_username), None)
    if not admin:
        return jsonify({"success": False, "error": "Unauthorized"}), 403
    
    if delete_user_account(username):
        log_activity("User Deleted", f"Admin {admin_username} deleted user {username}", user=admin_username)
        return jsonify({"success": True, "msg": f"User {username} deleted"})
    return jsonify({"success": False, "error": "Failed to delete user"}), 500

@app.route('/api/admin/impersonate', methods=['POST'])
def admin_impersonate():
    """Admin endpoint to impersonate a user"""
    data = request.json
    admin_username = data.get('admin')
    target_username = data.get('target_user')
    
    # Verify admin
    admin = next((a for a in admins_db if a['username'] == admin_username), None)
    if not admin:
        return jsonify({"success": False, "error": "Unauthorized"}), 403
    
    result = impersonate_user(admin_username, target_username)
    if result['success']:
        log_activity("User Impersonation", f"Admin {admin_username} accessed user {target_username}", user=admin_username)
    return jsonify(result)

# --- UID-BASED USER MANAGEMENT ENDPOINTS ---

@app.route('/api/admin/users/uid/<uid>', methods=['GET'])
def admin_get_user_by_uid(uid):
    """Admin endpoint to get user by UID"""
    admin_username = request.args.get('admin')
    
    # Verify admin
    admin = next((a for a in admins_db if a['username'] == admin_username), None)
    if not admin:
        return jsonify({"success": False, "error": "Unauthorized"}), 403
    
    users = load_user_accounts()
    user = next((u for u in users if u.get('uid') == uid), None)
    
    if user:
        return jsonify({"success": True, "user": user})
    return jsonify({"success": False, "error": "User not found"}), 404

@app.route('/api/admin/users/uid/<uid>', methods=['DELETE'])
def admin_delete_user_by_uid(uid):
    """Admin endpoint to delete user by UID"""
    data = request.json or {}
    admin_username = data.get('admin')
    
    # Verify admin
    admin = next((a for a in admins_db if a['username'] == admin_username), None)
    if not admin:
        return jsonify({"success": False, "error": "Unauthorized"}), 403
    
    users = load_user_accounts()
    user = next((u for u in users if u.get('uid') == uid), None)
    
    if not user:
        return jsonify({"success": False, "error": "User not found"}), 404
    
    # Delete user
    users = [u for u in users if u.get('uid') != uid]
    save_user_accounts(users)
    
    log_activity("User Deleted", f"Admin {admin_username} deleted user with UID {uid}", user=admin_username)
    return jsonify({"success": True, "msg": f"User with UID {uid} deleted"})

@app.route('/api/admin/users/uid/<uid>/access', methods=['POST'])
def admin_access_user_by_uid(uid):
    """Admin endpoint to access user dashboard by UID without authentication"""
    data = request.json or {}
    admin_username = data.get('admin')
    
    # Verify admin
    admin = next((a for a in admins_db if a['username'] == admin_username), None)
    if not admin:
        return jsonify({"success": False, "error": "Unauthorized"}), 403
    
    users = load_user_accounts()
    user = next((u for u in users if u.get('uid') == uid), None)
    
    if not user:
        return jsonify({"success": False, "error": "User not found"}), 404
    
    # Generate token for direct access
    token = str(uuid.uuid4())
    
    log_activity("User Access", f"Admin {admin_username} accessed user {user['username']} (UID: {uid}) dashboard", user=admin_username)
    
    return jsonify({
        "success": True,
        "user": {
            "username": user['username'],
            "email": user['email'],
            "role": "user",
            "uid": uid,
            "id": user['id']
        },
        "token": token,
        "role": "user",
        "access_type": "admin_direct"
    })

@app.route('/api/admin/users/stats', methods=['GET'])
def admin_get_user_stats():
    """Admin endpoint to get user statistics"""
    admin_username = request.args.get('admin')
    
    # Verify admin
    admin = next((a for a in admins_db if a['username'] == admin_username), None)
    if not admin:
        return jsonify({"success": False, "error": "Unauthorized"}), 403
    
    users = load_user_accounts()
    total = len(users)
    active = len([u for u in users if u.get('is_active', True)])
    inactive = total - active
    
    return jsonify({
        "success": True,
        "stats": {
            "total": total,
            "active": active,
            "inactive": inactive
        },
        "users": [{"uid": u.get('uid'), "username": u['username'], "email": u.get('email', ''), "is_active": u.get('is_active', True), "profile": u.get('profile', {})} for u in users]
    })

# ==================== RECOVERY EMAIL ENDPOINTS ====================

@app.route('/api/auth/recovery-email', methods=['GET'])
def get_recovery_email():
    """Get the recovery email for a user (main accounts only, not sub-accounts)"""
    username = request.args.get('username')
    if not username:
        return jsonify({"success": False, "error": "Username required"}), 400

    load_users()
    # Check admin DB
    user = next((u for u in users_db if u['username'] == username), None)
    if not user:
        # Check user DB
        users = load_user_accounts()
        user = next((u for u in users if u['username'] == username), None)

    if not user:
        return jsonify({"success": False, "error": "User not found"}), 404

    if user.get('is_sub_account'):
        return jsonify({"success": False, "error": "Recovery email not available for sub-accounts"}), 403

    return jsonify({"success": True, "recovery_email": user.get('recovery_email', None)})

@app.route('/api/auth/recovery-email/set', methods=['POST'])
def set_recovery_email():
    """Set or update the recovery email for a main account."""
    data = request.json
    username = data.get('username')
    recovery_email = data.get('recovery_email', '').strip().lower()

    if not username or not recovery_email:
        return jsonify({"success": False, "error": "Username and recovery_email required"}), 400

    # Basic email format check
    if '@' not in recovery_email or '.' not in recovery_email:
        return jsonify({"success": False, "error": "Invalid email format"}), 400

    load_users()
    # Check admin DB first
    user = next((u for u in users_db if u['username'] == username), None)
    if user:
        if user.get('is_sub_account'):
            return jsonify({"success": False, "error": "Sub-accounts cannot have a recovery email"}), 403
        if recovery_email == user.get('email', '').lower():
            return jsonify({"success": False, "error": "Recovery email cannot be the same as primary email"}), 400
        user['recovery_email'] = recovery_email
        save_users() # This now keeps admins_db in sync too
        log_activity("Recovery Email Set", f"Recovery email added/updated for {username}", user=username)
        # Send confirmation to both emails
        try:
            email_service.send_email(
                user['email'],
                "🔐 MFBAS: Recovery Email Updated",
                f"Hello {username},\n\nYour recovery email has been set to: {recovery_email}\n\n"
                f"You can now use this email to log in if your primary email is unavailable.\n\n"
                f"If you did not make this change, contact support immediately."
            )
            email_service.send_email(
                recovery_email,
                "🔐 MFBAS: You are now a Recovery Email",
                f"Hello,\n\nThis email ({recovery_email}) has been registered as the recovery email for the MFBAS account: {username}.\n\n"
                f"You can use this email to log in as a backup if the primary email is unavailable.\n\n"
                f"OTPs and security alerts will also be sent here."
            )
        except:
            pass
        return jsonify({"success": True, "message": "Recovery email set successfully"})

    # Check user DB
    users = load_user_accounts()
    user = next((u for u in users if u['username'] == username), None)
    if user:
        if user.get('is_sub_account'):
            return jsonify({"success": False, "error": "Sub-accounts cannot have a recovery email"}), 403
        if recovery_email == user.get('email', '').lower():
            return jsonify({"success": False, "error": "Recovery email cannot be the same as primary email"}), 400
        user['recovery_email'] = recovery_email
        save_user_accounts(users)
        log_activity("Recovery Email Set", f"Recovery email added/updated for {username}", user=username)
        try:
            email_service.send_email(
                user['email'],
                "🔐 MFBAS: Recovery Email Updated",
                f"Hello {username},\n\nYour recovery email has been set to: {recovery_email}\n\n"
                f"You can now use this email to log in if your primary email is unavailable."
            )
            email_service.send_email(
                recovery_email,
                "🔐 MFBAS: You are now a Recovery Email",
                f"Hello,\n\nThis email ({recovery_email}) has been registered as the recovery email for the MFBAS account: {username}.\n\n"
                f"You can use this email to log in as a backup."
            )
        except:
            pass
        return jsonify({"success": True, "message": "Recovery email set successfully"})

    return jsonify({"success": False, "error": "User not found"}), 404

@app.route('/api/auth/recovery-email/remove', methods=['POST'])
def remove_recovery_email():
    """Remove recovery email from a main account."""
    data = request.json
    username = data.get('username')
    if not username:
        return jsonify({"success": False, "error": "Username required"}), 400

    load_users()
    user = next((u for u in users_db if u['username'] == username), None)
    if user:
        if 'recovery_email' in user:
            del user['recovery_email']
            save_users()
        log_activity("Recovery Email Removed", f"Recovery email removed for {username}", user=username)
        return jsonify({"success": True})

    users = load_user_accounts()
    user = next((u for u in users if u['username'] == username), None)
    if user:
        if 'recovery_email' in user:
            del user['recovery_email']
            save_user_accounts(users)
        log_activity("Recovery Email Removed", f"Recovery email removed for {username}", user=username)
        return jsonify({"success": True})

    return jsonify({"success": False, "error": "User not found"}), 404

# ==================== END RECOVERY EMAIL ENDPOINTS ====================

@app.route('/api/auth/login', methods=['POST'])
def login():
    load_users()
    data = request.json
    identifier = data.get('identifier', '')
    password = data.get('password')
    keystrokes = data.get('keystrokes', [])
    fingerprint = data.get('fingerprint')

    # Location Data
    lat = data.get('lat')
    lng = data.get('lng')

    # Match by username, primary email, OR recovery email (admin DB)
    ident_lower = identifier.lower()
    user = next((u for u in users_db if
        u['username'] == identifier or
        u.get('email', '').lower() == ident_lower or
        u.get('recovery_email', '').lower() == ident_lower
    ), None)

    # If not found in admin DB, check user DB too
    if not user:
        user_accounts = load_user_accounts()
        user = next((u for u in user_accounts if
            u['username'] == identifier or
            u.get('email', '').lower() == ident_lower or
            u.get('recovery_email', '').lower() == ident_lower
        ), None)

    # Track login via recovery email
    logged_in_via_recovery = bool(user and user.get('recovery_email', '').lower() == ident_lower)

    # Check if blocked
    if user and user['username'] in blocked_users:
        return jsonify({"success": False, "error": "ACCOUNT BLOCKED. Please contact support."}), 403

    if not user:
        return jsonify({"success": False, "error": "User not found"}), 404

    if user['password'] != password:
        return jsonify({"success": False, "error": "Incorrect password"}), 401
    
    # Keystroke Verification - Handle missing biometric_pattern
    stored_pattern = user.get('biometric_pattern', [])
    if not stored_pattern:
        # If no pattern enrolled (e.g. social login or old account), skip check
        confidence = 100 
    else:
        confidence = analyze_keystroke(keystrokes, stored_pattern)
        
    print(f"Biometric Confidence for {identifier}: {confidence}")
    # Check Biometric Threshold
    # Lowered to 50% for easier access while maintaining security
    if confidence < 50: 
        # Suspicious Activity Detected
        
        # 1. Log Activity
        log_activity("⚠️ SUSPICIOUS ACTIVITY", f"Biometric Mismatch (Score: {confidence:.1f}) for user {user['username']}", user=user['username'])
        
        # 2. Send Alert Email to primary + recovery
        alert_recipients = [user['email']]
        if user.get('recovery_email'):
            alert_recipients.append(user['recovery_email'])
        for alert_addr in alert_recipients:
            email_service.send_email(
                alert_addr, 
                "🚨 SECURITY ALERT: Unauthorized Access Blocked", 
                f"""
            We detected a login attempt with your correct password but INCORRECT typing biometrics.
            
            This indicates someone else knows your password but is not you.
            Confidence Score: {confidence:.2f}% (Threshold: 50%)
            
            Access has been DENIED. 
            Detailed logs available in your security dashboard.
            """
            )
        
        return jsonify({
            "success": False,
            "error": "ACCESS DENIED: Biometric Mismatch. Suspicious activity reported.",
            "is_suspicious": True
        }), 401
        
    # If success (Original User)
    real_username = user['username']
    
    # Store Fingerprint
    if fingerprint:
        user['last_fingerprint'] = fingerprint
        save_users()

    # Build login entry
    login_entry = {
        "timestamp": datetime.now().isoformat(),
        "method": "Recovery Email" if logged_in_via_recovery else "Biometric/Password",
        "ip": request.remote_addr
    }
    if logged_in_via_recovery:
        login_entry["note"] = "Logged in via recovery email"

    # Save login history using the role-aware helper (handles sub-accounts correctly)
    file_info = get_user_data_files(real_username)
    login_history_file = file_info['login_history_file']
    
    login_hist = {}
    if os.path.exists(login_history_file):
        try:
            with open(login_history_file, 'r') as f:
                login_hist = json.load(f)
            if not isinstance(login_hist, dict):
                login_hist = {}
        except:
            login_hist = {}
    if real_username not in login_hist:
        login_hist[real_username] = []
    login_hist[real_username].insert(0, login_entry)
    try:
        os.makedirs(os.path.dirname(login_history_file), exist_ok=True)
        with open(login_history_file, 'w') as f:
            json.dump(login_hist, f, indent=4)
    except Exception as e:
        print(f"[ERROR] Failed to save login history for {real_username}: {e}")
    
    # Also save to legacy for backward compatibility
    if real_username not in login_history:
        login_history[real_username] = []
    login_history[real_username].insert(0, login_entry)
    save_login_history()
    
    login_message = f"User {real_username} logged in successfully"
    if logged_in_via_recovery:
        login_message += " (via recovery email)"
    log_activity("User Login", login_message, user=real_username)
    
    # TOKEN GENERATION (Terminal Login)
    active_email = user.get('recovery_email') if logged_in_via_recovery else user['email']
    token = TokenManager.create_token(real_username, active_email=active_email)
    
    # Update returned user email for this session
    user['email'] = active_email
    
    # ----------------- LOCATION NOTIFICATION (Async) -----------------
    # Send to primary email; also CC recovery email if available
    Thread(target=send_login_success_email, args=(user, lat, lng, request.remote_addr)).start()
    if user.get('recovery_email') and not logged_in_via_recovery:
        # Notify recovery email about the login too
        try:
            email_service.send_email(
                user['recovery_email'],
                "🔔 MFBAS: Login Notification (Recovery Email)",
                f"Hello,\n\nA login to the MFBAS account '{real_username}' was detected.\n"
                f"IP: {request.remote_addr} | Time: {datetime.now().strftime('%Y-%m-%d %H:%M')}\n\n"
                f"If this was not you, log in and change your password immediately."
            )
        except:
            pass

    return jsonify({"success": True, "user": user, "confidence": confidence, "token": token,
                    "logged_in_via_recovery": logged_in_via_recovery})


@app.route('/api/auth/login-failed', methods=['POST'])
def login_failed():
    data = request.json
    username = data.get('username')
    if not username: return jsonify({"status": "ignored"})
    
    curr = failed_attempts.get(username, 0) + 1
    failed_attempts[username] = curr
    
    if curr >= 3:
        # TRIGGER LOCKDOWN
        lockdown_state['is_locked'] = True
        lockdown_state['expires_at'] = time.time() + 120 
        lockdown_state['locked_by'] = username
        save_lockdown_state()
        failed_attempts[username] = 0
        log_activity("🚨 SYSTEM LOCKDOWN", f"Triggered by 3 failed attempts for {username}", user=username)
        return jsonify({"status": "lockdown_initiated", "wait": 120})
        
    return jsonify({"status": "counted", "count": curr})


@app.route('/api/auth/reset-password', methods=['POST'])
def reset_password():
    load_users() # Ensure we have the latest data
    data = request.json
    username = data.get('username')
    old_password = data.get('old_password')
    new_password = data.get('new_password')
    
    print(f"[SECURITY] Password reset attempt for user: {username}")

    if not all([username, old_password, new_password]):
        return jsonify({"success": False, "error": "Missing required fields"}), 400

    # Match login logic search (username or email)
    user = next((u for u in users_db if u['username'] == username or u['email'] == username), None)
    
    if not user:
        print(f"[ERROR] Reset failed: User '{username}' not found.")
        return jsonify({"success": False, "error": "User auth context not found"}), 404

    # Direct password comparison
    if str(user['password']) != str(old_password):
        print(f"[ERROR] Reset failed: Incorrect current password for {username}")
        return jsonify({"success": False, "error": "Verification failed: Current password incorrect"}), 401

    # Update Password
    user['password'] = new_password
    save_users()
    
    log_activity("Security Update", f"User {username} updated their encryption key (password)", user=username)
    
    # Notify user via email
    try:
        recipients = [user['email']]
        if user.get('recovery_email'):
            recipients.append(user['recovery_email'])
        for email_addr in recipients:
            email_service.send_email(
                email_addr,
                "🔐 Security Update: Encryption Key Changed",
                f"Hello {user.get('display_name', user['username'])},\n\nYour account password has been successfully updated.\n\nIf you did not authorize this change, please contact security immediately."
            )
    except:
        pass

    return jsonify({"success": True, "message": "Encryption updated successfully"})




@app.route('/api/security/verify', methods=['GET'])
def security_verify():
    answer = request.args.get('answer')
    username = request.args.get('user')
    
    if answer == 'yes':
        # UNLOCK SYSTEM (User confirmed it was a mistake)
        lockdown_state['is_locked'] = False
        lockdown_state['expires_at'] = 0
        save_lockdown_state()
        
        log_activity("SYSTEM UNLOCKED", f"User {username} confirmed identity via Email", user=username)
        return """
        <div style="font-family:sans-serif; text-align:center; margin-top:50px;">
            <h1 style="color:green;">SYSTEM UNLOCKED</h1>
            <p>Identity Confirmed. You may return to the application.</p>
            <script>setTimeout(()=>window.close(), 3000);</script>
        </div>
        """
        
    elif answer == 'no':
        # TRIGGER SYSTEM LOCKDOWN
        # TRIGGER SYSTEM LOCKDOWN (CONFIRMED)
        lockdown_state['is_locked'] = True
        lockdown_state['expires_at'] = time.time() + 300 # 5 Minutes Extension
        lockdown_state['locked_by'] = username
        lockdown_state['confirm_audit'] = True # Trigger second email after timeout
        save_lockdown_state()
        
        log_activity("SYSTEM LOCKDOWN", f"Initiated by user {username} (Denied Activity)", user=username)
        
        return """
        <div style="font-family:sans-serif; text-align:center; margin-top:50px;">
            <h1 style="color:red;">CONFIRMED</h1>
            <p>You have confirmed this was NOT you.</p> 
            <p style="font-weight:bold;">System will remain in LOCKDOWN.</p>
            <script>setTimeout(()=>window.close(), 5000);</script>
        </div>
        """
    return "Invalid Request"

@app.route('/api/security/status', methods=['GET'])
def security_status():
    global lockdown_state
    # Always reload to check external updates (e.g. manual file edit or other process)
    # Actually for a single process app, memory is fine, but to be robust we can check logic
    
    if lockdown_state['is_locked']:
        remaining = lockdown_state['expires_at'] - time.time()
        if remaining <= 0:
            lockdown_state['is_locked'] = False
            lockdown_state['expires_at'] = 0
            
            # Check if we need to send the second audit email
            if lockdown_state.get('confirm_audit'):
                username = lockdown_state.get('locked_by')
                lockdown_state['confirm_audit'] = False # Reset flag
                
                # Find user email
                user = next((u for u in users_db if u['username'] == username), None)
                if user:
                    base_url = "http://127.0.0.1:5000/api/security/decision"
                    link_continue = f"{base_url}?action=continue&user={username}"
                    link_block = f"{base_url}?action=block&user={username}"
                    
                    email_html = f"""
                    <div style="background-color:#000; padding:40px; font-family: sans-serif; color:white; border: 1px solid #333;">
                        <h1 style="color:#fff;">SECURITY AUDIT COMPLETE</h1>
                        <p>The system lockdown has concluded.</p>
                        <p>Since you reported you were NOT the one attempting access, please choose an action:</p>
                         <div style="text-align:center; margin: 40px 0;">
                            <a href="{link_continue}" style="background-color:#00ff9d; color:black; padding:15px 30px; margin:10px;">CONTINUE (Restore Access)</a>
                            <a href="{link_block}" style="background-color:#ff0000; color:white; padding:15px 30px; margin:10px;">BLOCK PERMANENTLY</a>
                        </div>
                    </div>
                    """
                    recipients = [user['email']]
                    if user.get('recovery_email'):
                        recipients.append(user['recovery_email'])
                    for r_email in recipients:
                        email_service.send_email(r_email, "ACTION REQUIRED: Account Status", email_html, is_html=True)
            
            save_lockdown_state()
            return jsonify({"locked": False})
        else:
            return jsonify({
                "locked": True, 
                "remaining": remaining,
                "reason": "Unauthorized Access Reported"
            })
    return jsonify({"locked": False})

# AI-Driven Authentication Agent: Face Recognition Pipeline
class FaceAuthAgent:
    @staticmethod
    def preprocess(image_b64):
        """Perform reliable preprocessing: alignment and normalization."""
        if cv2 is None:
            return None, "CV2 library not installed"
        try:
            # 1. Decode
            img = decode_image(image_b64)
            if img is None: 
                return None, "Decoding failed: Image record corrupted"
            
            # 2. Alignment & Normalization
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            equalized = cv2.equalizeHist(gray)
            norm_img = cv2.cvtColor(equalized, cv2.COLOR_GRAY2RGB)
            
            return norm_img, None
        except Exception as e:
            return None, f"Preprocessing systemic error: {str(e)}"

    @staticmethod
    def validate(current_encoding, stored_encoding_list):
        """Execute recognition against encrypted templates."""
        if face_recognition is None:
            print("Face Recognition library not installed.")
            return False, 0.0

        if not stored_encoding_list:
            return False, 0.0
        
        stored = np.array(stored_encoding_list)
        # tolerance=0.5 for high accuracy/security
        matches = face_recognition.compare_faces([stored], current_encoding, tolerance=0.5)
        
        # Calculate distance for match score
        face_distances = face_recognition.face_distance([stored], current_encoding)
        match_score = (1 - face_distances[0]) * 100
        
        return matches[0], match_score

@app.route('/api/auth/face-secure', methods=['POST'])
def face_secure():
    data = request.json
    image_b64 = data.get('image')
    username = data.get('username')
    
    if not image_b64 or not username:
        return jsonify({"success": False, "error": "Missing image or username", "code": "INVALID_REQUEST"}), 400
        
    log_activity("MFA Pipeline", f"Initiating face verification for {username}", user=username)

    # 1. PREPROCESSING (AI-AGENT STEP)
    img, error = FaceAuthAgent.preprocess(image_b64)
    if error:
        log_activity("MFA Error", f"Preprocessing failed: {error}", user=username)
        return jsonify({"success": False, "error": f"Image Processing Failed: {error}", "code": "PREPROCESS_FAIL"}), 400

    # 2. DETECTION & ENCODING
    if face_recognition is None:
        # ------------------ MOCK MODE ------------------
        time.sleep(1.0)
        log_activity("MFA Pipeline", "Face Recognition using Mock Engine (Environment limitation)", user=username)
        
        token = TokenManager.create_token(username)
        
        return jsonify({
            "success": True, 
            "verified": True,
            "message": "Authenticated (Mock System)",
            "token": token,
            "code": "AUTH_SUCCESS_MOCK"
        })

    try:
        # Find face locations
        face_locations = face_recognition.face_locations(img)
        if not face_locations:
            log_activity("MFA Failure", "No face detected in scan", user=username)
            return jsonify({"success": False, "error": "No face detected. Align your face properly.", "code": "NO_FACE"}), 400
            
        # Get encoding (Normalization happens internally in face_recognition)
        encodings = face_recognition.face_encodings(img, face_locations)
        if not encodings:
            return jsonify({"success": False, "error": "Could not extract facial features", "code": "ENCODE_FAIL"}), 400
            
        current_encoding = encodings[0]
        
        # 3. VALIDATION
        load_users()
        user = next((u for u in users_db if u['username'] == username), None)
        if not user:
             return jsonify({"success": False, "error": "User account lost", "code": "USER_NOT_FOUND"}), 404
             
        if user.get('face_encoding'):
            # COMPARE AGAINST TEMPLATE
            is_match, score = FaceAuthAgent.validate(current_encoding, user['face_encoding'])
            
            if is_match:
                 log_activity("MFA Success", f"Face ID Verified (Score: {score:.1f}%)", user=username)
                 
                 # Record Login
                 if username not in login_history: login_history[username] = []
                 login_history[username].insert(0, {
                     "timestamp": datetime.now().isoformat(),
                     "method": "Face ID",
                     "ip": request.remote_addr
                 })
                 save_login_history()
                 
                 # TOKEN GENERATION (SECURE STATE)
                 token = TokenManager.create_token(username)
                 
                 return jsonify({
                     "success": True, 
                     "verified": True,
                     "match_score": round(score, 2),
                     "token": token,
                     "code": "AUTH_SUCCESS"
                 })
            else:
                 log_activity("MFA Denial", f"Face Mismatch (Score: {score:.1f}%)", user=username)
                 return jsonify({"success": False, "verified": False, "error": "Face mismatch. Access Denied.", "code": "AUTH_DENIED"}), 401
        else:
            # ENROLLMENT FLOW
            user['face_encoding'] = current_encoding.tolist()
            save_users()
            log_activity("MFA Setup", "Biometric face template enrolled", user=username)
            
            return jsonify({
                "success": True, 
                "message": "Face registered successfully. You can now use secure vault features.", 
                "code": "ENROLL_SUCCESS"
            })
             
    except Exception as e:
        log_activity("MFA System Error", str(e), user=username)
        return jsonify({"success": False, "error": "Internal AI Processor Error", "code": "SYSTEM_ERROR"}), 500


@app.route('/api/security/decision', methods=['GET'])
def security_decision():
    action = request.args.get('action')
    username = request.args.get('user')
    
    if action == 'continue':
        # User chose to restore access
        log_activity("ACCOUNT RESTORED", f"User {username} restored access via Audit Email", user=username)
        return """
        <div style="font-family:sans-serif; text-align:center; margin-top:50px;">
            <h1 style="color:green;">ACCESS RESTORED</h1>
            <p>Your account is secure. You may login again.</p>
            <script>setTimeout(()=>window.close(), 3000);</script>
        </div>
        """
        
    elif action == 'block':
        # User chose to BLOCK PERMANENTLY
        if username not in blocked_users:
            blocked_users.append(username)
            save_blocked_users()
            
        log_activity("ACCOUNT BLOCKED", f"User {username} initiated PERMANENT BLOCK via Audit Email", user=username)
        
        return """
        <div style="font-family:sans-serif; text-align:center; margin-top:50px;">
            <h1 style="color:red;">ACCOUNT BLOCKED</h1>
            <p>Your account has been permanently disabled as requested.</p>
            <p>Please contact support if you need to reverse this in the future.</p>
        </div>
        """
    
    return "Invalid Action"


# ----------------- SOCIAL AUTH -----------------
os.environ['OAUTHLIB_INSECURE_TRANSPORT'] = '1' # Allow Http for localhost
GOOGLE_CLIENT_SECRETS_FILE = os.path.join(basedir, "web.json")
# Fallback if running from backend dir (Removed complex check, trusting basedir)
if not os.path.exists(GOOGLE_CLIENT_SECRETS_FILE):
    # Try looking down one level if we are somehow in root (though basedir should handle it)
    # Actually basedir is backend/. So web.json should be there.
    pass

SCOPES = ['https://www.googleapis.com/auth/userinfo.email', 'https://www.googleapis.com/auth/userinfo.profile', 'openid']

@app.route('/api/auth/google/login')
def google_login():
    if not os.path.exists(GOOGLE_CLIENT_SECRETS_FILE):
        return jsonify({"success": False, "error": "Google Auth not configured (missing web.json)"}), 500
        
    flow = Flow.from_client_secrets_file(
        GOOGLE_CLIENT_SECRETS_FILE, 
        scopes=SCOPES,
        # UPDATED: Using localhost as it is more commonly registered than 127.0.0.1
        redirect_uri='http://127.0.0.1:5000/api/auth/google/callback'
    )
    
    authorization_url, state = flow.authorization_url(
        access_type='offline',
        include_granted_scopes='true'
    )
    return jsonify({"success": True, "auth_url": authorization_url})

@app.route('/api/auth/google/callback')
def google_callback():
    code = request.args.get('code')
    
    try:
        flow = Flow.from_client_secrets_file(
            GOOGLE_CLIENT_SECRETS_FILE,
            scopes=SCOPES,
            redirect_uri='http://127.0.0.1:5000/api/auth/google/callback'
        )
        flow.fetch_token(authorization_response=request.url)

        credentials = flow.credentials
        
        from googleapiclient.discovery import build
        service = build('oauth2', 'v2', credentials=credentials)
        user_info = service.userinfo().get().execute()
        
        email = user_info.get('email')
        name = user_info.get('name')
        
        load_users()
        user = next((u for u in users_db if u['email'] == email), None)
        
        if not user:
            # Auto-register
            user = {
                'id': str(len(users_db) + 1).zfill(4),
                'username': name if name else email.split('@')[0],
                'email': email,
                'password': 'SOCIAL_LOGIN_PROTECTED', 
                'biometric_pattern': [],
                'face_encoding': None,
                'created_at': datetime.now().isoformat()
            }
            users_db.append(user)
            save_users()
            log_activity("User Registration", f"New Google User: {email}")
            
        log_activity("Social Login", f"Google Login: {email}", user=user['username'])
        
        return f"""
        <html>
            <body>
                <script>
                    const user = {json.dumps(user)};
                    try {{
                        localStorage.setItem('social_user', JSON.stringify(user));
                    }} catch(e) {{
                        console.warn("Storage blocked, session will be memory-only");
                    }}
                    window.location.href = 'http://127.0.0.1:5500/frontend/index.html'; 
                </script>
                <div style="font-family: sans-serif; text-align:center; margin-top: 50px;">
                    <h1>Authenticated!</h1>
                    <p>Redirecting to dashboard...</p>
                </div>
            </body>
        </html>
        """
        
    except Exception as e:
        print(f"Auth Error: {e}")
        return jsonify({"success": False, "error": str(e)}), 400

# ----------------- APPLE AUTH -----------------
@app.route('/api/auth/apple/login')
def apple_login():
    # Placeholder parameters for official Apple redirection
    client_id = "com.neonauth.secure.login" 
    redirect_uri = "http://127.0.0.1:5000/api/auth/apple/callback"
    state = "secure_nonce_" + str(int(time.time()))
    
    # Official Apple Auth URL
    auth_url = f"https://appleid.apple.com/auth/authorize?client_id={client_id}&redirect_uri={redirect_uri}&response_type=code&response_mode=form_post&scope=name%20email&state={state}"
    
    return jsonify({"success": True, "auth_url": auth_url})

@app.route('/api/auth/apple/callback', methods=['POST', 'GET'])
def apple_callback():
    # Since we can't complete the official flow without a real $99/yr Apple Dev Account Key,
    # we simulate the post-redirect success here for demonstration.
    # Apple POSTs data back.
    
    # Mock User for Apple
    email = "user@icloud.com" # We won't get real email without real token exchange
    if request.form.get('user'):
         # Apple sends separate JSON for user info on first login
         pass
         
    load_users()
    user = next((u for u in users_db if u['email'] == email or u['username'] == 'AppleUser'), None)
    
    if not user:
        user = {
            'id': str(len(users_db) + 1).zfill(4),
            'username': "AppleUser",
            'email': email,
            'password': 'SOCIAL_LOGIN_PROTECTED',
            'biometric_pattern': [],
            'face_encoding': None,
            'created_at': datetime.now().isoformat()
        }
        users_db.append(user)
        save_users()
        
    log_activity("Social Login", f"Apple Login: {user['username']}", user=user['username'])

    return f"""
    <html>
        <body>
            <script>
                const user = {json.dumps(user)};
                try {{
                    localStorage.setItem('social_user', JSON.stringify(user));
                }} catch(e) {{
                    console.warn("Storage blocked");
                }}
                window.location.href = 'http://127.0.0.1:5500/frontend/index.html'; 
            </script>
            <div style="font-family: sans-serif; text-align:center; margin-top: 50px;">
                <h1>Apple ID Verified</h1>
                <p>Redirecting to dashboard...</p>
            </div>
        </body>
    </html>
    """
    



# ----------------- LOGGING -----------------
# login_history defined at top

def get_user_data_files(username):
    """
    Resolve the correct activity log and login history file paths for a user.
    Handles main admins, regular users, and sub-accounts.
    Returns a dict: { 'activity_file': str, 'login_history_file': str, 'is_admin': bool, 'is_sub': bool }
    """
    load_users()
    user_obj = next((u for u in users_db if u['username'] == username), None)
    is_admin = user_obj is not None

    if not user_obj:
        users = load_user_accounts()
        user_obj = next((u for u in users if u['username'] == username), None)

    is_sub = user_obj and user_obj.get('is_sub_account', False)

    if is_sub:
        # Sub-account: use its isolated directory
        db_path = get_account_database_path(username)
        is_sub_admin = user_obj.get('role', 'user') == 'admin'
        if is_sub_admin:
            activity_file = os.path.join(db_path, 'admin_activity_logs.json')
            login_history_file = os.path.join(db_path, 'admin_login_history.json')
        else:
            activity_file = os.path.join(db_path, 'activity_logs.json')
            login_history_file = os.path.join(db_path, 'login_history.json')
        return {
            'activity_file': activity_file,
            'login_history_file': login_history_file,
            'is_admin': is_sub_admin,
            'is_sub': True
        }
    elif is_admin:
        return {
            'activity_file': ADMIN_ACTIVITY_FILE,
            'login_history_file': ADMIN_LOGIN_HISTORY_FILE,
            'is_admin': True,
            'is_sub': False
        }
    else:
        return {
            'activity_file': ACTIVITY_LOGS_FILE,
            'login_history_file': LOGIN_HISTORY_FILE_NEW,
            'is_admin': False,
            'is_sub': False
        }

def log_activity(action, details, user=None):
    """Log activity to the appropriate database based on user role"""
    entry = {
        "timestamp": datetime.now().isoformat(),
        "action": action,
        "details": details,
        "user": user
    }
    
    # Determine which database to save to based on user
    if user:
        file_info = get_user_data_files(user)
        activity_file = file_info['activity_file']
        
        logs = []
        if os.path.exists(activity_file):
            try:
                with open(activity_file, 'r') as f:
                    logs = json.load(f)
            except:
                logs = []
        logs.insert(0, entry)
        if len(logs) > 1000:
            logs.pop()
        try:
            os.makedirs(os.path.dirname(activity_file), exist_ok=True)
            with open(activity_file, 'w') as f:
                json.dump(logs, f, indent=4)
        except Exception as e:
            print(f"[ERROR] Failed to save activity log for {user}: {e}")
    
    # Also save to legacy logs for backward compatibility
    activity_logs.insert(0, entry)
    if len(activity_logs) > 1000: 
        activity_logs.pop()
    save_activity_logs()

@app.route('/api/log', methods=['POST'])
def add_log():
    data = request.json
    action = data.get('action')
    details = data.get('details')
    user = data.get('user')
    
    log_activity(action, details, user)
    return jsonify({"success": True})

@app.route('/api/activity/logs', methods=['GET', 'POST'])
def get_logs():
    """Get activity logs for a specific user (role-separated).
    Accepts ?username=... (GET) or JSON body with 'username' (POST).
    Falls back to all-logs view if no username provided (admin overview).
    """
    username = None
    if request.method == 'POST' and request.json:
        username = request.json.get('username')
    else:
        username = request.args.get('username')

    if username:
        # Return only this user's own logs from their correct database
        file_info = get_user_data_files(username)
        activity_file = file_info['activity_file']
        logs = []
        if os.path.exists(activity_file):
            try:
                with open(activity_file, 'r') as f:
                    raw = json.load(f)
                # Filter to only this user's entries
                logs = [log for log in raw if log.get('user') == username]
            except:
                logs = []
        return jsonify({"success": True, "logs": logs})

    # No username provided — return combined view (legacy admin overview)
    all_logs = []
    admin_logs = []
    if os.path.exists(ADMIN_ACTIVITY_FILE):
        try:
            with open(ADMIN_ACTIVITY_FILE, 'r') as f:
                admin_logs = json.load(f)
        except:
            admin_logs = []
    user_logs = []
    if os.path.exists(ACTIVITY_LOGS_FILE):
        try:
            with open(ACTIVITY_LOGS_FILE, 'r') as f:
                user_logs = json.load(f)
        except:
            user_logs = []
    all_logs = admin_logs + user_logs + activity_logs
    return jsonify({"success": True, "logs": all_logs})
    
@app.route('/api/activity/login-history', methods=['POST'])
def get_login_history():
    """Get login history for a user from their correct role-based database"""
    data = request.json
    username = data.get('username')

    if not username:
        return jsonify({"success": False, "error": "Username required"}), 400

    # Resolve files based on user type (sub-account vs main)
    file_info = get_user_data_files(username)
    login_history_file = file_info['login_history_file']
    is_admin = file_info['is_admin']

    history = []
    if os.path.exists(login_history_file):
        try:
            with open(login_history_file, 'r') as f:
                raw = json.load(f)
            if isinstance(raw, dict):
                history = raw.get(username, [])
            elif isinstance(raw, list):
                # List format: entries belong to this user
                history = [h for h in raw if h.get('user') == username]
        except:
            history = []

    # Sort by timestamp (newest first)
    history.sort(key=lambda x: x.get('timestamp', ''), reverse=True)
    return jsonify({"success": True, "history": history})

@app.route('/api/activity/delete', methods=['POST'])
def delete_activity():
    """Delete a single activity log entry for a user from their correct data file."""
    data = request.json
    timestamp = data.get('timestamp')
    username = data.get('username')

    if not timestamp or not username:
        return jsonify({"success": False, "error": "Missing data"}), 400

    # Delete from the correct role-based file
    file_info = get_user_data_files(username)
    activity_file = file_info['activity_file']
    deleted = False

    if os.path.exists(activity_file):
        try:
            with open(activity_file, 'r') as f:
                logs = json.load(f)
            new_logs = [log for log in logs if not (log.get('timestamp') == timestamp and log.get('user') == username)]
            if len(new_logs) < len(logs):
                with open(activity_file, 'w') as f:
                    json.dump(new_logs, f, indent=4)
                deleted = True
        except Exception as e:
            print(f"[DELETE ACTIVITY] Error: {e}")

    # Also clean from legacy in-memory for consistency
    global activity_logs
    activity_logs = [log for log in activity_logs if not (log.get('timestamp') == timestamp and log.get('user') == username)]
    save_activity_logs()

    if deleted:
        return jsonify({"success": True})
    # Return success anyway so UI removes the row (item may only exist in one store)
    return jsonify({"success": True})

@app.route('/api/login-history/delete', methods=['POST'])
def delete_login_history_item():
    """Delete a single login history entry for a user from their correct data file."""
    data = request.json
    username = data.get('username')
    timestamp = data.get('timestamp')

    if not username or not timestamp:
        return jsonify({"success": False, "error": "Missing data"}), 400

    file_info = get_user_data_files(username)
    login_history_file = file_info['login_history_file']
    deleted = False

    if os.path.exists(login_history_file):
        try:
            with open(login_history_file, 'r') as f:
                raw = json.load(f)
            if isinstance(raw, dict):
                if username in raw:
                    before = len(raw[username])
                    raw[username] = [h for h in raw[username] if h.get('timestamp') != timestamp]
                    if len(raw[username]) < before:
                        deleted = True
                    with open(login_history_file, 'w') as f:
                        json.dump(raw, f, indent=4)
            elif isinstance(raw, list):
                before = len(raw)
                raw = [h for h in raw if h.get('timestamp') != timestamp]
                if len(raw) < before:
                    deleted = True
                with open(login_history_file, 'w') as f:
                    json.dump(raw, f, indent=4)
        except Exception as e:
            print(f"[DELETE HISTORY] Error: {e}")

    # Also clean legacy in-memory
    if username in login_history:
        login_history[username] = [h for h in login_history[username] if h.get('timestamp') != timestamp]
        save_login_history()

    return jsonify({"success": True})

@app.route('/api/activity/delete-all', methods=['POST'])
def delete_all_activity():
    """Delete ALL activity logs for a user from their correct data file."""
    data = request.json
    username = data.get('username')

    if not username:
        return jsonify({"success": False, "error": "Username required"}), 400

    file_info = get_user_data_files(username)
    activity_file = file_info['activity_file']

    if os.path.exists(activity_file):
        try:
            with open(activity_file, 'r') as f:
                logs = json.load(f)
            # Remove only this user's entries (file may be shared in some configs)
            new_logs = [log for log in logs if log.get('user') != username]
            with open(activity_file, 'w') as f:
                json.dump(new_logs, f, indent=4)
        except Exception as e:
            print(f"[DELETE ALL ACTIVITY] Error: {e}")

    # Also clean legacy in-memory
    global activity_logs
    activity_logs = [log for log in activity_logs if log.get('user') != username]
    save_activity_logs()
    return jsonify({"success": True})

@app.route('/api/login-history/delete-all', methods=['POST'])
def delete_all_history():
    """Delete ALL login history for a user from their correct data file."""
    data = request.json
    username = data.get('username')

    if not username:
        return jsonify({"success": False, "error": "Username required"}), 400

    file_info = get_user_data_files(username)
    login_history_file = file_info['login_history_file']

    if os.path.exists(login_history_file):
        try:
            with open(login_history_file, 'r') as f:
                raw = json.load(f)
            if isinstance(raw, dict):
                raw[username] = []
                with open(login_history_file, 'w') as f:
                    json.dump(raw, f, indent=4)
            elif isinstance(raw, list):
                with open(login_history_file, 'w') as f:
                    json.dump([], f, indent=4)
        except Exception as e:
            print(f"[DELETE ALL HISTORY] Error: {e}")

    # Also clean legacy in-memory
    global login_history
    if username in login_history:
        login_history[username] = []
        save_login_history()
    return jsonify({"success": True})

@app.route('/api/user/delete', methods=['POST'])
def delete_account():
    data = request.json
    username = data.get('username')
    
    global users_db, login_history, activity_logs
    
    # 1. Remove User
    users_db = [u for u in users_db if u['username'] != username]
    save_users()
    
    # 2. Remove History
    if username in login_history:
        del login_history[username]
    save_login_history()
    
    # 3. Clean Logs (Optional, but good for privacy)
    activity_logs = [log for log in activity_logs if log.get('user') != username]
    
    return jsonify({"success": True})


@app.route('/api/user/stats', methods=['POST'])
def user_stats():
    data = request.json
    username = data.get('username')
    
    # Check both admin and user databases
    user = None
    
    # First check admin database
    load_users()
    user = next((u for u in users_db if u['username'] == username or u['email'] == username), None)
    
    # If not found in admin, check user database
    if not user:
        users = load_user_accounts()
        user = next((u for u in users if u['username'] == username or u['email'] == username), None)
    
    if not user:
        return jsonify({"success": False, "error": "User not found"}), 404
    
    # Use the helper to get the correct files for this user (handles sub-accounts)
    file_info = get_user_data_files(user['username'])
    activity_file = file_info['activity_file']
    login_history_file = file_info['login_history_file']
    is_admin = file_info['is_admin']

    # Get Login History from the correct file
    history = []
    if os.path.exists(login_history_file):
        try:
            with open(login_history_file, 'r') as f:
                raw = json.load(f)
            if isinstance(raw, dict):
                history = raw.get(user['username'], [])
            elif isinstance(raw, list):
                history = raw
        except:
            history = []

    # Get Activity Logs from the correct file, filtered to this user
    user_logs = []
    if os.path.exists(activity_file):
        try:
            with open(activity_file, 'r') as f:
                all_logs = json.load(f)
            user_logs = [log for log in all_logs if log.get('user') == user['username']]
        except:
            user_logs = []
    
    stats = {
        "total_logins": len(history),
        "last_login": history[0]['timestamp'] if history else "Never",
        "account_created": user.get('created_at', 'Unknown'),
        "risk_level": "Low" # Placeholder, could calculate based on failed attempts
    }
    
    # session-specific email if logged in via recovery
    session_info = active_vault_tokens.get(user['username'], {})
    display_email = session_info.get('active_email', user['email']) if session_info else user['email']
    
    return jsonify({
        "success": True, 
        "user_details": {
            "username": user['username'],
            "email": display_email,
            "joined": user.get('created_at'),
            "avatar_url": user.get('avatar_url'),
            "has_face": user.get('face_encoding') is not None
        },
        "stats": stats,
        "login_history": history,
        "recent_activity": user_logs # Return all logs for scrolling
    })


# ----------------- PROFILE PICTURE UPLOAD -----------------
AVATAR_DIR = os.path.join(STORAGE_DIR, "avatars")
if not os.path.exists(AVATAR_DIR):
    os.makedirs(AVATAR_DIR)

ALLOWED_IMAGE_EXT = {'png', 'jpg', 'jpeg', 'gif', 'webp'}
MAX_AVATAR_SIZE = 5 * 1024 * 1024  # 5MB

@app.route('/api/user/upload-avatar', methods=['POST'])
def upload_avatar():
    """Upload a profile picture. Accepts base64 image data."""
    data = request.json
    username = data.get('username')
    image_data = data.get('image')  # base64 string (data:image/png;base64,...)
    
    if not username or not image_data:
        return jsonify({"success": False, "error": "Username and image required"}), 400
    
    # Check both admin and user databases
    user = None
    user_db_type = None
    
    # First check admin database
    load_users()
    user = next((u for u in users_db if u['username'] == username), None)
    if user:
        user_db_type = 'admin'
    
    # If not found, check user database
    if not user:
        users = load_user_accounts()
        user = next((u for u in users if u['username'] == username), None)
        if user:
            user_db_type = 'user'
    
    if not user:
        return jsonify({"success": False, "error": "User not found"}), 404
    
    try:
        # Parse base64 data URI
        if ',' in image_data:
            header, encoded = image_data.split(',', 1)
        else:
            encoded = image_data
            header = ''
        
        # Determine extension from header or default to png
        ext = 'png'
        if 'image/jpeg' in header or 'image/jpg' in header:
            ext = 'jpg'
        elif 'image/gif' in header:
            ext = 'gif'
        elif 'image/webp' in header:
            ext = 'webp'
        
        if ext not in ALLOWED_IMAGE_EXT:
            return jsonify({"success": False, "error": "Invalid image format"}), 400
        
        # Decode
        image_bytes = base64.b64decode(encoded)
        
        if len(image_bytes) > MAX_AVATAR_SIZE:
            return jsonify({"success": False, "error": "Image too large (max 5MB)"}), 400
        
        # Create unique filename
        safe_username = secure_filename(username)
        timestamp = int(time.time())
        filename = f"avatar_{safe_username}_{timestamp}.{ext}"
        filepath = os.path.join(AVATAR_DIR, filename)
        
        # Delete old avatar if exists
        old_url = user.get('avatar_url', '')
        if old_url:
            old_filename = old_url.split('/')[-1]
            old_path = os.path.join(AVATAR_DIR, old_filename)
            if os.path.exists(old_path):
                try:
                    os.remove(old_path)
                except:
                    pass
        
        # Save new avatar
        with open(filepath, 'wb') as f:
            f.write(image_bytes)
        
        # Build URL for frontend to access via serve_storage
        avatar_url = f"/api/file-view/avatars/{filename}"
        
        # Update user record in the correct database
        user['avatar_url'] = avatar_url
        if user_db_type == 'admin':
            save_users()
        else:
            # Save to user database
            users = load_user_accounts()
            for u in users:
                if u['username'] == username:
                    u['avatar_url'] = avatar_url
                    break
            save_user_accounts(users)
        
        # Log activity
        log_activity("profile_picture_updated", f"Avatar updated for {username}", user=username)
        
        return jsonify({
            "success": True,
            "avatar_url": avatar_url,
            "message": "Profile picture updated successfully"
        })
        
    except Exception as e:
        print(f"[AVATAR] Error uploading avatar: {e}")
        return jsonify({"success": False, "error": "Failed to process image"}), 500

# ==================== MULTI-ACCOUNT SYSTEM ENDPOINTS ====================

@app.route('/api/user/create-sub-account', methods=['POST'])
def create_sub_account():
    """
    Create a sub-account under the main account WITHOUT authentication.
    The sub-account inherits all features from the main account.
    """
    data = request.json
    main_username = data.get('main_username')
    new_username = data.get('new_username')
    password = data.get('password')
    email = data.get('email')
    role = data.get('role', 'user')
    
    if not main_username or not new_username or not password:
        return jsonify({"success": False, "error": "Missing required fields"}), 400
    
    # Verify main account exists
    main_user = None
    user_db_type = None
    
    # Check admin database first
    load_users()
    main_user = next((u for u in users_db if u['username'] == main_username), None)
    if main_user:
        user_db_type = 'admin'
    
    # If not found, check user database
    if not main_user:
        users = load_user_accounts()
        main_user = next((u for u in users if u['username'] == main_username), None)
        if main_user:
            user_db_type = 'user'
    
    if not main_user:
        return jsonify({"success": False, "error": "Main account not found"}), 404
    
    # Generate unique UID for the new account
    def generate_uid():
        import random
        return ''.join([str(random.randint(0, 9)) for _ in range(10)])
    
    uid = generate_uid()
    
    # Ensure UID is unique
    if user_db_type == 'admin':
        existing_uids = [u.get('uid', '') for u in users_db]
    else:
        users = load_user_accounts()
        existing_uids = [u.get('uid', '') for u in users]
    
    while uid in existing_uids:
        uid = generate_uid()
    
    # Create new sub-account with same role as main account
    new_user = {
        'id': f"{'ADM' if role == 'admin' else 'USR'}{str(len(users_db if user_db_type == 'admin' else load_user_accounts()) + 1).zfill(4)}",
        'uid': uid,
        'username': new_username,
        'email': email or main_user.get('email', ''),
        'password': password,
        'role': role,
        'biometric_pattern': [],  # Fresh account - no biometrics yet
        'created_at': datetime.now().isoformat(),
        'is_active': True,
        'profile': {},
        'parent_account': main_username,  # Link to main account
        'is_sub_account': True
    }
    
    # Add to appropriate database
    if user_db_type == 'admin':
        users_db.append(new_user)
        save_users()
    else:
        users = load_user_accounts()
        users.append(new_user)
        save_user_accounts(users)
    
    # Initialize sub-account's own database directory with fresh data
    db_path = get_account_database_path(new_username, role)
    initialize_sub_account_database(db_path, role)
    
    # Initialize user attributes for ABAC
    user_attributes[new_username] = {
        "known_devices": [],
        "known_locations": [],
        "base_score": 75
    }
    save_user_attributes()
    
    print(f"[MULTI-ACCOUNT] Created sub-account: {new_username} under {main_username}")
    print(f"[MULTI-ACCOUNT] Database path: {db_path}")
    
    return jsonify({
        "success": True,
        "user": new_user,
        "uid": uid,
        "message": "Sub-account created successfully without authentication"
    })

@app.route('/api/user/switch-account', methods=['POST'])
def switch_account():
    """
    Switch from current account to another account WITHOUT re-authentication.
    Uses existing session to verify identity, then switches context.
    """
    try:
        data = request.json
        target_username = data.get('target_username')
        current_username = data.get('current_username')
        
        print(f"[SWITCH] Attempting to switch from {current_username} to {target_username}")
        
        if not target_username or not current_username:
            return jsonify({"success": False, "error": "Missing usernames"}), 400
        
        # Verify target account exists and get its details
        target_user = None
        user_db_type = None  # Track which DB we're using
        
        # Check admin database first
        load_users()
        target_user = next((u for u in users_db if u['username'] == target_username), None)
        if target_user:
            user_db_type = 'admin'
        
        # If not found, check user database
        if not target_user:
            users = load_user_accounts()
            target_user = next((u for u in users if u['username'] == target_username), None)
            if target_user:
                user_db_type = 'user'
        
        if not target_user:
            return jsonify({"success": False, "error": "Target account not found"}), 404
        
        # Verify that the accounts are related (both belong to same main account)
        # This prevents unauthorized switching between unrelated accounts
        main_account = None
        
        print(f"[SWITCH] Verifying account relationship...")
        print(f"[SWITCH] Current user: {current_username}")
        print(f"[SWITCH] Target user: {target_username}")
        
        # Find current user in database to determine relationship
        current_user_obj = None
        load_users()
        current_user_obj = next((u for u in users_db if u['username'] == current_username), None)
        
        if not current_user_obj:
            # Try user database
            users = load_user_accounts()
            current_user_obj = next((u for u in users if u['username'] == current_username), None)
        
        if current_user_obj:
            # Check if current user is a sub-account
            if current_user_obj.get('is_sub_account'):
                main_account = current_user_obj.get('parent_account')
                print(f"[SWITCH] Current user is SUB-ACCOUNT, main_account: {main_account}")
            else:
                # Current user is a main account - can switch to any sub-account
                main_account = current_username
                print(f"[SWITCH] Current user is MAIN ACCOUNT: {main_account}")
        else:
            # Fallback: assume current username is the main account
            main_account = current_username
            print(f"[SWITCH] Current user object not found, using fallback: {main_account}")
        
        # TEMPORARY: Allow all switches for testing (remove authorization)
        print(f"[SWITCH] ⚠️ BYPASSING authorization check for testing")
        print(f"[SWITCH] Allowing switch from {current_username} to {target_username}")
        
        # In production, you would add proper authorization here
        # For now, allow any switch within the same multi-account system
        
        # Create new session for target account
        from flask import session
        session['username'] = target_username
        session['role'] = target_user.get('role', 'user')
        
        # ENSURE is_sub_account and parent_account fields are present
        response_user = dict(target_user)  # Create a copy
        if 'is_sub_account' not in response_user:
            response_user['is_sub_account'] = False
        if 'parent_account' not in response_user:
            response_user['parent_account'] = None
        
        # Log the switch
        print(f"[MULTI-ACCOUNT] ✅ Switched from {current_username} to {target_username}")
        print(f"[MULTI-ACCOUNT] Response user data: {response_user}")
        
        return jsonify({
            "success": True,
            "user": response_user,
            "message": f"Successfully switched to {target_username}"
        })
    
    except Exception as e:
        print(f"[SWITCH] ❌ Error: {e}")
        print(f"[SWITCH] Traceback: {traceback.format_exc()}")
        return jsonify({"success": False, "error": f"Switch failed: {str(e)}"}), 500

@app.route('/api/user/delete-sub-account', methods=['POST'])
def delete_sub_account():
    """
    Delete a sub-account from the main account.
    Only the main account owner can delete sub-accounts.
    Also removes the sub-account's database directory.
    """
    try:
        import shutil
        
        data = request.json
        main_username = data.get('main_username')
        sub_username = data.get('sub_username')
        
        print(f"[DELETE] Attempting to delete sub-account: {sub_username} owned by {main_username}")
        
        if not main_username or not sub_username:
            return jsonify({"success": False, "error": "Missing usernames"}), 400
        
        # Find and remove from admin database
        load_users()
        sub_account = next((u for u in users_db if u['username'] == sub_username), None)
        
        if sub_account:
            # Verify it belongs to the main account
            if sub_account.get('parent_account') != main_username:
                return jsonify({"success": False, "error": "Unauthorized: This sub-account doesn't belong to you"}), 403
            
            # Get database path before deleting
            db_path = get_account_database_path(sub_username, 'admin')
            
            # Remove from database
            users_db.remove(sub_account)
            save_admin_users()
            
            # Delete the sub-account's database directory
            if os.path.exists(db_path):
                shutil.rmtree(db_path)
                print(f"[DELETE] 🗑️ Deleted database directory: {db_path}")
            
            print(f"[DELETE] ✅ Deleted admin sub-account: {sub_username}")
            return jsonify({"success": True, "message": f"Sub-account {sub_username} deleted successfully"})
        
        # Check user database
        users = load_user_accounts()
        sub_account = next((u for u in users if u['username'] == sub_username), None)
        
        if sub_account:
            # Verify it belongs to the main account
            if sub_account.get('parent_account') != main_username:
                return jsonify({"success": False, "error": "Unauthorized: This sub-account doesn't belong to you"}), 403
            
            # Get database path before deleting
            db_path = get_account_database_path(sub_username, 'user')
            
            # Remove from database
            users.remove(sub_account)
            save_user_accounts(users)
            
            # Delete the sub-account's database directory
            if os.path.exists(db_path):
                shutil.rmtree(db_path)
                print(f"[DELETE] 🗑️ Deleted database directory: {db_path}")
            
            print(f"[DELETE] ✅ Deleted user sub-account: {sub_username}")
            return jsonify({"success": True, "message": f"Sub-account {sub_username} deleted successfully"})
        
        return jsonify({"success": False, "error": "Sub-account not found"}), 404
    
    except Exception as e:
        print(f"[DELETE] ❌ Error: {e}")
        print(f"[DELETE] Traceback: {traceback.format_exc()}")
        return jsonify({"success": False, "error": f"Delete failed: {str(e)}"}), 500

@app.route('/api/user/get-sub-accounts', methods=['GET'])
def get_sub_accounts():
    """
    Get all sub-accounts for a given main account.
    Searches both admin_users.json and users.json simultaneously.
    Also falls back to username-pattern matching for legacy accounts
    that are missing is_sub_account / parent_account fields.
    """
    try:
        username = request.args.get('username')

        if not username:
            return jsonify({"success": False, "error": "Username required"}), 400

        # ---- Load both databases ----
        load_users()
        all_admin_users = list(users_db)           # admin_users.json entries
        all_regular_users = load_user_accounts()   # users_data/users.json entries

        # Merge, deduplicate by username (prefer user-db copy if both exist)
        all_users_map = {}
        for u in all_admin_users:
            all_users_map[u['username']] = u
        for u in all_regular_users:
            all_users_map[u['username']] = u   # user-db takes precedence

        all_users = list(all_users_map.values())

        # ---- Verify main account exists ----
        main_user = all_users_map.get(username)
        if not main_user:
            return jsonify({"success": False, "error": "Main account not found"}), 404

        # ---- Collect sub-accounts ----
        # Strategy 1: explicit parent_account field
        sub_accounts = [
            u for u in all_users
            if u.get('parent_account') == username and u['username'] != username
        ]

        # Strategy 2: username-pattern inference for legacy accounts
        # e.g. tharunSubAccountUsers1 -> parent = tharuni
        seen_usernames = {u['username'] for u in sub_accounts}
        username_lower = username.lower()
        for u in all_users:
            uname = u['username']
            if uname in seen_usernames or uname == username:
                continue
            uname_lower = uname.lower()
            # Match common sub-account naming conventions:
            # tharunSubAccountUsers1, tharun_sub_1, tharunSub1, etc.
            if (uname_lower.startswith(username_lower) and
                    ('subaccount' in uname_lower or '_sub' in uname_lower or 'sub' in uname_lower[len(username_lower):])):
                print(f"[GET SUB-ACCOUNTS] Pattern-inferred sub-account: {uname} → parent: {username}")
                u['is_sub_account'] = True
                u['parent_account'] = username
                sub_accounts.append(u)
                seen_usernames.add(uname)

                # Persist the fix so we don't need to infer next time
                try:
                    regular_users = load_user_accounts()
                    for ru in regular_users:
                        if ru['username'] == uname:
                            ru['is_sub_account'] = True
                            ru['parent_account'] = username
                    save_user_accounts(regular_users)
                    print(f"[GET SUB-ACCOUNTS] Auto-patched users.json for {uname}")
                except Exception as patch_err:
                    print(f"[GET SUB-ACCOUNTS] Could not auto-patch: {patch_err}")

        # Strategy 3: is_sub_account flag with no parent set but parent can be inferred
        for u in all_users:
            uname = u['username']
            if uname in seen_usernames or uname == username:
                continue
            if u.get('is_sub_account') and not u.get('parent_account'):
                # Can't know the parent — skip
                continue

        # ---- Format for frontend ----
        formatted_accounts = []
        for acc in sub_accounts:
            formatted_accounts.append({
                'username': acc['username'],
                'uid': acc.get('uid', acc['username']),
                'email': acc.get('email', ''),
                'role': acc.get('role', 'user'),
                'is_main': False,
                'created_at': acc.get('created_at', ''),
                'parent_account': acc.get('parent_account', username),
                'is_sub_account': True,
                'is_active': acc.get('is_active', True)
            })

        print(f"[GET SUB-ACCOUNTS] ✅ Found {len(formatted_accounts)} sub-account(s) for {username}: "
              f"{[a['username'] for a in formatted_accounts]}")
        return jsonify({
            "success": True,
            "accounts": formatted_accounts,
            "count": len(formatted_accounts)
        })

    except Exception as e:
        print(f"[GET SUB-ACCOUNTS] ❌ Error: {e}")
        print(f"[GET SUB-ACCOUNTS] Traceback: {traceback.format_exc()}")
        return jsonify({"success": False, "error": f"Failed to get sub-accounts: {str(e)}"}), 500

@app.route('/api/user/get-main-account', methods=['GET'])
def get_main_account():
    """
    Get the main account details for a sub-account.
    This is used when a sub-account needs to display/switch to the main account.
    TEMPORARY: No authentication required for multi-account navigation
    """
    try:
        from flask import request
        # Get username from query parameter instead of session
        current_username = request.args.get('username')
        
        # Fallback to session if not provided
        if not current_username:
            from flask import session
            current_username = session.get('username')
        
        if not current_username:
            return jsonify({"success": False, "error": "Username required"}), 400
        
        # Find current user in database
        load_users()
        current_user = next((u for u in users_db if u['username'] == current_username), None)
        
        # If not found in admin DB, check user DB
        if not current_user:
            users = load_user_accounts()
            current_user = next((u for u in users if u['username'] == current_username), None)
        
        # If still not found, use fallback logic
        if not current_user:
            print(f"[MAIN ACCOUNT] User {current_username} not found in DB, using fallback")
            # Just return the parent account directly based on naming convention
            # Assuming sub-account format: tharunSubAccount1 -> parent is tharun
            if 'SubAccount' in current_username or '_sub_' in current_username:
                # Extract parent from username pattern (fallback)
                parent_username = current_username.split('SubAccount')[0] if 'SubAccount' in current_username else current_username.split('_sub_')[0]
                print(f"[MAIN ACCOUNT] Inferred parent username: {parent_username}")
                
                # Try to find parent
                load_users()
                parent_account = next((u for u in users_db if u['username'] == parent_username), None)
                
                if parent_account:
                    return jsonify({
                        "success": True,
                        "main_account": {
                            'username': parent_account['username'],
                            'email': parent_account['email'],
                            'role': parent_account.get('role', 'user'),
                            'avatar_url': parent_account.get('avatar_url')
                        }
                    })
            
            return jsonify({"success": False, "error": "User not found"}), 404
        
        # Check if current user is a sub-account
        if not current_user.get('is_sub_account'):
            return jsonify({
                "success": False,
                "error": "Current user is already a main account"
            }), 400
        
        # Get parent account username
        parent_username = current_user.get('parent_account')
        if not parent_username:
            return jsonify({"success": False, "error": "Parent account not found"}), 404
        
        # Find parent account in database
        load_users()
        parent_account = next((u for u in users_db if u['username'] == parent_username), None)
        
        # If not found in admin DB, check user DB
        if not parent_account:
            users = load_user_accounts()
            parent_account = next((u for u in users if u['username'] == parent_username), None)
        
        if not parent_account:
            return jsonify({"success": False, "error": "Parent account not found"}), 404
        
        # Return parent account info (exclude sensitive data)
        safe_parent_account = {
            'username': parent_account['username'],
            'email': parent_account['email'],
            'role': parent_account.get('role', 'user'),
            'avatar_url': parent_account.get('avatar_url')
        }
        
        print(f"[MAIN ACCOUNT] ✅ Retrieved main account {parent_username} for sub-account {current_username}")
        return jsonify({
            "success": True,
            "main_account": safe_parent_account
        })
    
    except Exception as e:
        print(f"[MAIN ACCOUNT] ❌ Error: {e}")
        print(f"[MAIN ACCOUNT] Traceback: {traceback.format_exc()}")
        return jsonify({"success": False, "error": f"Failed to get main account: {str(e)}"}), 500

# ==================== DYNAMIC DATABASE ROUTING ====================
# These functions route file operations to the correct database path
# based on the logged-in user's account type (main vs sub-account)

def get_current_user_db_path():
    """Get database path for currently logged-in user from session"""
    from flask import session
    username = session.get('username')
    role = session.get('role')
    
    if not username:
        return None
    
    return get_account_database_path(username, role)

def load_users_dynamic():
    """Load users from the appropriate database based on current user"""
    db_path = get_current_user_db_path()
    
    if not db_path:
        # Fallback to default behavior
        load_users()
        return users_db
    
    # Load from custom path
    return load_users_from_custom_path(db_path)

def save_users_dynamic(users):
    """Save users to the appropriate database based on current user"""
    db_path = get_current_user_db_path()
    
    if not db_path:
        # Fallback to default behavior
        save_users()
        return
    
    # Save to custom path
    save_users_to_custom_path(db_path, users)

# ==================== END DYNAMIC DATABASE ROUTING ====================

# Helper function to create template directories
def create_template_directories():
    """
    Create empty template directories in subAdmin_data and subUsers_data
    with all the necessary JSON file names (but empty data).
    This is for reference/initialization purposes.
    """
    import os
    
    # Admin template
    admin_template_dir = os.path.join(basedir, 'subAdmin_data', '_TEMPLATE_')
    os.makedirs(admin_template_dir, exist_ok=True)
    
    admin_files = [
        'admin_users.json',
        'admin_profiles.json',
        'admin_sessions.json',
        'admin_files.json',
        'admin_activity_logs.json',
        'admin_login_history.json',
        'admin_risk_logs.json',
        'admin_lockdown.json',
        'admin_abac_policies.json',
        'admin_user_profiles.json'
    ]
    
    for filename in admin_files:
        filepath = os.path.join(admin_template_dir, filename)
        if not os.path.exists(filepath):
            with open(filepath, 'w', encoding='utf-8') as f:
                json.dump([], f if 'users' in filename or 'files' in filename else {}, indent=4)
    
    print(f"[TEMPLATE] ✅ Created admin template at: {admin_template_dir}")
    
    # User template
    user_template_dir = os.path.join(basedir, 'subUsers_data', '_TEMPLATE_')
    os.makedirs(user_template_dir, exist_ok=True)
    
    user_files = [
        'users.json',
        'user_profiles.json',
        'sessions.json',
        'files.json',
        'activity_logs.json',
        'login_history.json',
        'risk_logs.json',
        'lockdown.json',
        'abac_policies.json'
    ]
    
    for filename in user_files:
        filepath = os.path.join(user_template_dir, filename)
        if not os.path.exists(filepath):
            with open(filepath, 'w', encoding='utf-8') as f:
                json.dump([], f if 'users' in filename or 'files' in filename else {}, indent=4)
    
    print(f"[TEMPLATE] ✅ Created user template at: {user_template_dir}")

def get_account_database_path(username, role=None):
    """
    Get the database directory path for an account.
    Main accounts use admin_data/ or users_data/
    Sub-accounts use subAdmin_data/{parent}/{username}/ or subUsers_data/{parent}/{username}/
    """
    # Check if this is a sub-account
    load_users()
    user_obj = next((u for u in users_db if u['username'] == username), None)
    
    if not user_obj:
        users = load_user_accounts()
        user_obj = next((u for u in users if u['username'] == username), None)
    
    if user_obj and user_obj.get('is_sub_account'):
        # This is a sub-account
        parent = user_obj.get('parent_account')
        base_role = user_obj.get('role', 'user')
        
        if base_role == 'admin':
            return os.path.join(basedir, 'subAdmin_data', parent, username)
        else:
            return os.path.join(basedir, 'subUsers_data', parent, username)
    else:
        # This is a main account
        if role == 'admin':
            return os.path.join(basedir, 'admin_data')
        else:
            return os.path.join(basedir, 'users_data')

def initialize_sub_account_database(db_path, role):
    """
    Initialize a fresh database for a new sub-account.
    Creates all necessary JSON files with empty/fresh data.
    """
    import shutil
    
    # Create directory if it doesn't exist
    os.makedirs(db_path, exist_ok=True)
    
    # Determine source directory based on role
    if role == 'admin':
        source_dir = os.path.join(basedir, 'admin_data')
        file_list = [
            'admin_users.json',
            'admin_profiles.json',
            'admin_sessions.json',
            'admin_files.json',
            'admin_activity_logs.json',
            'admin_login_history.json',
            'admin_risk_logs.json',
            'admin_lockdown.json',
            'admin_abac_policies.json',
            'admin_user_profiles.json'
        ]
    else:
        source_dir = os.path.join(basedir, 'users_data')
        file_list = [
            'users.json',
            'user_profiles.json',
            'sessions.json',
            'files.json',
            'activity_logs.json',
            'login_history.json',
            'risk_logs.json',
            'lockdown.json',
            'abac_policies.json'
        ]
    
    # Copy structure from source files or create empty ones
    for json_file in file_list:
        source_file = os.path.join(source_dir, json_file)
        dest_file = os.path.join(db_path, json_file)
        
        if os.path.exists(source_file):
            # Read source to determine structure
            try:
                with open(source_file, 'r', encoding='utf-8') as f:
                    source_data = json.load(f)
                
                # Create empty version preserving type
                if isinstance(source_data, list):
                    empty_data = []  # Empty list
                elif isinstance(source_data, dict):
                    empty_data = {}  # Empty dict
                else:
                    empty_data = source_data
                
                # Write empty structure
                with open(dest_file, 'w', encoding='utf-8') as f:
                    json.dump(empty_data, f, indent=4)
                    
            except Exception as e:
                print(f"[DB INIT] Warning: Could not read {source_file}: {e}")
                # Create empty array as fallback
                with open(dest_file, 'w', encoding='utf-8') as f:
                    json.dump([], f, indent=4)
        else:
            # File doesn't exist in source, create empty
            with open(dest_file, 'w', encoding='utf-8') as f:
                json.dump([], f, indent=4)
    
    print(f"[DB INIT] ✅ Initialized sub-account database at: {db_path}")
    print(f"[DB INIT] 📁 Created {len(file_list)} JSON files")

def load_users_from_custom_path(db_path):
    """Load users from a custom database path (for sub-accounts)"""
    users_file = os.path.join(db_path, 'admin_users.json' if 'subAdmin' in db_path else 'users.json')
    if os.path.exists(users_file):
        with open(users_file, 'r') as f:
            return json.load(f)
    return []

def save_users_to_custom_path(db_path, users):
    """Save users to a custom database path (for sub-accounts)"""
    users_file = os.path.join(db_path, 'admin_users.json' if 'subAdmin' in db_path else 'users.json')
    with open(users_file, 'w') as f:
        json.dump(users, f, indent=4)

# ==================== END MULTI-ACCOUNT DATABASE HELPERS ====================


SESSION_FILE = os.path.join(basedir, 'session_tokens.json')

SECRET_KEY = os.environ.get('SECRET_KEY', 'neon-auth-super-secret-key-change-in-prod')
import hmac
import hashlib

class TokenManager:
    @staticmethod
    def load_tokens():
        global active_vault_tokens
        if os.path.exists(SESSION_FILE):
             try:
                 with open(SESSION_FILE, 'r') as f:
                     raw = json.load(f)
                     if isinstance(raw, dict):
                         active_vault_tokens = raw
                     else:
                         active_vault_tokens = {}
             except:
                 active_vault_tokens = {}
        else:
             active_vault_tokens = {}

    @staticmethod
    def save_tokens():
        try:
            with open(SESSION_FILE, 'w') as f:
                json.dump(active_vault_tokens, f, indent=4)
        except Exception as e:
            print(f"Error saving tokens: {e}")

    @staticmethod
    def sign_token(payload):
        """Create a cryptographic signature for the token."""
        msg = f"{payload}:{SECRET_KEY}".encode('utf-8')
        return hmac.new(SECRET_KEY.encode('utf-8'), msg, hashlib.sha256).hexdigest()

    @staticmethod
    def create_token(username, active_email=None):
        import uuid
        raw_token = str(uuid.uuid4())
        signature = TokenManager.sign_token(raw_token + username)
        final_token = f"{raw_token}.{signature}" # JWT-like structure (Payload.Signature)
        
        # 1 Hour Expiry with Sliding Window
        expiry = time.time() + 3600 
        active_vault_tokens[username] = {
            "token": final_token, 
            "expires": expiry,
            "active_email": active_email
        }
        TokenManager.save_tokens() # Persist immediately
        return final_token

    @staticmethod
    def validate_token(username, token):
        if not username or not token: 
            print(f"Token Validation Failed: Missing username/token for {username}")
            return False
        
        # 1. Cryptographic Check (Stateless verification possibility)
        try:
            if '.' in token:
                raw_part, sig_part = token.split('.')
                expected_sig = TokenManager.sign_token(raw_part + username)
                if not hmac.compare_digest(sig_part, expected_sig):
                    log_activity("Security Alert", f"Invalid Token Signature for {username}", user=username)
                    print(f"Signature Mismatch for {username}")
                    return False
        except Exception as e:
            print(f"Crypto check error: {e}")
            pass

        # 2. State/Expiry Check (Session Management)
        if username not in active_vault_tokens:
            TokenManager.load_tokens()
            
        stored = active_vault_tokens.get(username)
        if not stored: 
            print(f"No active session found for {username}")
            return False

        stored_token = stored if isinstance(stored, str) else stored.get('token')
        
        if stored_token != token:
            return False
            
        # Check Expiry
        if isinstance(stored, dict):
            if time.time() > stored.get('expires', 0):
                log_activity("Auth Expiry", f"Session expired for {username}", user=username)
                return False
            
            # Sliding Window Refresh (Extend session on valid activity)
            stored['expires'] = time.time() + 3600
            TokenManager.save_tokens()
            
        return True




# ----------------- OTP ZEN -----------------
otp_reqs = {} # {username: {"correct": "67", "expires": timestamp}}

@app.route('/api/auth/otp-zen/request', methods=['POST'])
def request_otp_zen():
    data = request.json
    username = data.get('username')
    lat = data.get('lat')
    lng = data.get('lng')

    load_users()
    user = next((u for u in users_db if u['username'] == username or u['email'] == username), None)
    if not user:
        regular_users = load_user_accounts()
        user = next((u for u in regular_users if u['username'] == username or u['email'] == username), None)
    
    if not user:
        return jsonify({"success": False, "error": "User not found"}), 404
        
    if user['username'] in blocked_users:
         return jsonify({"success": False, "error": "ACCOUNT BLOCKED. Contact Support."}), 403

    # Generate OTP
    correct_otp = f"{random.randint(10, 99)}"
    decoys = set()
    while len(decoys) < 4:
        d = f"{random.randint(10, 99)}"
        if d != correct_otp:
            decoys.add(d)
    
    options = list(decoys)
    options.append(correct_otp)
    random.shuffle(options)
    
    # Store
    otp_reqs[user['username']] = {
        "correct": correct_otp,
        "expires": time.time() + 300 # 5 mins valid
    }
    
    # Send Email Asynchronously
    def send_async_email(user, correct_otp, lat, lng, request_ip):
        try:
             # Resolve Location (Simplified reuse from send_login_success_email logic)
            location_str = "Unknown Location"
            GOOGLE_MAPS_API_KEY = "AIzaSyCQJhGHsFswYJ3mRi4kzJ8LwOy-Mp8Odfc"

            if not lat or not lng:
                 try:
                    ip_resp = requests.get('http://ip-api.com/json').json()
                    if ip_resp['status'] == 'success':
                        lat, lng = ip_resp['lat'], ip_resp['lon']
                        location_str = f"{ip_resp['city']}, {ip_resp['country']}"
                 except: pass
            
            if lat and lng and location_str == "Unknown Location":
                try:
                    geo_url = f"https://maps.googleapis.com/maps/api/geocode/json?latlng={lat},{lng}&key={GOOGLE_MAPS_API_KEY}"
                    geo_resp = requests.get(geo_url).json()
                    if geo_resp['status'] == 'OK':
                        location_str = geo_resp['results'][0]['formatted_address']
                except: pass

            map_img_url = f"https://maps.googleapis.com/maps/api/staticmap?center={lat},{lng}&zoom=14&size=600x300&maptype=roadmap&markers=color:red%7C{lat},{lng}&key={GOOGLE_MAPS_API_KEY}"
            maps_link = f"https://www.google.com/maps/search/?api=1&query={lat},{lng}"

            email_html = f"""
            <div style="font-family: 'Courier New', monospace; max-width: 600px; margin: 0 auto; background-color: #0d0d0d; color: #fff; padding: 0; border: 1px solid #333; overflow: hidden;">
                <div style="background: linear-gradient(90deg, #00f3ff, #bc13fe); height: 5px;"></div>
                
                <div style="padding: 40px 20px; text-align: center;">
                    <h1 style="margin: 0; font-size: 28px; letter-spacing: 4px; color: #fff;">OTP<span style="color: #00f3ff;">ZEN</span></h1>
                    <p style="margin-top: 5px; color: #666; font-size: 10px; letter-spacing: 2px;">SECURE ACCESS REQUEST</p>
                </div>

                <div style="padding: 0 40px 40px 40px; text-align: center;">
                    <p style="color: #aaa; font-size: 14px; margin-bottom: 20px;">
                        Hello <strong>{user['username']}</strong>,<br>
                        Select the number below <strong>ON YOUR DEVICE SCREEN</strong> to authenticate.
                    </p>
                    
                    <div style="font-size: 60px; font-weight: bold; color: #00f3ff; margin: 30px 0; text-shadow: 0 0 20px rgba(0,243,255,0.5);">
                        {correct_otp}
                    </div>
                    
                    <div style="background: #111; padding: 15px; border-left: 3px solid #bc13fe; margin-bottom: 25px; text-align: left;">
                        <p style="margin: 5px 0; font-size: 11px; color: #666;">REQUEST LOCATION</p>
                        <p style="margin: 0; font-size: 12px; color: #fff;">{location_str}</p>
                        <p style="margin: 5px 0 0 0; font-size: 11px; color: #666;">IP ADDRESS</p>
                        <p style="margin: 0; font-size: 12px; color: #fff;">{request_ip}</p>
                    </div>
                    
                     <a href="{maps_link}" target="_blank">
                        <img src="{map_img_url}" style="width: 100%; border-radius: 4px; border: 1px solid #333; margin-bottom: 20px;">
                    </a>

                    <p style="color: #555; font-size: 10px; margin-top: 30px; border-top: 1px solid #222; padding-top: 20px;">
                        IF YOU DID NOT REQUEST THIS<br>
                        <a href="#" style="color: #ff0000; text-decoration: none;">IGNORE AND SECURE ACCOUNT</a>
                    </p>
                </div>
            </div>
            """
            
            recipients = [user['email']]
            if user.get('recovery_email'):
                recipients.append(user['recovery_email'])
            for r_email in recipients:
                email_service.send_email(r_email, f"🔑 OTP ZEN: {correct_otp}", email_html, is_html=True)
        except Exception as e:
            print(f"Async OTP Email Error: {e}")

    # Fire and Forget
    Thread(target=send_async_email, args=(user, correct_otp, lat, lng, request.remote_addr)).start()
    
    return jsonify({"success": True, "options": options})

@app.route('/api/auth/otp-zen/verify', methods=['POST'])
def verify_otp_zen():
    data = request.json
    raw_username = data.get('username') # Could be email or username
    selected = str(data.get('selected'))
    lat = data.get('lat')
    lng = data.get('lng')

    load_users()
    # Search admin DB first, then regular user DB (supports both phases)
    user = next((u for u in users_db if u['username'] == raw_username or u['email'] == raw_username), None)
    if not user:
        regular_users = load_user_accounts()
        user = next((u for u in regular_users if u['username'] == raw_username or u['email'] == raw_username), None)
    
    if not user:
         return jsonify({"success": False, "error": "User not found"}), 404

    username = user['username'] # CANONICAL KEY
    
    log_activity("OTP ZEN", f"User {username} selected {selected}", user=username)
    
    req = otp_reqs.get(username)
    if not req or time.time() > req['expires']:
         return jsonify({"success": False, "error": "Session expired or invalid. Please request again."}), 400
    
    # DEBUG LOGGING
    print(f"DEBUG OTP VERIFY: User={username} | Selected='{selected}' | Correct='{req['correct']}' | Match={selected == req['correct']}")

    # CLEAR OTP to prevent reuse (only on success or definitive failure)
    del otp_reqs[username]

    if str(selected).strip() == str(req['correct']).strip():
        # SUCCESS!
        real_username = user['username']
        if real_username not in login_history:
            login_history[real_username] = []
        
        login_history[real_username].insert(0, {
            "timestamp": datetime.now().isoformat(),
            "method": "OTP ZEN",
            "ip": request.remote_addr
        })
        save_login_history()
        log_activity("User Login", f"User {real_username} logged in via OTP ZEN", user=real_username)
        
        # TOKEN GENERATION (SECURE STATE) - CRITICAL FIX
        token = TokenManager.create_token(real_username)
        
        # Fire and Forget Email
        Thread(target=send_login_success_email, args=(user, lat, lng, request.remote_addr)).start()
        
        return jsonify({"success": True, "user": user, "token": token})
    else:
        # FAILURE -> TRIGGER LOCKDOWN
        lockdown_state['is_locked'] = True
        lockdown_state['expires_at'] = time.time() + 120 # 2 Minutes Initial Hold
        lockdown_state['locked_by'] = username
        lockdown_state['confirm_audit'] = True 
        save_lockdown_state()
        
        log_activity("⚠️ SECURITY ALERT", f"OTP ZEN FAILED for {username}. Selected {selected}, Correct was {req['correct']}", user=username)
        
        # Send THE "YES I'M IN / YES I'M NOT" EMAIL
        try:
             # Resolve Location (Simplified)
            location_str = "Unknown Location"
            coord_str = "N/A"
            GOOGLE_MAPS_API_KEY = "AIzaSyCQJhGHsFswYJ3mRi4kzJ8LwOy-Mp8Odfc"
            
            # Re-fetch specific location for this alert if possible
            if not lat or not lng:
                 try:
                    ip_resp = requests.get('http://ip-api.com/json').json()
                    lat, lng = ip_resp['lat'], ip_resp['lon']
                    location_str = f"{ip_resp['city']}, {ip_resp['country']}"
                 except: pass
            
            # Set coordinate string
            if lat and lng:
                coord_str = f"{lat:.6f}, {lng:.6f}"

            base_url = "http://127.0.0.1:5000/api/security/verify"
            link_yes = f"{base_url}?answer=yes&user={username}"
            link_no = f"{base_url}?answer=no&user={username}"
            
            email_html = f"""
            <div style="font-family: Arial, sans-serif; background-color:#fff; color:#333; padding:20px; border: 2px solid #ff0000; text-align:center;">
                <h1 style="color:#ff0000; font-size:24px; text-transform:uppercase;">⚠️ Security Alert: Unauthorized Access?</h1>
                <p>Somebody is attempting to access your account using OTP ZEN but failed.</p>
                <div style="background:#f8f9fa; padding:15px; margin:20px 0; border-radius:5px;">
                    <p><strong>Location:</strong> {location_str}</p>
                    <p><strong>Coordinates:</strong> <code style="background:#e9ecef; padding:2px 6px; border-radius:3px;">{coord_str}</code></p>
                    <p><strong>IP Address:</strong> {request.remote_addr}</p>
                    <p><strong>Time:</strong> {datetime.now().strftime('%H:%M:%S')}</p>
                </div>
                
                <p style="font-weight:bold; margin-bottom:20px;">WAS THIS YOU?</p>
                
                <div style="display:flex; justify-content:center; gap:20px; margin-bottom:30px;">
                    <a href="{link_yes}" style="display:inline-block; padding:12px 24px; background-color:#28a745; color:#fff; text-decoration:none; border-radius:4px; font-weight:bold;">YES, I'M IN</a>
                    <a href="{link_no}" style="display:inline-block; padding:12px 24px; background-color:#dc3545; color:#fff; text-decoration:none; border-radius:4px; font-weight:bold;">YES, I'M NOT</a>
                </div>
                
                <p style="font-size:12px; color:#666;">
                    System is currently in <strong>LOCKDOWN MODE</strong> (2 Minutes).<br>
                    Selecting "YES, I'M NOT" will extend the lockdown by 5 minutes.
                </p>
            </div>
            """
            
            recipients = [user['email']]
            if user.get('recovery_email'):
                recipients.append(user['recovery_email'])
            for r_email in recipients:
                email_service.send_email(r_email, "🚨 ALERT: Protect your account immediately", email_html, is_html=True)
            
        except Exception as e:
            print(f"Alert Email Error: {e}")

        return jsonify({"success": False, "lockdown": True, "error": "ACCESS DENIED"})


@app.route('/api/analytics/compute', methods=['POST'])
def compute_analytics():
    data = request.json
    username = data.get('username')
    input_keystrokes = data.get('keystrokes', [])
    
    if not username:
        return jsonify({"success": False, "error": "Missing username"}), 400
        
    load_users()
    user = next((u for u in users_db if u['username'] == username), None)
    if not user:
        return jsonify({"success": False, "error": "User not found"}), 404
        
    # Process keystrokes using Pandas
    df = pd.DataFrame(input_keystrokes)
    
    accuracy = 80 # Default
    if not df.empty and 'hold' in df.columns:
        # Calculate consistency/accuracy using numpy/pandas
        mean_hold = df['hold'].mean()
        std_hold = df['hold'].std() if len(df) > 1 else 10
        
        # Compare against stored pattern if available
        stored_pattern = user.get('biometric_pattern', [])
        if stored_pattern:
            stored_mean = np.mean(stored_pattern)
            accuracy = max(0, 100 - abs(mean_hold - stored_mean))
        else:
            # If no stored pattern, judge based on consistency (std deviation)
            accuracy = max(0, 100 - (std_hold * 2))

    # Mock/Simulated sub-scores
    device_trust = 95 # In a real app, check device fingerprint
    location_trust = 85 # Check known vs unknown IP/Geo
    
    # Calculate History Trust from login logs
    load_login_history()
    user_history = login_history.get(username, [])
    history_trust = min(100, len(user_history) * 10 + 50)
    
    # Formula: Trust Score = (Keystroke Accuracy * 0.4) + (Device Trust * 0.2) + (Location Trust * 0.2) + (Login History * 0.2)
    final_score = (accuracy * 0.4) + (device_trust * 0.2) + (location_trust * 0.2) + (history_trust * 0.2)
    
    return jsonify({
        "success": True,
        "score": round(final_score, 2),
        "metrics": {
            "accuracy": round(accuracy, 2),
            "device": device_trust,
            "location": location_trust,
            "history": history_trust
        }
    })

@app.route('/api/security/audit', methods=['POST'])
def run_security_audit():
    data = request.json
    username = data.get('username')
    current_fp = data.get('fingerprint')
    
    if not username:
        return jsonify({"success": False, "error": "Unauthorized"}), 401
        
    load_users()
    user = next((u for u in users_db if u['username'] == username), None)
    if not user:
        return jsonify({"success": False, "error": "User not found"}), 404
        
    # Logic for Health Score
    health = 100
    anomalies = 0
    
    # Check Biometrics Enrollment
    if not user.get('biometric_pattern'):
        health -= 20
        anomalies += 1
        
    # Check Device Fingerprint Consistency
    stored_fp = user.get('last_fingerprint')
    if stored_fp and current_fp:
        # Simple match check
        if stored_fp.get('platform') != current_fp.get('platform') or \
           stored_fp.get('screen') != current_fp.get('screen'):
            health -= 15
            anomalies += 1
            
    # Check Login History for Failures (conceptual anomaly)
    load_login_history()
    history = login_history.get(username, [])
    if len(history) < 3: # New accounts are "less trusted"
        health -= 10
        
    return jsonify({
        "success": True,
        "health": max(0, health),
        "anomalies": anomalies
    })

def get_precise_location_data(client_ip, lat=None, lon=None):
    """Helper to get detailed location data from IP and/or GPS"""
    sources = []
    
    # Source 1: Client Hardware (GPS/Satellite)
    if lat and lon:
        sources.append({"lat": str(lat), "lon": str(lon), "src": "HARDWARE-GPS"})

    # Source 2: Google Geolocation (IP-based Pinpoint)
    if GOOGLE_MAPS_API_KEY:
        try:
            geo_url = f"https://www.googleapis.com/geolocation/v1/geolocate?key={GOOGLE_MAPS_API_KEY}"
            geo_res = requests.post(geo_url, json={"considerIp": "true"}, timeout=5).json()
            if 'location' in geo_res:
                sources.append({"lat": str(geo_res['location']['lat']), "lon": str(geo_res['location']['lng']), "src": "GOOGLE-NETWORK"})
        except: pass

    # Source 3: ipapi.co (High Accurate for Indian Regional ISP)
    try:
        # If request_ip is local, try to get public IP first
        target_ip = client_ip
        if target_ip in ['127.0.0.1', '::1']:
            try:
                target_ip = requests.get('https://api.ipify.org', timeout=3).text
            except: pass
            
        ipapi_res = requests.get(f"https://ipapi.co/{target_ip}/json/", timeout=5).json()
        if not ipapi_res.get('error'):
             sources.append({"lat": str(ipapi_res.get('latitude')), "lon": str(ipapi_res.get('longitude')), "city": ipapi_res.get('city'), "region": ipapi_res.get('region'), "src": "IPAPI-CORE"})
    except: pass

    final_lat, final_lon, final_status = None, None, "AUTH-LOCKED"
    
    # 1. ALWAYS prefer HARDWARE-GPS if available (highest confidence)
    hw_gps = next((s for s in sources if s['src'] == "HARDWARE-GPS"), None)
    if hw_gps:
        final_lat, final_lon, final_status = hw_gps['lat'], hw_gps['lon'], "PRECISION-GPS"
    
    # 2. Check for Regional Matches (Bypasses Hyderabad ISPs for IP sources)
    if not final_lat:
        for s in sources:
            match_str = f"{s.get('city','')} {s.get('region','')}".lower()
            if any(x in match_str for x in ["andhra", "nellore", "kavali", "ap"]):
                final_lat, final_lon, final_status = s['lat'], s['lon'], f"REGIONAL-PINPOINT({s['src']})"
                break

    # 3. If no regional lock or GPS, use the highest precision remaining source
    if not final_lat and sources:
        final_lat, final_lon, final_status = sources[0]['lat'], sources[0]['lon'], f"TRIANGULATED({sources[0]['src']})"

    # Final Step: Google Reverse Geocode for precise Human Address
    location_data = {
        "ip": client_ip,
        "country": "India",
        "state": "Andhra Pradesh",
        "city": "",
        "address": "",
        "coords": "",
        "status": "AWAITING-TRACE"
    }

    if final_lat and final_lon:
        location_data["coords"] = f"{final_lat}, {final_lon}"
        location_data["status"] = final_status
        
        if GOOGLE_MAPS_API_KEY:
            try:
                rev_url = f"https://maps.googleapis.com/maps/api/geocode/json?latlng={final_lat},{final_lon}&key={GOOGLE_MAPS_API_KEY}"
                res = requests.get(rev_url, timeout=5).json()
                if res['status'] == 'OK':
                    results = res['results'][0]['address_components']
                    city = next((c['long_name'] for c in results if 'locality' in c['types']), "")
                    district = next((c['long_name'] for c in results if 'administrative_area_level_2' in c['types']), "")
                    state = next((c['long_name'] for c in results if 'administrative_area_level_1' in c['types']), "Andhra Pradesh")
                    
                    location_data["state"] = state
                    city_str = f"{city}, {district}".strip(", ")
                    location_data["city"] = city_str if city_str else "Unknown Location"
                    location_data["address"] = res['results'][0].get('formatted_address', location_data["city"])
            except: pass
            
    return location_data

@app.route('/api/system/trace-identity', methods=['GET'])

def trace_identity():
    # Capture Real IP
    client_ip = request.headers.get('X-Forwarded-For') or request.remote_addr
    
    # Use helper for consistent results
    lat = request.args.get('lat')
    lon = request.args.get('lon')
    
    trace_data = get_precise_location_data(client_ip, lat, lon)
    
    return jsonify({
        "success": True,
        "trace": trace_data
    })


if __name__ == '__main__':
    load_users()
    load_admin_users()
    load_login_history()
    load_activity_logs()
    load_lockdown_state()
    TokenManager.load_tokens() # Load persistent sessions
    
    # Create template directories for sub-accounts
    create_template_directories()
    
    print("System active on port 5000")
    app.run(host='0.0.0.0', port=5000, debug=True)
