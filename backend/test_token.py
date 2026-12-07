import os
import json
import hmac
import hashlib
import time
import uuid

# Mock globals
basedir = os.path.dirname(os.path.abspath(__file__))
SESSION_FILE = os.path.join(basedir, 'session_tokens_test.json')
SECRET_KEY = 'test-key'
active_vault_tokens = {}

class TokenManager:
    @staticmethod
    def save_tokens():
        with open(SESSION_FILE, 'w') as f:
            json.dump(active_vault_tokens, f, indent=4)

    @staticmethod
    def sign_token(payload):
        msg = f"{payload}:{SECRET_KEY}".encode('utf-8')
        return hmac.new(SECRET_KEY.encode('utf-8'), msg, hashlib.sha256).hexdigest()

    @staticmethod
    def create_token(username, active_email=None):
        import uuid
        raw_token = str(uuid.uuid4())
        signature = TokenManager.sign_token(raw_token + username)
        final_token = f"{raw_token}.{signature}" 
        expiry = time.time() + 3600 
        active_vault_tokens[username] = {
            "token": final_token, 
            "expires": expiry,
            "active_email": active_email
        }
        TokenManager.save_tokens()
        return final_token

print(TokenManager.create_token('test-user', 'test@email.com'))
print("Token created successfully")
