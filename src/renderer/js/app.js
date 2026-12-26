'use strict';

window.App = {
  user: null,
  company: { name: 'SURYA CODE', website: 'suryacode.com', email: 'suryacode26@gmail.com', currencySymbol: '₹' },
  currentRoute: 'dashboard',
  views: {},

  isAdmin() {
    return this.user && this.user.role === 'admin';
  },

  registerView(name, viewObj) {
    this.views[name] = viewObj;
  },

  async init() {
    this.bindLogin();
    this.bindNavigation();
    this.startClock();

    if (window.api && window.api.onAutoSyncCompleted) {
      window.api.onAutoSyncCompleted((res) => {
        const pill = document.getElementById('sync-status-pill');
        if (res && res.ok) {
          if (pill) pill.innerHTML = `<i class="bi bi-circle-fill text-success me-1" style="font-size:0.5rem"></i> Auto-Synced (${UI.fmtTimeShort(new Date().toTimeString())})`;
          if (this.currentRoute === 'dashboard' || this.currentRoute === 'attendance') {
            this.navigate(this.currentRoute);
          }
        } else if (pill && res) {
          pill.innerHTML = `<i class="bi bi-circle-fill text-danger me-1" style="font-size:0.5rem"></i> Sync Failed`;
        }
      });
    }

    try {
      const session = await API.call('me');
      if (session && session.user) {
        this.user = session.user;
        this.company = session.company || this.company;
        this.showApp();
      } else {
        // TEMP FOR TESTING: auto-login as the default admin instead of showing
        // the login screen, so the app opens straight to the Dashboard.
        // Remove this try/catch block (restoring `this.showLogin();`) before
        // using this build for anything other than local testing.
        try {
          const data = await API.call('login', 'admin', 'admin123');
          this.user = data.user;
          this.company = data.company || this.company;
          this.showApp();
        } catch (_autoLoginErr) {
          this.showLogin();
        }
      }
    } catch (_err) {
      this.showLogin();
    }
  },

  bindLogin() {
    const form = document.getElementById('login-form');
    const errBox = document.getElementById('login-error');
    const btn = document.getElementById('login-submit-btn');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errBox.classList.add('d-none');
      btn.disabled = true;
      try {
        const username = document.getElementById('login-username').value.trim();
        const password = document.getElementById('login-password').value;
        const data = await API.call('login', username, password);
        this.user = data.user;
        this.company = data.company || this.company;
        this.showApp();
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('d-none');
      } finally {
        btn.disabled = false;
      }
    });
  },

  bindNavigation() {
    document.getElementById('sidebar-nav').addEventListener('click', (e) => {
      const btn = e.target.closest('.nav-item');
      if (!btn) return;
      const route = btn.getAttribute('data-route');
      if (route) this.navigate(route);
    });

    const shell = document.getElementById('app-shell');
    const sidebar = document.getElementById('app-sidebar');
    let hoverCloseTimer = null;

    const clearHoverOpen = () => {
      if (hoverCloseTimer) { clearTimeout(hoverCloseTimer); hoverCloseTimer = null; }
      if (shell) shell.classList.remove('sidebar-hover-open');
    };

    const applySidebarState = (hidden) => {
      clearHoverOpen();
      if (shell) shell.classList.toggle('sidebar-hidden', hidden);
      try { localStorage.setItem('sc_sidebar_hidden', hidden ? '1' : '0'); } catch (_e) { /* ignore */ }
    };
    try {
      if (localStorage.getItem('sc_sidebar_hidden') === '1') applySidebarState(true);
    } catch (_e) { /* ignore */ }

    if (sidebar && shell) {
      sidebar.addEventListener('mouseenter', () => {
        if (!shell.classList.contains('sidebar-hidden')) return;
        if (hoverCloseTimer) { clearTimeout(hoverCloseTimer); hoverCloseTimer = null; }
        shell.classList.add('sidebar-hover-open');
      });
      sidebar.addEventListener('mouseleave', () => {
        if (!shell.classList.contains('sidebar-hidden')) return;
        if (hoverCloseTimer) clearTimeout(hoverCloseTimer);
        hoverCloseTimer = setTimeout(() => {
          shell.classList.remove('sidebar-hover-open');
          hoverCloseTimer = null;
        }, 140);
      });
    }

    const toggleBtn = document.getElementById('btn-sidebar-toggle');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        applySidebarState(!shell.classList.contains('sidebar-hidden'));
      });
    }
    const closeBtn = document.getElementById('btn-sidebar-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => applySidebarState(true));
    }

    document.getElementById('btn-logout').addEventListener('click', async () => {
      try {
        await API.call('logout');
      } catch (_err) { /* ignore */ }
      this.user = null;
      this.showLogin();
    });

    document.getElementById('topbar-quick-sync').addEventListener('click', async () => {
      const btn = document.getElementById('topbar-quick-sync');
      btn.disabled = true;
      const prev = btn.innerHTML;
      btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Syncing...';
      try {
        const res = await API.call('syncDevice');
        if (res.ok) {
          UI.toast(res.message, 'success');
          const pill = document.getElementById('sync-status-pill');
          if (pill) pill.innerHTML = `<i class="bi bi-circle-fill text-success me-1" style="font-size:0.5rem"></i> Last Sync: ${new Date().toLocaleTimeString([], { hour12: true, hour: '2-digit', minute: '2-digit' })}`;
          this.navigate(this.currentRoute);
        } else {
          UI.toast(res.message, 'danger');
        }
      } catch (err) {
        UI.toast(err.message, 'danger');
      } finally {
        btn.disabled = false;
        btn.innerHTML = prev;
      }
    });
  },

  startClock() {
    const el = document.getElementById('topbar-clock');
    const tick = () => {
      if (el) el.textContent = new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short', hour12: true });
    };
    tick();
    setInterval(tick, 30000);
  },

  showLogin() {
    document.getElementById('login-view').classList.remove('d-none');
    document.getElementById('app-shell').classList.add('d-none');
    document.getElementById('login-password').value = '';
  },

  showApp() {
    document.getElementById('login-view').classList.add('d-none');
    document.getElementById('app-shell').classList.remove('d-none');

    document.getElementById('user-display-name').textContent = this.user.full_name || this.user.username;
    document.getElementById('user-role-badge').textContent = this.user.role;
    document.getElementById('user-avatar').textContent = (this.user.full_name || this.user.username || 'U').charAt(0).toUpperCase();

    this.navigate('dashboard');
  },

  async navigate(route) {
    const view = this.views[route];
    const container = document.getElementById('view-container');
    if (!view) {
      if (container) {
        container.innerHTML = `<div class="alert alert-danger"><i class="bi bi-exclamation-triangle me-2"></i>View "${UI.esc(route)}" failed to load. Please restart the application.</div>`;
      }
      return;
    }
    this.currentRoute = route;

    document.querySelectorAll('#sidebar-nav .nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-route') === route);
    });

    document.getElementById('page-title').textContent = view.title || route;
    container.classList.remove('page-enter');
    void container.offsetWidth;
    container.classList.add('page-enter');
    container.innerHTML = '<div class="text-center py-5 text-muted"><div class="spinner-border spinner-border-sm me-2"></div>Loading...</div>';

    try {
      await view.render(container);
    } catch (err) {
      container.innerHTML = `<div class="alert alert-danger"><i class="bi bi-exclamation-triangle me-2"></i>${UI.esc(err.message)}</div>`;
    }
  }
};

document.addEventListener('DOMContentLoaded', () => {
  window.App.init();
});
