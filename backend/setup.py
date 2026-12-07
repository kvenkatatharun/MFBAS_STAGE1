from setuptools import setup, find_packages

setup(
    name="neonauth",
    version="2.0.0",
    description="Multi-Factor Biometric Authentication System",
    author="NeonAuth Team",
    packages=find_packages(),
    install_requires=[
        "Flask==2.3.3",
        "Flask-CORS==4.0.0",
        "google-auth==2.22.0",
        "google-auth-oauthlib==1.0.0",
        "google-auth-httplib2==0.1.0",
        "google-api-python-client==2.100.0",
        "python-dotenv==1.0.0",
    ],
    python_requires=">=3.8",
)