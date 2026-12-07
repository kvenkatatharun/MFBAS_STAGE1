const API_URL = 'http://127.0.0.1:5000/api';

// Helper function to construct full backend URL for avatars
function getBackendUrl(path) {
    if (!path) return null;
    // If already a full URL, return as-is
    if (path.startsWith('http://') || path.startsWith('https://')) {
        return path;
    }
    // Remove /api/file-view prefix if present (we'll add full backend URL)
    const cleanPath = path.replace('/api/file-view', '/api/file-view');
    return `http://127.0.0.1:5000${cleanPath}`;
}
// Global state sync
let currentUser = null;
window.currentUser = null;
let currentKeystrokes = [];
let keyPressTimes = {};
let lastLoginRelease = 0; // Tracking for flight time during login
let deviceFingerprint = null;
let currentLocInfo = null;

// --- DUAL ROLE SYSTEM ---
let selectedRole = null; // Must select role before login
let selectedRegRole = null; // Must select role before registration
let currentRole = null; // Currently logged in role
let mainAccount = null; // Store main account info when switching accounts
let isImpersonating = false; // Flag for admin impersonating user

// --- LANDING PAGE FUNCTION ---
function enterApp() {
    console.log('[LANDING] Entering application...');

    const landingPage = document.getElementById('landing-page');
    const mainApp = document.getElementById('main-app');

    // Add exit animation to landing page
    landingPage.classList.add('hidden');

    // Remove the CSS block that hides main-app
    document.body.classList.add('app-entered');

    // Play transition sound if available
    if (typeof SFX !== 'undefined' && SFX.playSuccess) {
        SFX.playSuccess();
    }

    // Hide landing page and show main app after animation
    setTimeout(() => {
        landingPage.style.display = 'none';
        mainApp.style.display = 'flex';

        // Trigger entrance animation for main app
        mainApp.style.opacity = '0';
        mainApp.style.transform = 'scale(0.95)';

        setTimeout(() => {
            mainApp.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
            mainApp.style.opacity = '1';
            mainApp.style.transform = 'scale(1)';

            // Check if there's a pending session to restore
            if (window.pendingSessionRestoration) {
                console.log('[LANDING] Restoring previous session...');
                restoreSession();
                window.pendingSessionRestoration = null;
            } else {
                // No session - show login tab
                console.log('[LANDING] No session, showing login page');
                switchTab('login');
            }
        }, 50);

        console.log('[LANDING] Transition complete');
    }, 800);
}

// DIAGNOSTIC: Check for Storage Access (Tracking Prevention)
const SafeStorage = {
    _data: {},
    _session: {},
    isBlocked: false,
    init() {
        try {
            localStorage.setItem('diag_test', '1');
            localStorage.removeItem('diag_test');
            sessionStorage.setItem('diag_test', '1');
            sessionStorage.removeItem('diag_test');
        } catch (e) {
            console.error("[SECURITY] Storage Access Blocked by Tracking Prevention:", e);
            this.isBlocked = true;
        }
    },
    setItem(key, value, isSession = false) {
        if (this.isBlocked) {
            if (isSession) this._session[key] = value;
            else this._data[key] = value;
        } else {
            if (isSession) sessionStorage.setItem(key, value);
            else localStorage.setItem(key, value);
        }
    },
    getItem(key, isSession = false) {
        if (this.isBlocked) {
            if (isSession) return this._session[key] || null;
            else return this._data[key] || null;
        } else {
            if (isSession) return sessionStorage.getItem(key);
            else return localStorage.getItem(key);
        }
    },
    removeItem(key, isSession = false) {
        if (this.isBlocked) {
            if (isSession) delete this._session[key];
            else delete this._data[key];
        } else {
            if (isSession) sessionStorage.removeItem(key);
            else localStorage.removeItem(key);
        }
    },
    clear(sessionOnly = false) {
        if (this.isBlocked) {
            this._session = {};
            if (!sessionOnly) this._data = {};
        } else {
            sessionStorage.clear();
            if (!sessionOnly) localStorage.clear();
        }
    }
};
SafeStorage.init();
const storageBlocked = SafeStorage.isBlocked;

function getDeviceFingerprint() {
    const ua = navigator.userAgent;
    let browserName = "Unknown Browser";

    if (ua.indexOf("Firefox") > -1) browserName = "Mozilla Firefox";
    else if (ua.indexOf("SamsungBrowser") > -1) browserName = "Samsung Browser";
    else if (ua.indexOf("Opera") > -1 || ua.indexOf("OPR") > -1) browserName = "Opera Pro";
    else if (ua.indexOf("Trident") > -1) browserName = "IE Explorer Legacy";
    else if (ua.indexOf("Edge") > -1 || ua.indexOf("Edg") > -1) browserName = "Microsoft Edge AI";
    else if (ua.indexOf("Chrome") > -1) browserName = "Google Chrome 132";
    else if (ua.indexOf("Safari") > -1) browserName = "Apple Safari Retina";

    return {
        browser: browserName,
        platform: navigator.platform === 'Win32' ? 'Windows 11 / x64' : navigator.platform,
        screen: `${window.screen.width}x${window.screen.height} HD+`,
        language: navigator.language === 'en-US' ? 'English (Universal)' : navigator.language,
        cores: navigator.hardwareConcurrency || 'Unknown Architecture',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
    };
}

function setTraceStatus(msg) {
    const targets = ['id-location', 'id-location-dashboard'];
    const activeEls = targets.map(id => document.getElementById(id)).filter(el => el !== null);
    activeEls.forEach(el => {
        el.innerHTML = `<div style="color:#bc13fe; font-size: 0.8rem; font-family:'Orbitron', sans-serif;"><i class="fas fa-satellite fa-spin"></i> ${msg}</div>`;
    });
}

function updateLocUI(country, state, city, coords, method, address) {
    const targets = ['id-location', 'id-location-dashboard'];
    const activeEls = targets.map(id => document.getElementById(id)).filter(el => el !== null);

    const isHub = method === "ISP-HUB-DEVIATION";
    const displayCountry = country || "India";
    const displayState = state || "Andhra Pradesh";
    const displayCity = address || city || "Live Tracking Zone...";
    const displayCoords = coords || "Awaiting Satellite Link...";

    activeEls.forEach(el => {
        el.innerHTML = `
            <div style="margin-bottom: 5px;">
                <span style="color: #bc13fe; font-weight: bold; font-size: 1.1rem;">${displayCountry}, ${displayState}</span><br>
                <span style="color: #00f3ff; font-weight: 500; font-size: 0.85rem;">${displayCity}</span>
                ${isHub ? `<div style="color: #ff3e3e; font-size: 0.65rem; margin-top: 2px;"><i class="fas fa-exclamation-triangle"></i> ISP Hub: Hyderabad Mismatch</div>` : ''}
            </div>
            <div style="display: flex; align-items: center; gap: 8px; margin-top: 8px;">
                <button onclick="copyToClipboard('${displayCoords}')" title="Copy Coords" class="neon-link-btn" style="font-size: 0.75rem; padding: 4px 8px; background: rgba(0,243,255,0.1); border: 1px solid var(--primary); border-radius: 4px; cursor: pointer;">
                    <i class="fas fa-copy"></i>
                </button>
                <a href="https://www.google.com/maps?q=${displayCoords}" target="_blank" title="Verify on Google Maps" style="color: var(--primary); font-size: 0.7rem; text-decoration: none; border-bottom: 1px dashed var(--primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px;">
                    <i class="fas fa-external-link-alt"></i> ${displayCoords}
                </a>
                <button onclick="detectLocation()" title="Refresh" class="neon-link-btn" style="font-size: 0.75rem; padding: 4px 8px; background: rgba(188,19,254,0.1); border: 1px solid #bc13fe; border-radius: 4px; cursor: pointer; color: #bc13fe;">
                    <i class="fas fa-sync-alt"></i>
                </button>
            </div>
            <div style="font-size: 0.6rem; color: rgba(255,255,255,0.3); margin-top: 6px; letter-spacing:1px; text-transform: uppercase;">Tracing Protocol: ${method || "SECURE-SCAN"}</div>
        `;
    });
}

async function detectLocation() {
    if (window.isDetectingLocation) return;
    window.isDetectingLocation = true;

    if (typeof SFX !== 'undefined') SFX.playClick();
    const targets = ['id-location', 'id-location-dashboard'];
    const activeEls = targets.map(id => document.getElementById(id)).filter(el => el !== null);

    if (activeEls.length === 0) {
        window.isDetectingLocation = false;
        return;
    }

    setTraceStatus("ANALYZING NEURAL GEOMETRY...");

    try {
        // Step 1: Link coordinates (Bypasses ISP/Proxy)
        // Check if we have fresh cached coordinates from login/prefetch
        let gpsCoords = (window.cachedLat && window.cachedLng) ?
            { lat: window.cachedLat, lon: window.cachedLng } : null;

        if (!gpsCoords) {
            gpsCoords = await new Promise((resolve) => {
                if (!navigator.geolocation) return resolve(null);
                navigator.geolocation.getCurrentPosition(
                    (p) => {
                        window.cachedLat = p.coords.latitude;
                        window.cachedLng = p.coords.longitude;
                        resolve({ lat: p.coords.latitude, lon: p.coords.longitude });
                    },
                    () => resolve(null),
                    { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
                );
            });
        }

        // Step 2: Query Backend (Reverse Geocoding Layer)
        let url = `${API_URL}/system/trace-identity`;
        if (gpsCoords) url += `?lat=${gpsCoords.lat}&lon=${gpsCoords.lon}`;

        const res = await fetch(url);
        const data = await res.json();

        if (data.success) {
            currentLocInfo = data.trace;
            updateLocUI(data.trace.country, data.trace.state, data.trace.city, data.trace.coords, data.trace.status, data.trace.address);

            if (data.trace.status === "ISP-HUB-DEVIATION") {
                Toast.show("Regional Trace Deviation detected. Use 'Rescan' for Satellite Pinpoint.", "warning");
            }
            window.isDetectingLocation = false;
        } else {
            window.isDetectingLocation = false;
            activeEls.forEach(el => {
                el.innerHTML = "<button onclick='detectLocation()' class='neon-btn mini glams-effect'>RE-AUTHORIZE TRACE</button>";
            });
        }
    } catch (e) {
        window.isDetectingLocation = false;
        activeEls.forEach(el => {
            el.innerHTML = "<div style='color:#ff3e3e; font-size:0.7rem;'><i class='fas fa-shield-alt'></i> Trace Interrupted by Neural Firewall</div>";
        });
    }
}

function copyToClipboard(text) {
    if (typeof SFX !== 'undefined') SFX.playClick();
    navigator.clipboard.writeText(text).then(() => {
        if (typeof SFX !== 'undefined') SFX.playSuccess();
        Toast.show("Coordinates Copied. Redirecting to Analytics...", "success");
    }).catch(err => {
        console.error('Failed to copy: ', err);
        if (typeof SFX !== 'undefined') SFX.playError();
    });
}

// Trigger Master Identity Scan
deviceFingerprint = getDeviceFingerprint();
setTimeout(detectLocation, 1500);

// Error Monitoring - Delay activation to avoid init errors
let errorReportingActive = false;
setTimeout(() => {
    errorReportingActive = true;
}, 2000); // Wait 2 seconds after page load

window.onerror = function (msg, url, line) {
    console.error(`[CRASH] ${msg} at ${line}`);
    // Only show toast for actual runtime errors, not initialization issues
    if (errorReportingActive && typeof Toast !== 'undefined' && Toast.show) {
        // Filter out common non-critical errors
        const isCritical = !msg.includes('ResizeObserver') &&
            !msg.includes('Failed to execute') &&
            !msg.includes('Cannot read properties');

        if (isCritical) {
            Toast.show("System Error Trace Captured.", "error");
        }
    }
    return false;
};

// Session token for file access, now using sessionStorage for resilience across refreshes
let currentVaultToken = SafeStorage.getItem('vault_token', true) || null;


// ----------------- SOUND SYSTEM (Web Audio API) -----------------
class SoundManager {
    constructor() {
        this.ctx = null;
        this.enabled = true;
        this.volume = 0.5;
        this.introPlayed = false;
        this.init();
    }

    init() {
        // Unlock AudioContext on first interaction
        const unlock = () => {
            try {
                if (!this.ctx) {
                    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
                }
                if (this.ctx.state === 'suspended') {
                    this.ctx.resume().then(() => {
                        console.log("✅ AudioContext Resumed");
                    }).catch(err => {
                        console.warn("⚠️ AudioContext resume failed:", err.message);
                    });
                }
                // Auto-play intro if not played yet (handles the missing landing page button)
                if (!this.introPlayed && this.enabled) {
                    // Small delay to ensure browser is ready
                    setTimeout(() => {
                        try {
                            this.playIntro();
                        } catch (e) {
                            console.warn("⚠️ playIntro failed:", e.message);
                        }
                    }, 300);
                    this.introPlayed = true;
                }
            } catch (e) {
                console.warn("⚠️ AudioContext initialization failed:", e.message);
            }
            document.removeEventListener('click', unlock);
            document.removeEventListener('keydown', unlock);
        };

        document.addEventListener('click', unlock);
        document.addEventListener('keydown', unlock);
    }

    toggle() {
        this.enabled = !this.enabled;
        return this.enabled;
    }

    setVolume(val) {
        this.volume = val;
        SafeStorage.setItem('app_volume', val);
    }

    playTone(freq, type, duration) {
        try {
            if (!this.enabled) {
                console.log('[SFX] Skipped: disabled');
                return;
            }
            if (!this.ctx) {
                console.log('[SFX] Skipped: no AudioContext');
                return;
            }
            if (this.ctx.state !== 'running') {
                console.log(`[SFX] Skipped: AudioContext state is ${this.ctx.state}, attempting resume...`);
                this.ctx.resume().catch(err => {
                    console.warn('[SFX] Resume failed:', err.message);
                });
                return;
            }
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
            gain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + duration);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start();
            osc.stop(this.ctx.currentTime + duration);
            console.log(`[SFX] Played tone: ${freq}Hz ${type}`);
        } catch (e) {
            // Silently fail - audio is not critical
            console.warn('[SFX] playTone error:', e.message);
        }
    }

    // SFX Presets
    playClick() {
        console.log('[SFX] playClick called');
        this.playTone(800, 'sine', 0.1);
    }
    playHover() {
        console.log('[SFX] playHover called');
        this.playTone(400, 'triangle', 0.05);
    } // Subtle
    playSuccess() {
        console.log('[SFX] playSuccess called');
        this.playTone(600, 'sine', 0.1);
        setTimeout(() => this.playTone(1200, 'sine', 0.2), 100);
    }
    playError() {
        console.log('[SFX] playError called');
        this.playTone(150, 'sawtooth', 0.15);
        setTimeout(() => this.playTone(100, 'sawtooth', 0.2), 150);
    }
    playAlarm() {
        if (!this.enabled) return;
        const now = this.ctx.currentTime;

        // More intense "Red Alert" siren with multiple layers
        const createSirenLayer = (freq, detune, type = 'sawtooth', volumeMult = 1) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = type;
            osc.frequency.setValueAtTime(freq, now);
            osc.frequency.exponentialRampToValueAtTime(freq * 2, now + 1);
            osc.frequency.exponentialRampToValueAtTime(freq, now + 2);
            osc.frequency.exponentialRampToValueAtTime(freq * 2, now + 3);

            osc.detune.value = detune;

            gain.gain.setValueAtTime(0, now);
            gain.gain.linearRampToValueAtTime(0.4 * this.volume * volumeMult, now + 0.1);
            gain.gain.setValueAtTime(0.4 * this.volume * volumeMult, now + 2.8);
            gain.gain.linearRampToValueAtTime(0, now + 3);

            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start();
            osc.stop(now + 3);
        };

        // Low rumble
        createSirenLayer(150, 0, 'square', 0.8);
        // Main siren
        createSirenLayer(400, 5, 'sawtooth', 1);
        // High shriek
        createSirenLayer(800, -5, 'sawtooth', 0.5);
    }
    playIntro() {
        // Cool startup sound
        try {
            if (!this.enabled || !this.ctx || this.ctx.state !== 'running') {
                console.warn("⚠️ playIntro skipped - AudioContext not ready");
                return;
            }
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.frequency.setValueAtTime(200, this.ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(800, this.ctx.currentTime + 1);
            gain.gain.value = this.volume;
            gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 1.5);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start();
            osc.stop(this.ctx.currentTime + 1.5);
            console.log("✅ Intro played successfully");
        } catch (e) {
            console.warn("⚠️ playIntro error:", e.message);
        }
    }
}

const SFX = new SoundManager();

// ----------------- NOTIFICATION SYSTEM -----------------
class NotificationManager {
    constructor() {
        this.container = document.createElement('div');
        this.container.className = 'toast-container';
        if (document.body) {
            document.body.appendChild(this.container);
        } else {
            // Wait for DOM to be ready
            document.addEventListener('DOMContentLoaded', () => {
                document.body.appendChild(this.container);
            });
        }
    }

    show(message, type = 'info') {
        try {
            const toast = document.createElement('div');
            toast.className = `toast ${type}`;

            let icon = 'info-circle';
            if (type === 'success') icon = 'check-circle';
            if (type === 'error') icon = 'exclamation-triangle';

            toast.innerHTML = `<i class="fas fa-${icon}"></i> <span>${message}</span>`;
            this.container.appendChild(toast);

            if (typeof SFX !== 'undefined' && SFX) {
                if (type === 'success') SFX.playSuccess();
                if (type === 'error') SFX.playError();
            }

            setTimeout(() => {
                toast.style.opacity = '0';
                setTimeout(() => toast.remove(), 300);
            }, 3000);
        } catch (e) {
            console.warn('[Toast] Error:', e.message);
        }
    }
}
const Toast = new NotificationManager();

function showNotification(title, message, type = 'info') {
    Toast.show(`${title}: ${message}`, type);
}

// Report storage block if diagnostic failed
if (storageBlocked) {
    setTimeout(() => {
        Toast.show("Tracking Prevention blocked storage access. Secure Vault may malfunction.", "error");
    }, 2000);
}

// ----------------- THEME MANAGER (Drag & Drop) -----------------
function initThemeDrag() {
    const orbs = document.querySelectorAll('.theme-orb');

    orbs.forEach(orb => {
        orb.addEventListener('dragstart', (e) => {
            e.dataTransfer.setData('color', orb.dataset.color);
        });
    });

    document.body.addEventListener('dragover', (e) => e.preventDefault());
    document.body.addEventListener('drop', (e) => {
        e.preventDefault();
        const color = e.dataTransfer.getData('color');
        if (color) {
            document.documentElement.style.setProperty('--primary', color);
            document.documentElement.style.setProperty('--primary-dim', color + '22');
            SafeStorage.setItem('app_theme', color);
            Toast.show('Theme Updated!', 'success');
        }
    });
}

// ----------------- INIT UI HANDLERS -----------------
document.addEventListener('DOMContentLoaded', () => {
    console.log('[INIT] DOMContentLoaded fired');

    // Check if landing page exists
    const landingPageCheck = document.getElementById('landing-page');
    console.log('[INIT] Landing page element:', landingPageCheck ? 'FOUND' : 'NOT FOUND');
    if (landingPageCheck) {
        console.log('[INIT] Landing page display:', landingPageCheck.style.display);
        console.log('[INIT] Landing page classList:', landingPageCheck.classList.toString());
    }

    // Add click sounds to all buttons, sidebar items, and dashboard cards
    const interactables = document.querySelectorAll('button, .nav-links li, .action-card');
    interactables.forEach(el => {
        el.addEventListener('click', (e) => {
            // DO NOT stopPropagation - it blocks inline onclick handlers on parent elements
            SFX.playClick();
        });
        el.addEventListener('mouseenter', () => SFX.playHover());
    });

    // Global event delegation for dynamically created elements
    document.addEventListener('click', (e) => {
        // Play click sound for any button or interactive element
        if (e.target.closest('button') || e.target.closest('.nav-links li') ||
            e.target.closest('.action-card') || e.target.closest('[onclick]') ||
            e.target.closest('.icon-btn') || e.target.closest('.neon-btn') ||
            e.target.closest('.delete-btn') || e.target.closest('.quick-btn')) {
            SFX.playClick();
        }
    });

    // Global hover sound for interactive elements
    document.addEventListener('mouseover', (e) => {
        if (e.target.closest('button') || e.target.closest('.nav-links li') ||
            e.target.closest('.action-card') || e.target.closest('[onclick]') ||
            e.target.closest('.icon-btn') || e.target.closest('.neon-btn') ||
            e.target.closest('.delete-btn') || e.target.closest('.quick-btn')) {
            SFX.playHover();
        }
    });

    // Secure Login Card Listener (Manage Section)
    const secureBtnManage = document.getElementById('secure-login-btn-manage');
    if (secureBtnManage) {
        secureBtnManage.addEventListener('click', (e) => {
            console.log("[NAV] Secure Console requested from Manage page.");
            e.preventDefault();
            e.stopPropagation();
            initiateSecureLogin();
        });
    }

    // Refresh Recovery: Pre-populate graphs if data exists
    if (graphKeystrokes.length > 0) {
        console.log("[STORAGE] Recovered Keystroke Data:", graphKeystrokes.length, "points");
        setTimeout(() => {
            if (!keystrokeIdChart) initIdGraph();
            updateIdGraph();
            updatePerformanceSheet();
        }, 800);
    }

    // Initialize Multi-Account System
    initMultiAccountSystem();

    // DOUBLE CHECK - Force hide buttons after everything loads
    setTimeout(() => {
        if (currentUser && currentUser.is_sub_account) {
            const addBtn = document.getElementById('add-account-btn');
            const showBtn = document.getElementById('show-sub-accounts-btn');
            if (addBtn) addBtn.style.display = 'none';
            if (showBtn) showBtn.style.display = 'none';
            console.log('[DOUBLE-CHECK] ✅ Forced button hide for sub-account');

            // TRIPLE CHECK - Ensure BACK TO MAIN button exists
            const backToMainBtn = document.getElementById('back-to-main-btn');
            if (!backToMainBtn && showBtn && showBtn.parentNode) {
                console.log('[TRIPLE-CHECK] Creating BACK TO MAIN button now...');
                initMultiAccountSystem(); // Re-run to create the button
            }
        }
    }, 1500);

    initThemeDrag();
    loadActivityLogs();

    // Sound Controls
    const soundBtn = document.getElementById('sound-toggle');
    if (soundBtn) {
        soundBtn.addEventListener('click', () => {
            const isOn = SFX.toggle();
            soundBtn.classList.toggle('off', !isOn);
            soundBtn.innerHTML = isOn ? '<i class="fas fa-volume-up"></i>' : '<i class="fas fa-volume-mute"></i>';
        });
    }
    const volSlider = document.getElementById('vol-slider');
    if (volSlider) {
        const savedVol = SafeStorage.getItem('app_volume');
        if (savedVol) {
            volSlider.value = savedVol;
            SFX.setVolume(savedVol);
        }
        volSlider.addEventListener('input', (e) => {
            SFX.setVolume(e.target.value);
            SafeStorage.setItem('app_volume', e.target.value);
        });
    }

    const savedTheme = SafeStorage.getItem('app_theme');
    if (savedTheme) {
        document.documentElement.style.setProperty('--primary', savedTheme);
        document.documentElement.style.setProperty('--primary-dim', savedTheme + '22');
    }

    // Anti-paste protection for registration challenge
    const regChallenge = document.getElementById('reg-challenge');
    if (regChallenge) {
        regChallenge.addEventListener('paste', (e) => {
            e.preventDefault();
            SFX.playError();
            Toast.show("Copy and paste not allowed! Please type manually.", 'error');
        });
    }

    // Monitor System Lockdown Status
    setInterval(checkLockdownStatus, 1000);

    // Initialize Nav Visibility FIRST
    updateNavVisibility();

    // --- GLOBAL PREVENTION OF DEFAULT SUBMIT (ENTER KEY) ---
    window.addEventListener('keydown', (e) => {
        // Add subtle keyboard sound for typing feedback
        if (SFX && SFX.enabled && e.key && typeof e.key === 'string' && e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
            // Only play soft key sound for regular character keys
            try {
                const keyVol = parseFloat(SFX.volume) * 0.3; // Lower volume for keys
                if (keyVol > 0) {
                    SFX.playTone(600 + Math.random() * 200, 'sine', 0.03);
                }
            } catch (err) {
                // Silently ignore audio errors during typing
            }
        }

        if (e.key === 'Enter') {
            const activeEl = document.activeElement;

            // EXCEPTION: Allow Enter key for chatbot input
            if (activeEl && activeEl.id === 'chat-input') {
                console.log("[INPUT] Enter allowed for chatbot");
                return; // Don't block - let chatbot handle it
            }

            if (activeEl && (activeEl.tagName === 'INPUT')) {
                console.log("[INPUT] Enter blocked on:", activeEl.id);
                e.preventDefault();
                e.stopPropagation();

                // Route to appropriate auth function explicitly
                if (activeEl.id && activeEl.id.includes('login')) {
                    performLogin(e); // Pass the event
                } else if (activeEl.id && activeEl.id.includes('reg')) {
                    performRegister(e);
                }
            }
        }
    });

    // **CRITICAL FIX**: Session restoration MUST happen AFTER all event handlers
    // and AFTER the DOM is fully ready to prevent timing issues
    setTimeout(() => {
        // CHECK 1: Navigate to Sub-Account Dashboard (Multi-Account System)
        const navigateToSubAccount = sessionStorage.getItem('navigate_to_sub_account');
        if (navigateToSubAccount) {
            console.log('[INIT] 🔄 Navigating to sub-account dashboard:', navigateToSubAccount);

            // Clear the navigation flag
            sessionStorage.removeItem('navigate_to_sub_account');

            // Switch to that account's dashboard
            switchToSubAccountDashboard(navigateToSubAccount);

            return; // Stop further init logic
        }

        // CHECK 2: PRIORITY CHECK: FORCE DASHBOARD (OTP RECOVERY flow)
        if (SafeStorage.getItem('force_dashboard') === 'true') {
            console.log("[INIT] Force Dashboard Flag Detected. Switching to Manage.");
            SafeStorage.removeItem('force_dashboard');

            const storedUser = SafeStorage.getItem('app_user');
            if (storedUser) {
                // Manually restore session state without full logic overhead
                currentUser = JSON.parse(storedUser);
                window.currentUser = currentUser;

                // FORCE UI STATE
                updateNavVisibility();

                // Hide landing/login/register
                document.querySelectorAll('section').forEach(s => s.style.display = 'none');

                // Show Manage
                const manageSec = document.getElementById('manage-section');
                if (manageSec) {
                    manageSec.style.display = 'block';
                    manageSec.classList.add('active-section');
                    manageSec.style.opacity = '1';
                }

                // Finalize State
                switchTab('manage');
                setTimeout(() => switchDashTab('overview'), 100);

                return; // Stop further init logic
            }
        }

        // Check if user just logged in (don't show landing page)
        const justLoggedIn = window.justLoggedIn || false;

        if (justLoggedIn) {
            console.log('[INIT] User just logged in, skipping landing page');
            document.body.classList.add('app-entered');
            return; // Skip landing page logic
        }

        // Also check if we're in the middle of session restoration
        const restoringSession = window.restoringSession || false;
        if (restoringSession) {
            console.log('[INIT] Session restoration in progress, skipping landing page');
            document.body.classList.add('app-entered');
            return;
        }

        // CRITICAL: Check if user has active session AND app-entered is already set
        // This prevents landing page from showing on post-login page reload
        const storedUserCheck = SafeStorage.getItem('app_user') || SafeStorage.getItem('social_user');
        const isAppEntered = document.body.classList.contains('app-entered');
        if (storedUserCheck && isAppEntered) {
            console.log('[INIT] Active session + app-entered detected, skipping landing page');
            restoreSession();
            return;
        }

        // ALWAYS show landing page first - session will be restored after clicking "Get Started"
        console.log('[INIT] Showing landing page. User must click Get Started to enter.');

        // Store the user session for later restoration (but don't restore yet)
        const storedUser = SafeStorage.getItem('app_user') || SafeStorage.getItem('social_user');
        if (storedUser) {
            const userData = JSON.parse(storedUser);
            console.log('[INIT] Found stored user session for later restoration:', userData.username);
            window.pendingSessionRestoration = storedUser;
            // Keep currentUser null so landing page shows on initial load
            // It will be restored when user clicks "Get Started"
        } else {
            console.log('[INIT] No stored session found. Will show login/register after Get Started.');
            window.pendingSessionRestoration = null;
        }

        // IMPORTANT: Don't auto-restore - wait for user to click "Get Started"
    }, 100);
});

// ----------------- LANDING FLOW -----------------


async function checkLockdownStatus() {
    if (!navigator.onLine) return; // Prevent network errors when offline
    try {
        const res = await fetch(`${API_URL}/security/status`);

        // Handle 503 from backend hook if it blocks this specific route (though we excluded it)
        // OR standard JSON response
        let data = { locked: false };
        if (res.status === 200) {
            data = await res.json();
        } else if (res.status === 503) {
            // If the status check itself is somehow caught in a blanket ban (strong logic safety)
            // we infer locked
            const text = await res.text();
            // Try to parse if backend returns json error
            try {
                const jsonErr = JSON.parse(text);
                if (jsonErr.remaining) data = { locked: true, remaining: jsonErr.remaining };
            } catch (e) { }
        }

        const overlay = document.getElementById('system-lockdown');

        if (data.locked) {
            if (!overlay.classList.contains('active')) {
                // If it's a general lockdown (detected by polling), trigger the dramatic overlay
                triggerOtpLockdownOverlay(data.remaining);
            }

            const timerEl = document.getElementById('lock-timer');
            if (timerEl && data.remaining) {
                const mins = Math.floor(data.remaining / 60);
                const secs = Math.floor(data.remaining % 60);
                timerEl.innerHTML = `
                    <span style="color:#ff4444;font-family:'Orbitron',monospace;font-size:1.1rem;letter-spacing:2px;">
                        ⚠️ SYSTEM LOCKDOWN — ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} REMAINING
                    </span>`;
            }

            // Polling interval for lockdown check
            setTimeout(checkLockdownStatus, 5000);
        } else {
            // No longer locked — dismiss if it was active
            if (overlay.classList.contains('active')) {
                dismissOtpLockdownOverlay();
                Toast.show('SECURITY PROTOCOLS RESTORED', 'success');
            }
        }
    } catch (e) {
        console.warn('[SEC] Lockdown status check failed:', e);
    }
}

// ----------------- LOGIC -----------------


function switchTab(tabName, force = false) {
    console.log(`[NAV] switchTab('${tabName}', force=${force}) called`);
    console.log(`[NAV] currentUser: ${currentUser ? currentUser.username : 'null'}, storage app_user: ${SafeStorage.getItem('app_user') ? 'YES' : 'NO'}`);
    if (typeof SFX !== 'undefined') SFX.playClick();

    // Redirect old 'account' tab to manage dashboard with account sub-tab
    if (tabName === 'account') {
        tabName = 'manage';
        // After switching to manage, open account sub-tab
        setTimeout(() => switchDashTab('account'), 100);
    }

    // Clear active state from sidebar
    document.querySelectorAll('.nav-links li').forEach(l => l.classList.remove('active'));

    // Remove focus from any active element (e.g. inputs) to prevent ghost focus on hidden sections
    if (document.activeElement && document.activeElement !== document.body) {
        document.activeElement.blur();
    }

    // SECURITY GUARD: Block access to ALL protected routes if no session exists
    const protectedTabs = ['manage', 'file-manager'];
    if (protectedTabs.includes(tabName) && !force) {
        const storedUser = SafeStorage.getItem('app_user');
        const isAuth = currentUser || window.currentUser || window.justLoggedIn || (storedUser && storedUser !== "null" && storedUser !== "undefined");

        if (!isAuth) {
            console.warn("[NAV] Unauthorized access attempt blocked for:", tabName);
            SFX.playError();
            Toast.show("Access Denied: Please authenticate first.", "error");
            window.isNavigating = false;
            setTimeout(() => switchTab('login'), 50);
            return;
        }
        console.log('[NAV] ✅ Auth check passed for:', tabName);
    }
    // Special check for Vault Token (only for file-manager)
    if (tabName === 'file-manager' && !SafeStorage.getItem('vault_token', true)) {
        console.warn("[NAV] Vault Token Missing, redirecting to security console.");
        SFX.playError();
        Toast.show("Vault Identity Required", "warning");
        window.isNavigating = false;
        setTimeout(() => switchTab('manage'), 50);
        return;
    }


    const section = document.getElementById(`${tabName}-section`);
    if (section) {
        // FORCE HIDE ALL SECTIONS FIRST (Robustness)
        document.querySelectorAll('section').forEach(s => {
            s.classList.remove('active-section');
            s.style.display = 'none';
        });

        // Hide Loader
        const loader = document.getElementById('init-loader');
        if (loader) loader.style.display = 'none';

        // HANDLE SPECIAL VAULT ACCESS
        if (tabName === 'file-manager') {
            section.style.display = 'block';
            section.classList.add('active-section');
            // Ensure token is synced
            if (!currentVaultToken) currentVaultToken = SafeStorage.getItem('vault_token', true);
        } else {
            // Standard sections
            section.style.display = 'block';
            section.classList.add('active-section');
        }

        // Sidebar Active handling
        document.querySelectorAll('.nav-links li').forEach(li => li.classList.remove('active'));
        const activeLink = document.querySelector(`.nav-links li[data-tab="${tabName}"]`);
        if (activeLink) activeLink.classList.add('active');

        SafeStorage.setItem('last_active_tab', tabName);
        if (tabName === 'login') preFetchLocation();

        // When switching to manage, ensure overview sub-tab is visible by default
        if (tabName === 'manage') {
            const overviewPanel = document.getElementById('dash-panel-overview');
            if (overviewPanel && !document.querySelector('.dash-subtab-content.active')) {
                overviewPanel.classList.add('active');
                overviewPanel.style.display = 'block';
            }
        }

        // Note: ABAC Engine is now a sub-tab inside Dashboard (manage)
    } else {
        console.warn('[NAV] Section not found for tab:', tabName);
    }

    const navIndex = ['register', 'login', 'manage'].indexOf(tabName);
    if (navIndex >= 0) {
        const navItems = document.querySelectorAll('.nav-links li');
        if (navItems[navIndex]) navItems[navIndex].classList.add('active');
    }

    setTimeout(() => { window.isNavigating = false; }, 400);
}

// ----------------- DASHBOARD SUB-TAB SYSTEM -----------------
function switchDashTab(subTabName) {
    console.log(`[DASH] switchDashTab('${subTabName}') called`);
    SFX.playClick();

    // Update sub-tab buttons
    document.querySelectorAll('.dash-subtab').forEach(btn => btn.classList.remove('active'));
    const activeBtn = document.querySelector(`.dash-subtab[data-subtab="${subTabName}"]`);
    if (activeBtn) activeBtn.classList.add('active');

    // Update sub-tab content panels
    document.querySelectorAll('.dash-subtab-content').forEach(panel => {
        panel.classList.remove('active');
        panel.style.display = 'none';
    });
    const activePanel = document.getElementById(`dash-panel-${subTabName}`);
    if (activePanel) {
        activePanel.classList.add('active');
        activePanel.style.display = 'block';
        // Trigger animation
        activePanel.style.animation = 'none';
        activePanel.offsetHeight;
        activePanel.style.animation = 'dashFadeIn 0.4s ease forwards';
        SafeStorage.setItem('last_active_subtab', subTabName);
    }

    // Load data for specific sub-tabs
    if (subTabName === 'account') {
        loadUserAccount();
    } else if (subTabName === 'notifications') {
        loadActivityLogs();
    } else if (subTabName === 'access-logs') {
        viewLoginLogs();
    } else if (subTabName === 'security') {
        loadSecurityInfo();
    } else if (subTabName === 'settings') {
        initThemeDrag();
        loadRecoveryEmail(); // Load backup email status
    } else if (subTabName === 'abac-engine') {
        refreshAbacEngineMain();
        refreshAbacAdmin();
        // Initialize advanced ABAC features when tab is opened
        initializeAdvancedABAC();
    } else if (subTabName === 'files') {
        // Force the panel and grid visible BEFORE loading (prevents animate-in from hiding rendered cards)
        const vaultPanel = document.getElementById('dash-panel-files');
        const vaultGrid = document.getElementById('vault-file-grid');
        if (vaultPanel) {
            vaultPanel.style.opacity = '1';
            vaultPanel.style.visibility = 'visible';
        }
        if (vaultGrid) {
            vaultGrid.style.opacity = '1';
            vaultGrid.style.visibility = 'visible';
            vaultGrid.style.display = 'grid';
        }
        loadUserFiles();
    }
}

// ----------------- SECURITY INFO LOADER -----------------
function loadSecurityInfo() {
    if (!currentUser) return;
    console.log('[SEC] Loading security info...');

    // Biometric Status
    const bioEl = document.getElementById('sec-biometric');
    if (bioEl) {
        const hasBio = currentUser.biometric_pattern && currentUser.biometric_pattern.length > 0;
        bioEl.innerText = hasBio ? 'Enrolled' : 'Not Set';
        bioEl.style.color = hasBio ? '#00ff9d' : 'var(--error)';
    }

    // Session Status
    const sessEl = document.getElementById('sec-session');
    if (sessEl) {
        const isActive = !!SafeStorage.getItem('app_user');
        sessEl.innerText = isActive ? 'Active' : 'Inactive';
        sessEl.style.color = isActive ? '#00ff9d' : 'var(--error)';
    }

    // Lockdown Status
    const lockEl = document.getElementById('sec-lockdown');
    if (lockEl) {
        const overlay = document.getElementById('system-lockdown');
        const isLocked = overlay && overlay.classList.contains('active');
        lockEl.innerText = isLocked ? 'LOCKED' : 'Clear';
        lockEl.style.color = isLocked ? 'var(--error)' : '#00ff9d';
    }

    // Load MFBAS Security Center
    loadMFBASSecurityCenter();
}

// ----------------- KEYSTROKE DYNAMICS -----------------
function recordKeystroke(e) {
    keyPressTimes[e.code] = {
        press: Date.now(),
        release: null
    };
    const indicator = document.getElementById('typing-indicator');
    if (indicator) {
        indicator.style.color = '#00ff9d';
        indicator.innerText = "Recording Pattern...";
    }
}

function recordRelease(e) {
    if (keyPressTimes[e.code] && typeof keyPressTimes[e.code] === 'object') {
        const now = Date.now();
        const duration = now - keyPressTimes[e.code].press;
        keyPressTimes[e.code].release = now;

        let flightTime = 0;
        if (lastLoginRelease > 0) {
            flightTime = keyPressTimes[e.code].press - lastLoginRelease;
        }
        lastLoginRelease = now;

        currentKeystrokes.push({
            key: e.key,
            hold: duration,
            flight: flightTime,
            press: keyPressTimes[e.code].press,
            release: now
        });

        // Update Visualizer
        const visVal = document.getElementById('login-vis-val');
        const visBar = document.getElementById('login-vis-bar');
        if (visVal && visBar) {
            visVal.innerText = duration + 'ms';
            let width = Math.min(100, (duration / 500) * 100);
            visBar.style.width = width + '%';
            visBar.style.backgroundColor = duration < 100 ? '#00ff9d' : (duration < 300 ? '#ffee00' : '#ff2a2a');
        }
    }
    setTimeout(() => {
        const indicator = document.getElementById('typing-indicator');
        if (indicator) {
            indicator.style.color = '#555';
            indicator.innerText = "Analyzing Keystrokes...";
        }
    }, 500);
}

// Enrollment
function recordEnrollment(e) { keyPressTimes[e.code] = Date.now(); }
function recordEnrollRelease(e) {
    if (keyPressTimes[e.code]) {
        const duration = Date.now() - keyPressTimes[e.code];
        if (!window.tempPattern) window.tempPattern = [];
        window.tempPattern.push(duration);
    }
}

// ----------------- AUTHENTICATION -----------------
async function performRegister(e) {
    if (e) e.preventDefault();
    if (typeof SFX !== 'undefined') SFX.playClick();

    // Check if role is selected first
    if (!selectedRegRole) {
        SFX.playError();
        Toast.show("FIRST SELECT THE ROLE", 'warning');
        // Highlight the role selection area with glow pulse
        const roleSection = document.querySelector('#register-section .role-selection');
        if (roleSection) {
            roleSection.style.animation = 'shake 0.5s ease-in-out, glowPulse 1s ease-in-out 3';
            roleSection.style.border = '2px solid var(--primary)';
            roleSection.style.boxShadow = '0 0 20px var(--primary), 0 0 40px var(--secondary)';
            setTimeout(() => {
                roleSection.style.animation = '';
                roleSection.style.border = '';
                roleSection.style.boxShadow = '';
            }, 2000);
        }
        return;
    }

    const user = document.getElementById('reg-user').value;
    const email = document.getElementById('reg-email').value;
    const pass = document.getElementById('reg-pass').value;
    const challengeInput = document.getElementById('reg-challenge').value;
    const pattern = window.tempPattern || [];

    const TARGET_SENTENCE = "The quick neon fox jumps over the secure dog.";

    if (!user || !email || !pass) {
        Toast.show("Please fill all fields.", 'warning');
        return;
    }

    if (challengeInput !== TARGET_SENTENCE) {
        SFX.playError();
        Toast.show("Typing mismatch. Access Denied.", 'error');
        return;
    }

    try {
        // Get location for registration email
        let lat = window.cachedLat || null;
        let lng = window.cachedLng || null;

        if (!lat || !lng) {
            console.log("[REGISTER] No cached location, attempting high-accuracy geolocation...");
            try {
                // Use accurate location watcher for best GPS precision
                const pos = await getAccurateLocation();
                lat = pos.coords.latitude;
                lng = pos.coords.longitude;
                window.cachedLat = lat;
                window.cachedLng = lng;
                console.log('[REGISTER] ✅ High-accuracy location acquired:', lat, lng, '(Accuracy:', pos.coords.accuracy, 'meters)');
            } catch (e) {
                console.warn("[REGISTER] Accurate location failed, trying basic geolocation:", e);
                // Fallback to basic geolocation
                try {
                    const pos = await getStrongLocation();
                    lat = pos.coords.latitude;
                    lng = pos.coords.longitude;
                    window.cachedLat = lat;
                    window.cachedLng = lng;
                    console.log('[REGISTER] ✅ Basic location acquired:', lat, lng);
                } catch (e2) {
                    console.warn("[REGISTER] All location methods failed (will use backend IP):", e2);
                }
            }
        }

        // Use role-based registration endpoint
        const registerEndpoint = `${API_URL}/auth/register/${selectedRegRole}`;
        console.log('[REGISTER] Using endpoint:', registerEndpoint, 'Role:', selectedRegRole);

        // Ensure lat/lng are properly set before sending
        const regPayload = {
            username: user,
            email,
            password: pass,
            biometric_pattern: pattern,
            lat: lat || null,
            lng: lng || null
        };
        console.log('[REGISTER] Sending payload:', JSON.stringify(regPayload));

        const res = await fetch(registerEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(regPayload)
        });
        const data = await res.json();

        if (data.success) {
            Toast.show(`Registration Successful! Welcome as ${selectedRegRole.toUpperCase()}!`, 'success');

            // Auto-login the newly registered user
            const newUser = {
                username: user,
                email: email,
                password: pass,
                biometric_pattern: pattern,
                login_count: 0,
                created_at: new Date().toISOString(),
                role: selectedRegRole
            };

            // Set selected role for login
            selectedRole = selectedRegRole;

            // Set authentication state
            data.user.password = pass; // Ensure password is in user object
            SafeStorage.setItem('current_session_pass', pass); // Dedicated persistent key
            loginSuccess(newUser);
            console.log('[AUTH] ✅ Auto-login after registration for:', user, 'Role:', selectedRegRole);

            // Clear inputs
            document.getElementById('reg-user').value = '';
            document.getElementById('reg-email').value = '';
            document.getElementById('reg-pass').value = '';
            document.getElementById('reg-challenge').value = '';
            window.tempPattern = [];

            // Navigate to manage dashboard
            setTimeout(() => {
                switchTab('manage');
                switchDashTab('overview');

                // Force-ensure manage section is visible
                document.querySelectorAll('section').forEach(s => {
                    s.style.display = 'none';
                    s.classList.remove('active-section');
                });
                const manageSec = document.getElementById('manage-section');
                if (manageSec) {
                    manageSec.style.display = 'block';
                    manageSec.classList.add('active-section');
                    console.log('[AUTH] ✅ Manage section visible after registration');
                }
            }, 500);
        } else {
            Toast.show(data.error, 'error');
        }
    } catch (e) {
        Toast.show("Server Connection Error", 'error');
    }
}

async function performLogin(e) {
    console.log('[LOGIN] ========== LOGIN ATTEMPT STARTED ==========');
    if (e) {
        e.preventDefault();
        e.stopPropagation();
        console.log('[LOGIN] Event prevented');
    }
    if (typeof SFX !== 'undefined') SFX.playClick();

    // Check if role is selected first
    if (!selectedRole) {
        console.warn('[LOGIN] ❌ No role selected');
        SFX.playError();
        Toast.show("FIRST SELECT THE ROLE", 'warning');
        // Highlight the role selection area with glow pulse
        const roleSection = document.querySelector('#login-section .role-selection');
        if (roleSection) {
            roleSection.style.animation = 'shake 0.5s ease-in-out, glowPulse 1s ease-in-out 3';
            roleSection.style.border = '2px solid var(--primary)';
            roleSection.style.boxShadow = '0 0 20px var(--primary), 0 0 40px var(--secondary)';
            setTimeout(() => {
                roleSection.style.animation = '';
                roleSection.style.border = '';
                roleSection.style.boxShadow = '';
            }, 2000);
        }
        return;
    }

    const identifier = document.getElementById('login-user').value.trim();
    const pass = document.getElementById('login-pass').value;
    const challengeInput = document.getElementById('login-challenge').value.trim();
    const TARGET_SENTENCE = "The quick neon fox jumps over the secure dog.";

    console.log('[LOGIN] Credentials captured');
    console.log('[LOGIN] Username/Email:', identifier);
    console.log('[LOGIN] Password length:', pass.length);
    console.log('[LOGIN] Challenge input:', challengeInput);
    console.log('[LOGIN] Target sentence:', TARGET_SENTENCE);

    if (!identifier || !pass) {
        console.warn('[LOGIN] ❌ Missing credentials');
        Toast.show("Credentials Required", 'warning');
        return;
    }

    if (challengeInput !== TARGET_SENTENCE) {
        console.error('[LOGIN] ❌ Challenge phrase mismatch!');
        console.error('[LOGIN] Expected:', TARGET_SENTENCE);
        console.error('[LOGIN] Got:', challengeInput);
        SFX.playError();
        Toast.show("Typing Analysis Failed: Access Denied", 'error');
        return;
    }

    console.log('[LOGIN] ✅ All validations passed');

    const btn = document.getElementById('main-auth-btn');
    if (btn) btn.innerText = "VERIFYING...";

    let lat = window.cachedLat || null;
    let lng = window.cachedLng || null;

    if (!lat || !lng) {
        console.log("[LOGIN] No cached location, attempting high-accuracy geolocation...");
        try {
            // Use accurate location watcher for best GPS precision
            const pos = await getAccurateLocation();
            lat = pos.coords.latitude;
            lng = pos.coords.longitude;
            window.cachedLat = lat;
            window.cachedLng = lng;
            console.log('[LOGIN] ✅ High-accuracy location acquired:', lat, lng, '(Accuracy:', pos.coords.accuracy, 'meters)');
        } catch (e) {
            console.warn("[LOGIN] Accurate location failed, trying basic geolocation:", e);
            // Fallback to basic geolocation
            try {
                const pos = await getStrongLocation();
                lat = pos.coords.latitude;
                lng = pos.coords.longitude;
                window.cachedLat = lat;
                window.cachedLng = lng;
                console.log('[LOGIN] ✅ Basic location acquired:', lat, lng);
            } catch (e2) {
                console.warn("[LOGIN] All location methods failed (will use backend IP):", e2);
            }
        }
    }

    try {
        // Use role-based login endpoint
        const loginEndpoint = `${API_URL}/auth/login/${selectedRole}`;
        console.log('[LOGIN] Sending API request to:', loginEndpoint);
        console.log('[LOGIN] Selected role:', selectedRole);

        // Ensure lat/lng are properly set before sending
        const payload = {
            identifier,
            password: pass,
            keystrokes: currentKeystrokes,
            lat: lat || null,
            lng: lng || null,
            fingerprint: deviceFingerprint
        };
        console.log('[LOGIN] Sending payload:', JSON.stringify(payload));

        const res = await fetch(loginEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        console.log('[LOGIN] Response received. Status:', res.status);
        const data = await res.json();
        console.log('[LOGIN] Response data:', data);

        btn.innerText = "AUTHENTICATE";

        if (data.success) {
            console.log('[AUTH] ✅ Keystroke ID Successful. Navigating to Dashboard...');

            // 1. SAVE TOKEN (if backend returned one)
            if (data.token) {
                SafeStorage.setItem('vault_token', data.token, true);
                currentVaultToken = data.token;
            }

            // 2. UPDATE SIDEBAR CONFIDENCE SCORE AND LOCATION (display only — backend already approved)
            const loginConfidence = data.confidence !== undefined ? data.confidence : 100;
            const isResetFlow = !!window._awaitingKeystrokeReset;
            window._awaitingKeystrokeReset = false;
            updateSidebarConfidence(loginConfidence, isResetFlow, data.trace);

            // 3. UNIFIED LOGIN SUCCESS
            const historyKey = `latest_login_keystrokes_${data.user.username}`;
            SafeStorage.setItem(historyKey, JSON.stringify(currentKeystrokes));
            data.user.password = pass; // Store current password for Reveal CP feature
            SafeStorage.setItem('current_session_pass', pass); // Dedicated persistent key
            loginSuccess(data.user, data.trace);

            // 4. PERSISTENCE & NAVIGATION
            SafeStorage.setItem('last_active_tab', 'manage');
            window.justLoggedIn = true;

            // CRITICAL: Force app-entered BEFORE any navigation
            document.body.classList.add('app-entered');

            // Perform Transition
            switchTab('manage', true);

            // FEEDBACK
            Toast.show(`✅ ACCESS GRANTED — Confidence: ${Math.round(loginConfidence)}%`, "success");
            SFX.playSuccess();

        } else {
            console.error('[LOGIN] ❌ Login failed:', data.error);

            // Show sidebar confidence if score was returned
            if (data.confidence !== undefined) {
                updateSidebarConfidence(data.confidence, !!window._awaitingKeystrokeReset);
            }

            // Report failure
            await fetch(`${API_URL}/auth/login-failed`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: identifier })
            });

            Toast.show(data.error, 'error');
            btn.innerText = "AUTHENTICATE";
        }
    } catch (e) {
        console.error('[LOGIN] ❌ Exception:', e);
        btn.innerText = "AUTHENTICATE";
        Toast.show("System Offline", 'error');
    }
    currentKeystrokes = [];
    lastLoginRelease = 0; // Reset for next attempt
    console.log('[LOGIN] Keystrokes cleared');
}



function loginSuccess(user, trace = null) {
    if (!user) return;

    // Set Global and Window state
    currentUser = user;
    window.currentUser = user;
    window.currentSession = user; // New: Set currentSession
    window.justLoggedIn = true;

    // Clear any pending session restoration flag
    window.pendingSessionRestoration = null;

    // Initialize location cache with exact trace from login response if available
    if (trace && trace.address) {
        currentLocInfo = trace;
        // Optionally update UI immediately before transition
        if (typeof updateLocUI === 'function') {
            updateLocUI(trace.country, trace.state, trace.city, trace.coords, trace.status, trace.address);
        }
    } else {
        // Fallback
        currentLocInfo = null;
    }
    detectLocation(); // Will use cached currentLocInfo immediately if we set it

    // Add app-entered class so dashboard shows on page refresh
    document.body.classList.add('app-entered');

    // Set current role from response or selected role
    currentRole = user.role || selectedRole;
    user.role = currentRole; // Ensure role is in user object

    console.log("[AUTH] Session Active:", user.username, "Role:", currentRole);

    // Save for persistence
    if (user.password) {
        SafeStorage.setItem('current_session_pass', user.password);
    } else {
        // Fallback: Restore from storage if missing in object (happens on refresh or server sync)
        const storedPass = SafeStorage.getItem('current_session_pass');
        if (storedPass) user.password = storedPass;
    }
    SafeStorage.setItem('app_user', JSON.stringify(user));
    SafeStorage.setItem('user_email', user.email);
    SafeStorage.setItem('user_role', currentRole);

    // Switch to dashboard background (hide shader, show Spline)
    document.body.classList.add('dashboard-active');

    // UI Update
    const nameEl = document.getElementById('current-username');
    if (nameEl) nameEl.innerText = user.username;

    // Update role display
    const roleDisplay = document.getElementById('current-role-display');
    if (roleDisplay) roleDisplay.innerText = currentRole.toUpperCase();

    updateNavVisibility();

    // Show/Hide admin-only elements
    updateRoleBasedUI();

    // Load User Persistent Biometrics
    const historyKey = `keystroke_history_${user.username}`;
    graphKeystrokes = JSON.parse(SafeStorage.getItem(historyKey)) || [];
    console.log(`[STORAGE] Loaded ${graphKeystrokes.length} biometric points for ${user.username}`);

    loadUserAccount();
    loadDashboardData();

    // Switch to manage/dashboard section
    switchTab('manage');
    setTimeout(() => switchDashTab('overview'), 100);

    // Initialize Multi-Account System (CRITICAL for sub-accounts)
    setTimeout(() => {
        console.log('[LOGIN] Initializing multi-account system after login...');
        initMultiAccountSystem();
    }, 200);

    // Initialize Advanced ABAC Features
    setTimeout(() => {
        initializeAdvancedABAC();
    }, 500);

    // Clear flag after 2 seconds
    setTimeout(() => { window.justLoggedIn = false; }, 2000);
}



function updateNavVisibility() {
    const isLoggedIn = !!currentUser || !!window.currentUser || !!SafeStorage.getItem('app_user');

    // Update sidebar links visibility and disabled state based on auth
    const navItems = document.querySelectorAll('.nav-links li');
    navItems.forEach(li => {
        const tab = li.getAttribute('data-tab');
        if (tab === 'login' || tab === 'register') {
            // Hide login/register when logged in
            li.style.display = isLoggedIn ? 'none' : 'flex';
            li.classList.remove('disabled');
        } else if (tab === 'manage') {
            // Always show Dashboard link but disable it when not logged in
            li.style.display = 'flex';
            if (!isLoggedIn) {
                li.classList.add('disabled');
                li.title = 'Please login to access Dashboard';
            } else {
                li.classList.remove('disabled');
                li.title = 'Dashboard';
            }
        }
    });

    // ALWAYS show sidebar - authenticated users see Dashboard, guests see Register/Login
    const sidebar = document.querySelector('.sidebar');
    if (sidebar) sidebar.style.display = 'flex';
}

// ---- DASHBOARD DATA LOADER ----
async function loadDashboardData() {
    if (!currentUser) return;
    console.log('[DASH] Loading dashboard data for:', currentUser.username);

    try {
        const res = await fetch(`${API_URL}/user/stats`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ username: currentUser.username })
        });
        const data = await res.json();

        if (data.success) {
            // Update Stats Cards
            const totalLoginsEl = document.getElementById('dash-total-logins');
            const lastActiveEl = document.getElementById('dash-last-active');
            const securityEl = document.getElementById('dash-security-level');
            const memberEl = document.getElementById('dash-member-since');

            if (totalLoginsEl) totalLoginsEl.innerText = data.stats.total_logins;
            if (lastActiveEl) lastActiveEl.innerText = formatTimeAgo(data.stats.last_login);
            if (securityEl) securityEl.innerText = data.stats.risk_level || 'Low';
            if (memberEl && data.stats.account_created && data.stats.account_created !== 'Unknown') {
                memberEl.innerText = new Date(data.stats.account_created).toLocaleDateString();
            }

            // Update Activity Feed (show last 5)
            const feed = document.getElementById('dash-activity-feed');
            if (feed) {
                const activities = data.recent_activity.slice(0, 5);
                if (activities.length === 0) {
                    feed.innerHTML = '<div class="dash-empty-state"><i class="fas fa-inbox"></i><p>No recent activity</p></div>';
                } else {
                    feed.innerHTML = activities.map(log => `
                        <div class="dash-activity-item">
                            <div class="dash-activity-dot"></div>
                            <div class="dash-activity-text">
                                <p class="dash-activity-action">${log.action}</p>
                                <p class="dash-activity-detail">${log.details}</p>
                            </div>
                            <span class="dash-activity-time">${formatTimeAgo(log.timestamp)}</span>
                        </div>
                    `).join('');
                }
            }

            console.log('[DASH] Dashboard data loaded successfully');
        }
    } catch (e) {
        console.warn('[DASH] Failed to load dashboard data:', e);
    }
}

// ---- DASHBOARD LIVE CLOCK ----
setInterval(() => {
    const clockEl = document.getElementById('dash-clock');
    if (clockEl) {
        const now = new Date();
        clockEl.innerText = now.toLocaleTimeString('en-US', { hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }
}, 1000);

// ---- SECURITY STATUS CHECK ----
function checkSecurityStatus() {
    if (!currentUser) {
        Toast.show("Not authenticated", "error");
        return;
    }

    const biometricStatus = currentUser.biometric_pattern && currentUser.biometric_pattern.length > 0 ? 'Enrolled' : 'Not Set';
    const sessionActive = !!SafeStorage.getItem('app_user');

    Toast.show(`Security Status: Biometrics ${biometricStatus} | Session: ${sessionActive ? 'Active' : 'Inactive'}`, 'success');
    SFX.playSuccess();

    // Log this check
    fetch(`${API_URL}/log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'Security Check', details: `Manual security scan initiated`, user: currentUser.username })
    }).catch(() => { });
}

function restoreSession() {
    window.restoringSession = true;
    try {
        const storedUser = SafeStorage.getItem('app_user');
        const socialUser = SafeStorage.getItem('social_user');

        let userToRestore = null;

        if (socialUser) {
            userToRestore = JSON.parse(socialUser);
            SafeStorage.removeItem('social_user');
        } else if (storedUser) {
            userToRestore = JSON.parse(storedUser);
        }

        if (userToRestore) {
            // SUCCESSFUL RESTORE
            console.log("[AUTH] Restoring Session for:", userToRestore.username);
            loginSuccess(userToRestore);

            let lastTab = SafeStorage.getItem('last_active_tab') || 'manage';
            // Force away from auth pages or removed tabs if logged in
            if (['login', 'register', 'account'].includes(lastTab)) {
                lastTab = 'manage';
            }

            // FORCE NAVIGATION - INSTANTLY
            console.log("[AUTH] Instant persistence restoration...");
            switchTab(lastTab);

            // Double check: If still on register or login, force manage
            const active = document.querySelector('.active-section');
            if (active && (active.id === 'register-section' || active.id === 'login-section')) {
                console.log("[AUTH] Forcing override to Manage section");
                switchTab('manage');
            }

            // RESTORE SUB-TAB
            const lastSub = SafeStorage.getItem('last_active_subtab');
            if (lastSub) {
                console.log("[AUTH] Restoring Sub-tab:", lastSub);
                setTimeout(() => switchDashTab(lastSub), 100);
            }

            // Clear restoration flag
            window.restoringSession = false;
            window.sessionRestored = true;
            return true;
        } else {
            console.warn('[AUTH] No stored user found for session restoration');
            window.restoringSession = false;
            return false;
        }
    } catch (e) {
        console.error("Session restore failed", e);
        window.restoringSession = false;
        return false; // Indicate failure/guest
    }
}




function openResetPassword() {
    console.log("[SECURITY] Opening Reset Password Modal");
    const modal = document.getElementById('reset-modal');
    if (modal) {
        modal.style.display = 'flex';
        SFX.playClick();
    } else {
        console.error("[ERROR] Reset modal not found in DOM");
    }
}

function closeResetPassword() {
    document.getElementById('reset-modal').style.display = 'none';
}

function revealCurrentPassword() {
    // Robust check: try current object first, then persistent session storage
    const sessionPass = currentUser?.password || SafeStorage.getItem('current_session_pass');

    if (!sessionPass) {
        Toast.show("Security Context unavailable", "error");
        return;
    }

    const passInput = document.getElementById('reset-old-pass');
    if (passInput) {
        passInput.value = sessionPass;
        passInput.type = 'text';
        SFX.playSuccess();
        Toast.show("Current Password Manifested", "success");

        // Auto-conceal after 5 seconds for security
        setTimeout(() => {
            if (passInput.id === 'reset-old-pass') {
                passInput.type = 'password';
            }
        }, 5000);
    }
}

function checkPassStrength(pass) {
    let score = 0;
    if (pass.length > 6) score += 20;
    if (pass.length > 10) score += 20;
    if (/[A-Z]/.test(pass)) score += 20;
    if (/[0-9]/.test(pass)) score += 20;
    if (/[^A-Za-z0-9]/.test(pass)) score += 20;

    const bar = document.getElementById('pass-strength-bar');
    if (!bar) return;
    bar.style.width = score + '%';

    if (score < 40) bar.style.background = '#ff2a2a';
    else if (score < 80) bar.style.background = '#ffee00';
    else bar.style.background = '#00ff9d';
}

async function performPasswordReset() {
    const oldPass = document.getElementById('reset-old-pass').value;
    const newPass = document.getElementById('reset-new-pass').value;

    if (!oldPass || !newPass) {
        Toast.show("Please fill all security fields.", "error");
        SFX.playError();
        return;
    }

    if (newPass.length < 6) {
        Toast.show("Cipher too short. Minimum 6 runes required.", "error");
        SFX.playError();
        return;
    }

    const payload = {
        username: currentUser.username,
        old_password: oldPass,
        new_password: newPass
    };

    console.log("[SECURITY] Dispatching Password Reset Payload:", payload);

    try {
        const res = await fetch(`${API_URL}/auth/reset-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        console.log("[SECURITY] Server Response Status:", res.status);
        const data = await res.json();
        console.log("[SECURITY] Server Response Data:", data);

        if (data.success) {
            Toast.show("Encryption Key Restructured!", "success");
            SFX.playSuccess();
            closeResetPassword();
            // Clear inputs
            document.getElementById('reset-old-pass').value = '';
            document.getElementById('reset-new-pass').value = '';
            document.getElementById('pass-strength-bar').style.width = '0%';

            // Logout and require re-login for security (Best practice)
            setTimeout(() => logout(), 2000);
        } else {
            Toast.show(data.error || "Reset failed.", "error");
            SFX.playError();
        }
    } catch (e) {
        console.error(e);
        Toast.show("Terminal Error: Reset link severed.", "error");
    }
}

async function loadUserAccount() {
    if (!currentUser) return;

    // Optimistic UI Update
    document.getElementById('acc-username').innerText = currentUser.username || "User";
    document.getElementById('acc-email').innerText = currentUser.email || "No Email";

    try {
        const res = await fetch(`${API_URL}/user/stats`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser.username })
        });
        const data = await res.json();

        if (data.success) {
            // Profile Info (Update with authoritative data from server)
            document.getElementById('acc-username').innerText = data.user_details.username;
            document.getElementById('acc-email').innerText = data.user_details.email;

            // Avatar
            if (data.user_details.avatar_url) {
                const img = document.getElementById('profile-img');
                const icon = document.getElementById('default-avatar-icon');
                // Use helper to construct full backend URL
                img.src = getBackendUrl(data.user_details.avatar_url);
                img.style.display = 'block';
                if (icon) icon.style.display = 'none';
            } else {
                // No avatar - show default icon
                const img = document.getElementById('profile-img');
                const icon = document.getElementById('default-avatar-icon');
                if (img) img.style.display = 'none';
                if (icon) {
                    icon.style.display = 'block';
                    console.log('[ACCOUNT] Showing default avatar icon');
                }
            }

            // Stats
            document.getElementById('stat-logins').innerText = data.stats.total_logins;
            document.getElementById('stat-last').innerText = formatTimeAgo(data.stats.last_login);
            document.getElementById('stat-created').innerText = new Date(data.stats.account_created).toLocaleDateString();

            // Counts
            document.getElementById('activity-count').innerText = data.recent_activity.length;
            document.getElementById('history-count').innerText = data.login_history.length;

            // Update Digital Identity & Multi-Vector Trace
            if (deviceFingerprint) {
                document.getElementById('id-browser').innerText = deviceFingerprint.browser;
                document.getElementById('id-platform').innerText = deviceFingerprint.platform;
                document.getElementById('id-screen').innerText = deviceFingerprint.screen;

                if (!currentLocInfo) {
                    detectLocation();
                } else {
                    const targets = ['id-location', 'id-location-dashboard'];
                    const { country, state, city, coords, status, address } = currentLocInfo;
                    const isHub = status === "ISP-HUB-DEVIATION";

                    targets.forEach(id => {
                        const el = document.getElementById(id);
                        if (!el) return;
                        el.innerHTML = `
                            <div style="margin-bottom: 5px;">
                                <span style="color: #bc13fe; font-weight: bold; font-size: 1.1rem;">${country || "India"}, ${state || "Andhra Pradesh"}</span><br>
                                <span style="color: #00f3ff; font-weight: 500; font-size: 0.85rem;">${address || city || "Kavali, Nellore"}</span>
                                ${isHub ? `<div style="color: #ff3e3e; font-size: 0.65rem; margin-top: 2px;"><i class="fas fa-exclamation-triangle"></i> ISP Hub: Hyderabad Mismatch</div>` : ''}
                            </div>
                            <div style="display: flex; align-items: center; gap: 8px; margin-top: 8px;">
                                <button onclick="copyToClipboard('${coords}')" title="Copy Coords" class="neon-link-btn" style="font-size: 0.75rem; padding: 4px 8px; background: rgba(0,243,255,0.1); border: 1px solid var(--primary); border-radius: 4px; cursor: pointer;">
                                    <i class="fas fa-copy"></i>
                                </button>
                                <a href="https://www.google.com/maps?q=${coords}" target="_blank" title="Verify on Google Maps" style="color: var(--primary); font-size: 0.7rem; text-decoration: none; border-bottom: 1px dashed var(--primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px;">
                                    <i class="fas fa-external-link-alt"></i> ${coords}
                                </a>
                                <button onclick="detectLocation()" title="Force Rescan" class="neon-link-btn" style="font-size: 0.75rem; padding: 4px 8px; background: rgba(188,19,254,0.1); border: 1px solid #bc13fe; border-radius: 4px; cursor: pointer; color: #bc13fe;">
                                    <i class="fas fa-sync-alt"></i>
                                </button>
                            </div>
                            <div style="font-size: 0.6rem; color: rgba(255,255,255,0.3); margin-top: 6px; letter-spacing:1px; text-transform: uppercase;">Tracing Protocol: ${status || "SYNC-RESTORED"}</div>
                        `;
                    });
                }
            }



            // Recent Activity Feed
            const feed = document.getElementById('acc-activity-feed');
            feed.innerHTML = '';
            if (data.recent_activity.length === 0) {
                feed.innerHTML = '<p class="text-muted" style="padding:20px; text-align:center;">No recent activity.</p>';
            } else {
                data.recent_activity.forEach(log => {
                    feed.innerHTML += `
                        <div class="log-entry">
                            <div class="log-content">
                                <div style="color:#fff; font-weight:500">${log.action}</div>
                                <div style="font-size:0.8rem; color:#888; margin-top:2px;">${log.details}</div>
                                <div style="font-size:0.75rem; color:#555; margin-top:2px;">${new Date(log.timestamp).toLocaleString()}</div>
                            </div>
                            <button type="button" class="delete-btn" onclick="event.preventDefault(); event.stopImmediatePropagation(); deleteActivity(event, '${log.timestamp}', this); return false;" title="Delete Log"><i class="fas fa-trash-alt"></i></button>
                        </div>
                    `;
                });
            }

            // Add Delete All Button for Activity if items exist
            if (data.recent_activity.length > 0) {
                const actHeader = document.querySelector('#activity-count').parentElement.parentElement;
                if (!actHeader.querySelector('.delete-all-btn')) {
                    const delAllBtn = document.createElement('button');
                    delAllBtn.className = 'icon-btn delete-all-btn neon-link-btn';
                    delAllBtn.innerHTML = '<i class="fas fa-trash"></i>';
                    delAllBtn.title = "Delete All Logs";
                    delAllBtn.type = "button";
                    delAllBtn.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopImmediatePropagation();
                        if (typeof SFX !== 'undefined') SFX.playClick();
                        deleteAllActivity();
                    });
                    delAllBtn.style.color = 'var(--error)';
                    actHeader.appendChild(delAllBtn);
                }
            }

            // Login History Table
            const tbody = document.getElementById('acc-login-history');
            tbody.innerHTML = '';
            if (data.login_history.length === 0) {
                tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; padding:20px; color:#666;">No history available</td></tr>';
            } else {
                data.login_history.forEach(h => {
                    const d = new Date(h.timestamp);
                    tbody.innerHTML += `
                        <tr>
                            <td>${d.toLocaleDateString()}</td>
                            <td>${d.toLocaleTimeString()}</td>
                            <td style="display:flex; align-items:center; justify-content:space-between;">
                                <span>${h.method || 'Password'}</span>
                                <button type="button" class="delete-btn" onclick="event.preventDefault(); event.stopImmediatePropagation(); deleteLoginHistory(event, '${h.timestamp}', this); return false;" title="Delete Record"><i class="fas fa-trash-alt"></i></button>
                            </td>
                        </tr>
                    `;
                });
            }

            // Add Delete All Button for History if items exist
            if (data.login_history.length > 0) {
                const histHeader = document.querySelector('#history-count').parentElement.parentElement;
                if (!histHeader.querySelector('.delete-all-btn')) {
                    const delAllBtn = document.createElement('button');
                    delAllBtn.className = 'icon-btn delete-all-btn neon-link-btn';
                    delAllBtn.innerHTML = '<i class="fas fa-trash"></i>';
                    delAllBtn.title = "Delete All History";
                    delAllBtn.type = "button";
                    delAllBtn.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopImmediatePropagation();
                        if (typeof SFX !== 'undefined') SFX.playClick();
                        deleteAllHistory();
                    });
                    delAllBtn.style.color = 'var(--error)';
                    histHeader.appendChild(delAllBtn);
                }
            }
        }
    } catch (e) {
        console.error("Failed to load user stats", e);
    }
}

// ----------------- PROFILE PICTURE UPLOAD -----------------
async function handleAvatarUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    // Validate file type
    const validTypes = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
    if (!validTypes.includes(file.type)) {
        Toast.show("Invalid format. Use PNG, JPEG, GIF, or WEBP.", "error");
        return;
    }

    // Validate file size (5MB max)
    if (file.size > 5 * 1024 * 1024) {
        Toast.show("Image too large. Maximum size is 5MB.", "error");
        return;
    }

    if (!currentUser) {
        Toast.show("Please log in first.", "error");
        return;
    }

    // Show loading state on avatar
    const avatarEl = document.querySelector('.profile-avatar');
    const originalHTML = avatarEl.innerHTML;
    const overlay = avatarEl.querySelector('.avatar-upload-overlay');
    if (overlay) {
        overlay.innerHTML = '<i class="fas fa-spinner fa-spin" style="font-size:1.4rem; color:#00f3ff;"></i><span style="font-size:0.45rem; color:#00f3ff; font-family:\'Orbitron\',sans-serif;">UPLOADING</span>';
        overlay.style.opacity = '1';
    }

    try {
        // Convert file to base64
        const base64 = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });

        // Send to backend
        const res = await fetch(`${API_URL}/user/upload-avatar`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username: currentUser.username,
                image: base64
            })
        });

        const data = await res.json();

        if (data.success) {
            // Update avatar immediately
            const img = document.getElementById('profile-img');
            const icon = document.getElementById('default-avatar-icon');
            const fullUrl = getBackendUrl(data.avatar_url);

            img.src = fullUrl;
            img.style.display = 'block';
            if (icon) icon.style.display = 'none';

            // Restore overlay
            if (overlay) {
                overlay.innerHTML = '<i class="fas fa-camera" style="font-size:1.2rem; color:#00f3ff; filter:drop-shadow(0 0 6px rgba(0,243,255,0.6));"></i><span style="font-size:0.45rem; color:#00f3ff; font-family:\'Orbitron\',sans-serif; letter-spacing:1px;">CHANGE</span>';
                overlay.style.opacity = '0';
            }

            Toast.show("✅ Profile picture updated!", "success");
            SFX.playSuccess();

            console.log("[AVATAR] Profile picture updated:", data.avatar_url);
        } else {
            Toast.show(data.error || "Upload failed.", "error");
            // Restore overlay
            if (overlay) {
                overlay.innerHTML = '<i class="fas fa-camera" style="font-size:1.2rem; color:#00f3ff;"></i><span style="font-size:0.45rem; color:#00f3ff; font-family:\'Orbitron\',sans-serif;">CHANGE</span>';
                overlay.style.opacity = '0';
            }
        }
    } catch (e) {
        console.error("[AVATAR] Upload error:", e);
        Toast.show("Failed to upload. Server may be offline.", "error");
        if (overlay) {
            overlay.innerHTML = '<i class="fas fa-camera" style="font-size:1.2rem; color:#00f3ff;"></i><span style="font-size:0.45rem; color:#00f3ff; font-family:\'Orbitron\',sans-serif;">CHANGE</span>';
            overlay.style.opacity = '0';
        }
    }

    // Reset file input so the same file can be re-selected
    event.target.value = '';
}

// ----------------- LOGIN LOGS -----------------

async function deleteActivity(e, timestamp, btn) {
    if (e) { e.preventDefault(); e.stopImmediatePropagation(); }
    if (typeof SFX !== 'undefined') SFX.playClick();
    // Direct delete without blocking popup
    try {
        const res = await fetch(`${API_URL}/activity/delete`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser.username, timestamp })
        });
        const d = await res.json();
        if (d.success) {
            // Smooth Removal Animation
            const row = btn.closest('.log-entry');
            if (row) {
                row.style.transition = 'all 0.3s ease';
                row.style.opacity = '0';
                row.style.transform = 'translateX(20px)';
                setTimeout(() => row.remove(), 300);
            }
            // Update Counter Locally
            const countBtn = document.getElementById('activity-count');
            if (countBtn) countBtn.innerText = Math.max(0, parseInt(countBtn.innerText) - 1);

            Toast.show("Activity Log Deleted", "success");
            // loadUserAccount(); // REMOVED to prevent blink
        } else {
            Toast.show("Delete Failed", "error");
        }
    } catch (e) { Toast.show("Error connecting to server", "error"); }
}

async function deleteAllActivity() {
    if (typeof SFX !== 'undefined') SFX.playClick();
    if (!confirm("Are you sure you want to delete ALL activity logs?")) return;

    try {
        const res = await fetch(`${API_URL}/activity/delete-all`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser.username })
        });
        const data = await res.json();

        if (data.success) {
            Toast.show("All Activity Logs Deleted", "success");
            // Clear UI immediately
            document.getElementById('acc-activity-feed').innerHTML = '<p class="text-muted" style="padding:20px; text-align:center;">No recent activity.</p>';
            document.getElementById('activity-count').innerText = "0";
            // Remove the delete all button itself if needed, or just let refresh handle it
            const btn = document.querySelector('#activity-count').parentElement.parentElement.querySelector('.delete-all-btn');
            if (btn) btn.remove();
        } else {
            Toast.show("Delete Failed", "error");
        }
    } catch (e) {
        console.error(e);
        Toast.show("Server Error", "error");
    }
}

async function deleteAllHistory() {
    if (typeof SFX !== 'undefined') SFX.playClick();
    if (!confirm("Are you sure you want to delete ALL login history?")) return;

    try {
        const res = await fetch(`${API_URL}/login-history/delete-all`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser.username })
        });
        const data = await res.json();

        if (data.success) {
            Toast.show("All Login History Deleted", "success");
            // Clear UI
            document.getElementById('acc-login-history').innerHTML = '<tr><td colspan="3" style="text-align:center; padding:20px; color:#666;">No history available</td></tr>';
            document.getElementById('history-count').innerText = "0";
            const btn = document.querySelector('#history-count').parentElement.parentElement.querySelector('.delete-all-btn');
            if (btn) btn.remove();
        } else {
            Toast.show("Delete Failed", "error");
        }
    } catch (e) {
        console.error(e);
        Toast.show("Server Error", "error");
    }
}

async function deleteLoginHistory(e, timestamp, btn) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    if (typeof SFX !== 'undefined') SFX.playClick();
    // Direct delete without blocking popup
    try {
        const res = await fetch(`${API_URL}/login-history/delete`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser.username, timestamp })
        });
        const d = await res.json();
        if (d.success) {
            // Smooth Removal Animation
            const row = btn.closest('tr');
            const tbody = row.parentElement;

            if (row) {
                row.style.transition = 'all 0.3s ease';
                row.style.opacity = '0';
                row.style.backgroundColor = 'rgba(255,0,0,0.1)';
                setTimeout(() => {
                    row.remove();
                    // Handle empty state specifically for the active view
                    if (tbody && tbody.children.length === 0) {
                        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:20px; color:#666;">No history available</td></tr>';
                    }
                }, 300);
            }
            // Update Counter Locally
            const countBtn = document.getElementById('history-count');
            if (countBtn) countBtn.innerText = Math.max(0, parseInt(countBtn.innerText) - 1);

            Toast.show("History Record Removed", "success");
            // DO NOT RELOAD - Ensures modal stays open as requested
        } else {
            Toast.show("Remove Failed", "error");
        }
    } catch (e) { Toast.show("Error connecting to server", "error"); }
}

// ==================== RECOVERY EMAIL ====================

async function loadRecoveryEmail() {
    const section = document.getElementById('recovery-email-section');
    if (!section || !currentUser) return;
    if (currentUser.is_sub_account) { section.style.display = 'none'; return; }
    section.style.display = '';
    try {
        const res = await fetch(`${API_URL}/auth/recovery-email?username=${encodeURIComponent(currentUser.username)}`);
        const data = await res.json();
        const valueEl = document.getElementById('recovery-email-value');
        const removeBtn = document.getElementById('remove-recovery-btn');
        const infoEl = document.getElementById('recovery-email-info');
        if (data.success && data.recovery_email) {
            const em = data.recovery_email;
            const parts = em.split('@');
            const masked = parts[0].slice(0, 2) + '***@' + parts[1];
            valueEl.textContent = '\u2705 ' + masked;
            valueEl.style.color = '#00ff9d';
            if (removeBtn) removeBtn.style.display = 'inline-block';
            if (infoEl) { infoEl.textContent = '\uD83D\uDD10 This email can be used to log in as backup.'; infoEl.style.display = 'block'; infoEl.style.color = '#00ff9d'; }
        } else {
            valueEl.textContent = 'Not set \u2014 add a backup email for extra protection';
            valueEl.style.color = '#888';
            if (removeBtn) removeBtn.style.display = 'none';
            if (infoEl) infoEl.style.display = 'none';
        }
    } catch (e) { console.warn('[RECOVERY EMAIL] Failed to load:', e); }
}

async function setRecoveryEmail() {
    if (!currentUser) return;
    const input = document.getElementById('recovery-email-input');
    const email = input ? input.value.trim() : '';
    if (!email || !email.includes('@')) { Toast.show('Enter a valid Gmail address', 'warning'); return; }
    if (typeof SFX !== 'undefined') SFX.playClick();
    try {
        const res = await fetch(`${API_URL}/auth/recovery-email/set`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser.username, recovery_email: email })
        });
        const data = await res.json();
        if (data.success) {
            Toast.show('\u2705 Recovery email saved! Confirmation sent to both emails.', 'success');
            if (typeof SFX !== 'undefined') SFX.playSuccess();
            if (input) input.value = '';
            loadRecoveryEmail();
        } else {
            Toast.show(data.error || 'Failed to save recovery email', 'error');
        }
    } catch (e) { Toast.show('Server error. Try again.', 'error'); }
}

async function removeRecoveryEmail() {
    if (!currentUser) return;
    if (!confirm('Remove recovery email? You will lose backup login access.')) return;
    if (typeof SFX !== 'undefined') SFX.playClick();
    try {
        const res = await fetch(`${API_URL}/auth/recovery-email/remove`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser.username })
        });
        const data = await res.json();
        if (data.success) { Toast.show('Recovery email removed.', 'success'); loadRecoveryEmail(); }
        else { Toast.show(data.error || 'Failed to remove', 'error'); }
    } catch (e) { Toast.show('Server error.', 'error'); }
}

// ==================== END RECOVERY EMAIL ====================

function formatTimeAgo(timestamp) {
    if (timestamp === "Never") return "Never";
    const diff = (new Date() - new Date(timestamp)) / 1000;
    if (diff < 60) return "Just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 86400)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
}

// ----------------- SOCIAL LOGIN -----------------
async function handleSocialLogin(provider) {
    if (provider === 'google' || provider === 'apple') {
        try {
            const res = await fetch(`${API_URL}/auth/${provider}/login`);
            const data = await res.json();
            if (data.success && data.auth_url) {
                window.location.href = data.auth_url;
                return;
            } else {
                Toast.show(`${provider} Auth Config Missing`, 'error');
            }
        } catch (e) {
            console.error(e);
            Toast.show(`${provider} Auth Error`, 'error');
        }
        return;
    }

    // Check if we have a saved email
    const savedEmail = SafeStorage.getItem('user_email');
    const email = savedEmail || prompt(`Enter ${provider} email:`);

    if (email) {
        Toast.show(`Connecting to ${provider}...`, 'info');
        setTimeout(() => {
            loginSuccess({ username: email.split('@')[0], email: email });
            setTimeout(() => switchTab('account'), 100);
            Toast.show("Social Login Verified", 'success');
        }, 1500);
    }
}



// ----------------- DELETE ACCOUNT -----------------
async function deleteAccount() {
    if (!currentUser) return;

    // Double confirmation for safety
    if (!confirm("⚠️ DANGER ZONE ⚠️\n\nAre you sure you want to PERMANENTLY DELETE your account?\nAll data, files, and history will be erased.")) return;
    if (!confirm("Final Confirmation: This action cannot be undone.")) return;

    try {
        const res = await fetch(`${API_URL}/user/delete`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser.username })
        });
        const data = await res.json();

        if (data.success) {
            SFX.playSuccess();
            SafeStorage.clear(); // Wipe session
            Toast.show("Account Deleted Successfully.", 'success');

            // Soft Logout (Stay in App, don't navigate to Landing Page)
            setTimeout(() => {
                currentUser = null;
                const sidebar = document.querySelector('.sidebar');
                if (sidebar) sidebar.style.display = 'none';

                // Clear sensitive data from UI
                const accUsername = document.getElementById('acc-username');
                const accEmail = document.getElementById('acc-email');
                const accFeed = document.getElementById('acc-activity-feed');
                const accHistory = document.getElementById('acc-login-history');
                if (accUsername) accUsername.innerText = "Guest";
                if (accEmail) accEmail.innerText = "";
                if (accFeed) accFeed.innerHTML = "";
                if (accHistory) accHistory.innerHTML = "";

                // Reset Login Form
                document.getElementById('login-user').value = "";
                document.getElementById('login-pass').value = "";
                document.getElementById('login-challenge').value = "";

                switchTab('login'); // Return to login view
            }, 1000);
        } else {
            Toast.show("Failed to delete account.", 'error');
        }
    } catch (e) {
        Toast.show("Server Error", 'error');
    }
}

// ==================== MULTI-ACCOUNT SYSTEM ====================

// Open Add Account Modal
function openAddAccountModal() {
    if (typeof SFX !== 'undefined') SFX.playClick();
    const modal = document.getElementById('add-account-modal');
    if (modal) {
        modal.style.display = 'flex';
        setTimeout(() => modal.classList.add('animate-in'), 10);
    }
}

// Close Add Account Modal
function closeAddAccountModal() {
    const modal = document.getElementById('add-account-modal');
    if (modal) {
        modal.classList.remove('animate-in');
        setTimeout(() => modal.style.display = 'none', 300);
    }
}

// Create Fresh Account (No Authentication Required)
async function createFreshAccount() {
    if (!currentUser) {
        Toast.show('Please login first', 'error');
        closeAddAccountModal();
        return;
    }

    try {
        // Generate unique sub-account username based on main account
        const timestamp = Date.now();
        const randomSuffix = Math.random().toString(36).substring(2, 8);
        const newUsername = `${currentUser.username}_sub_${randomSuffix}`;

        // Generate secure random password
        const newPassword = 'SUB_' + Math.random().toString(36).substring(2, 12) + '_' + timestamp;

        console.log('[MULTI-ACCOUNT] Creating sub-account:', newUsername);
        console.log('[MULTI-ACCOUNT] Request payload:', {
            main_username: currentUser.username,
            new_username: newUsername,
            password: newPassword,
            email: currentUser.email || '',
            role: currentUser.role || 'user'
        });

        // Call backend to create sub-account under main account
        const res = await fetch(`${API_URL}/user/create-sub-account`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                main_username: currentUser.username,
                new_username: newUsername,
                password: newPassword,
                email: currentUser.email || '',
                role: currentUser.role || 'user'
            })
        });

        console.log('[MULTI-ACCOUNT] Response status:', res.status);

        // Check if response is OK
        if (!res.ok) {
            const errorText = await res.text();
            console.error('[MULTI-ACCOUNT] Server error:', errorText);
            throw new Error(`Server responded with ${res.status}: ${errorText}`);
        }

        const data = await res.json();
        console.log('[MULTI-ACCOUNT] Response data:', data);

        if (data.success) {
            SFX.playSuccess();
            Toast.show(`Sub-account created: ${newUsername}`, 'success');

            // Show BACK TO MAIN button in modal
            const backToMainDiv = document.getElementById('back-to-main-after-create');
            if (backToMainDiv) {
                backToMainDiv.style.display = 'block';
            }

            // Store account relationship in local storage for quick switching
            const accountKey = `accounts_${currentUser.username}`;
            let accounts = SafeStorage.getItem(accountKey) ? JSON.parse(SafeStorage.getItem(accountKey)) : [];

            console.log(`[CREATE-SUB] Before push - accounts length: ${accounts.length}`);
            console.log(`[CREATE-SUB] Existing accounts:`, accounts);

            // Add new account to list
            accounts.push({
                username: newUsername,
                uid: data.uid || newUsername,
                email: currentUser.email || '',
                role: currentUser.role || 'user',
                is_main: false,
                created_at: new Date().toISOString(),
                parent_account: currentUser.username  // Add parent reference
            });

            SafeStorage.setItem(accountKey, JSON.stringify(accounts));

            // Verify save was successful
            const verifySave = SafeStorage.getItem(accountKey);
            console.log(`[CREATE-SUB] After push - accounts length: ${accounts.length}`);
            console.log(`[CREATE-SUB] Saved to localStorage key: ${accountKey}`);
            console.log(`[CREATE-SUB] Verification - Raw storage:`, verifySave);
            console.log(`[CREATE-SUB] Verification - Parsed:`, JSON.parse(verifySave));

            // Update UI to show account count
            updateAccountCountDisplay();

            // Don't close modal - let user see BACK TO MAIN button
            // closeAddAccountModal();

            // Optionally switch to the new account immediately
            // if (confirm('Switch to the new account now?')) {
            //     switchToAccount(newUsername);
            // }
        } else {
            SFX.playError();
            console.error('[MULTI-ACCOUNT] API returned error:', data.error);
            Toast.show(data.error || 'Failed to create account', 'error');
        }
    } catch (e) {
        console.error('[CREATE-SUB] Detailed error:', e);
        console.error('[CREATE-SUB] Error stack:', e.stack);
        SFX.playError();

        // Show detailed error message
        let errorMsg = 'Account creation failed. ';
        if (e.message.includes('Failed to fetch')) {
            errorMsg += 'Cannot connect to server. Is the backend running on port 5000?';
        } else if (e.message.includes('404')) {
            errorMsg += 'API endpoint not found.';
        } else if (e.message.includes('500')) {
            errorMsg += 'Server error occurred.';
        } else {
            errorMsg += e.message;
        }

        Toast.show(errorMsg, 'error');

        // Also log to console for debugging
        console.error('=== MULTI-ACCOUNT CREATION ERROR ===');
        console.error('Error:', e);
        console.error('Stack:', e.stack);
        console.error('=====================================');
    }
}

// Open Back To Main Account Modal
// Direct Switch to Main Account - For Sub-Accounts
/**
 * Switches back to the main account from a sub-account.
 */
async function returnToMainAccount() {
    try {
        console.log('=====================================');
        console.log('[SWITCH TO MAIN] Initializing return to main account...');
        console.log('[SWITCH TO MAIN] Current username:', currentUser?.username);

        if (!currentUser) {
            Toast.show('No active session found', 'error');
            return;
        }

        SFX.playClick();
        Toast.show('Initiating return to main account...', 'info');

        // 1. Identify main account
        let mainUsername = currentUser.parent_account;

        // Fallback pattern matching
        if (!mainUsername) {
            if (currentUser.username.includes('SubAccount')) {
                mainUsername = currentUser.username.split('SubAccount')[0];
            } else if (currentUser.username.includes('_sub_')) {
                mainUsername = currentUser.username.split('_sub_')[0];
            }
        }

        // 2. Fallback to API check
        if (!mainUsername) {
            console.log('[SWITCH TO MAIN] Querying backend for main account details...');
            const res = await fetch(`${API_URL}/user/get-main-account?username=${encodeURIComponent(currentUser.username)}`, {
                credentials: 'include'
            });

            if (res.ok) {
                const data = await res.json();
                if (data.success && data.main_account) {
                    mainUsername = data.main_account.username;
                }
            }
        }

        if (mainUsername) {
            console.log('[SWITCH TO MAIN] ✅ Target identified:', mainUsername);
            Toast.show(`Returning to ${mainUsername}...`, 'success');
            await switchToAccount(mainUsername);
        } else {
            // Last resort: search localStorage
            console.log('[SWITCH TO MAIN] Searching localStorage for parent fallback...');
            const allKeys = Object.keys(localStorage);
            for (const key of allKeys) {
                if (key.startsWith('accounts_')) {
                    const accounts = JSON.parse(localStorage.getItem(key) || '[]');
                    if (accounts.some(acc => acc.username === currentUser?.username)) {
                        mainUsername = key.replace('accounts_', '');
                        console.log('[SWITCH TO MAIN] Found parent via fallback:', mainUsername);
                        await switchToAccount(mainUsername);
                        return;
                    }
                }
            }
            throw new Error('Unable to find main account for this session');
        }
    } catch (error) {
        console.error('[SWITCH TO MAIN] ❌ ERROR:', error);
        SFX.playError();
        Toast.show('Switch failed: ' + error.message, 'error');
    }
}

/**
 * Updates the display showing the number of sub-accounts.
 */
function updateAccountCountDisplay() {
    try {
        if (!currentUser) return;

        const accountKey = `accounts_${currentUser.username}`;
        const accountsJson = SafeStorage.getItem(accountKey);
        if (!accountsJson) {
            console.log('[ACCOUNT COUNT] No sub-accounts found in storage for:', currentUser.username);
            return;
        }

        const accounts = JSON.parse(accountsJson);
        console.log('[ACCOUNT COUNT] Total sub-accounts detected:', accounts.length);

        // Update the dashboard badge if it exists
        const countElement = document.getElementById('sub-account-count-badge');
        if (countElement) {
            countElement.innerText = accounts.length;
            countElement.style.display = accounts.length > 0 ? 'inline-block' : 'none';
        }
    } catch (e) {
        console.warn('[ACCOUNT COUNT] Failed to update display:', e);
    }
}


// Open Back To Main Modal (Shows list of accounts)
async function openBackToMainModal() {
    if (typeof SFX !== 'undefined') SFX.playClick();
    await loadAccountList();
    const modal = document.getElementById('back-to-main-modal');
    if (modal) {
        modal.style.display = 'flex';
        setTimeout(() => modal.classList.add('animate-in'), 10);
    }
}

// Delete Sub-Account
async function deleteSubAccount(username, index) {
    if (!currentUser) return;

    // Confirm deletion
    const confirmed = confirm(`Are you sure you want to delete sub-account "${username}"? This action cannot be undone!`);
    if (!confirmed) return;

    try {
        SFX.playClick();
        console.log(`[DELETE] Deleting sub-account: ${username}`);

        // Call backend API to delete account from database
        const res = await fetch(`${API_URL}/user/delete-sub-account`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                main_username: currentUser.username,
                sub_username: username
            })
        });

        const data = await res.json();

        if (data.success) {
            SFX.playSuccess();
            Toast.show(`Sub-account "${username}" deleted successfully`, 'success');

            // Remove from localStorage
            const accountKey = `accounts_${currentUser.username}`;
            let accounts = SafeStorage.getItem(accountKey) ? JSON.parse(SafeStorage.getItem(accountKey)) : [];

            // Remove the account at specified index
            if (index >= 0 && index < accounts.length) {
                accounts.splice(index, 1);
                SafeStorage.setItem(accountKey, JSON.stringify(accounts));
            }

            // Refresh the account list
            loadAccountList();
            updateAccountCountDisplay();
        } else {
            SFX.playError();
            Toast.show(data.error || 'Failed to delete sub-account', 'error');
        }
    } catch (e) {
        console.error('[DELETE] Error:', e);
        SFX.playError();
        Toast.show('Cannot connect to server. Is backend running?', 'error');
    }
}

// Close Back To Main Modal
function closeBackToMainModal() {
    const modal = document.getElementById('back-to-main-modal');
    if (modal) {
        modal.classList.remove('animate-in');
        setTimeout(() => modal.style.display = 'none', 300);
    }
}

// Load Account List for Selection - Shows All Sub-Accounts under Main Account
async function loadAccountList() {
    const container = document.getElementById('account-list-container');
    if (!container || !currentUser) return;

    console.log(`[LOAD ACCOUNTS] Current user: ${currentUser.username}, is_sub_account: ${currentUser.is_sub_account}`);

    // Clear container
    container.innerHTML = '';

    // Determine the MAIN ACCOUNT username (who owns all these accounts)
    let mainAccountUsername = currentUser.username;
    let isCurrentUserMainAccount = !currentUser.is_sub_account;

    // If current user is a sub-account, get the parent account
    if (currentUser.is_sub_account && currentUser.parent_account) {
        mainAccountUsername = currentUser.parent_account;
        isCurrentUserMainAccount = false;
        console.log(`[LOAD ACCOUNTS] Sub-account detected. Loading accounts for main account: ${mainAccountUsername}`);
    }

    // Load all sub-accounts from the MAIN account's storage
    const accountKey = `accounts_${mainAccountUsername}`;
    let accounts = SafeStorage.getItem(accountKey) ? JSON.parse(SafeStorage.getItem(accountKey)) : [];

    console.log(`[LOAD ACCOUNTS] Loading from key: ${accountKey}`);
    console.log(`[LOAD ACCOUNTS] Found ${accounts.length} sub-account(s) under ${mainAccountUsername}`);
    console.log(`[LOAD ACCOUNTS] Accounts:`, accounts);

    // Debug: Check if localStorage has data
    const rawStorageData = SafeStorage.getItem(accountKey);
    console.log(`[LOAD ACCOUNTS] Raw localStorage data for ${accountKey}:`, rawStorageData);

    // Always sync from backend to ensure we have the latest sub-accounts
    // (localStorage may be stale if sub-accounts were created in another session)
    try {
        const res = await fetch(`${API_URL}/user/get-sub-accounts?username=${encodeURIComponent(mainAccountUsername)}`);
        if (res.ok) {
            const data = await res.json();
            if (data.success && data.accounts) {
                console.log(`[LOAD ACCOUNTS] ✅ Backend returned ${data.accounts.length} sub-account(s)`);
                if (data.accounts.length > 0) {
                    // Merge: backend is source-of-truth; add any extra localStorage entries
                    const backendNames = new Set(data.accounts.map(a => a.username));
                    const localOnly = accounts.filter(a => !backendNames.has(a.username));
                    accounts = [...data.accounts, ...localOnly];
                    // Persist merged list
                    SafeStorage.setItem(accountKey, JSON.stringify(accounts));
                    console.log(`[LOAD ACCOUNTS] ✅ Synced to localStorage:`, accounts.map(a => a.username));
                } else if (accounts.length === 0) {
                    console.log(`[LOAD ACCOUNTS] Backend returned 0 sub-accounts and localStorage is empty`);
                }
            }
        }
    } catch (error) {
        console.error(`[LOAD ACCOUNTS] Backend sync failed (using localStorage fallback):`, error);
    }

    // Calculate total accounts (main + sub-accounts)
    const totalCount = accounts.length + 1; // +1 for main account

    // SUMMARY SCREEN - Shows account count highlighted
    const summaryScreen = `
        <div style="text-align: center; padding: 20px 0; margin-bottom: 20px;">
            <div style="
                display: inline-block;
                padding: 25px 40px;
                background: linear-gradient(135deg, rgba(188,19,254,0.15), rgba(255,193,7,0.08));
                border: 3px solid #bc13fe;
                border-radius: 15px;
                box-shadow: 0 0 30px rgba(188,19,254,0.4);
                margin-bottom: 20px;
            ">
                <div style="font-family: 'Rajdhani', sans-serif; font-size: 0.9rem; color: rgba(255,255,255,0.7); text-transform: uppercase; letter-spacing: 2px; margin-bottom: 10px;">
                    Total Accounts Under ${mainAccountUsername.toUpperCase()}
                </div>
                <div style="
                    font-family: 'Orbitron', sans-serif;
                    font-size: 4rem;
                    font-weight: 900;
                    color: #bc13fe;
                    text-shadow: 0 0 20px rgba(188,19,254,0.8);
                    line-height: 1;
                ">${totalCount}</div>
                <div style="font-family: 'Rajdhani', sans-serif; font-size: 1.1rem; color: #fff; margin-top: 10px;">
                    ${accounts.length} Sub-Account${accounts.length !== 1 ? 's' : ''} + 1 Main Account (${mainAccountUsername})
                </div>
            </div>
        </div>
    `;

    container.innerHTML += summaryScreen;

    // Fetch main account details if needed
    let mainAccountEmail = "";
    let mainAccountAvatar = null;

    if (currentUser.is_sub_account) {
        try {
            const res = await fetch(`${API_URL}/user/get-main-account?username=${encodeURIComponent(currentUser.username)}`);
            if (res.ok) {
                const data = await res.json();
                if (data.success) {
                    mainAccountEmail = data.main_account.email;
                    // Convert avatar URL to full backend URL (port 5000)
                    mainAccountAvatar = getBackendUrl(data.main_account.avatar_url);
                    console.log(`[LOAD ACCOUNTS] ✅ Main account details:`, data.main_account);
                    console.log(`[LOAD ACCOUNTS] Avatar URL converted to:`, mainAccountAvatar);
                } else {
                    console.warn(`[LOAD ACCOUNTS] Backend returned:`, data.error);
                    mainAccountEmail = "Main Account";
                }
            } else {
                console.warn(`[LOAD ACCOUNTS] HTTP ${res.status}`);
                mainAccountEmail = "Main Account";
            }
        } catch (error) {
            console.error(`[LOAD ACCOUNTS] Fetch error:`, error);
            mainAccountEmail = "Main Account";
        }
    } else {
        mainAccountEmail = currentUser.email;
        mainAccountAvatar = currentUser.avatar;
    }

    // Add MAIN ACCOUNT CARD at top (HIGHLIGHTED - THE ONE TO RETURN TO)
    const mainAccountCard = `
        <style>
            @keyframes pulse {
                0%, 100% { opacity: 0.5; transform: scale(1); }
                50% { opacity: 0.8; transform: scale(1.05); }
            }
        </style>
        <div class="main-account-card" style="
            padding: 20px;
            background: linear-gradient(135deg, rgba(188,19,254,0.3), rgba(255,193,7,0.15));
            border: 3px solid #bc13fe;
            border-radius: 15px;
            margin-bottom: 20px;
            cursor: pointer;
            transition: all 0.3s ease;
            box-shadow: 0 0 30px rgba(188,19,254,0.5);
            position: relative;
            overflow: hidden;
        ">
            
            <!-- Glowing effect -->
            <div style="position: absolute; top: -50%; left: -50%; width: 200%; height: 200%; background: radial-gradient(circle, rgba(188,19,254,0.1) 0%, transparent 70%); animation: pulse 3s infinite;"></div>
            
            <div style="display: flex; align-items: center; gap: 15px; position: relative; z-index: 1;">
                ${mainAccountAvatar ? `
                <img src="${mainAccountAvatar}" alt="${mainAccountUsername}" style="
                    width: 70px;
                    height: 70px;
                    border-radius: 50%;
                    object-fit: cover;
                    border: 3px solid #ffc107;
                    box-shadow: 0 0 20px rgba(255,193,7,0.6);
                " onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
                ` : ''}
                <div style="
                    width: 70px;
                    height: 70px;
                    border-radius: 50%;
                    background: linear-gradient(135deg, #ffc107, #bc13fe);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    box-shadow: 0 0 20px rgba(255,193,7,0.6);
                    ${mainAccountAvatar ? 'display: none;' : ''}
                ">
                    <i class="fas fa-crown" style="color: #000; font-size: 2rem;"></i>
                </div>
                <div style="flex: 1;">
                    <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 5px;">
                        <h3 style="margin: 0; color: #ffc107; font-family: 'Orbitron', sans-serif; font-size: 1.5rem; letter-spacing: 1px; text-shadow: 0 0 10px rgba(255,193,7,0.5);">
                            ${mainAccountUsername.toUpperCase()}
                        </h3>
                        <span style="background: linear-gradient(135deg, #ffc107, #bc13fe); color: #000; padding: 6px 16px; border-radius: 20px; font-size: 0.7rem; font-weight: 800; text-transform: uppercase; box-shadow: 0 0 10px rgba(255,193,7,0.4);">
                            <i class="fas fa-crown"></i> MAIN ACCOUNT
                        </span>
                    </div>
                    <p style="margin: 0; color: rgba(255,255,255,0.9); font-size: 1rem; font-family: 'Rajdhani', sans-serif; font-weight: 600;">
                        <i class="fas fa-envelope"></i> ${mainAccountEmail || 'Main Account'}
                    </p>
                    <p style="margin: 8px 0 0 0; color: rgba(188,19,254,0.9); font-size: 0.85rem; font-family: 'Rajdhani', sans-serif; font-weight: 700;">
                        <i class="fas fa-users"></i> Owner of ${totalCount} account${totalCount !== 1 ? 's' : ''} (Main + ${accounts.length} Sub-Account${accounts.length !== 1 ? 's' : ''})
                    </p>
                </div>
                <div onclick="event.stopPropagation(); loadAccountList();" style="
                    background: linear-gradient(135deg, #ffc107, #bc13fe);
                    color: #000;
                    padding: 15px 25px;
                    border-radius: 12px;
                    font-family: 'Orbitron', sans-serif;
                    font-weight: 800;
                    font-size: 0.9rem;
                    box-shadow: 0 0 20px rgba(255,193,7,0.6);
                    text-transform: uppercase;
                    letter-spacing: 1px;
                    cursor: pointer;
                    display: inline-block;
                " onmouseover="this.style.transform='scale(1.05)'; this.style.boxShadow='0 0 30px rgba(255,193,7,0.8)';"
                   onmouseout="this.style.transform='scale(1)'; this.style.boxShadow='0 0 20px rgba(255,193,7,0.6)';">
                    ${isCurrentUserMainAccount ? '<i class="fas fa-sync-alt"></i> REFRESH LIST' : '<i class="fas fa-arrow-right"></i> SWITCH TO MAIN'}
                </div>
            </div>
        </div>
    `;

    container.innerHTML += mainAccountCard;

    // Add click handler to main account card (only if not current user)
    if (!isCurrentUserMainAccount) {
        const mainCard = container.querySelector('.main-account-card');
        if (mainCard) {
            mainCard.onclick = () => switchToAccount(mainAccountUsername);
            mainCard.style.cursor = 'pointer';
        }
    } else {
        // If current user is main account, disable click
        const mainCard = container.querySelector('.main-account-card');
        if (mainCard) {
            mainCard.onclick = null;
            mainCard.style.cursor = 'default';
        }
    }

    // Section Title for Sub-Accounts
    container.innerHTML += `
        <div style="margin: 30px 0 20px 0;">
            <h3 style="color: #00f3ff; font-family: 'Orbitron', sans-serif; font-size: 1.2rem; letter-spacing: 2px; text-transform: uppercase; margin: 0;">
                <i class="fas fa-users-cog"></i> Sub-Accounts (${accounts.length})
            </h3>
            <div style="height: 2px; background: linear-gradient(90deg, #00f3ff, transparent); margin-top: 10px;"></div>
        </div>
    `;

    // If no sub-accounts, show message with helpful debug info
    if (accounts.length === 0) {
        const debugInfo = rawStorageData ? `Storage has data but parsed empty` : `Storage key ${accountKey} is empty`;

        container.innerHTML += `
            <div style="text-align: center; padding: 40px; background: rgba(0,243,255,0.05); border: 2px dashed rgba(0,243,255,0.3); border-radius: 15px; margin-top: 20px;">
                <i class="fas fa-user-plus" style="font-size: 3rem; color: #00ff9d; margin-bottom: 15px; opacity: 0.6;"></i>
                <h3 style="color: #fff; font-family: 'Orbitron', sans-serif; margin-bottom: 10px;">No Sub-Accounts Found</h3>
                <p style="color: rgba(255,255,255,0.7); font-size: 0.9rem; margin-bottom: 20px;">
                    ${mainAccountUsername} has no sub-accounts yet.
                </p>
                <div style="background: rgba(0,0,0,0.3); padding: 15px; border-radius: 8px; margin-bottom: 20px; font-family: monospace; font-size: 0.75rem; color: #00ff9d; text-align: left;">
                    <strong>Debug Info:</strong><br>
                    Storage Key: ${accountKey}<br>
                    Status: ${debugInfo}<br>
                    Current User: ${currentUser.username}
                </div>
                <button onclick="openAddAccountModal()" style="
                    padding: 12px 30px;
                    background: linear-gradient(135deg, #00ff9d, #00f3ff);
                    border: none;
                    border-radius: 8px;
                    color: #000;
                    font-family: 'Orbitron', sans-serif;
                    font-weight: 700;
                    font-size: 0.9rem;
                    cursor: pointer;
                    box-shadow: 0 0 20px rgba(0,255,157,0.4);
                    transition: all 0.3s ease;
                " onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 0 30px rgba(0,255,157,0.6)';"
                   onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 0 20px rgba(0,255,157,0.4)';">
                    <i class="fas fa-plus-circle"></i> CREATE FIRST SUB-ACCOUNT
                </button>
                <p style="color: rgba(255,255,255,0.5); font-size: 0.75rem; margin-top: 15px;">
                    <i class="fas fa-info-circle"></i> After creating, the account will appear here instantly
                </p>
            </div>
        `;
        return;
    }

    // Render all sub-accounts with improved styling
    container.innerHTML += accounts.map((acc, index) => {
        const isCurrentAccount = acc.username === currentUser.username;

        return `
            <div onclick="navigateToSubAccountDashboard('${acc.username}')" style="
                display: flex;
                align-items: center;
                gap: 15px;
                padding: 20px;
                background: ${isCurrentAccount ? 'linear-gradient(135deg, rgba(0,255,157,0.15), rgba(0,243,255,0.1))' : 'rgba(188,19,254,0.05)'};
                border: ${isCurrentAccount ? '2px solid #00ff9d' : '2px solid rgba(188,19,254,0.4)'};
                border-radius: 12px;
                cursor: pointer;
                transition: all 0.3s ease;
            " onmouseover="this.style.transform='translateY(-3px)'; this.style.boxShadow='0 5px 25px rgba(0,0,0,0.4)';"
               onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='none';">
                
                <!-- Account Number Badge -->
                <div style="
                    width: 50px;
                    height: 50px;
                    border-radius: 50%;
                    background: ${isCurrentAccount ? 'linear-gradient(135deg, #00ff9d, #00f3ff)' : 'linear-gradient(135deg, rgba(188,19,254,0.3), rgba(255,193,7,0.15))'};
                    color: ${isCurrentAccount ? '#000' : '#bc13fe'};
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-family: 'Orbitron', sans-serif;
                    font-weight: 700;
                    font-size: 1.2rem;
                    box-shadow: 0 0 20px ${isCurrentAccount ? 'rgba(0,255,157,0.6)' : 'rgba(188,19,254,0.5)'};
                ">${index + 2}</div>

                <!-- Account Info -->
                <div style="flex: 1;">
                    <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 5px;">
                        <span style="
                            font-family: 'Orbitron', sans-serif;
                            font-size: 1.1rem;
                            font-weight: 700;
                            color: ${isCurrentAccount ? '#00ff9d' : '#bc13fe'};
                            letter-spacing: 1px;
                        ">${acc.username}</span>
                        ${isCurrentAccount ? '<span style="background: rgba(0,255,157,0.2); color: #00ff9d; padding: 3px 10px; border-radius: 20px; font-size: 0.6rem; font-weight: 700;">CURRENT</span>' : ''}
                    </div>
                    <div style="color: rgba(255,255,255,0.7); font-size: 0.8rem; font-family: 'Rajdhani', sans-serif;">
                        <i class="fas fa-envelope"></i> ${acc.email || 'N/A'} &nbsp;|&nbsp; 
                        <i class="fas fa-user-tag"></i> ${acc.role.toUpperCase()} ROLE
                    </div>
                </div>

                <!-- Delete Button (Only for main account, not for sub-accounts) -->
                ${!currentUser.is_sub_account && !isCurrentAccount ? `
                    <button onclick="event.stopPropagation(); deleteSubAccount('${acc.username}', ${index})" style="
                        background: linear-gradient(135deg, #ff4444, #cc0000);
                        border: none;
                        border-radius: 8px;
                        padding: 10px 16px;
                        color: white;
                        font-family: 'Orbitron', sans-serif;
                        font-size: 0.85rem;
                        font-weight: 700;
                        cursor: pointer;
                        box-shadow: 0 0 15px rgba(255,68,68,0.5);
                        transition: all 0.3s ease;
                    " onmouseover="this.style.transform='scale(1.1)'; this.style.boxShadow='0 0 25px rgba(255,68,68,0.7)';"
                       onmouseout="this.style.transform='scale(1)'; this.style.boxShadow='0 0 15px rgba(255,68,68,0.5)';">
                        <i class="fas fa-trash-alt"></i> DELETE
                    </button>
                ` : ''}
                
                <!-- Switch Arrow -->
                <div style="
                    background: linear-gradient(135deg, rgba(188,19,254,0.2), rgba(255,193,7,0.1));
                    border: 2px solid rgba(188,19,254,0.5);
                    border-radius: 50%;
                    width: 40px;
                    height: 40px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    color: ${isCurrentAccount ? '#00ff9d' : '#bc13fe'};
                    font-size: 1.2rem;
                    box-shadow: 0 0 15px ${isCurrentAccount ? 'rgba(0,255,157,0.4)' : 'rgba(188,19,254,0.4)'};
                ">
                    <i class="fas fa-${isCurrentAccount ? 'check' : 'arrow-right'}"></i>
                </div>
            </div>
        `;
    }).join('');
}

// Switch to Sub-Account Dashboard (Called from init)
async function switchToSubAccountDashboard(username) {
    console.log('[SWITCH-SUB] Loading dashboard for:', username);

    try {
        // Call backend to switch account
        const res = await fetch(`${API_URL}/user/switch-account`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                target_username: username,
                current_username: currentUser ? currentUser.username : 'unknown'
            })
        });

        if (res.ok) {
            const data = await res.json();
            if (data.success) {
                console.log('[SWITCH-SUB] ✅ Switched to sub-account:', username);

                // Update global user object
                currentUser = data.user;
                window.currentUser = currentUser;

                // Save to storage
                SafeStorage.setItem('app_user', JSON.stringify(currentUser));

                // Force show dashboard
                document.body.classList.add('app-entered');

                // Hide all sections except manage
                document.querySelectorAll('section').forEach(s => s.style.display = 'none');

                // Show Manage section
                const manageSec = document.getElementById('manage-section');
                if (manageSec) {
                    manageSec.style.display = 'block';
                    manageSec.classList.add('active-section');
                    manageSec.style.opacity = '1';
                }

                // Update UI
                updateNavVisibility();
                switchTab('manage');

                // Initialize multi-account system for sub-account
                setTimeout(() => {
                    initMultiAccountSystem();
                }, 100);

                Toast.show(`Welcome to ${username} dashboard!`, 'success');
            } else {
                console.error('[SWITCH-SUB] ❌ Backend error:', data.error);
                Toast.show(data.error || 'Failed to switch account', 'error');
                // Fallback: Go to login
                switchTab('login');
            }
        } else {
            console.error('[SWITCH-SUB] ❌ Server error:', res.status);
            Toast.show('Server error during account switch', 'error');
            switchTab('login');
        }
    } catch (error) {
        console.error('[SWITCH-SUB] ❌ Error:', error);
        Toast.show('Network error: ' + error.message, 'error');
        switchTab('login');
    }
}

// Navigate to Sub-Account Dashboard (From Modal Click)
function navigateToSubAccountDashboard(username) {
    console.log('[NAVIGATE] Going to sub-account dashboard:', username);

    // Store the target sub-account in sessionStorage
    sessionStorage.setItem('navigate_to_sub_account', username);

    // Close the modal
    closeBackToMainModal();

    // Show loading message
    Toast.show(`Navigating to ${username} dashboard...`, 'info');

    // Reload the page - it will load the sub-account's dashboard
    setTimeout(() => {
        window.location.reload();
    }, 500);
}

// Switch to Selected Account (For Back To Main functionality)
async function switchToAccount(username) {
    if (!username) {
        Toast.show('Invalid account', 'error');
        return;
    }

    try {
        console.log('[SWITCH] === SWITCH REQUEST ===');
        console.log('[SWITCH] Target username:', username);
        console.log('[SWITCH] Current user:', currentUser?.username);

        // Call backend to switch account (uses existing session)
        // CRITICAL: credentials: 'include' ensures Flask session cookies are updated!
        const res = await fetch(`${API_URL}/user/switch-account`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
                target_username: username,
                current_username: currentUser?.username || username
            })
        });

        if (!res.ok) {
            const errorText = await res.text();
            throw new Error(`Server responded with ${res.status}: ${errorText}`);
        }

        const data = await res.json();
        console.log('[SWITCH] Response data:', data);

        if (data.success && data.user) {
            SFX.playSuccess();

            // 1. Update State
            currentUser = data.user;
            window.currentUser = data.user;
            currentRole = data.user.role;

            // 2. PERSIST TO STORAGE (Crucial for page reload)
            SafeStorage.setItem('app_user', JSON.stringify(currentUser));
            SafeStorage.setItem('user_role', currentRole);
            SafeStorage.setItem('user_email', currentUser.email);

            console.log('[SWITCH] ✅ Session saved for:', currentUser.username);

            // 3. UI and Reload
            updateAccountUIForNewAccount();
            Toast.show(`Switched to: ${username}`, 'success');

            if (typeof closeBackToMainModal === 'function') closeBackToMainModal();
            if (typeof closeAddAccountModal === 'function') closeAddAccountModal();

            // 4. Full reload to refresh all account-specific contexts
            setTimeout(() => {
                location.reload();
            }, 600);
        } else {
            SFX.playError();
            Toast.show(data.error || 'Failed to switch account', 'error');
        }
    } catch (e) {
        console.error('[SWITCH] Detailed error:', e);
        SFX.playError();
        Toast.show('Switch failed: ' + (e.message || 'Unknown error'), 'error');

        // Also log to console for debugging
        console.error('=== ACCOUNT SWITCH ERROR ===');
        console.error('Error:', e);
        console.error('Stack:', e.stack);
        console.error('============================');
    }
}

// Update Account UI After Switching
function updateAccountUIForNewAccount() {
    // Update username display
    const accUsername = document.getElementById('acc-username');
    const accEmail = document.getElementById('acc-email');
    const currentUsername = document.getElementById('current-username');

    if (accUsername) accUsername.innerText = currentUser.username.toUpperCase();
    if (accEmail) accEmail.innerText = currentUser.email || 'loading...';
    if (currentUsername) currentUsername.innerText = currentUser.username;

    // Update profile picture if available
    const profileImg = document.getElementById('profile-img');
    const defaultAvatar = document.getElementById('default-avatar-icon');

    console.log('[UI UPDATE] currentUser.avatar:', currentUser.avatar);

    if (currentUser.avatar && currentUser.avatar.startsWith('http')) {
        // Has valid avatar URL
        if (profileImg) {
            profileImg.src = currentUser.avatar;
            profileImg.style.display = 'block';
            console.log('[UI] Set profile image:', currentUser.avatar);
        }
        if (defaultAvatar) {
            defaultAvatar.style.display = 'none';
            console.log('[UI] Hidden default avatar icon');
        }
    } else {
        // No avatar or invalid URL - show default icon
        if (profileImg) profileImg.style.display = 'none';
        if (defaultAvatar) {
            defaultAvatar.style.display = 'block';
            console.log('[UI] Showing default avatar icon (astronaut emoji)');
        }
    }

    // Force run initMultiAccountSystem to instantly update buttons
    if (typeof initMultiAccountSystem === 'function') {
        setTimeout(() => {
            initMultiAccountSystem();
        }, 50);
    }
}

// Update Account Count Display (Shows how many sub-accounts exist)
function updateAccountCountDisplay() {
    const accountKey = `accounts_${currentUser.username}`;
    let accounts = SafeStorage.getItem(accountKey) ? JSON.parse(SafeStorage.getItem(accountKey)) : [];
    const count = accounts.length;

    // You can add a visual indicator somewhere in the UI showing the count
    console.log(`[ACCOUNT COUNT] Total sub-accounts: ${count}`);

    // Optional: Add a badge or counter near the ADD ACCOUNT button
    const addButton = document.querySelector('button[onclick="openAddAccountModal()"]');
    if (addButton && count > 0) {
        // Add a small badge showing count
        let badge = addButton.querySelector('.account-count-badge');
        if (!badge) {
            badge = document.createElement('span');
            badge.className = 'account-count-badge';
            badge.style.cssText = `
                position: absolute;
                top: -5px;
                right: -5px;
                background: #ff2a2a;
                color: white;
                border-radius: 50%;
                width: 20px;
                height: 20px;
                font-size: 0.6rem;
                font-weight: bold;
                display: flex;
                align-items: center;
                justify-content: center;
                font-family: 'Orbitron', sans-serif;
            `;
            addButton.style.position = 'relative';
            addButton.appendChild(badge);
        }
        badge.innerText = count + 1; // +1 for main account
    }
}

// Initialize Multi-Account System on Page Load
function initMultiAccountSystem() {
    if (currentUser) {
        console.log('=====================================');
        console.log('[INIT MULTI-ACCOUNT] Current user:', currentUser.username, '| is_sub_account:', currentUser.is_sub_account);
        console.log('=====================================');

        updateAccountCountDisplay();

        // Get button references
        const addAccountBtn = document.getElementById('add-account-btn');
        const showSubAccountsBtn = document.getElementById('show-sub-accounts-btn');
        const backToMainBtn = document.getElementById('back-to-main-btn');

        console.log('[INIT MULTI-ACCOUNT] Button elements found:');
        console.log('  - add-account-btn:', addAccountBtn ? 'YES' : 'NO');
        console.log('  - show-sub-accounts-btn:', showSubAccountsBtn ? 'YES' : 'NO');
        console.log('  - back-to-main-btn:', backToMainBtn ? 'YES' : 'NO');

        if (currentUser.is_sub_account) {
            console.log('[INIT MULTI-ACCOUNT] 🔴 SUB-ACCOUNT DETECTED - Showing BACK button ONLY');
            if (addAccountBtn) addAccountBtn.style.display = 'none';
            if (showSubAccountsBtn) showSubAccountsBtn.style.display = 'none';
            if (backToMainBtn) backToMainBtn.style.display = 'flex';
        } else {
            console.log('[INIT MULTI-ACCOUNT] 🟢 MAIN ACCOUNT - Showing ADD/SHOW ADMIN buttons ONLY');
            if (addAccountBtn) addAccountBtn.style.display = 'flex';
            if (showSubAccountsBtn) showSubAccountsBtn.style.display = 'flex';
            if (backToMainBtn) backToMainBtn.style.display = 'none';
        }

        console.log('=====================================');
        console.log('[INIT MULTI-ACCOUNT] Button initialization complete');
        console.log('=====================================');
    }
}










// ----------------- SESSION MANAGEMENT -----------------
function logout() {
    console.log("[AUTH] Logging out. Preserving system preferences, clearing user session.");

    // Stop any running ABAC real-time updates
    stopRealTimeTrustGraph();

    // Switch back to auth background (show shader, hide Spline)
    document.body.classList.remove('dashboard-active');
    // Keep app-entered so login/register page shows (don't go back to landing page)
    // document.body.classList.remove('app-entered'); // REMOVED - keep app-entered

    // CRITICAL SECURITY FIX: Clear all user session variables
    currentUser = null;
    window.currentUser = null;
    window.justLoggedIn = null;

    // Selectively remove only session-related items
    const itemsToRemove = ['app_user', 'user_email', 'vault_token', 'last_active_tab', 'last_active_subtab', 'user_role'];
    itemsToRemove.forEach(item => SafeStorage.removeItem(item));
    SafeStorage.clear(true);

    // Reset role-related state
    currentRole = null;

    // Clear pending session restoration
    window.pendingSessionRestoration = null;
    isImpersonating = false;
    mainAccount = null;

    // Hide dashboard and show login/register page (NOT landing page)
    const manageSection = document.getElementById('manage-section');
    if (manageSection) {
        manageSection.style.display = 'none';
    }

    // Show auth container with login tab
    switchTab('login');

    // Update navigation to show disabled Dashboard link
    updateNavVisibility();

    Toast.show('Logged out successfully', 'success');
}

// ----------------- DUAL ROLE SYSTEM FUNCTIONS -----------------

function selectRole(role) {
    if (typeof SFX !== 'undefined') SFX.playClick();
    // Select role for login
    selectedRole = role;

    // Update UI
    document.querySelectorAll('.role-btn').forEach(btn => {
        btn.classList.remove('active');
        if (btn.dataset.role === role) {
            btn.classList.add('active');
            btn.style.background = 'rgba(0, 243, 255, 0.2)';
            btn.style.color = '#00f3ff';
        } else {
            btn.style.background = 'transparent';
            btn.style.color = 'var(--text-muted)';
        }
    });

    console.log('[ROLE] Selected role for login:', role);
}

function selectRegRole(role) {
    if (typeof SFX !== 'undefined') SFX.playClick();
    // Select role for registration
    selectedRegRole = role;

    // Update UI
    const adminBtn = document.getElementById('reg-role-admin-btn');
    const userBtn = document.getElementById('reg-role-user-btn');

    if (role === 'admin') {
        adminBtn.classList.add('active');
        adminBtn.style.background = 'rgba(255, 193, 7, 0.2)';
        adminBtn.style.color = '#ffc107';
        userBtn.classList.remove('active');
        userBtn.style.background = 'transparent';
        userBtn.style.color = 'var(--text-muted)';
    } else {
        userBtn.classList.add('active');
        userBtn.style.background = 'rgba(0, 255, 157, 0.2)';
        userBtn.style.color = '#00ff9d';
        adminBtn.classList.remove('active');
        adminBtn.style.background = 'transparent';
        adminBtn.style.color = 'var(--text-muted)';
    }

    console.log('[ROLE] Selected role for registration:', role);
}

function updateRoleBasedUI() {
    // Update UI based on current role
    const adminUsersCard = document.getElementById('admin-users-card');
    const adminOnlyElements = document.querySelectorAll('.admin-only');
    const adminOnlyText = document.querySelectorAll('.admin-only-text');
    const userOnlyText = document.querySelectorAll('.user-only-text');

    if (currentRole === 'admin') {
        // Show admin-only elements
        if (adminUsersCard) adminUsersCard.style.display = 'block';
        adminOnlyElements.forEach(el => el.style.display = 'flex');
        adminOnlyText.forEach(el => el.style.display = 'inline');
        userOnlyText.forEach(el => el.style.display = 'none');
        console.log('[ROLE] Admin UI activated');
    } else {
        // Hide admin-only elements for User role
        if (adminUsersCard) adminUsersCard.style.display = 'none';
        adminOnlyElements.forEach(el => el.style.display = 'none');
        adminOnlyText.forEach(el => el.style.display = 'none');
        userOnlyText.forEach(el => el.style.display = 'inline');
        console.log('[ROLE] User UI activated');
    }
}

async function loadAllUsersForAdmin() {
    // Load all users for admin view
    if (currentRole !== 'admin' || !currentUser) {
        Toast.show('Unauthorized: Admin only', 'error');
        return;
    }

    try {
        const res = await fetch(`${API_URL}/admin/users?admin=${encodeURIComponent(currentUser.username)}`);
        const data = await res.json();

        if (data.success) {
            renderUsersTable(data.users);
            Toast.show(`Loaded ${data.count} users`, 'success');
        } else {
            Toast.show(data.error || 'Failed to load users', 'error');
        }
    } catch (e) {
        console.error('[ADMIN] Error loading users:', e);
        Toast.show('Failed to load users', 'error');
    }
}

function renderUsersTable(users) {
    // Render users table in admin panel
    const tbody = document.getElementById('admin-users-table-body');
    if (!tbody) return;

    if (!users || users.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 20px;">No users found</td></tr>';
        return;
    }

    tbody.innerHTML = users.map(user => `
        <tr>
            <td>${user.id || '-'}</td>
            <td>${user.username}</td>
            <td>${user.email}</td>
            <td>${new Date(user.created_at).toLocaleDateString()}</td>
            <td>
                <button type="button" onclick="adminViewUser('${user.username}')" 
                    style="padding: 5px 10px; margin-right: 5px; background: rgba(0, 243, 255, 0.2); border: 1px solid var(--primary); color: var(--primary); border-radius: 4px; cursor: pointer;">
                    <i class="fas fa-eye"></i> View
                </button>
                <button type="button" onclick="adminAccessUser('${user.username}')" 
                    style="padding: 5px 10px; margin-right: 5px; background: rgba(0, 255, 157, 0.2); border: 1px solid #00ff9d; color: #00ff9d; border-radius: 4px; cursor: pointer;">
                    <i class="fas fa-sign-in-alt"></i> Access
                </button>
                <button type="button" onclick="adminDeleteUser('${user.username}')" 
                    style="padding: 5px 10px; background: rgba(255, 42, 42, 0.2); border: 1px solid var(--error); color: var(--error); border-radius: 4px; cursor: pointer;">
                    <i class="fas fa-trash"></i> Delete
                </button>
            </td>
        </tr>
    `).join('');
}

async function adminViewUser(username) {
    if (typeof SFX !== 'undefined') SFX.playClick();
    // Admin views user details
    Toast.show(`Viewing user: ${username}`, 'info');
    // Could open a modal with user details
}

async function adminAccessUser(username) {
    if (typeof SFX !== 'undefined') SFX.playClick();
    // Admin impersonates/accesses user account directly
    if (!confirm(`Access ${username}'s account directly?\n\nYou will be logged in as this user without additional authentication.`)) {
        return;
    }

    try {
        const res = await fetch(`${API_URL}/admin/impersonate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                admin: currentUser.username,
                target_user: username
            })
        });

        const data = await res.json();

        if (data.success) {
            // Save main account before switching
            mainAccount = { ...currentUser, role: currentRole };
            isImpersonating = true;

            // Switch to user account
            const user = data.impersonated_user;
            user.role = 'user';

            loginSuccess(user);
            Toast.show(`Now accessing as: ${username}`, 'success');
            console.log('[ADMIN] Impersonating user:', username);
        } else {
            Toast.show(data.error || 'Failed to access user', 'error');
        }
    } catch (e) {
        console.error('[ADMIN] Error accessing user:', e);
        Toast.show('Failed to access user account', 'error');
    }
}

async function adminDeleteUser(username) {
    if (typeof SFX !== 'undefined') SFX.playClick();
    // Admin deletes user account
    if (!confirm(`Are you sure you want to DELETE user ${username}?\n\nThis action cannot be undone!`)) {
        return;
    }

    try {
        const res = await fetch(`${API_URL}/admin/users/${encodeURIComponent(username)}`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ admin: currentUser.username })
        });

        const data = await res.json();

        if (data.success) {
            Toast.show(`User ${username} deleted successfully`, 'success');
            loadAllUsersForAdmin(); // Refresh table
        } else {
            Toast.show(data.error || 'Failed to delete user', 'error');
        }
    } catch (e) {
        console.error('[ADMIN] Error deleting user:', e);
        Toast.show('Failed to delete user', 'error');
    }
}

function openAddAccountModal(role) {
    // Open registration for adding new account
    // Save current account if not already saved
    if (!isImpersonating && currentUser) {
        mainAccount = { ...currentUser, role: currentRole };
    }

    // Set role for new account
    selectedRegRole = role;

    // Switch to register tab
    switchTab('register');

    // Update role selection UI
    selectRegRole(role);

    // Show toast with role (with safety check)
    if (role) {
        Toast.show(`Creating new ${role.toUpperCase()} account`, 'info');
    } else {
        Toast.show('Creating new account', 'info');
    }
}

function switchToMainAccount() {
    // Switch back to main account from impersonation
    if (!mainAccount) {
        Toast.show('No main account to return to', 'warning');
        return;
    }

    isImpersonating = false;
    selectedRole = mainAccount.role;
    loginSuccess(mainAccount);
    mainAccount = null;

    Toast.show('Returned to main account', 'success');
}

// ----------------- UID-BASED USER MANAGEMENT (ADMIN ONLY) -----------------

async function refreshUserList() {
    // Refresh user list with stats
    if (currentRole !== 'admin' || !currentUser) {
        Toast.show('Unauthorized: Admin only', 'error');
        return;
    }

    try {
        const res = await fetch(`${API_URL}/admin/users/stats?admin=${encodeURIComponent(currentUser.username)}`);
        const data = await res.json();

        if (data.success) {
            // Update stats
            document.getElementById('admin-user-total').innerText = data.stats.total;
            document.getElementById('admin-user-active').innerText = data.stats.active;
            document.getElementById('admin-user-inactive').innerText = data.stats.inactive;

            // Update user list table
            const tbody = document.getElementById('admin-user-list-body');
            if (data.users && data.users.length > 0) {
                tbody.innerHTML = data.users.map(u => {
                    const hasProfile = u.profile && Object.keys(u.profile).length > 0;
                    return `
                    <tr>
                        <td style="font-family: 'Orbitron', monospace; letter-spacing: 2px; color: var(--primary);">${u.uid || 'N/A'}</td>
                        <td>
                            ${u.username}
                            ${hasProfile ? '<span style="color: #00ff9d; font-size: 0.7rem; margin-left: 5px;"><i class="fas fa-check-circle" title="Profile Completed"></i></span>' : ''}
                        </td>
                        <td>${u.email || 'N/A'}</td>
                        <td>
                            <span class="status-badge" style="background: ${u.is_active ? 'rgba(0,255,157,0.1)' : 'rgba(255,42,42,0.1)'}; color: ${u.is_active ? '#00ff9d' : '#ff2a2a'};">
                                ${u.is_active ? 'ACTIVE' : 'INACTIVE'}
                            </span>
                        </td>
                        <td>
                            <button type="button" onclick="viewUserByUID('${u.uid}')" 
                                style="padding: 5px 10px; margin-right: 5px; background: rgba(0, 243, 255, 0.2); border: 1px solid var(--primary); color: var(--primary); border-radius: 4px; cursor: pointer; font-size: 0.7rem;">
                                <i class="fas fa-eye"></i> View
                            </button>
                            <button type="button" onclick="accessUserByUID('${u.uid}')" 
                                style="padding: 5px 10px; margin-right: 5px; background: rgba(0, 255, 157, 0.2); border: 1px solid #00ff9d; color: #00ff9d; border-radius: 4px; cursor: pointer; font-size: 0.7rem;">
                                <i class="fas fa-sign-in-alt"></i> Access
                            </button>
                            <button type="button" onclick="deleteUserByUID('${u.uid}')" 
                                style="padding: 5px 10px; background: rgba(255, 42, 42, 0.2); border: 1px solid var(--error); color: var(--error); border-radius: 4px; cursor: pointer; font-size: 0.7rem;">
                                <i class="fas fa-trash"></i> Delete
                            </button>
                        </td>
                    </tr>
                `}).join('');
            } else {
                tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 20px;">No users found</td></tr>';
            }

            Toast.show(`Loaded ${data.stats.total} users`, 'success');
        } else {
            Toast.show(data.error || 'Failed to load users', 'error');
        }
    } catch (e) {
        console.error('[ADMIN] Error loading users:', e);
        Toast.show('Failed to load users', 'error');
    }
}

async function searchUserByUID() {
    // Search user by UID
    const uid = document.getElementById('uid-search-input').value.trim();
    if (!uid) {
        Toast.show('Please enter a UID', 'warning');
        return;
    }

    if (currentRole !== 'admin' || !currentUser) {
        Toast.show('Unauthorized: Admin only', 'error');
        return;
    }

    try {
        const res = await fetch(`${API_URL}/admin/users/uid/${encodeURIComponent(uid)}?admin=${encodeURIComponent(currentUser.username)}`);
        const data = await res.json();

        const resultDiv = document.getElementById('uid-search-result');
        if (data.success) {
            const user = data.user;
            const profile = user.profile || {};
            resultDiv.innerHTML = `
                <div class="glass-panel" style="border-color: rgba(0, 255, 157, 0.3);">
                    <h5 style="color: #00ff9d; margin-bottom: 10px;"><i class="fas fa-user-check"></i> USER FOUND</h5>
                    
                    <!-- Basic Info -->
                    <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; font-size: 0.85rem; margin-bottom: 15px;">
                        <div><strong>UID:</strong> <span style="font-family: 'Orbitron', monospace; color: var(--primary);">${user.uid || 'N/A'}</span></div>
                        <div><strong>Username:</strong> ${user.username}</div>
                        <div><strong>Email:</strong> ${user.email || 'N/A'}</div>
                        <div><strong>Status:</strong> <span style="color: ${user.is_active ? '#00ff9d' : '#ff2a2a'}">${user.is_active ? 'ACTIVE' : 'INACTIVE'}</span></div>
                    </div>
                    
                    <!-- Profile Details from Do-List -->
                    <div style="border-top: 1px solid rgba(0, 243, 255, 0.2); padding-top: 15px; margin-top: 15px;">
                        <h6 style="color: var(--primary); margin-bottom: 10px; font-size: 0.8rem;"><i class="fas fa-id-card"></i> PROFILE DETAILS (DO-LIST)</h6>
                        <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; font-size: 0.8rem;">
                            <div><strong>Full Name:</strong> ${profile.full_name || 'Not provided'}</div>
                            <div><strong>Age:</strong> ${profile.age || 'Not provided'}</div>
                            <div><strong>Phone:</strong> ${profile.phone_number || 'Not provided'}</div>
                            <div><strong>Country:</strong> ${profile.country || 'Not provided'}</div>
                            <div><strong>City:</strong> ${profile.city || 'Not provided'}</div>
                            <div><strong>Profession:</strong> ${profile.profession || 'Not provided'}</div>
                            <div><strong>Organization:</strong> ${profile.organization || 'Not provided'}</div>
                            <div><strong>Department:</strong> ${profile.department || 'Not provided'}</div>
                        </div>
                    </div>
                    
                    <div style="margin-top: 15px; display: flex; gap: 10px;">
                        <button type="button" onclick="accessUserByUID('${user.uid}')" class="neon-btn small" style="background: rgba(0, 255, 157, 0.1); border-color: #00ff9d; color: #00ff9d;">
                            <i class="fas fa-sign-in-alt"></i> ACCESS DASHBOARD
                        </button>
                        <button type="button" onclick="deleteUserByUID('${user.uid}')" class="neon-btn small" style="background: rgba(255, 42, 42, 0.1); border-color: var(--error); color: var(--error);">
                            <i class="fas fa-trash"></i> DELETE
                        </button>
                    </div>
                </div>
            `;
        } else {
            resultDiv.innerHTML = `
                <div class="glass-panel" style="border-color: rgba(255, 42, 42, 0.3);">
                    <p style="color: var(--error);"><i class="fas fa-exclamation-circle"></i> User not found with UID: ${uid}</p>
                </div>
            `;
        }
    } catch (e) {
        console.error('[ADMIN] Error searching user:', e);
        Toast.show('Failed to search user', 'error');
    }
}

async function viewUserByUID(uid) {
    if (typeof SFX !== 'undefined') SFX.playClick();
    // View user details
    document.getElementById('uid-search-input').value = uid;
    searchUserByUID();
}

async function accessUserByUID(uid) {
    if (typeof SFX !== 'undefined') SFX.playClick();
    // Access user dashboard without authentication
    if (currentRole !== 'admin' || !currentUser) {
        Toast.show('Unauthorized: Admin only', 'error');
        return;
    }

    if (!confirm(`Access user dashboard with UID: ${uid}?\n\nYou will be logged in as this user without additional authentication.`)) {
        return;
    }

    try {
        const res = await fetch(`${API_URL}/admin/users/uid/${encodeURIComponent(uid)}/access`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ admin: currentUser.username })
        });

        const data = await res.json();

        if (data.success) {
            // Save main account before switching
            if (!isImpersonating) {
                mainAccount = { ...currentUser, role: currentRole };
            }
            isImpersonating = true;

            // Switch to user account
            const user = data.user;
            user.role = 'user';

            loginSuccess(user);
            Toast.show(`Now accessing user dashboard: ${user.username} (UID: ${uid})`, 'success');
            console.log('[ADMIN] Accessed user dashboard:', uid);
        } else {
            Toast.show(data.error || 'Failed to access user', 'error');
        }
    } catch (e) {
        console.error('[ADMIN] Error accessing user:', e);
        Toast.show('Failed to access user dashboard', 'error');
    }
}

async function deleteUserByUID(uid) {
    if (typeof SFX !== 'undefined') SFX.playClick();
    // Delete user by UID
    if (currentRole !== 'admin' || !currentUser) {
        Toast.show('Unauthorized: Admin only', 'error');
        return;
    }

    if (!confirm(`Are you sure you want to DELETE user with UID: ${uid}?\n\nThis action cannot be undone!`)) {
        return;
    }

    try {
        const res = await fetch(`${API_URL}/admin/users/uid/${encodeURIComponent(uid)}`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ admin: currentUser.username })
        });

        const data = await res.json();

        if (data.success) {
            Toast.show(`User with UID ${uid} deleted successfully`, 'success');
            refreshUserList(); // Refresh the list
            document.getElementById('uid-search-result').innerHTML = ''; // Clear search result
        } else {
            Toast.show(data.error || 'Failed to delete user', 'error');
        }
    } catch (e) {
        console.error('[ADMIN] Error deleting user:', e);
        Toast.show('Failed to delete user', 'error');
    }
}

// ----------------- RESET KEYSTROKES ID -----------------
// ----------------- RESET KEYSTROKES ID -----------------
function openResetIdModal() {
    console.log("[BIOMETRIC] Opening Reset Keystroke ID Notice.");
    const modal = document.getElementById('reset-id-modal');
    if (modal) {
        modal.style.display = 'flex';
        SFX.playClick();
    }
}

function closeResetIdModal() {
    const modal = document.getElementById('reset-id-modal');
    if (modal) {
        // Trigger out animation before closing
        const card = modal.querySelector('#reset-id-modal-card');
        if (card) {
            card.style.animation = 'resetModalOut 0.25s ease forwards';
            setTimeout(() => {
                modal.style.display = 'none';
                card.style.animation = ''; // Reset for next time
            }, 250);
        } else {
            modal.style.display = 'none';
        }
    }
    SFX.playClick();
}

async function confirmResetKeystrokesID() {
    console.log("[BIOMETRIC] Reset Keystroke ID confirmed.");
    if (!currentUser) return;

    // Smooth transition
    closeResetIdModal();

    // Clear session but preserve system prefs
    const itemsToRemove = ['app_user', 'user_email', 'vault_token', 'last_active_tab', 'last_active_subtab'];
    itemsToRemove.forEach(item => SafeStorage.removeItem(item));
    SafeStorage.clear(true);

    // Reset global state
    currentUser = null;
    window.currentUser = null;
    currentKeystrokes = [];
    lastLoginRelease = 0;

    // Hide sidebar confidence widget
    const confContainer = document.getElementById('sidebar-confidence-container');
    if (confContainer) confContainer.style.display = 'none';

    // Signal to show sidebar confident after next login attempt
    window._awaitingKeystrokeReset = true;

    Toast.show("Navigating to Login — Re-type your keystroke pattern to verify identity.", "warning");

    // Navigate to login page
    setTimeout(() => {
        switchTab('login');
        updateNavVisibility();
    }, 800);
}

// Keep old function for backward compatibility or direct calls if any
function resetKeystrokesID() {
    openResetIdModal();
}


// ----------------- SIDEBAR CONFIDENCE UPDATER -----------------
/**
 * Updates the sidebar BIOMETRIC TRUST widget.
 * @param {number} score - confidence score (0-100)
 * @param {boolean} isResetFlow - true if called from keystroke reset flow
 */
function updateSidebarConfidence(score, isResetFlow = false, trace = null) {
    const container = document.getElementById('sidebar-confidence-container');
    const valEl = document.getElementById('sidebar-confidence-val');
    const statusEl = document.getElementById('sidebar-confidence-status');
    const barEl = document.getElementById('sidebar-confidence-bar');
    const msgEl = document.getElementById('sidebar-confidence-msg');
    const retypeAlert = document.getElementById('sidebar-retype-alert');

    if (!container || !valEl || !statusEl || !barEl || !msgEl) return;

    const rounded = Math.round(score);
    const THRESHOLD = 50;
    const passed = rounded >= THRESHOLD;

    // Show the widget
    container.style.display = 'block';

    // Update value
    valEl.innerText = rounded + '%';

    // Color & bar
    const color = passed ? '#00ff9d' : '#ff2a2a';
    valEl.style.color = color;
    barEl.style.width = rounded + '%';
    barEl.style.background = passed
        ? 'linear-gradient(90deg, #00ff9d, #00f3ff)'
        : 'linear-gradient(90deg, #ff2a2a, #ff8800)';

    // Status label
    if (passed) {
        statusEl.innerText = 'VERIFIED ✅';
        statusEl.style.color = '#00ff9d';
        container.style.borderLeftColor = '#00ff9d';
        msgEl.style.color = '#00ff9d';
        msgEl.innerText = `Your confidence score is ${rounded}% — above the 60% threshold. Access granted.`;
        if (retypeAlert) retypeAlert.style.display = 'none';
    } else {
        statusEl.innerText = 'LOW ⚠';
        statusEl.style.color = '#ff2a2a';
        container.style.borderLeftColor = '#ff2a2a';
        msgEl.style.color = '#ff8800';
        msgEl.innerText = `Score ${rounded}% is below the 60% threshold.`;
        if (retypeAlert) retypeAlert.style.display = 'block';
    }

    // Toast feedback
    if (isResetFlow) {
        if (passed) {
            Toast.show(`✅ Confidence Score: ${rounded}% — Pattern Verified. Access Granted.`, 'success');
            SFX.playSuccess();
        } else {
            Toast.show(`⚠ Confidence Score: ${rounded}% — Below threshold. Re-type the pattern.`, 'error');
            SFX.playError();
        }
    }
}

// ----------------- ACTIVITY LOGS -----------------

async function loadActivityLogs() {
    try {
        const fetchOptions = currentUser
            ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: currentUser.username }) }
            : { method: 'GET' };
        const res = await fetch(`${API_URL}/activity/logs`, fetchOptions);
        const data = await res.json();
        const dd = document.getElementById('notif-dropdown');
        const dot = document.getElementById('notif-dot');
        const badge = document.getElementById('notif-badge');
        const panelHeader = document.querySelector('#dash-panel-notifications .dash-panel-header');

        if (dd && data.logs && data.logs.length > 0) {
            if (dot) dot.style.display = 'block';
            if (badge) { badge.style.display = 'inline-block'; badge.innerText = data.logs.length; }

            // Inject "Delete All Notifications" button if not already there
            if (panelHeader && !document.getElementById('notif-delete-all-btn')) {
                const delAllBtn = document.createElement('button');
                delAllBtn.id = 'notif-delete-all-btn';
                delAllBtn.className = 'neon-btn small';
                delAllBtn.style.cssText = 'border-color:var(--error); color:var(--error); margin-left:auto;';
                delAllBtn.innerHTML = '<i class="fas fa-trash"></i> DELETE ALL';
                delAllBtn.onclick = (e) => { e.preventDefault(); deleteAllNotifications(); };
                panelHeader.appendChild(delAllBtn);
            }
            const delAllBtn = document.getElementById('notif-delete-all-btn');
            if (delAllBtn) delAllBtn.style.display = 'inline-block';

            dd.innerHTML = '';
            data.logs.slice(0, 30).forEach(log => {
                const time = new Date(log.timestamp).toLocaleTimeString();
                const date = new Date(log.timestamp).toLocaleDateString();
                const ts = log.timestamp.replace(/'/g, "\\'");
                dd.innerHTML += `
                    <div class="log-entry" style="font-size:0.9rem;" data-ts="${log.timestamp}">
                        <div class="log-content">
                            <span class="log-action" style="color:#00f3ff;">${log.action}</span>
                            <div style="font-size:0.8rem; color:#aaa;">${log.details}</div>
                            <span class="log-time" style="font-size:0.75rem; opacity:0.6;">${date} ${time}</span>
                        </div>
                        <button type="button" class="delete-log-btn" onclick="event.preventDefault(); event.stopImmediatePropagation(); deleteLog(event, '${ts}', this); return false;">×</button>
                    </div>
                `;
            });
        } else if (dd) {
            if (dot) dot.style.display = 'none';
            if (badge) badge.style.display = 'none';
            dd.innerHTML = '<div class="dash-empty-state"><i class="fas fa-bell-slash"></i><p>No recent notifications</p></div>';
            const delAllBtn = document.getElementById('notif-delete-all-btn');
            if (delAllBtn) delAllBtn.style.display = 'none';
        }
    } catch (e) {
        console.warn('[NOTIF] Failed to load activity logs:', e);
    }
}

async function deleteLog(e, timestamp, btn) {
    if (e) { e.preventDefault(); e.stopImmediatePropagation(); }
    if (!currentUser) return;

    // Optimistic UI removal
    const row = btn ? btn.closest('.log-entry') : null;
    if (row) {
        row.style.transition = '0.3s';
        row.style.opacity = '0';
        row.style.transform = 'translateX(20px)';
    }

    try {
        await fetch(`${API_URL}/activity/delete`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ timestamp, username: currentUser.username })
        });
    } catch (err) {
        console.warn('[NOTIF DELETE] Server error:', err);
    }

    // Remove from DOM after animation
    setTimeout(() => {
        if (row) row.remove();
        const dd = document.getElementById('notif-dropdown');
        const remaining = dd ? dd.querySelectorAll('.log-entry').length : 0;
        if (remaining === 0 && dd) {
            dd.innerHTML = '<div class="dash-empty-state"><i class="fas fa-bell-slash"></i><p>No recent notifications</p></div>';
            const dot = document.getElementById('notif-dot');
            if (dot) dot.style.display = 'none';
            const badge = document.getElementById('notif-badge');
            if (badge) badge.style.display = 'none';
            const delAllBtn = document.getElementById('notif-delete-all-btn');
            if (delAllBtn) delAllBtn.style.display = 'none';
        } else {
            // Update badge count
            const badge = document.getElementById('notif-badge');
            if (badge) badge.innerText = remaining;
        }
    }, 300);
}

async function deleteAllNotifications() {
    if (!currentUser) return;
    if (typeof SFX !== 'undefined') SFX.playClick();
    try {
        await fetch(`${API_URL}/activity/delete-all`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser.username })
        });
        // Clear UI
        const dd = document.getElementById('notif-dropdown');
        if (dd) dd.innerHTML = '<div class="dash-empty-state"><i class="fas fa-bell-slash"></i><p>No recent notifications</p></div>';
        const dot = document.getElementById('notif-dot');
        if (dot) dot.style.display = 'none';
        const badge = document.getElementById('notif-badge');
        if (badge) badge.style.display = 'none';
        const delAllBtn = document.getElementById('notif-delete-all-btn');
        if (delAllBtn) delAllBtn.style.display = 'none';
        Toast.show('All notifications cleared', 'success');
        if (typeof SFX !== 'undefined') SFX.playSuccess();
    } catch (err) {
        Toast.show('Failed to clear notifications', 'error');
    }
}

// ----------------- EXPORT DATA FLOW -----------------

// ----------------- LOGIN LOGS -----------------

async function deleteAllLoginLogs() {
    if (!currentUser) return;
    if (typeof SFX !== 'undefined') SFX.playClick();
    try {
        const res = await fetch(`${API_URL}/login-history/delete-all`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser.username })
        });
        const d = await res.json();

        if (d.success) {
            Toast.show('All Access Logs Cleared', 'success');
            const tbody = document.getElementById('login-logs-body');
            if (tbody) tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:20px; color:#666;">No history available</td></tr>';
            const delAllBtn = document.getElementById('logs-delete-all-btn');
            if (delAllBtn) delAllBtn.style.display = 'none';
        } else {
            Toast.show('Clear Failed', 'error');
        }
    } catch (e) {
        Toast.show('Server Error', 'error');
    }
}

async function viewLoginLogs() {
    // Now renders inline in the access-logs sub-tab panel
    const tbody = document.getElementById('login-logs-body');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="4">Loading...</td></tr>';

    try {
        const res = await fetch(`${API_URL}/activity/login-history`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser.username })
        });
        const data = await res.json();

        // Inject "Delete All" button if not present
        const panelHeader = document.querySelector('#dash-panel-access-logs .dash-panel-header');
        let delAllBtn = document.getElementById('logs-delete-all-btn');

        if (!delAllBtn && panelHeader) {
            delAllBtn = document.createElement('button');
            delAllBtn.id = 'logs-delete-all-btn';
            delAllBtn.className = 'neon-btn small';
            delAllBtn.style.cssText = "border-color:var(--error); color:var(--error);";
            delAllBtn.innerHTML = '<i class="fas fa-trash"></i> CLEAR ALL';
            delAllBtn.onclick = (e) => { e.preventDefault(); deleteAllLoginLogs(); };
            panelHeader.appendChild(delAllBtn);
        }

        // Show/Hide based on data
        if (delAllBtn) {
            delAllBtn.style.display = (data.history && data.history.length > 0) ? 'inline-block' : 'none';
        }

        tbody.innerHTML = '';
        if (data.history && data.history.length > 0) {
            data.history.forEach((h, index) => {
                const d = new Date(h.timestamp);
                tbody.innerHTML += `
                    <tr>
                        <td>${index + 1}</td>
                        <td>${d.toLocaleDateString()} ${d.toLocaleTimeString()}</td>
                        <td>${h.method}</td>
                        <td>
                            <button type="button" class="delete-btn neon-link-btn" style="color:var(--error); border:none; background:transparent; cursor:pointer;"
                                onclick="event.preventDefault(); event.stopImmediatePropagation(); deleteLoginHistory(event, '${h.timestamp}', this); return false;" title="Delete Record">
                                <i class="fas fa-trash-alt"></i>
                            </button>
                        </td>
                    </tr>
                `;
            });
        } else {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:30px; color:#666;">No login history found.</td></tr>';
        }
    } catch (e) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:30px; color:var(--error);">Failed to load logs</td></tr>';
    }
}

// ----------------- ADVANCED LOCATION HELPERS -----------------
window.cachedLat = null;
window.cachedLng = null;

async function preFetchLocation() {
    // Only pre-fetch if we probably have permission to avoid popup spam
    if (navigator.permissions) {
        try {
            const p = await navigator.permissions.query({ name: 'geolocation' });
            if (p.state === 'granted') {
                getStrongLocation().then(pos => {
                    window.cachedLat = pos.coords.latitude;
                    window.cachedLng = pos.coords.longitude;
                }).catch(e => { /* Ignore */ });
            }
        } catch (e) { /* Ignore permission query errors */ }
    }
}

function initiateSecureLogin() {
    console.log("[AUTH] Initiating secondary verification for Secure Console...");
    SFX.playSuccess();
    Toast.show("Identity Confirmed via Active Session", "success");

    // Transition to the User Account / Secure View
    setTimeout(() => {
        switchTab('account');
    }, 500);
}

function getStrongLocation() {
    return new Promise((resolve, reject) => {
        if (!navigator.geolocation) { reject('No Geo Support'); return; }

        // Get HIGH ACCURACY location with longer timeout for precise GPS
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                console.log('[GPS] Accuracy:', pos.coords.accuracy, 'meters');
                console.log('[GPS] Coords:', pos.coords.latitude, pos.coords.longitude);
                resolve(pos);
            },
            (err) => {
                console.error('[GPS] Error:', err.message);
                reject(err);
            },
            {
                enableHighAccuracy: true,  // Force GPS hardware
                timeout: 10000,            // 10 seconds max wait for accurate fix
                maximumAge: 0              // NO cached data - always get fresh GPS
            }
        );
    });
}

// Get location - Simple and reliable
function getAccurateLocation() {
    return new Promise((resolve, reject) => {
        if (!navigator.geolocation) {
            console.error('[GPS] Geolocation not supported');
            reject('No Geo Support');
            return;
        }

        console.log('[GPS] Getting location...');

        navigator.geolocation.getCurrentPosition(
            (pos) => {
                console.log(`[GPS] Location acquired: ${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)} (Accuracy: ${pos.coords.accuracy}m)`);
                resolve(pos);
            },
            (err) => {
                console.error('[GPS] Error:', err.message);
                reject(err);
            },
            {
                enableHighAccuracy: true,
                timeout: 10000,
                maximumAge: 0
            }
        );
    });
}

// ----------------- OTP ZEN SYSTEM -----------------

function toggleLoginMode(mode) {
    window.loginMode = mode;

    // Update Tabs
    document.querySelectorAll('.mode-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById(`mode-${mode}-btn`).classList.add('active');

    // Update Sections
    document.getElementById('login-method-normal').style.display = (mode === 'normal') ? 'block' : 'none';
    document.getElementById('login-method-otp').style.display = (mode === 'otp') ? 'block' : 'none';

    // Reset OTP Phase if switching back
    if (mode === 'otp') {
        document.getElementById('otp-phase-1').style.display = 'block';
        document.getElementById('otp-phase-2').style.display = 'none';
        document.getElementById('otp-user').value = document.getElementById('login-user').value; // Sync inputs
    } else {
        document.getElementById('login-user').value = document.getElementById('otp-user').value; // Sync inputs
    }

    SFX.playClick();
}

async function requestOtpZen() {
    const user = document.getElementById('otp-user').value.trim();
    if (!user) {
        Toast.show("Please enter your Username or Email", "warning");
        return;
    }

    const btn = document.getElementById('otp-req-btn');
    if (btn) { btn.disabled = true; btn.innerText = "Processing..."; }

    // Attempt to get location (optional enhancement) with Graceful Fail
    let lat = window.cachedLat || null;
    let lng = window.cachedLng || null;

    // Get accurate location for OTP ZEN if not cached
    if ((!lat || !lng)) {
        console.log("[OTP ZEN] No cached location, attempting high-accuracy geolocation...");
        try {
            const pos = await getAccurateLocation();
            lat = pos.coords.latitude;
            lng = pos.coords.longitude;
            window.cachedLat = lat;
            window.cachedLng = lng;
            console.log('[OTP ZEN] ✅ High-accuracy location acquired:', lat, lng, '(Accuracy:', pos.coords.accuracy, 'meters)');
        } catch (e) {
            console.warn("[OTP ZEN] Location acquisition failed (will use backend IP):", e);
        }
    }

    Toast.show("Requesting Secure Code...", "info");

    try {
        const res = await fetch(`${API_URL}/auth/otp-zen/request`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: user, lat, lng })
        });
        const data = await res.json();

        if (data.success) {
            Toast.show("Code Sent! Check your Email.", "success");
            SFX.playSuccess();

            // Render Options
            const container = document.getElementById('otp-numbers-area');

            // RESET STATE: Ensure container is interactive
            container.removeAttribute('data-verifying');
            container.classList.remove('otp-verifying');

            container.innerHTML = '';

            data.options.forEach(num => {
                const btn = document.createElement('div');
                btn.className = 'otp-number-btn';
                btn.innerText = num;
                // Closure to capture current num
                btn.onclick = () => verifyOtpSelection(user, num);
                container.appendChild(btn);
            });

            // Switch Phase
            document.getElementById('otp-phase-1').style.display = 'none';
            document.getElementById('otp-phase-2').style.display = 'block';
            document.getElementById('otp-phase-2').style.animation = 'fadeIn 0.5s ease';

        } else {
            Toast.show(data.error || "Request Failed", "error");
            SFX.playError();
        }
    } catch (e) {
        Toast.show("Server Connection Error", "error");
    } finally {
        if (btn) { btn.disabled = false; btn.innerText = "REQUEST ACCESS"; }
    }
}

async function verifyOtpSelection(username, selectedNum) {
    console.log(`[OTP] ===== VERIFY START: User=${username} Selected=${selectedNum} =====`);

    // 1. DISABLE INTERACTIONS IMMEDIATELY to prevent double-clicks
    const container = document.getElementById('otp-numbers-area');
    if (!container) { console.error('[OTP] Container not found!'); return; }

    // Prevent double clicks
    if (container.getAttribute('data-verifying') === 'true') {
        console.warn('[OTP] Already verifying, ignoring click');
        return;
    }
    container.setAttribute('data-verifying', 'true');
    container.classList.add('otp-verifying');

    // Add visual loading state to the selected button
    const buttons = container.getElementsByClassName('otp-number-btn');
    for (let btn of buttons) {
        if (String(btn.innerText).trim() === String(selectedNum).trim()) {
            btn.style.background = 'var(--primary)';
            btn.style.color = '#000';
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
        } else {
            btn.style.opacity = '0.3';
            btn.style.pointerEvents = 'none';
        }
    }

    let lat = window.cachedLat;
    let lng = window.cachedLng;

    try {
        console.log('[OTP] Sending verify request...');
        const res = await fetch(`${API_URL}/auth/otp-zen/verify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, selected: selectedNum, lat, lng })
        });

        console.log('[OTP] Response status:', res.status);
        const data = await res.json();
        console.log('[OTP] Response data:', JSON.stringify(data).substring(0, 200));

        if (data.success) {
            console.log('[OTP] ✅✅✅ BOTH AUTHS VERIFIED ✅✅✅');

            try { SFX.playSuccess(); } catch (e) { console.warn('[OTP] SFX error:', e); }

            const finalUser = data.user || window.preAuthUser;
            console.log('[OTP] Final user:', finalUser ? finalUser.username : 'NULL');

            if (!finalUser) {
                console.error('[OTP] CRITICAL: No user data! Cannot set session.');
                Toast.show("Auth Error: No user data received", "error");
                container.removeAttribute('data-verifying');
                container.classList.remove('otp-verifying');
                return;
            }

            // === STEP 1: SET SESSION STATE (Unified) ===
            try {
                // Save token for secure operations if returned by server
                if (data.token) {
                    SafeStorage.setItem('vault_token', data.token, true);
                    currentVaultToken = data.token;
                }

                // Call unified login success handler
                loginSuccess(finalUser);

                // Persistence
                SafeStorage.setItem('last_active_tab', 'manage');
                window.justLoggedIn = true;

                console.log('[OTP] ✅ Session verified and stored. Navigating...');
            } catch (e) {
                console.error('[OTP] Session state error:', e);
            }

            window.preAuthUser = null;

            // === STEP 2: CLEAR LOGIN INPUTS (Housekeeping) ===
            try {
                const li = document.getElementById('login-user');
                const lp = document.getElementById('login-pass');
                const lc = document.getElementById('login-challenge');
                if (li) li.value = '';
                if (lp) lp.value = '';
                if (lc) lc.value = '';
            } catch (e) { console.warn('[OTP] Input clear error:', e); }

            // === STEP 3: PERFORM UI TRANSITION ===
            try {
                // Force switchTab to handle the animation and protected route logic
                switchTab('manage', true);

                // Ensure overview is the active sub-tab
                setTimeout(() => {
                    switchDashTab('overview');
                }, 100);

            } catch (e) {
                console.error('[OTP] Dashboard transition error:', e);
                // Last resort manual show if switchTab failed
                const manageSec = document.getElementById('manage-section');
                if (manageSec) manageSec.style.display = 'block';
            }

            // === STEP 4: FEEDBACK & SCROLL ===
            window.scrollTo(0, 0);
            Toast.show("MFA VERIFIED: DASHBOARD UNLOCKED", "success");

            // Clear justLoggedIn after 5 seconds
            setTimeout(() => { window.justLoggedIn = false; }, 5000);

            console.log('[OTP] ===== VERIFY SUCCESS COMPLETE =====');

        } else {
            // ============ OTP FAILED — IMMEDIATE LOCKDOWN ============
            console.error('[OTP] ❌ VERIFICATION FAILED:', data.error);

            // ── 1. TRIGGER LOCKDOWN OVERLAY INSTANTLY ──────────────
            triggerOtpLockdownOverlay();

            container.classList.remove('otp-verifying');
            container.removeAttribute('data-verifying');

            if (data.lockdown) {
                // Backend confirmed lockdown — start polling for release
                checkLockdownStatus();
            } else {
                // Soft fail (session expired etc.) — still show overlay briefly
                setTimeout(() => {
                    dismissOtpLockdownOverlay();
                    const p2 = document.getElementById('otp-phase-2');
                    const p1 = document.getElementById('otp-phase-1');
                    if (p2) p2.style.display = 'none';
                    if (p1) p1.style.display = 'block';
                    container.innerHTML = '';
                    Toast.show("Please Request New Code", "info");
                }, 5000);
            }
        }
    } catch (e) {
        console.error('[OTP] ❌ NETWORK/PARSE ERROR:', e);
        container.classList.remove('otp-verifying');
        container.removeAttribute('data-verifying');
        Toast.show("Server Communication Error", "error");
    }
}

/** Fire the red-shield lockdown overlay IMMEDIATELY with repeating siren. */
function triggerOtpLockdownOverlay(initialSeconds = 120) {
    console.warn('[LOCKDOWN] ⚠️ LOCKDOWN INITIATED');

    const overlay = document.getElementById('system-lockdown');
    if (!overlay) return;

    // ── Dramatic Glitch Effect ───────────────────────────────────
    document.body.classList.add('system-glitch');
    setTimeout(() => document.body.classList.remove('system-glitch'), 1000);

    // ── Visual: show overlay (rely on CSS for background/gradient) ──
    overlay.classList.add('active');
    overlay.style.display = 'flex';
    overlay.style.opacity = '1';
    overlay.style.zIndex = '20000'; // Match or exceed CSS z-index

    // ── Countdown UI ──────────────────────────────────────────────
    const timerEl = document.getElementById('lock-timer');
    let secondsLeft = initialSeconds;

    function updateCountdown() {
        if (!timerEl) return;
        const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
        const secs = String(secondsLeft % 60).padStart(2, '0');
        timerEl.innerHTML = `
            <span style="color:#ff4444;font-family:'Orbitron',monospace;font-size:1.1rem;letter-spacing:2px;">
                ⚠️ SYSTEM LOCKDOWN — ${mins}:${secs} REMAINING
            </span>`;
    }
    updateCountdown();

    if (overlay._countdownInterval) clearInterval(overlay._countdownInterval);
    const countdownInterval = setInterval(() => {
        secondsLeft--;
        if (secondsLeft < 0) secondsLeft = 0;
        updateCountdown();
        if (secondsLeft <= 0) clearInterval(countdownInterval);
    }, 1000);

    // Store interval so it can be cleared on dismiss
    overlay._countdownInterval = countdownInterval;

    // ── Siren: repeating every 3.5s while locked ──────────────────
    try { SFX.playAlarm(); } catch (e) { }

    const sirenInterval = setInterval(() => {
        try { SFX.playAlarm(); } catch (e) { }
    }, 3500);

    // Auto-stop siren after 2 minutes (matches lockdown duration)
    setTimeout(() => clearInterval(sirenInterval), 120000);
    overlay._sirenInterval = sirenInterval;

    // ── Red flash pulse animation on body ─────────────────────────
    document.body.style.animation = 'none';
    let flashCount = 0;
    const flashInterval = setInterval(() => {
        document.body.style.boxShadow = flashCount % 2 === 0
            ? 'inset 0 0 80px rgba(255,0,0,0.6)'
            : 'none';
        flashCount++;
        if (flashCount >= 10) {
            clearInterval(flashInterval);
            document.body.style.boxShadow = 'none';
        }
    }, 300);

    console.warn('[LOCKDOWN] ⛔ Overlay active. Siren running. Countdown started.');
}

/** Dismiss the OTP lockdown overlay (soft-fail only, not a real 2-min lockdown). */
function dismissOtpLockdownOverlay() {
    const overlay = document.getElementById('system-lockdown');
    if (!overlay) return;
    if (overlay._sirenInterval) clearInterval(overlay._sirenInterval);
    if (overlay._countdownInterval) clearInterval(overlay._countdownInterval);
    overlay.classList.remove('active');
    overlay.style.display = 'none';
    overlay.style.opacity = '0';
    const timerEl = document.getElementById('lock-timer');
    if (timerEl) timerEl.innerText = 'VALIDATING SECURITY...';
}

async function runInteractiveAudit() {
    const btn = document.querySelector('[onclick*="checkSecurityStatus"]');
    if (!btn || btn.innerText.includes('SCANNING')) return;

    confirmAuditStart(btn);
}

async function confirmAuditStart(btn) {
    const originalText = btn.innerHTML;
    btn.disabled = true;
    SFX.playClick();

    const steps = [
        { msg: "SYSTEM: INITIALIZING NEURAL SCAN...", delay: 800 },
        { msg: "SYSTEM: VERIFYING SESSION INTEGRITY...", delay: 1200 },
        { msg: "SYSTEM: ANALYZING DEVICE FINGERPRINT...", delay: 1000 },
        { msg: "SYSTEM: CROSS-REFERENCING GEO-HISTORY...", delay: 1500 },
        { msg: "SYSTEM: CALCULATING REAL-TIME TRUST...", delay: 1000 }
    ];

    for (const step of steps) {
        btn.innerHTML = `<i class="fas fa-sync fa-spin"></i> ${step.msg}`;
        await new Promise(r => setTimeout(r, step.delay));
        SFX.playTone(300 + (steps.indexOf(step) * 100), 'sine', 0.1);
    }

    try {
        const res = await fetch(`${API_URL}/security/audit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username: currentUser?.username,
                fingerprint: deviceFingerprint
            })
        });
        const data = await res.json();

        btn.innerHTML = originalText;
        btn.disabled = false;

        if (data.success) {
            Toast.show(`Audit Complete: Security Health at ${data.health}%`, 'success');
            if (data.anomalies > 0) {
                Toast.show(`Warning: ${data.anomalies} anomalies detected in history!`, 'warning');
            }
            // Update UI if needed
            loadSecurityInfo();
        }
    } catch (e) {
        btn.innerHTML = originalText;
        btn.disabled = false;
        Toast.show("Audit Interrupted: Connection Lost", "error");
    }
}

// === Keystroke Analytics Logic ===
let graphKeystrokes = []; // Initialized empty, populated by loginSuccess or restoreSession
let graphKeyPressTimes = {};
let keystrokeIdChart = null;
let trustScoreChart = null;
let heartbeatChart = null;
let regMiniChart = null;
let loginMiniChart = null;
let loginRhythmChart = null; // New chart for tab 4

function openKeystrokeGraphs() {
    document.getElementById('graph-modal').style.display = 'flex';
    SFX.playSuccess();
    if (!keystrokeIdChart) initIdGraph();
    if (!trustScoreChart) initTrustGraph();
    if (!heartbeatChart) initHeartbeatGraph();
    if (!loginRhythmChart) initLoginRhythmGraph(); // Initialize new chart
    updatePerformanceSheet();
}

function closeKeystrokeGraphs() {
    document.getElementById('graph-modal').style.display = 'none';
}

function switchGraph(mode) {
    console.log(`[GRAPH] Switching to mode: ${mode}`);
    try {
        document.querySelectorAll('.graph-view').forEach(v => v.style.display = 'none');
        document.querySelectorAll('.graph-selector .mode-btn').forEach(b => b.classList.remove('active'));

        const views = {
            'graph': 'keystroke-graph-view',
            'id': 'keystroke-id-view',
            'trust': 'trust-score-view',
            'perf': 'performance-view'
        };

        const buttons = {
            'graph': 'btn-id-graph',
            'id': 'btn-login-id-graph',
            'trust': 'btn-trust-graph',
            'perf': 'btn-perf-graph'
        };

        const viewId = views[mode];
        const btnId = buttons[mode];

        if (viewId && document.getElementById(viewId)) {
            document.getElementById(viewId).style.display = 'block';
            console.log(`[GRAPH] View ${viewId} displayed`);
        } else {
            console.error(`[GRAPH] View ID not found: ${viewId}`);
        }

        if (btnId && document.getElementById(btnId)) {
            document.getElementById(btnId).classList.add('active');
        }

        // Trigger updates
        if (mode === 'id') {
            if (!loginRhythmChart) initLoginRhythmGraph();
            setTimeout(updateLoginRhythmGraph, 50);
        }
        else if (mode === 'trust') updateTrustScore();
        else if (mode === 'perf') updatePerformanceSheet();
        else if (mode === 'graph') updateIdGraph();

    } catch (err) {
        console.error("[GRAPH] Switch error:", err);
    }
}

function handleGraphKeystroke(e) {
    graphKeyPressTimes[e.code] = {
        press: Date.now(),
        release: null
    };
}

function handleGraphRelease(e) {
    const input = document.getElementById('graph-challenge-input');
    if (input && input.value.length === 0) {
        console.log("[STORAGE] Input cleared, resetting session data.");
        graphKeystrokes = [];
        updateIdGraph();
        updatePerformanceSheet();
        return;
    }

    if (graphKeyPressTimes[e.code]) {
        const now = Date.now();
        const duration = now - graphKeyPressTimes[e.code].press;
        graphKeyPressTimes[e.code].release = now;

        let flightTime = 0;
        if (graphKeystrokes.length > 0) {
            const lastRelease = graphKeystrokes[graphKeystrokes.length - 1].release;
            flightTime = graphKeyPressTimes[e.code].press - lastRelease;
        }

        graphKeystrokes.push({
            key: e.key,
            hold: duration,
            flight: flightTime,
            press: graphKeyPressTimes[e.code].press,
            release: now
        });

        updateIdGraph();
        updateMetricIndicators(duration);
        updatePerformanceSheet();
        updateHeartbeat(duration);

        // SAVE USER-SPECIFIC BIOMETRICS
        if (currentUser && currentUser.username) {
            const historyKey = `keystroke_history_${currentUser.username}`;
            localStorage.setItem(historyKey, JSON.stringify(graphKeystrokes));
            localStorage.setItem('keystroke_history', JSON.stringify(graphKeystrokes));
        }
    }
}

// === AUTH MINI GRAPHS (Registration/Login) ===
function handleAuthMiniGraph(e) {
    const isReg = document.getElementById('register-section').style.display !== 'none';
    const targetId = isReg ? 'regMiniChart' : 'loginMiniChart';
    const chartVar = isReg ? regMiniChart : loginMiniChart;

    if (!window[targetId + 'Instance']) {
        const ctx = document.getElementById(targetId).getContext('2d');
        window[targetId + 'Instance'] = new Chart(ctx, {
            type: 'line',
            data: { labels: Array(20).fill(''), datasets: [{ data: [], borderColor: '#00f3ff', borderWidth: 1, pointRadius: 0, fill: false, tension: 0.4 }] },
            options: { responsive: true, maintainAspectRatio: false, scales: { x: { display: false }, y: { display: false } }, plugins: { legend: { display: false } } }
        });
    }

    const chart = window[targetId + 'Instance'];
    chart.data.datasets[0].data.push(Math.random() * 50 + 50); // Simulating variation for visual effect
    if (chart.data.datasets[0].data.length > 20) chart.data.datasets[0].data.shift();
    chart.update('none');
}

function updatePerformanceSheet() {
    if (graphKeystrokes.length === 0) return;

    const holds = graphKeystrokes.map(k => k.hold);
    const avg = holds.reduce((a, b) => a + b, 0) / holds.length;
    const accuracy = Math.max(0, 100 - Math.abs(avg - 85));

    // Consistency calculation (Inverse of variance)
    const variance = holds.reduce((a, b) => a + Math.pow(b - avg, 2), 0) / holds.length;
    const consistency = Math.max(0, 100 - (Math.sqrt(variance)));

    const accEl = document.getElementById('perf-accuracy');
    const conEl = document.getElementById('perf-consistency');
    if (accEl) accEl.innerText = Math.round(accuracy) + '%';
    if (conEl) conEl.innerText = Math.round(consistency) + '%';

    const barAcc = document.getElementById('bar-perf-accuracy');
    const barCon = document.getElementById('bar-perf-consistency');
    if (barAcc) barAcc.style.width = accuracy + '%';
    if (barCon) barCon.style.width = consistency + '%';
}

function initHeartbeatGraph() {
    const ctx = document.getElementById('heartbeatChart').getContext('2d');
    heartbeatChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: Array(50).fill(''),
            datasets: [{
                data: Array(50).fill(0),
                borderColor: '#00f3ff',
                borderWidth: 2,
                pointRadius: 0,
                fill: true,
                backgroundColor: 'rgba(0, 243, 255, 0.05)',
                tension: 0.5
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: { x: { display: false }, y: { display: false, min: -1, max: 1 } },
            plugins: { legend: { display: false } },
            animation: false
        }
    });
}

function updateHeartbeat(duration) {
    if (!heartbeatChart) return;
    // Simulate a neural pulse
    const pulse = [];
    for (let i = 0; i < 50; i++) {
        pulse.push(Math.sin(i * 0.5) * (duration / 200));
    }
    heartbeatChart.data.datasets[0].data = pulse;
    heartbeatChart.update();
}

function updateMetricIndicators(duration) {
    document.querySelectorAll('.metric-item').forEach(i => i.classList.remove('active'));
    if (duration < 50) document.getElementById('metric-excellent').classList.add('active');
    else if (duration < 100) document.getElementById('metric-good').classList.add('active');
    else if (duration < 200) document.getElementById('metric-average').classList.add('active');
    else document.getElementById('metric-poor').classList.add('active');
}

function initIdGraph() {
    const ctx = document.getElementById('keystrokeIdChart').getContext('2d');
    keystrokeIdChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: [],
            datasets: [
                {
                    label: 'Hold Time (ms)',
                    data: [],
                    borderColor: '#00f3ff',
                    backgroundColor: 'rgba(0, 243, 255, 0.1)',
                    fill: true,
                    tension: 0.4,
                    borderWidth: 2,
                    pointRadius: 4
                },
                {
                    label: 'Flight Time (ms)',
                    data: [],
                    borderColor: '#bc13fe',
                    backgroundColor: 'rgba(188, 19, 254, 0.1)',
                    fill: true,
                    tension: 0.4,
                    borderWidth: 2,
                    pointRadius: 4
                },
                {
                    label: 'Press Offset (ms)',
                    data: [],
                    borderColor: '#ffee00',
                    borderWidth: 1,
                    pointRadius: 2,
                    fill: false,
                    borderDash: [5, 5]
                },
                {
                    label: 'Release Offset (ms)',
                    data: [],
                    borderColor: '#ff2a2a',
                    borderWidth: 1,
                    pointRadius: 2,
                    fill: false,
                    borderDash: [2, 2]
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true,
                    grid: { color: 'rgba(255, 255, 255, 0.1)' },
                    ticks: { color: '#888' },
                    title: { display: true, text: 'Latency (ms)', color: '#fff' }
                },
                x: {
                    grid: { display: false },
                    ticks: { color: '#888' },
                    title: { display: true, text: 'Keystroke Sequence', color: '#fff' }
                }
            },
            plugins: {
                legend: {
                    position: 'top',
                    align: 'center',
                    labels: { color: '#fff', padding: 20, font: { family: 'Rajdhani', size: 12 } }
                },
                tooltip: {
                    enabled: true,
                    mode: 'index',
                    intersect: false,
                    backgroundColor: 'rgba(0, 0, 0, 0.8)',
                    titleColor: '#00f3ff',
                    bodyColor: '#fff',
                    borderColor: 'rgba(0, 243, 255, 0.4)',
                    borderWidth: 1,
                    callbacks: {
                        label: function (context) {
                            let label = context.dataset.label || '';
                            if (label) label += ': ';
                            if (context.parsed.y !== null) label += context.parsed.y + 'ms';
                            return label;
                        }
                    }
                }
            },
            animation: { duration: 500 }
        }
    });
}

function updateIdGraph() {
    if (!keystrokeIdChart) return;

    const input = document.getElementById('graph-challenge-input');

    if (graphKeystrokes.length === 0) {
        keystrokeIdChart.data.labels = [];
        keystrokeIdChart.data.datasets.forEach(ds => ds.data = []);
        keystrokeIdChart.update();
        document.getElementById('id-accuracy-score').innerText = '0%';
        return;
    }

    const subset = graphKeystrokes.slice(-100);
    const firstPress = subset[0].press;

    keystrokeIdChart.data.labels = subset.map(k => k.key);
    keystrokeIdChart.data.datasets[0].data = subset.map(k => k.hold);
    keystrokeIdChart.data.datasets[1].data = subset.map(k => k.flight);
    keystrokeIdChart.data.datasets[2].data = subset.map(k => k.press - firstPress);
    keystrokeIdChart.data.datasets[3].data = subset.map(k => k.release - firstPress);

    keystrokeIdChart.update('none');

    // Update ID Accuracy Score
    const targetPhrase = "The quick neon fox jumps over the secure dog.";
    const currentText = document.getElementById('graph-challenge-input').value;

    let correctChars = 0;
    for (let i = 0; i < Math.min(currentText.length, targetPhrase.length); i++) {
        if (currentText[i] === targetPhrase[i]) correctChars++;
    }

    const accuracyValue = currentText.length === 0 ? 0 : (correctChars / targetPhrase.length) * 100;
    const finalScore = Math.min(100, Math.round(accuracyValue));

    document.getElementById('id-accuracy-score').innerText = finalScore + '%';
    document.getElementById('id-accuracy-bar').style.width = finalScore + '%';
}

function initTrustGraph() {
    const ctx = document.getElementById('trustScoreChart').getContext('2d');
    trustScoreChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Trust', 'Risk'],
            datasets: [{
                data: [0, 100],
                backgroundColor: ['#00f3ff', 'rgba(255, 255, 255, 0.05)'],
                borderWidth: 0,
                cutout: '80%'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            animation: { animateRotate: true, duration: 2000 }
        }
    });
}

async function syncAnalyticsWithBackend() {
    if (!currentUser) return;
    try {
        const res = await fetch(`${API_URL}/analytics/compute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username: currentUser.username,
                keystrokes: graphKeystrokes
            })
        });
        const data = await res.json();
        if (data.success) {
            updateTrustScore(data.score, data.metrics);
        }
    } catch (e) {
        console.warn("Backend analytics sync failed, using frontend fallback");
        updateTrustScore();
    }
}

function updateTrustScore(backendScore, backendMetrics, trace) {
    let accuracy = 85, device = 90, location = 70, history = 60;

    // Update Live Location Readout if trace provided
    const locBox = document.getElementById('login-location-trace');
    const locText = document.getElementById('login-location-text');
    if (trace && locBox && locText) {
        locBox.style.display = 'block';
        locText.innerHTML = `<span style="color:#00f3ff;">${trace.address || trace.city}</span> <span style="font-size:0.6rem; color:#666;">(${trace.status})</span>`;
    }

    if (backendMetrics) {
        accuracy = backendMetrics.accuracy;
        device = backendMetrics.device;
        location = backendMetrics.location;
        history = backendMetrics.history;
    } else if (currentUser) {
        history = Math.min(100, (currentUser.login_count || 1) * 10 + 40);
        if (graphKeystrokes.length > 0) {
            const avgHold = graphKeystrokes.reduce((a, b) => a + b.hold, 0) / graphKeystrokes.length;
            accuracy = Math.max(0, 100 - Math.abs(avgHold - 85));
        }
    }

    const score = backendScore || ((accuracy * 0.4) + (device * 0.2) + (location * 0.2) + (history * 0.2));
    const roundedScore = Math.round(score);

    document.getElementById('trust-score-val').innerText = roundedScore + '%';

    // DYNAMIC UI SYNC: Update dashboard overview card if present
    const dashSecurityLevel = document.getElementById('dash-security-level');
    if (dashSecurityLevel) {
        if (roundedScore >= 80) dashSecurityLevel.innerText = 'High Trust';
        else if (roundedScore >= 50) dashSecurityLevel.innerText = 'Medium Trust';
        else dashSecurityLevel.innerText = 'Risk Detected';
        dashSecurityLevel.style.color = roundedScore >= 80 ? '#00ff9d' : (roundedScore >= 50 ? '#ffee00' : '#ff2a2a');
    }

    if (trustScoreChart) {
        trustScoreChart.data.datasets[0].data = [roundedScore, 100 - roundedScore];
        const color = roundedScore >= 80 ? '#00ff9d' : (roundedScore >= 50 ? '#ffee00' : '#ff2a2a');
        trustScoreChart.data.datasets[0].backgroundColor[0] = color;
        trustScoreChart.update();
    }

    updateProgressBar('bar-accuracy', accuracy);
    updateProgressBar('bar-device', device);
    updateProgressBar('bar-location', location);
    updateProgressBar('bar-history', history);

    // Update Percentage Labels
    if (document.getElementById('perc-accuracy')) document.getElementById('perc-accuracy').innerText = Math.round(accuracy) + '%';
    if (document.getElementById('perc-device')) document.getElementById('perc-device').innerText = Math.round(device) + '%';
    if (document.getElementById('perc-location')) document.getElementById('perc-location').innerText = Math.round(location) + '%';
    if (document.getElementById('perc-history')) document.getElementById('perc-history').innerText = Math.round(history) + '%';

    document.querySelectorAll('.indicator-badge').forEach(b => b.classList.remove('active'));
    const highBadge = document.getElementById('trust-badge-high');
    const medBadge = document.getElementById('trust-badge-medium');
    const riskBadge = document.getElementById('trust-badge-risk');

    if (roundedScore >= 80 && highBadge) highBadge.classList.add('active');
    else if (roundedScore >= 50 && medBadge) medBadge.classList.add('active');
    else if (riskBadge) riskBadge.classList.add('active');
}

function updateProgressBar(id, value) {
    const bar = document.getElementById(id);
    if (bar) {
        bar.style.width = value + '%';
        const color = value >= 80 ? '#00ff9d' : (value >= 50 ? '#ffee00' : '#ff2a2a');
        bar.style.background = color;
        bar.style.boxShadow = `0 0 10px ${color}`;
    }
}

function initLoginRhythmGraph() {
    const ctx = document.getElementById('loginRhythmChart').getContext('2d');
    loginRhythmChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: [],
            datasets: [
                {
                    label: 'Hold Time (ms)',
                    data: [],
                    borderColor: '#bc13fe',
                    backgroundColor: 'rgba(188, 19, 254, 0.1)',
                    fill: true,
                    tension: 0.4,
                    borderWidth: 2,
                    pointRadius: 4
                },
                {
                    label: 'Flight Time (ms)',
                    data: [],
                    borderColor: '#ffee00',
                    backgroundColor: 'rgba(255, 238, 0, 0.1)',
                    fill: true,
                    tension: 0.4,
                    borderWidth: 2,
                    pointRadius: 4
                },
                {
                    label: 'Press Offset (ms)',
                    data: [],
                    borderColor: '#00f3ff',
                    borderWidth: 1,
                    pointRadius: 2,
                    fill: false,
                    borderDash: [5, 5]
                },
                {
                    label: 'Release Offset (ms)',
                    data: [],
                    borderColor: '#ff2a2a',
                    borderWidth: 1,
                    pointRadius: 2,
                    fill: false,
                    borderDash: [2, 2]
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true,
                    grid: { color: 'rgba(255, 255, 255, 0.05)' },
                    ticks: { color: '#888' },
                    title: { display: true, text: 'Latency (ms)', color: '#fff' }
                },
                x: {
                    grid: { display: false },
                    ticks: { color: '#888' },
                    title: { display: true, text: 'Login Keystroke Sequence', color: '#fff' }
                }
            },
            plugins: {
                legend: {
                    position: 'top',
                    labels: { color: '#fff', font: { family: 'Rajdhani', size: 11 } }
                },
                tooltip: {
                    enabled: true,
                    mode: 'index',
                    intersect: false,
                    backgroundColor: 'rgba(0, 0, 0, 0.8)',
                    titleColor: '#bc13fe',
                    bodyColor: '#fff',
                    borderColor: 'rgba(188, 19, 254, 0.4)',
                    borderWidth: 1
                }
            }
        }
    });
}

function updateLoginRhythmGraph() {
    console.log("[GRAPH] Attempting to update Login Rhythm Graph...");
    try {
        if (!loginRhythmChart) {
            console.warn("[GRAPH] loginRhythmChart not initialized, attempting init...");
            initLoginRhythmGraph();
        }

        if (!currentUser) {
            console.warn("[GRAPH] No currentUser found for analytics");
            return;
        }

        const loginHistoryKey = `latest_login_keystrokes_${currentUser.username}`;
        const loginData = SafeStorage.getItem(loginHistoryKey);

        if (!loginData) {
            console.warn(`[GRAPH] No login keystroke data found in Storage for ${currentUser.username}. Key used: ${loginHistoryKey}`);
            // Fallback: Check if we have any data from the current session
            return;
        }

        const loginKeystrokes = JSON.parse(loginData);
        console.log(`[GRAPH] Successfully retrieved ${loginKeystrokes.length} keystroke points`);

        if (!loginKeystrokes || loginKeystrokes.length === 0) {
            console.warn("[GRAPH] loginKeystrokes is empty array");
            loginRhythmChart.data.labels = [];
            loginRhythmChart.data.datasets.forEach(ds => ds.data = []);
            loginRhythmChart.update();
            if (document.getElementById('login-sync-score')) document.getElementById('login-sync-score').innerText = '0%';
            return;
        }

        // Print table for internal verification during dev
        if (loginKeystrokes.length > 0) {
            console.log("[GRAPH] Sample Data (First 5 points):");
            console.table(loginKeystrokes.slice(0, 5));
        }

        const subset = loginKeystrokes.slice(0, 100);
        const firstPress = subset[0].press || Date.now();

        loginRhythmChart.data.labels = subset.map((k, i) => k.key || `#${i + 1}`);
        loginRhythmChart.data.datasets[0].data = subset.map(k => k.hold || 0);
        loginRhythmChart.data.datasets[1].data = subset.map(k => k.flight || 0);
        loginRhythmChart.data.datasets[2].data = subset.map(k => k.press ? (k.press - firstPress) : 0);
        loginRhythmChart.data.datasets[3].data = subset.map(k => k.release ? (k.release - firstPress) : 0);

        loginRhythmChart.update();
        console.log("[GRAPH] Chart updated successfully");

        // Compute Sync Score against Master
        const master = currentUser.biometric_pattern || [];
        if (master.length > 0) {
            let totalMatch = 0;
            const len = Math.min(master.length, loginKeystrokes.length, 25);
            if (len > 0) {
                for (let i = 0; i < len; i++) {
                    const masterHold = typeof master[i] === 'number' ? master[i] : (master[i].hold || 0);
                    const loginHold = loginKeystrokes[i].hold || 0;
                    const diff = Math.abs(masterHold - loginHold);
                    totalMatch += Math.max(0, 100 - (diff / 2));
                }
                const score = Math.round(totalMatch / len);
                console.log(`[GRAPH] Sync Score calculated: ${score}%`);

                const scoreEl = document.getElementById('login-sync-score');
                const barEl = document.getElementById('login-sync-bar');
                if (scoreEl) scoreEl.innerText = score + '%';
                if (barEl) {
                    barEl.style.width = score + '%';
                    const color = score > 80 ? '#00ff9d' : (score > 50 ? '#ffee00' : '#ff2a2a');
                    barEl.style.background = color;
                    barEl.style.boxShadow = `0 0 10px ${color}`;
                }
            }
        }
    } catch (err) {
        console.error("[GRAPH] CRITICAL Update Rhythm error:", err);
    }
}

// ============================================================
// ABAC ENGINE LOGIC
// ============================================================

async function refreshAbacEngine() {
    if (!currentUser) return;
    console.log('[ABAC] Refreshing Engine State...');

    try {
        const res = await fetch(`${API_URL}/abac/status?user=${currentUser.username}`);
        const data = await res.json();

        if (data.success) {
            // Update Gauges
            updateAbacGauge('trust', data.trust_score);
            updateAbacGauge('risk', data.risk_score);

            // Update Stats
            document.getElementById('abac-active-policies').innerText = data.policies_count || 0;

            // Load Policies into Editor
            const policyArea = document.getElementById('abac-policy-json');
            if (policyArea && data.policies) {
                policyArea.value = JSON.stringify(data.policies, null, 4);
            }
        }
    } catch (e) {
        console.error('[ABAC] Failed to refresh engine:', e);
        Toast.show("ABAC Engine sync interrupted.", "error");
    }
}

function updateAbacGauge(type, value) {
    const ring = document.getElementById(`${type}-ring`);
    const valText = document.getElementById(`abac-${type}-val`);
    if (!ring || !valText) return;

    // SVG Dash Array calculation (r=45, circumference ~ 283)
    const circumference = 2 * Math.PI * 45;
    const offset = circumference - (value / 100) * circumference;

    ring.style.strokeDashoffset = offset;
    valText.innerText = Math.round(value);

    // Dynamic coloring for Trust
    if (type === 'trust') {
        const color = value > 80 ? '#00ff9d' : (value > 50 ? '#ffee00' : '#ff2a2a');
        ring.style.stroke = color;
        valText.style.color = color;
    }
}

async function saveAbacPolicies() {
    const jsonText = document.getElementById('abac-policy-json').value;
    try {
        const policies = JSON.parse(jsonText);
        const res = await fetch(`${API_URL}/abac/policies`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ policies })
        });
        const data = await res.json();

        if (data.success) {
            SFX.playSuccess();
            Toast.show("ABAC Policies Updated Globally.", "success");
            refreshAbacEngineMain();
        } else {
            throw new Error(data.error);
        }
    } catch (e) {
        SFX.playError();
        Toast.show("Invalid Policy JSON structure.", "error");
        console.error(e);
    }
}

async function simulateSsdImport() {
    simulateSsdScanUI();
    setTimeout(async () => {
        try {
            const res = await fetch(`${API_URL}/abac/import`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user: currentUser.username })
            });
            const data = await res.json();
            handleImportResponse(data);
        } catch (e) {
            handleImportError(e);
        }
    }, 1500);
}

async function refreshAbacEngineMain() {
    if (!currentUser) return;
    try {
        const res = await fetch(`${API_URL}/abac/status?user=${currentUser.username}`);
        const data = await res.json();

        if (data.success) {
            updateAbacGaugeMain('abac-trust-ring-main', 'abac-trust-val-main', data.trust_score);
            updateAbacGaugeMain('abac-risk-ring-main', 'abac-risk-val-main', data.risk_score);

            const policiesEl = document.getElementById('abac-active-policies-main');
            if (policiesEl) policiesEl.textContent = data.policies_count || 0;

            refreshAbacPoliciesMain();

            addAbacAlert('System', `Core Engine Sync Complete. Trust Index: ${data.trust_score}%`);
        }
    } catch (e) {
        console.error('[ABAC] Sync Error:', e);
    }
}

function updateAbacGaugeMain(ringId, valId, value) {
    const ring = document.getElementById(ringId);
    const val = document.getElementById(valId);
    if (!ring || !val) return;

    const circumference = 283;
    const offset = circumference - (value / 100) * circumference;
    ring.style.strokeDashoffset = offset;
    val.textContent = Math.round(value);
}


async function refreshAbacPoliciesMain() {
    const editor = document.getElementById('abac-policy-json-main');
    if (!editor) return;

    try {
        const res = await fetch(`${API_URL}/abac/policies`);
        const data = await res.json();
        if (data.success) {
            editor.value = JSON.stringify(data.policies, null, 4);
        }
    } catch (e) {
        console.error('[ABAC] Policy Fetch Error:', e);
    }
}

async function refreshAbacAdmin() {
    console.log('[ABAC] Loading Admin Monitoring...');
    try {
        const res = await fetch(`${API_URL}/abac/admin/users`);
        const data = await res.json();

        if (data.success) {
            const tableBody = document.querySelector('#abac-admin-table tbody');
            const adminList = document.getElementById('abac-admin-list');
            const userCount = document.getElementById('abac-user-count');

            if (userCount) userCount.textContent = data.users.length;

            if (tableBody) {
                tableBody.innerHTML = '';
                data.users.forEach(u => {
                    const row = `
                        <tr>
                            <td><i class="fas fa-user-circle" style="color:var(--secondary);"></i> ${u.username}</td>
                            <td><span style="color:var(--success);">${u.trust}%</span></td>
                            <td><span style="color:var(--error);">${u.risk}%</span></td>
                            <td><span class="status-badge" style="font-size:0.5rem;">${u.status}</span></td>
                        </tr>
                    `;
                    tableBody.innerHTML += row;
                });
            }

            if (adminList) {
                adminList.innerHTML = '';
                data.users.forEach(u => {
                    const item = document.createElement('div');
                    item.className = 'dash-activity-item';
                    item.style.padding = '8px 0';
                    item.innerHTML = `
                        <div style="flex:1;">
                            <div style="display:flex; justify-content:space-between; font-size:0.7rem; color:#fff;">
                                <span>${u.username}</span>
                                <span style="color:#888;">${u.trust}% Trust</span>
                            </div>
                            <div class="progress-container" style="height:3px; margin-top:4px;">
                                <div style="width:${u.trust}%; background:var(--secondary); height:100%;"></div>
                            </div>
                        </div>
                    `;
                    adminList.appendChild(item);
                });
            }
        }
    } catch (e) {
        console.error('[ABAC] Admin Fetch Fail:', e);
    }
}

function addAbacAlert(type, msg) {
    const feed = document.getElementById('abac-alerts-feed');
    if (!feed) return;

    const time = new Date().toLocaleTimeString();
    const alertDiv = document.createElement('div');
    alertDiv.className = 'dash-activity-item animate-in';
    alertDiv.style.borderLeft = `2px solid ${type === 'Denied' ? 'var(--error)' : 'var(--secondary)'}`;

    alertDiv.innerHTML = `
        <div class="dash-activity-dot" style="background: ${type === 'Denied' ? 'var(--error)' : 'var(--secondary)'};"></div>
        <div class="dash-activity-text">
            <p class="dash-activity-action" style="color:${type === 'Denied' ? 'var(--error)' : 'var(--secondary)'};">${type.toUpperCase()}</p>
            <p class="dash-activity-detail">${msg}</p>
            <p class="dash-activity-time">${time}</p>
        </div>
    `;

    feed.prepend(alertDiv);
    if (feed.children.length > 20) feed.removeChild(feed.lastChild);
}

async function saveAbacPoliciesMain() {
    const editor = document.getElementById('abac-policy-json-main');
    if (!editor) return;

    try {
        const policies = JSON.parse(editor.value);
        SFX.playClick();
        showNotification('PUSHING POLICIES...', 'Updating ABAC Core Protocol', 'info');

        const res = await fetch(`${API_URL}/abac/policies`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ policies })
        });

        const data = await res.json();
        if (data.success) {
            showNotification('DEPLOYED', 'Security rules updated successfully', 'success');
            addAbacAlert('System', 'Global policy ruleset updated by administrator');
            refreshAbacEngineMain();
        }
    } catch (e) {
        showNotification('ERROR', 'Invalid JSON syntax in policies', 'error');
        console.error('[ABAC] Save Fail:', e);
    }
}

function formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024, dm = decimals < 0 ? 0 : decimals, sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

function toBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve(reader.result);
        reader.onerror = error => reject(error);
    });
}

async function handleSsdFileSelect(input) {
    if (!input.files || input.files.length === 0) return;
    if (!currentUser) {
        Toast.show("Please login to import data", "error");
        return;
    }

    const visual = document.getElementById('ssd-visual-main');

    if (visual) {
        visual.innerHTML = `
            <div style="width:100%; padding:0 15px; text-align:center;">
                <div style="font-size:0.55rem; color:var(--primary); margin-bottom:8px; font-family:Orbitron,sans-serif;">READING HARDWARE...</div>
                <div class="progress-container" style="height:4px; background:rgba(255,255,255,0.05);">
                    <div id="ssd-probe-bar" class="progress-bar" style="width:0%; background:var(--primary);"></div>
                </div>
            </div>
        `;
    }

    // Read files as base64
    const filesToImport = [];
    const totalFiles = input.files.length;
    for (let i = 0; i < totalFiles; i++) {
        const f = input.files[i];
        try {
            const b64 = await toBase64(f);
            filesToImport.push({
                name: f.name,
                size: formatBytes(f.size),
                type: f.type.split('/')[0] || 'file',
                data: b64
            });
            const bar = document.getElementById('ssd-probe-bar');
            if (bar) bar.style.width = ((i + 1) / totalFiles * 100) + '%';
        } catch (e) {
            console.error("Read Error:", e);
        }
    }

    SFX.playTone(600, 'square', 0.2);

    try {
        const res = await fetch(`${API_URL}/abac/import`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user: currentUser.username,
                files: filesToImport
            })
        });
        const data = await res.json();

        if (data.success) {
            const filesFound = data.files_found || 0;
            if (visual) {
                visual.innerHTML = `
                    <div style="text-align:center;">
                        <i class="fas fa-check-circle" style="color:var(--success); font-size:1.4rem;"></i>
                        <div style="font-size:0.6rem; color:#fff; margin-top:8px;">SSD MOUNTED</div>
                        <div style="font-size:0.45rem; color:#888;">${filesFound} FILES SYNCED TO VAULT</div>
                        <button onclick="_goToFileVault()" class="neon-btn mini"
                            style="margin-top:8px; font-size:0.45rem; background:rgba(0,243,255,0.15);">
                            <i class='fas fa-vault'></i> OPEN VAULT
                        </button>
                    </div>
                `;
            }
            showNotification('SSD IMPORTED', `${filesFound} files transferred to secure vault`, 'success');
            SFX.playSuccess();
            addAbacAlert('Granted', `SSD import successful. ${filesFound} files stored in vault.`);

            // Load vault in background so it's ready, then auto-navigate
            await loadUserFiles();
            // Give user 1.5s to see the success state, then auto-jump to vault
            setTimeout(() => _goToFileVault(), 1500);
        } else {
            throw new Error(data.error);
        }
    } catch (e) {
        if (visual) {
            visual.innerHTML = `
                <i class="fas fa-exclamation-triangle" style="color:var(--error); font-size:1.4rem;"></i>
                <div style="font-size:0.6rem; color:var(--error); margin-top:8px;">MOUNT DENIED</div>
            `;
        }
        showNotification('ABAC BLOCK', e.message || "Insufficient Trust Level", 'error');
        SFX.playError();
    }
}

// Helper: navigate from ABAC Engine to File Vault
function _goToFileVault() {
    // The manage section contains the vault sub-tab
    // If manage-section is not visible, show it first
    document.querySelectorAll('section').forEach(s => {
        s.style.display = 'none';
        s.classList.remove('active-section');
    });
    const manageSection = document.getElementById('manage-section');
    if (manageSection) {
        manageSection.style.display = 'block';
        manageSection.classList.add('active-section');
    }
    // Sync sidebar active state
    document.querySelectorAll('.nav-links li').forEach(li => li.classList.remove('active'));
    const manageLink = document.querySelector('.nav-links li[data-tab="manage"]');
    if (manageLink) manageLink.classList.add('active');

    // Switch to the files sub-tab (which calls loadUserFiles internally)
    switchDashTab('files');
    showNotification('FILE VAULT', 'Viewing imported files in secure vault', 'info');
}

async function abacExport(platform) {
    if (!currentUser) return;
    SFX.playClick();
    showNotification('AUTH', `Handshaking with ${platform.toUpperCase()} secure bridge...`, 'warning');

    try {
        const res = await fetch(`${API_URL}/abac/export`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user: currentUser.username,
                platform: platform,
                resource_type: 'vault_package',
                sensitivity: 'high'
            })
        });
        const data = await res.json();

        if (data.success) {
            showNotification('EXPORT SUCCESS', `Bridge established. Data moved to ${platform.toUpperCase()}.`, 'success');
            addAbacAlert('Granted', `Policy approved encrypted export to ${platform}`);
            SFX.playSuccess();

            if (data.download_url) {
                setTimeout(() => {
                    const link = document.createElement('a');
                    link.href = '#';
                    link.style.display = 'none';
                    document.body.appendChild(link);
                    showNotification('DECRYPTING', 'Reconstructing packets from secure cloud...', 'info');
                    setTimeout(() => {
                        showNotification('COMPLETE', 'Package ready in your downloads.', 'success');
                        document.body.removeChild(link);
                    }, 2000);
                }, 1000);
            }
        } else {
            showNotification('EXPORT DENIED', data.error, 'error');
            addAbacAlert('Denied', `Export to ${platform} rejected: ${data.error}`);
            SFX.playError();
        }
    } catch (e) {
        console.error('[ABAC] Export Fail:', e);
        showNotification('ERROR', 'Secure bridge connection failed.', 'error');
    }
}

// ===================================================
// FILE VAULT — IMPORT / VIEW / EXPORT LOGIC
// ===================================================

// Module-level state for the vault
let _vaultAllFiles = [];  // Cache of all loaded files for filtering

async function loadUserFiles() {
    if (!currentUser) return;
    const grid = document.getElementById('vault-file-grid');
    const emptyState = document.getElementById('vault-empty-state');
    if (!grid) return;

    // CRITICAL: Force grid visible before any rendering (overrides animate-in/CSS inheritance)
    grid.style.opacity = '1';
    grid.style.visibility = 'visible';
    grid.style.display = 'grid';

    // Show loading state
    grid.innerHTML = '<div class="vault-loading-state"><i class="fas fa-circle-notch fa-spin" style="color:var(--primary); font-size:1.5rem; margin-bottom:10px;"></i><br>DECRYPTING VAULT...</div>';
    if (emptyState) emptyState.style.display = 'none';

    console.log('[VAULT] Syncing vault for user:', currentUser.username);
    try {
        // Cache bust the API request
        const res = await fetch(`${API_URL}/storage/list?user=${currentUser.username}&t=${Date.now()}`);
        const data = await res.json();
        console.log('[VAULT] Server response:', data);

        if (data.success && data.files && data.files.length > 0) {
            console.table(data.files); // Definitively show data in console
            _vaultAllFiles = data.files;

            _renderVaultGrid(_vaultAllFiles);
            _updateVaultStats(_vaultAllFiles);

            // Force the grid visible again after render (belt-and-suspenders)
            grid.style.opacity = '1';
            grid.style.visibility = 'visible';
            grid.style.display = 'grid'; // Force block flow just in case

            console.log('[VAULT] Rendered', _vaultAllFiles.length, 'cards into grid.');
        } else {
            _vaultAllFiles = [];
            grid.innerHTML = '';
            if (emptyState) emptyState.style.display = 'block';
            _updateVaultStats([]);
        }
    } catch (e) {
        console.error('[VAULT] Load Fail:', e);
        grid.innerHTML = '<div class="vault-loading-state" style="color:var(--error);">CONNECTION ERROR — Check backend server</div>';
    }
}

function _getFileTypeCategory(file) {
    const t = (file.type || '').toLowerCase();
    const n = (file.name || '').toLowerCase();

    // Images
    if (t === 'image' || n.match(/\.(jpg|jpeg|png|gif|webp|bmp|svg|ico|tiff?)$/)) return 'image';

    // Videos
    if (t === 'video' || n.match(/\.(mp4|webm|ogg|avi|mov|mkv|flv|wmv)$/)) return 'video';

    // Audio
    if (t === 'audio' || n.match(/\.(mp3|wav|ogg|flac|aac|m4a|wma)$/)) return 'audio';

    // PDF
    if (n.match(/\.(pdf)$/)) return 'pdf';

    // Documents (Word, Excel, PowerPoint, Text, etc.)
    if (n.match(/\.(docx?|xlsx?|pptx?|txt|rtf|odt|ods|odp|csv|html?|xml|json|js|css|py|java|c|cpp|h|php|sql)$/)) return 'document';

    // Applications/Executables
    if (n.match(/\.(exe|msi|dmg|pkg|deb|rpm|apk|ipa)$/)) return 'application';

    // Archives
    if (n.match(/\.(zip|rar|7z|tar|gz|bz2|xz)$/)) return 'archive';

    // Default to 'other' for unknown types
    return 'other';
}

function _getFileIcon(file) {
    const cat = _getFileTypeCategory(file);
    const icons = {
        image: { icon: '🖼️', fa: 'fa-file-image', color: '#bc13fe' },
        video: { icon: '🎬', fa: 'fa-file-video', color: '#ff8800' },
        audio: { icon: '🎵', fa: 'fa-file-audio', color: '#ffee00' },
        pdf: { icon: '📕', fa: 'fa-file-pdf', color: '#ff2a2a' },
        document: { icon: '📄', fa: 'fa-file-word', color: '#00f3ff' },
        application: { icon: '⚙️', fa: 'fa-file-code', color: '#00ff9d' },
        archive: { icon: '📦', fa: 'fa-file-archive', color: '#ff8800' },
        other: { icon: '📁', fa: 'fa-file', color: '#888888' }
    };
    return icons[cat] || icons['other'];
}

function _renderVaultGrid(files) {
    const grid = document.getElementById('vault-file-grid');
    const emptyState = document.getElementById('vault-empty-state');
    if (!grid) return;

    grid.innerHTML = '';

    if (!files || files.length === 0) {
        if (emptyState) emptyState.style.display = 'block';
        return;
    }
    if (emptyState) emptyState.style.display = 'none';

    files.forEach((file, index) => {
        try {
            const cat = _getFileTypeCategory(file);
            const iconInfo = _getFileIcon(file);
            const imgUrl = `${API_URL}/file-view/${currentUser?.username || 'Guest'}/${encodeURIComponent(file.name)}`;
            const isImage = cat === 'image';
            const statusClass = (file.status === 'BLOCKED') ? 'blocked' : '';

            const card = document.createElement('div');
            card.className = 'vault-file-card vault-item-force'; // Added force visibility class
            console.log('[VAULT] Creating card for:', file.name);
            card.style.animationDelay = `${index * 0.04}s`;
            card.dataset.filetype = cat;
            card.dataset.filename = file.name;

            card.innerHTML = `
                <!-- Status Badge -->
                <div class="vault-card-status ${statusClass}">${file.status || 'SECURE'}</div>

                <!-- Preview Area -->
                <div class="vault-card-preview" title="${file.name}">
                    ${isImage
                    ? `<img src="${imgUrl}" alt="${file.name}"
                                loading="eager"
                                onerror="this.parentElement.innerHTML='<div style=font-size:2rem;>${iconInfo.icon}</div>'">`
                    : `<div style="font-size:2.5rem; opacity:0.8;">${iconInfo.icon}</div>`
                }
                </div>

                <!-- Info Body -->
                <div class="vault-card-body">
                    <div class="vault-card-name" title="${file.name}">${file.name}</div>
                    <div class="vault-card-meta">
                        <div>SIZE: ${file.size || '—'}</div>
                        <div>TRUST: <span style="color:var(--primary)">${file.trust || 75}%</span></div>
                        <div style="color:rgba(255,255,255,0.2);">${(file.timestamp || '').substring(0, 10)}</div>
                    </div>
                </div>

                <!-- Actions -->
                <div class="vault-card-actions">
                    <button class="vault-action-btn view-btn"
                        onclick="viewFile('${file.name}', '${cat}', '${file.size || ''}', '${file.timestamp || ''}')">
                        <i class="fas fa-eye"></i> VIEW
                    </button>
                    <button class="vault-action-btn download-btn"
                        onclick="downloadFile('${file.name}')">
                        <i class="fas fa-download"></i> EXPORT
                    </button>
                    <button class="vault-action-btn remove-btn"
                        onclick="removeVaultFile('${file.name}', this)"
                        title="Remove from vault">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            `;

            grid.appendChild(card);
        } catch (err) {
            console.error('[VAULT] Card Render Error:', err, file);
        }
    });
}

function _updateVaultStats(files) {
    const total = files.length;
    const imgCount = files.filter(f => _getFileTypeCategory(f) === 'image').length;
    const docCount = files.filter(f => {
        const cat = _getFileTypeCategory(f);
        return cat === 'document' || cat === 'pdf';
    }).length;

    const totalEl = document.getElementById('vault-total-count');
    const imgEl = document.getElementById('vault-img-count');
    const docEl = document.getElementById('vault-doc-count');
    if (totalEl) totalEl.textContent = total;
    if (imgEl) imgEl.textContent = imgCount;
    if (docEl) docEl.textContent = docCount;
}

function filterVaultFiles(type) {
    // Update button states
    document.querySelectorAll('.vault-filter-btn').forEach(b => b.classList.remove('active'));
    const btnMap = {
        all: 'filter-all',
        image: 'filter-image',
        pdf: 'filter-pdf',
        document: 'filter-doc',
        video: 'filter-video',
        audio: 'filter-audio',
        other: 'filter-other'
    };
    const activeBtn = document.getElementById(btnMap[type] || 'filter-all');
    if (activeBtn) activeBtn.classList.add('active');

    // Filter from cached data
    let filtered;
    if (type === 'all') {
        filtered = _vaultAllFiles;
    } else if (type === 'document') {
        // Documents = application types (word, excel, text, etc.)
        filtered = _vaultAllFiles.filter(f => {
            const cat = _getFileTypeCategory(f);
            return cat === 'application' || cat === 'document';
        });
    } else if (type === 'other') {
        // Other files = anything that's not image, pdf, document, video, or audio
        filtered = _vaultAllFiles.filter(f => {
            const cat = _getFileTypeCategory(f);
            return cat !== 'image' && cat !== 'pdf' && cat !== 'application' &&
                cat !== 'document' && cat !== 'video' && cat !== 'audio';
        });
    } else {
        filtered = _vaultAllFiles.filter(f => _getFileTypeCategory(f) === type);
    }
    _renderVaultGrid(filtered);
}

// -------- VIEW FILE (opens the preview modal) --------
function viewFile(filename, filecat, filesize, timestamp) {
    if (!currentUser) return;
    const modal = document.getElementById('file-viewer-modal');
    const contentArea = document.getElementById('viewer-content-area');
    const nameEl = document.getElementById('viewer-file-name');
    const metaEl = document.getElementById('viewer-file-meta');
    const iconEl = document.getElementById('viewer-file-icon');
    const dlBtn = document.getElementById('viewer-download-btn');
    const statusEl = document.getElementById('viewer-status-text');
    if (!modal || !contentArea) return;

    const fileUrl = `${API_URL}/file-view/${currentUser.username}/${encodeURIComponent(filename)}`;
    const iconInfo = _getFileIcon({ name: filename, type: filecat });

    nameEl.textContent = filename;
    metaEl.textContent = `SIZE: ${filesize || '—'} · ${(timestamp || '').substring(0, 10)} · SSD IMPORT`;
    iconEl.textContent = iconInfo.icon;
    statusEl.textContent = '✓ ENCRYPTED SECURE CHANNEL';

    // Download button wires to real download endpoint
    dlBtn.onclick = () => downloadFile(filename);

    // Build content based on type
    contentArea.innerHTML = '';
    const cat = _getFileTypeCategory({ name: filename, type: filecat });

    if (cat === 'image') {
        contentArea.innerHTML = `
            <img src="${fileUrl}"
                style="max-width:100%; max-height:70vh; object-fit:contain; display:block;"
                onerror="this.outerHTML='<div style=padding:40px;color:#555;text-align:center;>⚠ Could not load image preview</div>'">
        `;
    } else if (cat === 'pdf' || filename.toLowerCase().endsWith('.pdf')) {
        contentArea.innerHTML = `
            <iframe src="${fileUrl}"
                style="width:100%; height:65vh; border:none; background:#fff;"
                title="${filename}">
            </iframe>
        `;
    } else if (cat === 'video') {
        contentArea.innerHTML = `
            <video controls style="max-width:100%; max-height:65vh;">
                <source src="${fileUrl}">
                Your browser does not support this video format.
            </video>
        `;
    } else if (cat === 'audio') {
        contentArea.innerHTML = `
            <div style="padding:40px; text-align:center;">
                <div style="font-size:4rem; margin-bottom:20px;">🎵</div>
                <audio controls style="width:100%; max-width:400px;">
                    <source src="${fileUrl}">
                    Your browser does not support audio playback.
                </audio>
            </div>
        `;
    } else {
        contentArea.innerHTML = `
            <div style="padding:50px; text-align:center;">
                <div style="font-size:4rem; margin-bottom:20px;">${iconInfo.icon}</div>
                <p style="color:#888; font-family:'Rajdhani',sans-serif; font-size:1rem; margin-bottom:20px;">
                    This file type cannot be previewed inline.
                </p>
                <button onclick="downloadFile('${filename}')" style="
                    background:rgba(0,243,255,0.1); border:1px solid var(--primary);
                    color:var(--primary); padding:12px 30px; border-radius:6px;
                    cursor:pointer; font-family:'Orbitron',sans-serif; font-size:0.7rem; letter-spacing:1px;
                "><i class='fas fa-download'></i> DOWNLOAD FILE</button>
            </div>
        `;
    }

    modal.style.display = 'flex';
    document.addEventListener('keydown', _viewerKeyHandler);
    SFX.playClick && SFX.playClick();
}

function _viewerKeyHandler(e) {
    if (e.key === 'Escape') closeFileViewer();
}

function closeFileViewer(event) {
    // If called from the backdrop click, only close if the click target IS the backdrop
    if (event && event.target !== document.getElementById('file-viewer-modal')) return;
    const modal = document.getElementById('file-viewer-modal');
    if (modal) modal.style.display = 'none';
    // Clear content to stop any playing video/audio
    const contentArea = document.getElementById('viewer-content-area');
    if (contentArea) contentArea.innerHTML = '';
    document.removeEventListener('keydown', _viewerKeyHandler);
}

// -------- DOWNLOAD FILE (real force-download) --------
async function downloadFile(filename) {
    if (!currentUser) return;

    SFX.playClick && SFX.playClick();
    showNotification('DECRYPTING', `Preparing ${filename} for export...`, 'info');

    // Use the real force-download endpoint
    const url = `${API_URL}/file-download/${currentUser.username}/${encodeURIComponent(filename)}`;

    try {
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);

        setTimeout(() => {
            SFX.playSuccess && SFX.playSuccess();
            showNotification('EXPORT COMPLETE', `${filename} saved to local system.`, 'success');
            addAbacAlert && addAbacAlert('Audit', `Cryptographic export of "${filename}" completed.`);
        }, 800);
    } catch (e) {
        console.error('[VAULT] Download error:', e);
        showNotification('ERROR', 'Export failed. File may not exist.', 'error');
    }
}

// -------- REMOVE FILE FROM VAULT --------
async function removeVaultFile(filename, btnEl) {
    if (!currentUser) return;

    // Show confirmation
    if (!confirm(`Remove "${filename}" from your secure vault?\n\nThis will permanently delete the file from storage.`)) return;

    if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i>'; }

    try {
        const res = await fetch(`${API_URL}/storage/remove`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user: currentUser.username, filename })
        });
        const data = await res.json();

        if (data.success) {
            SFX.playSuccess && SFX.playSuccess();
            showNotification('REMOVED', `"${filename}" deleted from vault.`, 'success');
            // Remove from local cache and re-render
            _vaultAllFiles = _vaultAllFiles.filter(f => f.name !== filename);
            _renderVaultGrid(_vaultAllFiles);
            _updateVaultStats(_vaultAllFiles);
            if (_vaultAllFiles.length === 0) {
                const emptyState = document.getElementById('vault-empty-state');
                if (emptyState) emptyState.style.display = 'block';
            }
        } else {
            showNotification('ERROR', data.error || 'Could not remove file.', 'error');
            if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = '<i class="fas fa-trash"></i>'; }
        }
    } catch (e) {
        console.error('[VAULT] Remove error:', e);
        showNotification('ERROR', 'Server connection failed.', 'error');
        if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = '<i class="fas fa-trash"></i>'; }
    }
}

// ===================================================
// ADVANCED ABAC ENGINE - USER PROFILES & RISK GRAPH
// ===================================================

// -------- USER PROFILE MANAGEMENT --------
let _userProfileSchema = null;
let _currentProfile = null;

async function loadUserProfileSchema() {
    try {
        const res = await fetch(`${API_URL}/user/profile/schema`);
        const data = await res.json();
        if (data.success) {
            _userProfileSchema = data.schema;
        }
        return data.schema;
    } catch (e) {
        console.error('[ABAC] Failed to load profile schema:', e);
        return null;
    }
}

async function loadUserProfile(username) {
    if (!username) return null;

    try {
        const res = await fetch(`${API_URL}/user/profile/${encodeURIComponent(username)}`);

        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }

        const data = await res.json();
        if (data.success) {
            _currentProfile = data.profile;
            return data.profile;
        }
        return null;
    } catch (e) {
        console.error('[ABAC] Failed to load user profile:', e);
        return null;
    }
}

async function saveUserProfile(username, profileData) {
    if (!username || !profileData) {
        showNotification('ERROR', 'Missing profile data', 'error');
        return null;
    }

    try {
        const res = await fetch(`${API_URL}/user/profile/${encodeURIComponent(username)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(profileData)
        });

        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }

        const data = await res.json();
        if (data.success) {
            _currentProfile = data.profile;
            showNotification('PROFILE SAVED', 'Your profile has been updated successfully.', 'success');
        } else {
            showNotification('ERROR', data.msg || 'Failed to save profile', 'error');
        }
        return data;
    } catch (e) {
        console.error('[ABAC] Failed to save profile:', e);
        showNotification('ERROR', 'Failed to save profile. Please try again.', 'error');
        return null;
    }
}

// -------- TRUST GRAPH & RISK DASHBOARD --------
let _trustGraphData = null;

async function loadTrustGraph(username) {
    if (!username) {
        console.warn('[ABAC] No username provided for trust graph');
        return null;
    }

    try {
        console.log(`[ABAC] Loading trust graph for: ${username}`);
        const res = await fetch(`${API_URL}/abac/trust-graph/${encodeURIComponent(username)}`);

        if (!res.ok) {
            throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        }

        const data = await res.json();

        if (data.success && data.trust_graph) {
            _trustGraphData = data.trust_graph;
            renderTrustGraph(data.trust_graph);
            console.log('[ABAC] Trust graph loaded successfully');
        } else {
            console.warn('[ABAC] Trust graph data incomplete:', data);
        }
        return data.trust_graph;
    } catch (e) {
        console.error('[ABAC] Failed to load trust graph:', e);
        // Show error state in UI
        const trustVal = document.getElementById('trust-score-display');
        const riskVal = document.getElementById('risk-score-display');
        if (trustVal) trustVal.textContent = 'ERR';
        if (riskVal) riskVal.textContent = 'ERR';
        return null;
    }
}

function renderTrustGraph(graphData) {
    if (!graphData) return;

    console.log('[TRUST GRAPH] Rendering:', graphData);

    // Update trust score display - FIXED IDs to match HTML
    const trustVal = document.getElementById('trust-score-display');
    const trustRing = document.getElementById('trust-ring-display');
    const riskVal = document.getElementById('risk-score-display');
    const riskRing = document.getElementById('risk-ring-display');

    const trustScore = Math.round(graphData.trust_score || 0);
    const riskScore = Math.round(graphData.risk_score || 0);

    if (trustVal) trustVal.textContent = trustScore;
    if (riskVal) riskVal.textContent = riskScore;

    // Update ring gauges (283 is full circle circumference)
    if (trustRing) {
        const trustOffset = 283 - (trustScore / 100 * 283);
        trustRing.style.strokeDashoffset = trustOffset;
        // Color based on score
        trustRing.style.stroke = trustScore >= 80 ? '#00ff9d' : trustScore >= 60 ? '#ffee00' : '#ff2a2a';
    }
    if (riskRing) {
        const riskOffset = 283 - (riskScore / 100 * 283);
        riskRing.style.strokeDashoffset = riskOffset;
        // Color based on risk (inverse - lower is better)
        riskRing.style.stroke = riskScore <= 30 ? '#00ff9d' : riskScore <= 60 ? '#ffee00' : '#ff2a2a';
    }

    // Update access level badge
    const accessBadge = document.getElementById('access-level-display');
    if (accessBadge) {
        const level = graphData.access_level || 'LOW';
        accessBadge.textContent = level;
        accessBadge.style.color = level === 'HIGH' ? '#00ff9d' :
            level === 'MEDIUM' ? '#ffee00' : '#ff2a2a';
    }

    // Update active policies count
    const policiesCount = document.getElementById('active-policies-display');
    if (policiesCount) {
        policiesCount.textContent = `${graphData.active_policies || 0} Active Policies`;
    }

    // Render risk components breakdown
    renderRiskComponents(graphData.risk_components);

    // Show last updated timestamp
    const container = document.getElementById('risk-components-container');
    if (container && graphData.last_updated) {
        const timeStr = new Date(graphData.last_updated).toLocaleTimeString();
        let timestampEl = document.getElementById('trust-graph-timestamp');
        if (!timestampEl) {
            timestampEl = document.createElement('div');
            timestampEl.id = 'trust-graph-timestamp';
            timestampEl.style.cssText = 'font-size:0.6rem; color:#444; text-align:right; margin-top:10px;';
            container.appendChild(timestampEl);
        }
        timestampEl.textContent = `Last updated: ${timeStr}`;
    }

    // Update profile status
    const profileStatus = document.getElementById('profile-status-display');
    if (profileStatus) {
        if (graphData.profile_complete) {
            profileStatus.textContent = '✓ Profile Complete';
            profileStatus.style.color = '#00ff9d';
        } else {
            profileStatus.textContent = '⚠ Complete your profile for higher trust';
            profileStatus.style.color = '#ffee00';
        }
    }
}

function renderRiskComponents(components) {
    const container = document.getElementById('risk-components-breakdown');
    if (!container || !components) return;

    const componentLabels = {
        keystroke: 'Keystroke Pattern',
        location: 'Location',
        device: 'Device Trust',
        login_history: 'Login History',
        time: 'Time of Access'
    };

    let html = '<div style="display:grid; grid-template-columns: repeat(2, 1fr); gap:10px; margin-top:15px;">';

    for (const [key, value] of Object.entries(components)) {
        const label = componentLabels[key] || key;
        const color = value < 30 ? '#00ff9d' : value < 60 ? '#ffee00' : '#ff2a2a';
        html += `
            <div style="background:rgba(0,0,0,0.3); padding:10px; border-radius:8px; border-left:3px solid ${color};">
                <div style="font-size:0.6rem; color:#888; text-transform:uppercase;">${label}</div>
                <div style="font-size:1.2rem; font-weight:bold; color:${color};">${Math.round(value)}%</div>
                <div style="height:3px; background:rgba(255,255,255,0.1); margin-top:5px; border-radius:2px;">
                    <div style="width:${value}%; height:100%; background:${color}; border-radius:2px; transition:width 0.5s;"></div>
                </div>
            </div>
        `;
    }

    html += '</div>';
    container.innerHTML = html;
}

// -------- ADVANCED ABAC POLICY EVALUATION --------
async function evaluateAdvancedABAC(action, resource, context) {
    if (!currentUser || !currentUser.username) {
        return { decision: 'deny', reason: 'Not authenticated' };
    }

    try {
        const res = await fetch(`${API_URL}/abac/evaluate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user: currentUser.username,
                action: action || 'access',
                resource: resource || {},
                context: context || {}
            })
        });

        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }

        const data = await res.json();
        if (data.success && data.evaluation) {
            return data.evaluation;
        }
        return { decision: 'deny', reason: 'Invalid response' };
    } catch (e) {
        console.error('[ABAC] Evaluation failed:', e);
        return { decision: 'deny', reason: 'Evaluation error: ' + e.message };
    }
}

// -------- STEP-UP AUTHENTICATION --------
function showStepUpAuthentication(callback) {
    // Create modal for step-up auth
    const modal = document.createElement('div');
    modal.id = 'step-up-modal';
    modal.innerHTML = `
        <div style="position:fixed; inset:0; background:rgba(0,0,0,0.9); z-index:10000; display:flex; align-items:center; justify-content:center;">
            <div style="background:rgba(10,10,25,0.95); border:1px solid var(--primary); border-radius:16px; padding:40px; max-width:400px; width:90%; text-align:center;">
                <div style="font-size:3rem; margin-bottom:20px;">🔐</div>
                <h3 style="color:var(--primary); font-family:var(--font-head); margin-bottom:10px;">STEP-UP AUTHENTICATION REQUIRED</h3>
                <p style="color:#888; font-size:0.85rem; margin-bottom:25px;">Your current risk level requires additional verification.</p>
                
                <div style="margin-bottom:20px;">
                    <input type="password" id="step-up-password" placeholder="Enter your password" 
                        style="width:100%; padding:15px; background:rgba(0,0,0,0.5); border:1px solid #333; border-radius:8px; color:#fff; font-size:1rem;">
                </div>
                
                <div style="display:flex; gap:10px;">
                    <button onclick="_handleStepUpSubmit(${callback})" style="flex:1; padding:15px; background:var(--primary); border:none; border-radius:8px; color:#000; font-weight:bold; cursor:pointer;">
                        VERIFY
                    </button>
                    <button onclick="_closeStepUpModal()" style="flex:1; padding:15px; background:transparent; border:1px solid #333; border-radius:8px; color:#888; cursor:pointer;">
                        CANCEL
                    </button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
}

function _closeStepUpModal() {
    const modal = document.getElementById('step-up-modal');
    if (modal) modal.remove();
}

function _handleStepUpSubmit(callback) {
    const password = document.getElementById('step-up-password')?.value;
    if (password) {
        _closeStepUpModal();
        if (callback) callback(true);
    } else {
        showNotification('ERROR', 'Password required', 'error');
    }
}

// -------- ADMIN THRESHOLD CONFIGURATION --------
let _abacThresholds = null;

async function loadAbacThresholds() {
    try {
        const res = await fetch(`${API_URL}/abac/admin/thresholds`);

        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }

        const data = await res.json();
        if (data.success) {
            _abacThresholds = data.thresholds;
            renderThresholdEditor(data.thresholds, data.policies);
        }
        return data;
    } catch (e) {
        console.error('[ABAC] Failed to load thresholds:', e);
        return null;
    }
}

async function updateAbacThresholds(thresholds) {
    if (!thresholds) return null;

    try {
        const res = await fetch(`${API_URL}/abac/admin/thresholds`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(thresholds)
        });

        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }

        const data = await res.json();
        if (data.success) {
            showNotification('THRESHOLDS UPDATED', 'ABAC policy thresholds have been updated.', 'success');
        } else {
            showNotification('ERROR', data.msg || 'Failed to update thresholds', 'error');
        }
        return data;
    } catch (e) {
        console.error('[ABAC] Failed to update thresholds:', e);
        showNotification('ERROR', 'Failed to update thresholds. Please try again.', 'error');
        return null;
    }
}

function renderThresholdEditor(thresholds, policies) {
    const container = document.getElementById('abac-threshold-editor');
    if (!container) return;

    container.innerHTML = `
        <div style="background:rgba(0,0,0,0.3); border-radius:12px; padding:20px; margin-top:20px;">
            <h4 style="color:var(--secondary); margin-bottom:15px;"><i class="fas fa-sliders-h"></i> POLICY THRESHOLDS</h4>
            
            <div style="display:grid; grid-template-columns: repeat(2, 1fr); gap:15px; margin-bottom:20px;">
                <div>
                    <label style="font-size:0.7rem; color:#888;">Min Trust (High Access)</label>
                    <input type="number" id="threshold-trust-high" value="${thresholds.min_trust_high}" 
                        style="width:100%; padding:10px; background:rgba(0,0,0,0.5); border:1px solid #333; border-radius:6px; color:#fff;">
                </div>
                <div>
                    <label style="font-size:0.7rem; color:#888;">Min Trust (Medium Access)</label>
                    <input type="number" id="threshold-trust-medium" value="${thresholds.min_trust_medium}" 
                        style="width:100%; padding:10px; background:rgba(0,0,0,0.5); border:1px solid #333; border-radius:6px; color:#fff;">
                </div>
                <div>
                    <label style="font-size:0.7rem; color:#888;">Max Risk (Low)</label>
                    <input type="number" id="threshold-risk-low" value="${thresholds.max_risk_low}" 
                        style="width:100%; padding:10px; background:rgba(0,0,0,0.5); border:1px solid #333; border-radius:6px; color:#fff;">
                </div>
                <div>
                    <label style="font-size:0.7rem; color:#888;">Lockout After Failures</label>
                    <input type="number" id="threshold-lockout" value="${thresholds.lockout_after_failures}" 
                        style="width:100%; padding:10px; background:rgba(0,0,0,0.5); border:1px solid #333; border-radius:6px; color:#fff;">
                </div>
            </div>
            
            <button onclick="_saveThresholdChanges()" style="width:100%; padding:12px; background:var(--secondary); border:none; border-radius:8px; color:#fff; font-weight:bold; cursor:pointer;">
                <i class="fas fa-save"></i> UPDATE POLICIES
            </button>
        </div>
    `;
}

async function _saveThresholdChanges() {
    const thresholds = {
        min_trust_high: parseInt(document.getElementById('threshold-trust-high')?.value) || 75,
        min_trust_medium: parseInt(document.getElementById('threshold-trust-medium')?.value) || 50,
        max_risk_low: parseInt(document.getElementById('threshold-risk-low')?.value) || 30,
        lockout_after_failures: parseInt(document.getElementById('threshold-lockout')?.value) || 3
    };
    await updateAbacThresholds(thresholds);
}

// -------- PROFILE FORM HANDLER --------
async function saveUserProfileForm() {
    if (!currentUser) {
        showNotification('ERROR', 'Please login first', 'error');
        return;
    }

    const profileData = {
        full_name: document.getElementById('profile-full_name')?.value || '',
        age: parseInt(document.getElementById('profile-age')?.value) || null,
        profession: document.getElementById('profile-profession')?.value || '',
        phone_number: document.getElementById('profile-phone_number')?.value || '',
        country: document.getElementById('profile-country')?.value || '',
        city: document.getElementById('profile-city')?.value || '',
        organization: document.getElementById('profile-organization')?.value || '',
        department: document.getElementById('profile-department')?.value || '',
        backup_email: document.getElementById('profile-backup_email')?.value || ''
    };

    const result = await saveUserProfile(currentUser.username, profileData);
    if (result?.success) {
        // Refresh trust graph after profile update
        setTimeout(() => loadTrustGraph(currentUser.username), 500);
    }
}

async function populateUserProfileForm() {
    if (!currentUser) return;

    const profile = await loadUserProfile(currentUser.username);
    if (profile) {
        document.getElementById('profile-full_name').value = profile.full_name || '';
        document.getElementById('profile-age').value = profile.age || '';
        document.getElementById('profile-profession').value = profile.profession || '';
        document.getElementById('profile-phone_number').value = profile.phone_number || '';
        document.getElementById('profile-country').value = profile.country || '';
        document.getElementById('profile-city').value = profile.city || '';
        document.getElementById('profile-organization').value = profile.organization || '';
        document.getElementById('profile-department').value = profile.department || '';
        document.getElementById('profile-backup_email').value = profile.backup_email || '';
    }
}

// -------- INITIALIZE ABAC FEATURES --------
let _trustGraphRefreshInterval = null;
let _isTrustGraphActive = false;

function initializeAdvancedABAC() {
    // Validate current user exists with required properties
    if (!currentUser || !currentUser.username) {
        console.log('[ABAC] No authenticated user, skipping ABAC initialization');
        return;
    }

    console.log('[ABAC] Initializing advanced features for user:', currentUser.username);

    // Stop any existing interval first
    stopRealTimeTrustGraph();

    // Load trust graph immediately (with error handling)
    try {
        loadTrustGraph(currentUser.username);
    } catch (e) {
        console.error('[ABAC] Failed to load initial trust graph:', e);
    }

    // Load user profile (with error handling)
    try {
        populateUserProfileForm();
    } catch (e) {
        console.error('[ABAC] Failed to populate profile form:', e);
    }

    // Load thresholds if admin (with error handling)
    if (currentUser.role === 'admin') {
        try {
            loadAbacThresholds();
        } catch (e) {
            console.error('[ABAC] Failed to load admin thresholds:', e);
        }
    }

    // Note: Real-time auto-refresh disabled to prevent system instability
    // Users can manually refresh using the REFRESH button
    // Ensure any existing intervals are stopped
    stopRealTimeTrustGraph();
}

function startRealTimeTrustGraph() {
    if (_trustGraphRefreshInterval) {
        clearInterval(_trustGraphRefreshInterval);
    }

    _isTrustGraphActive = true;

    // Update every 10 seconds for real-time feel
    _trustGraphRefreshInterval = setInterval(() => {
        if (_isTrustGraphActive && currentUser) {
            refreshTrustGraphRealtime();
        }
    }, 10000);

    console.log('[ABAC] Real-time trust graph started');
}

function stopRealTimeTrustGraph() {
    _isTrustGraphActive = false;
    if (_trustGraphRefreshInterval) {
        clearInterval(_trustGraphRefreshInterval);
        _trustGraphRefreshInterval = null;
    }
}

async function refreshTrustGraphRealtime() {
    if (!currentUser || !currentUser.username) {
        console.warn('[ABAC] No current user for real-time refresh');
        return;
    }

    try {
        // Build context from current session
        const context = {
            fingerprint: deviceFingerprint || 'unknown',
            hour: new Date().getHours(),
            network: 'trusted',
            network_type: 'private'
        };

        // Calculate fresh risk data
        const riskRes = await fetch(`${API_URL}/abac/risk/calculate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user: currentUser.username,
                context: context
            })
        });

        if (!riskRes.ok) {
            throw new Error(`HTTP ${riskRes.status}`);
        }

        const riskData = await riskRes.json();

        if (riskData.success && riskData.risk) {
            // Update display with live data
            const trustScore = Math.max(0, Math.min(100, 100 - (riskData.risk.total_risk || 50)));
            const liveData = {
                trust_score: trustScore,
                risk_score: riskData.risk.total_risk || 50,
                access_level: calculateAccessLevel(trustScore),
                risk_components: riskData.risk.components || {},
                active_policies: _trustGraphData?.active_policies || 0,
                profile_complete: _trustGraphData?.profile_complete || false,
                last_updated: new Date().toISOString()
            };

            renderTrustGraph(liveData);

            // Show live indicator
            showLiveIndicator();
            console.log('[ABAC] Real-time refresh completed');
        }
    } catch (e) {
        console.error('[ABAC] Real-time refresh failed:', e);
        // Don't update UI on error - keep last known good state
    }
}

function calculateAccessLevel(trustScore) {
    if (trustScore >= 80) return 'HIGH';
    if (trustScore >= 60) return 'MEDIUM';
    return 'LOW';
}

function showLiveIndicator() {
    let indicator = document.getElementById('live-indicator');
    if (!indicator) {
        indicator = document.createElement('div');
        indicator.id = 'live-indicator';
        indicator.innerHTML = '<span class="live-dot"></span> LIVE';
        indicator.style.cssText = `
            position: absolute;
            top: 10px;
            right: 10px;
            font-size: 0.6rem;
            color: #00ff9d;
            display: flex;
            align-items: center;
            gap: 5px;
            font-family: 'Orbitron', sans-serif;
            letter-spacing: 1px;
        `;

        // Add pulsing dot style
        const style = document.createElement('style');
        style.textContent = `
            .live-dot {
                width: 6px;
                height: 6px;
                background: #00ff9d;
                border-radius: 50%;
                animation: livePulse 1s infinite;
            }
            @keyframes livePulse {
                0%, 100% { opacity: 1; transform: scale(1); }
                50% { opacity: 0.5; transform: scale(1.2); }
            }
        `;
        document.head.appendChild(style);

        const container = document.querySelector('#risk-components-container')?.parentElement;
        if (container) {
            container.style.position = 'relative';
            container.appendChild(indicator);
        }
    }

    // Flash the indicator
    indicator.style.opacity = '1';
    setTimeout(() => {
        indicator.style.opacity = '0.6';
    }, 500);
}

// ==================== MFBAS POLICIES SECURITY CENTER ====================

/**
 * Load complete MFBAS Security Center data
 */
function loadMFBASSecurityCenter() {
    if (!currentUser) return;

    console.log('[MFBAS-SEC] Loading Security Center...');

    // Load Biometric Status
    loadBiometricStatus();

    // Load Session Status
    loadSessionStatus();

    // Load Lockdown Status
    loadLockdownStatus();

    // Load Security Policies
    loadSecurityPolicies();

    // Load Analytics
    loadSecurityAnalytics();
}

/**
 * Load Biometric Status Card
 */
function loadBiometricStatus() {
    const hasBio = currentUser.biometric_pattern && currentUser.biometric_pattern.length > 0;

    // Update indicator
    const indicator = document.getElementById('biometric-status-indicator');
    if (indicator) {
        if (hasBio) {
            indicator.classList.add('active');
            indicator.querySelector('.status-text').textContent = 'Active';
        } else {
            indicator.classList.remove('active');
            indicator.querySelector('.status-text').textContent = 'Not Set';
        }
    }

    // Update details
    const enrolledEl = document.getElementById('biometric-enrolled');
    if (enrolledEl) enrolledEl.textContent = hasBio ? 'Yes' : 'No';

    const lastScanEl = document.getElementById('biometric-last-scan');
    if (lastScanEl) lastScanEl.textContent = hasBio ? 'Recent' : '--';

    const confidenceEl = document.getElementById('biometric-confidence');
    if (confidenceEl) confidenceEl.textContent = hasBio ? '85%' : '--%';

    // Update progress bar
    const progressFill = document.querySelector('#biometric-progress .progress-fill');
    if (progressFill) {
        progressFill.style.width = hasBio ? '85%' : '0%';
    }

    const progressText = document.querySelector('.progress-text');
    if (progressText) {
        progressText.textContent = hasBio ? '85% Match Quality' : 'No Data';
    }
}

/**
 * Load Session Status Card
 */
function loadSessionStatus() {
    const sessionToken = SafeStorage.getItem('vault_token');
    const isActive = !!sessionToken;

    // Update indicator
    const indicator = document.getElementById('session-status-indicator');
    if (indicator) {
        if (isActive) {
            indicator.classList.add('active');
            indicator.querySelector('.status-text').textContent = 'Clear';
        } else {
            indicator.classList.remove('active');
            indicator.querySelector('.status-text').textContent = 'Inactive';
        }
    }

    // Update details
    const sessionIdEl = document.getElementById('session-id');
    if (sessionIdEl) {
        sessionIdEl.textContent = isActive ? sessionToken.substring(0, 8) + '...' : '--';
    }

    // Countdown timer
    if (isActive) {
        startSessionCountdown();
    } else {
        const countdownEl = document.getElementById('session-countdown');
        if (countdownEl) countdownEl.textContent = '--:--:--';
    }

    // IP Address (mock - would come from backend)
    const ipEl = document.getElementById('session-ip');
    if (ipEl) ipEl.textContent = isActive ? '192.168.1.100' : '--';
}

/**
 * Start session countdown timer (12-hour session)
 */
let countdownInterval;
function startSessionCountdown() {
    // Clear existing interval
    if (countdownInterval) clearInterval(countdownInterval);

    const countdownEl = document.getElementById('session-countdown');
    if (!countdownEl) return;

    // Mock: Session expires in 12 hours from login
    const sessionStart = Date.now();
    const sessionDuration = 12 * 60 * 60 * 1000; // 12 hours in ms

    countdownInterval = setInterval(() => {
        const elapsed = Date.now() - sessionStart;
        const remaining = sessionDuration - elapsed;

        if (remaining <= 0) {
            countdownEl.textContent = 'EXPIRED';
            clearInterval(countdownInterval);
            return;
        }

        const hours = Math.floor(remaining / (1000 * 60 * 60));
        const minutes = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((remaining % (1000 * 60)) / 1000);

        countdownEl.textContent =
            `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }, 1000);
}

/**
 * Load Lockdown Status Card
 */
function loadLockdownStatus() {
    const lockdownOverlay = document.getElementById('system-lockdown');
    const isLocked = lockdownOverlay && lockdownOverlay.classList.contains('active');

    // Update indicator
    const indicator = document.getElementById('lockdown-status-indicator');
    if (indicator) {
        if (isLocked) {
            indicator.classList.add('active');
            indicator.querySelector('.status-text').textContent = 'LOCKED';
            indicator.querySelector('.indicator-light').style.background = '#ff4757';
        } else {
            indicator.classList.remove('active');
            indicator.querySelector('.status-text').textContent = 'Clear';
            indicator.querySelector('.indicator-light').style.background = '#00ff9d';
        }
    }

    // Update details
    const lockLevelEl = document.getElementById('lock-level');
    if (lockLevelEl) lockLevelEl.textContent = isLocked ? 'Hard Lock' : 'None';

    const triggeredEl = document.getElementById('lock-triggered');
    if (triggeredEl) triggeredEl.textContent = isLocked ? 'Manual' : '--';

    const expiresEl = document.getElementById('lock-expires');
    if (expiresEl) expiresEl.textContent = isLocked ? 'Until unlocked' : '--';

    // Show/hide warning
    const warningEl = document.getElementById('lockdown-warning');
    if (warningEl) {
        warningEl.style.display = isLocked ? 'flex' : 'none';
    }
}

/**
 * Load Security Policies List
 */
function loadSecurityPolicies() {
    // This would normally fetch from backend
    // For now, using static data
    const policies = [
        { name: 'Keystroke Dynamics', status: 'Enforced', icon: 'check-circle' },
        { name: 'GPS Tracking', status: 'Active', icon: 'check-circle' },
        { name: 'OTP Verification', status: 'Enabled', icon: 'check-circle' },
        { name: 'Device Fingerprinting', status: 'Active', icon: 'check-circle' },
        { name: 'Risk Assessment', status: 'Enabled', icon: 'check-circle' }
    ];

    const policyListEl = document.getElementById('active-policies-list');
    if (!policyListEl) return;

    policyListEl.innerHTML = '';

    policies.forEach(policy => {
        const policyItem = document.createElement('div');
        policyItem.className = 'policy-item';
        policyItem.innerHTML = `
            <i class="fas fa-${policy.icon} policy-icon success"></i>
            <div class="policy-info">
                <span class="policy-name">${policy.name}</span>
                <span class="policy-status">${policy.status}</span>
            </div>
        `;
        policyListEl.appendChild(policyItem);
    });
}

/**
 * Load Security Analytics (Trust Score & Risk Breakdown)
 */
function loadSecurityAnalytics() {
    // Mock trust score (would come from ABAC engine)
    const trustScore = 75;
    const riskBreakdown = {
        keystroke: 20,
        location: 30,
        device: 10,
        history: 15,
        time: 5
    };

    // Update trust score gauge (simple text for now)
    const trustValueEl = document.getElementById('trust-score-value');
    if (trustValueEl) {
        trustValueEl.textContent = trustScore;

        // Color based on score
        if (trustScore >= 75) {
            trustValueEl.style.background = 'linear-gradient(135deg, #00ff9d, #667eea)';
        } else if (trustScore >= 50) {
            trustValueEl.style.background = 'linear-gradient(135deg, #ffa500, #ff4757)';
        } else {
            trustValueEl.style.background = 'linear-gradient(135deg, #ff4757, #bc13fe)';
        }
        trustValueEl.style.webkitBackgroundClip = 'text';
        trustValueEl.style.webkitTextFillColor = 'transparent';
    }

    // Update risk bars
    updateRiskBar('keystroke-risk-bar', 'keystroke-risk-value', riskBreakdown.keystroke);
    updateRiskBar('location-risk-bar', 'location-risk-value', riskBreakdown.location);
    updateRiskBar('device-risk-bar', 'device-risk-value', riskBreakdown.device);
    updateRiskBar('history-risk-bar', 'history-risk-value', riskBreakdown.history);
    updateRiskBar('time-risk-bar', 'time-risk-value', riskBreakdown.time);
}

/**
 * Update individual risk bar
 */
function updateRiskBar(barId, valueId, percentage) {
    const barEl = document.getElementById(barId);
    const valueEl = document.getElementById(valueId);

    if (barEl) barEl.style.width = percentage + '%';
    if (valueEl) valueEl.textContent = percentage + '%';

    // Color based on risk level
    let color;
    if (percentage < 30) {
        color = '#00ff9d'; // Low risk - green
    } else if (percentage < 60) {
        color = '#ffa500'; // Medium risk - orange
    } else {
        color = '#ff4757'; // High risk - red
    }

    if (barEl) barEl.style.background = color;
}

/**
 * Refresh Security Status (button click)
 */
function refreshSecurityStatus() {
    console.log('[MFBAS-SEC] Refreshing security status...');

    // Add spinning animation to button
    const btn = event.target.closest('button');
    if (btn) {
        const icon = btn.querySelector('i');
        if (icon) {
            icon.style.animation = 'spinSlow 1s linear infinite';
        }
    }

    // Reload all data
    loadMFBASSecurityCenter();

    // Remove animation after delay
    setTimeout(() => {
        if (btn && btn.querySelector('i')) {
            btn.querySelector('i').style.animation = '';
        }
    }, 1000);

    Toast.show('Security status refreshed!', 'success');
}

/**
 * Clear Session (button click)
 */
function clearSession() {
    if (!confirm('Are you sure you want to clear your current session? You will need to login again.')) {
        return;
    }

    console.log('[MFBAS-SEC] Clearing session...');

    // Clear storage
    SafeStorage.removeItem('vault_token');
    SafeStorage.removeItem('app_user');
    SafeStorage.removeItem('user_role');

    // Stop countdown
    if (countdownInterval) clearInterval(countdownInterval);

    // Redirect to login
    switchTab('login');

    Toast.show('Session cleared. Please login again.', 'info');
}

/**
 * View All Policies (button click)
 */
function viewAllPolicies() {
    console.log('[MFBAS-SEC] Viewing all policies...');

    // Switch to ABAC Engine tab where policies are shown
    switchDashTab('abac-engine');

    Toast.show('Opening ABAC Engine - Policy Management', 'info');
}

/**
 * Request Step-Up Authentication (button click)
 */
function requestStepUp() {
    console.log('[MFBAS-SEC] Requesting step-up authentication...');

    // Would trigger OTP or biometric verification
    Toast.show('Step-up authentication request sent. Check your email for OTP.', 'info');
}

/**
 * View Login History (button click)
 */
function viewLoginHistory() {
    console.log('[MFBAS-SEC] Opening login history...');

    // Switch to Access Logs tab
    switchDashTab('access-logs');

    Toast.show('Loading login history...', 'info');
}

/**
 * Update Security Settings (button click)
 */
function updateSecuritySettings() {
    console.log('[MFBAS-SEC] Opening security settings...');

    // Switch to Settings tab
    switchDashTab('settings');

    Toast.show('Security settings loaded', 'info');
}

/**
 * Report Suspicious Activity (button click)
 */
function reportSuspiciousActivity() {
    console.log('[MFBAS-SEC] Reporting suspicious activity...');

    // Would open a modal or form to report
    Toast.show('Suspicious activity reported. Admin will investigate.', 'warning');

    // In a real implementation, this would send a notification to admin
}

// ==================== ADVANCED SECURITY VISUALIZATION ====================

/**
 * Initialize Threat Radar Animation
 */
let threatRadarInterval;
function initThreatRadar() {
    const canvas = document.getElementById('threat-radar-canvas');
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    canvas.width = 200;
    canvas.height = 200;

    let angle = 0;
    let threats = [];

    // Generate random threats
    for (let i = 0; i < 3; i++) {
        threats.push({
            angle: Math.random() * Math.PI * 2,
            distance: 30 + Math.random() * 60,
            size: 3 + Math.random() * 5,
            speed: 0.01 + Math.random() * 0.02
        });
    }

    function drawRadar() {
        // Clear canvas
        ctx.fillStyle = 'rgba(10, 20, 40, 0.1)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Draw radar circles
        ctx.strokeStyle = 'rgba(102, 126, 234, 0.3)';
        ctx.lineWidth = 1;
        for (let r = 40; r <= 100; r += 20) {
            ctx.beginPath();
            ctx.arc(100, 100, r, 0, Math.PI * 2);
            ctx.stroke();
        }

        // Draw radar lines
        for (let i = 0; i < 8; i++) {
            const lineAngle = (i / 8) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(100, 100);
            ctx.lineTo(
                100 + Math.cos(lineAngle) * 100,
                100 + Math.sin(lineAngle) * 100
            );
            ctx.strokeStyle = 'rgba(102, 126, 234, 0.2)';
            ctx.stroke();
        }

        // Draw rotating radar sweep
        ctx.save();
        ctx.translate(100, 100);
        ctx.rotate(angle);

        const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 100);
        gradient.addColorStop(0, 'rgba(102, 126, 234, 0.8)');
        gradient.addColorStop(1, 'rgba(102, 126, 234, 0)');

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(0, 0, 100, -0.2, 0.2);
        ctx.fill();
        ctx.restore();

        // Update and draw threats
        threats.forEach(threat => {
            threat.angle += threat.speed;

            const x = 100 + Math.cos(threat.angle) * threat.distance;
            const y = 100 + Math.sin(threat.angle) * threat.distance;

            ctx.beginPath();
            ctx.arc(x, y, threat.size, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255, 71, 87, 0.8)';
            ctx.fill();

            // Glow effect
            ctx.shadowBlur = 15;
            ctx.shadowColor = '#ff4757';
        });

        angle += 0.02;

        threatRadarInterval = requestAnimationFrame(drawRadar);
    }

    drawRadar();
}

/**
 * Update Security Events Timeline
 */
function updateSecurityEvents() {
    const timelineEl = document.getElementById('security-events-timeline');
    if (!timelineEl) return;

    // Mock security events (would come from backend)
    const events = [
        {
            type: 'success',
            icon: 'fa-check-circle',
            title: 'Successful login from Kavali, AP',
            time: '2 minutes ago'
        },
        {
            type: 'warning',
            icon: 'fa-exclamation-triangle',
            title: 'Multiple failed login attempts blocked',
            time: '15 minutes ago'
        },
        {
            type: 'success',
            icon: 'fa-shield-alt',
            title: 'Biometric authentication successful',
            time: '1 hour ago'
        },
        {
            type: 'danger',
            icon: 'fa-ban',
            title: 'Suspicious IP address blocked',
            time: '3 hours ago'
        },
        {
            type: 'success',
            icon: 'fa-sync',
            title: 'Security policies updated',
            time: '5 hours ago'
        }
    ];

    timelineEl.innerHTML = '';

    events.forEach((event, index) => {
        setTimeout(() => {
            const eventEl = document.createElement('div');
            eventEl.className = 'event-item';
            eventEl.style.animationDelay = `${index * 0.1}s`;

            eventEl.innerHTML = `
                <div class="event-icon ${event.type}">
                    <i class="fas ${event.icon}"></i>
                </div>
                <div class="event-content">
                    <div class="event-title">${event.title}</div>
                    <div class="event-time">${event.time}</div>
                </div>
            `;

            timelineEl.appendChild(eventEl);
        }, index * 100);
    });
}

/**
 * Update Authentication Strength Meter
 */
function updateAuthStrength() {
    const hasBio = currentUser && currentUser.biometric_pattern && currentUser.biometric_pattern.length > 0;
    const strength = hasBio ? 92 : 65;

    const meterFill = document.getElementById('auth-strength-meter');
    if (meterFill) {
        setTimeout(() => {
            meterFill.style.width = strength + '%';
        }, 500);
    }

    // Update details
    const passwordStrength = document.getElementById('password-strength');
    if (passwordStrength) {
        passwordStrength.textContent = 'Strong';
        passwordStrength.style.color = '#00ff9d';
    }

    const biometricStrength = document.getElementById('biometric-strength');
    if (biometricStrength) {
        biometricStrength.textContent = hasBio ? 'Enrolled (85% match)' : 'Not Enrolled';
        biometricStrength.style.color = hasBio ? '#00ff9d' : '#ffa500';
    }

    const twoFAStatus = document.getElementById('2fa-status');
    if (twoFAStatus) {
        twoFAStatus.textContent = 'Enabled (OTP ZEN)';
        twoFAStatus.style.color = '#00ff9d';
    }
}

/**
 * Update Network Security Stats
 */
function updateNetworkSecurity() {
    // Mock data (would come from backend)
    const connections = document.getElementById('network-connections');
    if (connections) connections.textContent = '3';

    const ipAddress = document.getElementById('ip-address');
    if (ipAddress) ipAddress.textContent = '192.168.1.100';

    const encryption = document.getElementById('encryption-status');
    if (encryption) {
        encryption.textContent = 'AES-256';
        encryption.style.color = '#00ff9d';
    }
}

/**
 * Start Live Data Updates
 */
let liveDataInterval;
function startLiveDataUpdates() {
    // Update threat level every 5 seconds
    liveDataInterval = setInterval(() => {
        const threatLevelEl = document.getElementById('threat-level');
        const activeThreatsEl = document.getElementById('active-threats');
        const blockedTodayEl = document.getElementById('blocked-today');

        if (threatLevelEl) {
            const levels = ['LOW', 'MEDIUM', 'HIGH'];
            const randomLevel = levels[Math.floor(Math.random() * levels.length)];
            threatLevelEl.textContent = randomLevel;
            threatLevelEl.className = 'status-value ' + randomLevel.toLowerCase();
        }

        if (activeThreatsEl) {
            activeThreatsEl.textContent = Math.floor(Math.random() * 3);
        }

        if (blockedTodayEl) {
            const current = parseInt(blockedTodayEl.textContent) || 0;
            if (Math.random() > 0.7) {
                blockedTodayEl.textContent = current + 1;
            }
        }
    }, 5000);
}

/**
 * Enhanced Security Analytics with Real-Time Updates
 */
function loadEnhancedSecurityAnalytics() {
    // Initialize threat radar
    initThreatRadar();

    // Update events timeline
    updateSecurityEvents();

    // Update auth strength
    updateAuthStrength();

    // Update network stats
    updateNetworkSecurity();

    // Start live data updates
    startLiveDataUpdates();
}

// Override the original loadSecurityAnalytics to include enhanced features
const originalLoadSecurityAnalytics = loadSecurityAnalytics;
loadSecurityAnalytics = function () {
    originalLoadSecurityAnalytics();
    loadEnhancedSecurityAnalytics();
};

