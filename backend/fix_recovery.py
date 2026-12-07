import os
import json

basedir = r"c:\Users\Venkat\OneDrive\Desktop\secondedttion2.0\backend"
ADMIN_USERS_FILE = os.path.join(basedir, "admin_data", "admin_users.json")

def manually_set_recovery():
    if not os.path.exists(ADMIN_USERS_FILE):
        print("Admin users file not found")
        return
    
    with open(ADMIN_USERS_FILE, 'r') as f:
        users = json.load(f)
        
    for user in users:
        if user['username'] == 'tharun':
            old = user.get('recovery_email')
            user['recovery_email'] = "vemupat@gmail.com"
            print(f"Updated tharun: {old} -> {user['recovery_email']}")
            
    with open(ADMIN_USERS_FILE, 'w') as f:
        json.dump(users, f, indent=4)
        print("Saved.")

manually_set_recovery()
