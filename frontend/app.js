const app = document.querySelector('#app');

const initialState = () => ({
  user: null,
  dashboard: null,
  issues: [],
  notifications: [],
  posts: [],
  users: [],
  workers: [],
  view: 'dashboard',
  selectedIssueId: null,
  issueFilter: 'ALL',
  listFilters: {},
  returnView: null,
  showUserForm: false,
  invitation: null,
  profilePanel: null,
  menuOpen: false,
  error: '',
  notice: ''
});
const state = initialState();

const api = async (path, opts = {}) => {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts
  }).catch(() => { throw new Error('Cannot reach Voice2Govt. Check your connection and try again.'); });
  const data = await response.json().catch(() => { throw new Error('Unexpected server response. Please try again.'); });
  if (!response.ok) {
    const error = new Error(data.error || 'Request failed');
    error.status = response.status;
    throw error;
  }
  return data;
};

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#039;'
}[char]));

const title = (value) => String(value || '')
  .replaceAll('_', ' ')
  .toLowerCase()
  .replace(/\b\w/g, (char) => char.toUpperCase());

const formatDate = (value) => (
  value ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
);

const formatSize = (bytes) => {
  const size = Number(bytes || 0);
  if (size >= 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  if (size >= 1024) return `${Math.round(size / 1024)} KB`;
  return `${size} B`;
};

const getInitials = (name) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

function getProfilePrefs(userId) {
  const defaults = { phone: '', notifyStatus: true, notifyUpdates: true };
  if (!userId) return defaults;
  try {
    const raw = window.localStorage?.getItem(`v2g_profile_prefs_${userId}`);
    return raw ? { ...defaults, ...JSON.parse(raw) } : defaults;
  } catch {
    return defaults;
  }
}

function saveProfilePrefs(userId, nextPrefs) {
  if (!userId) return;
  try {
    const merged = { ...getProfilePrefs(userId), ...nextPrefs };
    window.localStorage?.setItem(`v2g_profile_prefs_${userId}`, JSON.stringify(merged));
  } catch {
    throw new Error('Browser storage is unavailable. Your preferences were not saved.');
  }
}

function icon(name) {
  const paths = {
    dashboard: '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    issues: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h7M7 17h5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    community: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    assign: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><polyline points="17 11 19 13 23 9"/>',
    notice: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    activity: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    menu: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
    pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    building: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>'
  };
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.issues}</svg>`;
}

async function refresh() {
  const me = await api('/api/me');
  if (!me.user) throw Object.assign(new Error('Sign in required.'), { status: 401 });
  const [dash, issues, notes, posts] = await Promise.all([
    api('/api/dashboard'),
    api('/api/issues'),
    api('/api/notifications'),
    api('/api/posts')
  ]);
  state.users = [];
  state.workers = [];
  state.user = me.user;
  state.dashboard = dash;
  state.issues = issues.issues.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  state.notifications = notes.notifications;
  state.posts = posts.posts.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  if (state.user?.role === 'ADMIN') {
    state.users = (await api('/api/users')).users;
  }
  if(state.user.role==='MEDIATOR') state.workers=(await api('/api/workers')).workers;
}


const nav = {
  CITIZEN: [
    ['dashboard', 'Overview', 'dashboard'],
    ['report', 'Report issue', 'plus'],
    ['issues', 'My issues', 'issues'],
    ['community', 'Community', 'community'],
    ['feedback', 'Feedback', 'star'],
    ['notifications', 'Notifications', 'bell'],
    ['profile', 'Profile', 'user']
  ],
  VOLUNTEER: [
    ['dashboard','Overview','dashboard'], ['report','Report issue','plus'], ['myReports','My reports','issues'], ['issues','Local complaints','issues'],
    ['activities','Community activities','check'], ['notifications','Notifications','bell'], ['profile','Profile','user']
  ],
  MEDIATOR: [
    ['dashboard', 'Overview', 'dashboard'],
    ['issues','Local complaints','issues'], ['activities','Volunteer requests','check'],
    ['issueQueue', 'Issue queue', 'issues'],
    ['assignments','Assign work','assign'],

    ['notices', 'Publish notice', 'notice'],
    ['notifications', 'Notifications', 'bell'],
    ['activity', 'Case activity', 'activity'],
    ['profile', 'Profile', 'user']
  ],
  COLLECTOR: [
    ['dashboard', 'Overview', 'dashboard'],
    ['issues', 'District complaints', 'issues'],
    ['finance','Funding reviews','chart'],

    ['priority', 'Priority cases', 'alert'], ['activities','Activity approvals','check'],
    ['departments', 'Departments', 'chart'],
    ['community', 'Community feed', 'community'],
    ['publish', 'Create update', 'plus'],
    ['notifications', 'Notifications', 'bell'],
    ['profile', 'My profile', 'user']
  ],
  DEPARTMENT_WORKER: [
    ['dashboard', 'Overview', 'dashboard'],
    ['issues', 'Assigned work', 'issues'],
    ['workLog','Work history','activity'],
    ['notifications', 'Notifications', 'bell'],
    ['profile', 'Worker profile', 'user']
  ],
  ADMIN: [
    ['dashboard', 'Overview', 'dashboard'],
    ['users', 'User management', 'community'], ['settings','Platform settings','sliders'],
    ['issues', 'All issues', 'issues'],

    ['notifications', 'Notifications', 'bell'],
    ['moderation', 'Content moderation', 'shield'],
    ['analytics', 'Analytics', 'chart'],
    ['audit', 'Case audit log', 'activity'],
    ['profile', 'Profile', 'user']
  ]
};

function setMenu(open) {
  state.menuOpen = open;
  app.querySelector('.sidebar').classList.toggle('open', open);
  app.querySelector('.sidebar-backdrop').classList.toggle('open', open);
  app.querySelector('.menu-toggle').setAttribute('aria-expanded', String(open));
  app.querySelector('.workspace-main').inert = open;
  app.querySelector(open ? '.sidebar-close' : '.menu-toggle').focus();
}

window.matchMedia('(max-width: 960px)').addEventListener('change', () => {
  if (state.menuOpen) setMenu(false);
});

app.addEventListener('click', (event) => {
  const menuToggle = event.target.closest('[data-action="toggle-menu"]');
  if (menuToggle) {
    event.preventDefault();
    setMenu(!state.menuOpen);
    return;
  }

  const closeMenu = event.target.closest('[data-action="close-menu"]');
  if (closeMenu) {
    event.preventDefault();
    setMenu(false);
    return;
  }

  const noticeClose = event.target.closest('[data-action="dismiss-notice"]');
  if (noticeClose) {
    state.error = '';
    state.notice = '';
    noticeClose.closest('.notice').remove();
    return;
  }

  const filterChip = event.target.closest('[data-issue-filter]');
  if (filterChip) {
    event.preventDefault();
    state.listFilters={};
    state.issueFilter = filterChip.dataset.issueFilter;
    render();
    return;
  }

  const profilePanelBtn = event.target.closest('[data-profile-panel]');
  if (profilePanelBtn) {
    event.preventDefault();
    const targetPanel = profilePanelBtn.dataset.profilePanel;
    state.profilePanel = state.profilePanel === targetPanel ? null : targetPanel;
    state.error = '';
    state.notice = '';
    render();
    return;
  }

  const target = event.target.closest('[data-view], [data-open-issue], [data-open-work]');
  if (!target) return;
  event.preventDefault();
  state.invitation=null;
  if (target.dataset.openIssue || target.dataset.openWork) {
    state.returnView=state.view;
    state.selectedIssueId = target.dataset.openIssue || target.dataset.openWork;
    state.view = 'issueDetail';
  } else {
    const next=target.dataset.view;
    if(state.view==='report'&&next!=='report'&&app.querySelector('#issue-form')?.hasAttribute('aria-busy'))return;
    if(next===state.view && next==='report'){if(state.menuOpen)setMenu(false);return;}
    if(!target.hasAttribute('data-back')){state.listFilters={};state.issueFilter='ALL';}
    state.view = next;
    if(state.view==='review'){state.view='issueQueue';}
    if (state.view !== 'feedback' || !target.hasAttribute('data-resolution')) state.selectedIssueId = null;
    if (target.dataset.filterPreset) {
      state.issueFilter = target.dataset.filterPreset;
    } else if (!target.hasAttribute('data-back') && (state.view === 'issues' || state.view === 'issueQueue')) {
      state.issueFilter = 'ALL';
    }
  }
  state.menuOpen = false;
  state.profilePanel = null;
  state.error = '';
  state.notice = '';
  render();
  window.scrollTo(0, 0);
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && state.menuOpen) {
    setMenu(false);
  }
});

async function boot() {
  try {
    await refresh();
  } catch (error) {
    Object.assign(state, initialState());
    if (error.status !== 401) state.error = 'Could not load your workspace. Please retry.';
    return renderAuth();
  }
  render();
}

async function connectServer() {
  const deadline = Date.now() + 150000;
  app.innerHTML = '<main class="server-wake" role="status" aria-live="polite"><div class="server-wake-card"><span class="brand-mark">V</span><h1>Voice2Govt</h1><p id="wake-status">Connecting to our secure server…</p><div class="wake-progress" aria-hidden="true"></div><small>First visits after inactivity may take about a minute.</small></div></main>';
  while (Date.now() < deadline) {
    try {
      const response = await fetch('/api/health', {cache:'no-store',signal:AbortSignal.timeout(12000)});
      if (response.ok && (await response.json()).ok === true) {
        await boot();
        return;
      }
    } catch {}
    const label = document.querySelector('#wake-status');
    if (label) label.textContent = 'Server is waking up. Please wait…';
    await new Promise(resolve => setTimeout(resolve, 2500));
  }
  app.innerHTML = '<main class="server-wake"><div class="server-wake-card"><span class="brand-mark">V</span><h1>Server unavailable</h1><p>The server is taking longer than expected. Try again when you are ready.</p><button id="wake-retry" type="button">Retry connection</button></div></main>';
  document.querySelector('#wake-retry').addEventListener('click',connectServer,{once:true});
}

connectServer();

function unread() {
  return state.notifications.filter((item) => !item.read).length;
}

function greetingLabel() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function viewName() {
  const firstName = state.user.name.split(' ')[0];
  return ({
    dashboard: `${greetingLabel()}, ${firstName}`,
    report: 'Report an issue',
    myReports:'My reports',
    issues: nav[state.user.role].find(([key])=>key==='issues')?.[1] || 'Issues',
    issueQueue: 'Issue queue',
    review:'Coordinate case', activities:'Community activities', settings:'Platform settings', workLog:'Work history',
    issueDetail: 'Issue details',
    community: 'Community feed',
    notifications: 'Notifications',
    publish: state.user.role === 'CITIZEN' ? 'Create community post' : 'Create public update',
    notices: 'Publish constituency notice',
    assignments: 'Assign workers',
    finance: 'Funding reviews',
    activity: 'Case activity',
    priority: 'Priority interventions',
    departments: 'Department performance',
    users: 'User management',
    moderation: 'Content moderation',
    analytics: 'Reports & analytics',
    audit: 'Case audit log',
    feedback: 'Feedback',
    profile: state.user.role === 'DEPARTMENT_WORKER'
      ? 'Worker profile'
      : state.user.role === 'ADMIN'
        ? 'Admin profile'
        : state.user.role === 'MEDIATOR'
          ? 'Mediator profile'
          : 'My profile'
  }[state.view] || title(state.view));
}

function shell() {
  const role = state.user.role;
  const unreadCount = getProfilePrefs(state.user.id).notifyStatus ? unread() : 0;
  const items = nav[role] || nav.CITIZEN;
  const activeNavView = state.view === 'issueDetail'
    ? (state.returnView || 'issues') : state.view;

  return `
    <div class="app-shell ${role.toLowerCase()}">
      <div class="sidebar-backdrop ${state.menuOpen ? 'open' : ''}" data-action="close-menu"></div>
      <aside class="sidebar ${state.menuOpen ? 'open' : ''}" aria-label="Primary navigation">
        <div class="sidebar-top">
          <a class="brand" href="#" data-view="dashboard">
            <span class="brand-mark">V</span>
            <span>Voice<span>2</span>Govt</span>
          </a>
          <button type="button" class="sidebar-close" data-action="close-menu" aria-label="Close navigation menu">
            ${icon('close')}
          </button>
        </div>
        <p class="role-label">${title(role)} workspace</p>
        <nav>
          ${items.map(([viewKey, label, iconKey]) => `
            <a class="${activeNavView === viewKey ? 'active' : ''}" href="#" data-view="${viewKey}">
              <span class="nav-icon">${icon(iconKey)}</span>
              <span>${label}</span>
              ${viewKey === 'notifications' && unreadCount ? `<em>${unreadCount}</em>` : ''}
            </a>
          `).join('')}
        </nav>
        <div class="account">
          <span class="account-avatar">${esc(state.user.name[0])}</span>
          <div class="account-meta">
            <strong>${esc(state.user.name)}</strong>
            <small>${esc(state.user.constituency || state.user.department || 'Platform administration')}</small>
          </div>
          <button type="button" class="logout-btn" data-action="logout" title="Sign out" aria-label="Sign out">
            ${icon('logout')}
          </button>
        </div>
      </aside>
      <main class="workspace-main">
        <header class="topbar">
          <div class="topbar-title">
            <button type="button" class="menu-toggle" data-action="toggle-menu" aria-label="Open navigation menu" aria-expanded="${state.menuOpen ? 'true' : 'false'}">
              ${icon('menu')}
            </button>
            <div>
              <p>${title(role)} portal</p>
              <h1>${esc(viewName())}</h1>
            </div>
          </div>
          <div class="top-actions">
            <button type="button" class="top-notify" data-view="notifications" aria-label="Open notifications">
              ${icon('bell')}
              <span class="notify-label">Alerts</span>
              ${unreadCount ? `<em>${unreadCount}</em>` : ''}
            </button>
          </div>
        </header>
        ${state.error ? `<div class="notice error" role="alert"><span>${esc(state.error)}</span><button type="button" class="notice-close" data-action="dismiss-notice" aria-label="Dismiss error">&times;</button></div>` : ''}
        ${state.notice ? `<div class="notice success" role="status"><span>${esc(state.notice)}</span><button type="button" class="notice-close" data-action="dismiss-notice" aria-label="Dismiss notice">&times;</button></div>` : ''}
        ${state.view==='dashboard'?summaryPanel():''}
        ${renderView()}
      </main>
    </div>
  `;
}

function render() {
  stopVoice();
  app.innerHTML = shell();
  bind();
  if (state.notice || state.error) window.scrollTo(0, 0);
}

function renderView() {
  const views = {
    dashboard, activities:activitiesView, settings:settingsView, workLog:workLog,
    report,
    issues: issuesView, myReports: issuesView,
    issueQueue,
    review: issueDetailView,
    issueDetail: issueDetailView,
    community,
    notifications: notificationsView,
    publish: publishView,
    notices: noticesView,
    assignments: assignmentsView,
    finance: financeView,
    activity: activityView,
    priority: priorityView,
    departments: departmentsView,
    users: userAdmin,
    moderation: moderationView,
    analytics: analyticsView,
    audit: activityView,
    feedback,
    profile: profileView
  };
  return (views[state.view] || dashboard)();
}

function dashboard() {
  const role = state.user.role;
  if (role === 'VOLUNTEER') return volunteerDashboard();
  if (role === 'CITIZEN') return citizenDashboard();
  if (role === 'MEDIATOR') return mediatorDashboard();
  if (role === 'COLLECTOR') return collectorDashboard();
  if (role === 'DEPARTMENT_WORKER') return workerDashboard();
  return adminDashboard();
}

function stats(items, columnsClass = '') {
  return `
    <div class="stat-grid ${columnsClass}">
      ${items.map(([label, value, caption]) => `
        <article class="stat">
          <div>
            <span>${label}</span>
            <strong>${value}</strong>
          </div>
          <small>${caption}</small>
        </article>
      `).join('')}
    </div>
  `;
}

function statusBars(issuesList, statuses = ['SUBMITTED', 'UNDER_REVIEW', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'ESCALATED']) {
  const maxCount = Math.max(1, ...statuses.map((s) => issuesList.filter((i) => i.status === s).length));
  return `
    <div class="status-bars">
      ${statuses.map((statusKey) => {
        const count = issuesList.filter((issue) => issue.status === statusKey).length;
        const pct = count ? Math.max(8, Math.round((count / maxCount) * 100)) : 0;
        return `
          <div>
            <span>${title(statusKey)}</span>
            <div class="meter"><i style="width:${pct}%"></i></div>
            <b>${count}</b>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function departmentRows(issuesList) {
  const departments = [...new Set(issuesList.map((issue) => issue.department).filter(Boolean))];
  if (!departments.length) {
    return empty('No department data', 'Assigned department work will appear here.');
  }
  return departments.map((name) => {
    const list = issuesList.filter((issue) => issue.department === name);
    const resolved = list.filter((issue) => issue.status === 'RESOLVED').length;
    const pct = list.length ? Math.round((resolved / list.length) * 100) : 0;
    return dept(name, pct, `${resolved} resolved · ${list.length - resolved} active`);
  }).join('');
}

function dept(name, pct, detail) {
  return `
    <div class="dept-row">
      <div>
        <strong>${esc(name)}</strong>
        <span>${esc(detail)}</span>
      </div>
      <b>${pct}%</b>
      <div class="meter"><i style="width:${pct}%"></i></div>
    </div>
  `;
}

function citizenDashboard() {
  const counts = state.dashboard?.counts || {};
  const pending = state.issues.filter((i) => ['SUBMITTED','VOLUNTEER_REVIEW','FORWARDED','AWAITING_CONSENT','REOPENED', 'UNDER_REVIEW', 'NEEDS_INFORMATION'].includes(i.status)).length;
  const active = state.issues.filter((i) => ['IN_PROGRESS','ACCEPTED','AWAITING_APPROVAL', 'ESCALATED', 'ASSIGNED', 'INSPECTION','ON_HOLD', 'VERIFIED'].includes(i.status)).length;
  const resolved = state.issues.filter((i) => i.status === 'RESOLVED').length;
  const posts = state.posts.filter(post => post.authorRole !== 'CITIZEN');

  return `
    <section class="hero-banner dark">
      <div class="hero-copy">
        <small>${esc(state.user.constituency || 'Community portal')}</small>
        <h2>Track local concerns and public updates</h2>
        <p>Submit issues directly to your constituency team and track the progress of each report.</p>
      </div>
      <div class="hero-actions">
        <button type="button" class="primary" data-view="report">＋ Report an issue</button>
      </div>
    </section>
    ${stats([
      ['Reported issues', counts.total || state.issues.length, 'Across all your reports'],
      ['Pending', pending, 'Consent or review needed'],
      ['In progress', active, 'Assigned or active work'],
      ['Resolved', resolved, 'Closed outcomes']
    ])}
    <div class="dashboard-grid">
      <section class="surface">
        <div class="surface-head">
          <div>
            <small>MY ACTIVITY</small>
            <h3>Recent reports</h3>
          </div>
          <a href="#" data-view="issues">View all</a>
        </div>
        ${state.issues.length
          ? `<div class="issue-list">${state.issues.slice(0, 5).map(issueCard).join('')}</div>`
          : empty('No reports yet', 'Start by reporting a local concern.')}
      </section>
      <aside class="side-column">
        <section class="surface">
          <div class="surface-head">
            <div>
              <small>PROGRESS SUMMARY</small>
              <h3>Issue status</h3>
            </div>
          </div>
          ${state.issues.length?statusBars(state.issues,[...new Set(state.issues.map(i=>i.status))]):empty('No reports yet','Submit a report to track its progress.')}
        </section>
        ${getProfilePrefs(state.user.id).notifyUpdates ? `<section class="surface">
          <div class="surface-head">
            <div>
              <small>PUBLIC ANNOUNCEMENTS</small>
              <h3>Constituency updates</h3>
            </div>
            <a href="#" data-view="community">Feed</a>
          </div>
          ${posts.slice(0, 3).map(postCard).join('') || empty('No updates', 'No new constituency updates.')}
        </section>` : ''}
      </aside>
    </div>
  `;
}

function mediatorDashboard() {
  const queueCount = state.issues.filter((i) => ['SUBMITTED','FORWARDED', 'REOPENED'].includes(i.status)).length;
  const escalatedCount = state.issues.filter(i=>i.escalated).length;
  const assignedCount = state.issues.filter((i) => ['ASSIGNED', 'VERIFIED'].includes(i.status)).length;
  const unassignedCount = state.issues.filter((i) => !i.external && !i.assignedOfficerId && i.status !== 'RESOLVED' && i.status !== 'REJECTED').length;

  return `
    <section class="hero-banner light">
      <div class="hero-copy">
        <small>OPERATIONS CONTROL</small>
        <h2>Today’s case priorities</h2>
        <p>Verify incoming citizen reports, assign department workers, and monitor escalations.</p>
      </div>
      <div class="hero-actions">
        <button type="button" class="secondary" data-view="issueQueue">Open queue</button>
        <button type="button" class="primary" data-view="review">Review cases</button>
      </div>
    </section>
    ${stats([
      ['Awaiting review', queueCount, 'New or reopened reports'],
      ['Verified / assigned', assignedCount, 'Awaiting field action'],
      ['Escalated', escalatedCount, 'Priority follow-up'],
      ['Unassigned', unassignedCount, 'Needs worker assignment']
    ])}
    <div class="ops-grid">
      <section class="surface">
        <div class="surface-head">
          <div>
            <small>WORK QUEUE</small>
            <h3>Priority issue register</h3>
          </div>
          ${issueFiltersMarkup()}
        </div>
        ${issueTable(state.issues)}
      </section>
      <aside class="side-column">
        <section class="surface">
          <div class="surface-head">
            <div>
              <small>CASE PIPELINE</small>
              <h3>Queue breakdown</h3>
            </div>
          </div>
          ${statusBars(state.issues, ['SUBMITTED', 'UNDER_REVIEW', 'ASSIGNED', 'ESCALATED', 'RESOLVED'])}
        </section>
        <section class="surface">
          <div class="surface-head">
            <div>
              <small>ALERTS</small>
              <h3>Operational summary</h3>
            </div>
          </div>
          <div class="progress-row"><span>Unread notifications</span><b>${unread()}</b></div>
          <div class="meter"><i style="width:${Math.round(100 * unread() / Math.max(1,state.notifications.length))}%"></i></div>
          <div class="activity-list">
            <p><b>${unassignedCount}</b><span>issues awaiting assignment</span></p>
            <p><b>${state.issues.filter((i) => i.status === 'ASSIGNED').length}</b><span>awaiting worker start</span></p>
            <p><b>${escalatedCount}</b><span>escalated priority cases</span></p>
          </div>
        </section>
      </aside>
    </div>
  `;
}

function isPriorityCase(issue) {
  return !['RESOLVED', 'REJECTED'].includes(issue.status) &&
    (issue.escalated || issue.delayed || ['HIGH', 'URGENT'].includes(issue.priority));
}

function collectorDashboard() {
  const resolved = state.issues.filter((i) => i.status === 'RESOLVED').length;
  const delayed = state.issues.filter(i=>i.escalated||i.delayed||i.status==='ON_HOLD').length;
  const priorityIssues = state.issues.filter(isPriorityCase);

  return `
    <section class="hero-banner leadership">
      <div class="hero-copy">
        <small>DISTRICT ADMINISTRATION</small>
        <h2>${esc(state.user.district || 'District overview')}</h2>
        <p>Public issue oversight, department delivery, and constituent communications.</p>
      </div>
      <div class="hero-actions">
        <button type="button" class="primary" data-view="publish">＋ Publish update</button>
      </div>
    </section>
    ${stats([
      ['All reports', state.issues.length, 'District-wide'],
      ['Resolved', resolved, 'Completed outcomes'],
      ['Delayed / escalated', delayed, 'Intervention required'],
      ['Major concerns', priorityIssues.length, 'High & urgent cases']
    ])}
    <div class="leader-grid">
      <section class="surface">
        <div class="surface-head">
          <div>
            <small>INTERVENTION REQUIRED</small>
            <h3>Priority district concerns</h3>
          </div>
          <a href="#" data-view="priority">View all</a>
        </div>
        ${priorityIssues.length
          ? `<div class="issue-list">${priorityIssues.slice(0, 5).map(issueCard).join('')}</div>`
          : empty('No intervention cases', 'No high-priority delays right now.')}
      </section>
      <aside class="side-column">
        <section class="surface">
          <div class="surface-head">
            <div>
              <small>DEPARTMENT PERFORMANCE</small>
              <h3>Execution overview</h3>
            </div>
            <a href="#" data-view="departments">Details</a>
          </div>
          ${departmentRows(state.issues)}
        </section>
        ${getProfilePrefs(state.user.id).notifyUpdates ? `<section class="surface">
          <div class="surface-head">
            <div>
              <small>PUBLIC FEED</small>
              <h3>Recent updates</h3>
            </div>
            <a href="#" data-view="community">View feed</a>
          </div>
          ${state.posts.slice(0, 2).map(postCard).join('') || empty('No posts', 'Publish an update for citizens.')}
        </section>` : ''}
      </aside>
    </div>
  `;
}

function workerDashboard() {
  const mine = state.issues.filter((i) => i.assignedOfficerId === state.user.id);
  const newCases = mine.filter(i=>i.workStatus==='PENDING').length;
  const inspections = mine.filter(i => i.status === 'INSPECTION').length;
  const active = mine.filter(i => i.status === 'IN_PROGRESS').length;
  const completed = mine.filter(i => i.status === 'RESOLVED').length;
  const nextCase = mine.find(i => !['RESOLVED', 'REJECTED'].includes(i.status));

  return `
    <section class="hero-banner light">
      <div class="hero-copy">
        <small>FIELD OPERATIONS · ${esc(state.user.department || 'DEPARTMENT')}</small>
        <h2>Assignment plan</h2>
        <p>${mine.length} assigned ${mine.length === 1 ? 'case' : 'cases'} · ${inspections} require inspection or acknowledgement</p>
      </div>
      <div class="hero-actions">
        <button type="button" class="primary" data-view="issues">View assigned work</button>
      </div>
    </section>
    ${stats([
      ['New assignments', newCases, 'Awaiting acknowledgement'],
      ['Inspection queue', inspections, 'Scheduled visits'],
      ['In progress', active, 'Active field work'],
      ['Completed', completed, 'Resolved cases']
    ])}
    <div class="field-grid">
      <section class="surface">
        <div class="surface-head">
          <div>
            <small>TODAY’S WORK</small>
            <h3>Priority assignments</h3>
          </div>
          <a href="#" data-view="issues">Open worklist</a>
        </div>
        ${mine.length
          ? `<div class="issue-list">${mine.slice(0, 5).map(issueCard).join('')}</div>`
          : empty('No assigned work', 'New assignments will appear here.')}
      </section>
      <aside class="surface">
        <div class="surface-head">
          <div>
            <small>${nextCase ? 'NEXT CASE' : 'INSPECTION ROUTE'}</small>
            <h3>${esc(nextCase?.location || nextCase?.constituency || 'No route pending')}</h3>
          </div>
        </div>
        ${nextCase ? `
          <div class="map-box">
            <span class="map-box-icon">${icon('pin')}</span>
            <p>${esc(nextCase.title)}</p>
            <small>${esc(nextCase.location || nextCase.constituency)} · ${title(nextCase.status)}</small>
          </div>
          <button type="button" class="secondary full" data-open-work="${esc(nextCase.id)}">Update next case</button>
        ` : `
          <div class="map-box">
            <span class="map-box-icon">${icon('check')}</span>
            <p>All caught up</p>
            <small>No pending inspections</small>
          </div>
        `}
      </aside>
    </div>
  `;
}

function adminDashboard() {
  const byRole = (state.users || []).reduce((acc, user) => {
    acc[user.role] = (acc[user.role] || 0) + 1;
    return acc;
  }, {});
  const recentEvents = state.issues
    .flatMap((issue) => issue.history.map((event) => ({
      issueTitle: issue.title,
      status: event.to,
      changedBy: event.changedBy,
      createdAt: event.createdAt
    })))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 5);

  return `
    <section class="hero-banner slate">
      <div class="hero-copy">
        <small>SYSTEM CONTROL</small>
        <h2>Voice2Govt platform overview</h2>
        <p>${state.users.filter(u=>u.active).length} active accounts · ${state.issues.length} total civic issues across constituencies</p>
      </div>
      <div class="hero-actions">
        <button type="button" class="primary" data-view="users">Manage accounts (${state.users.filter(u=>u.pending).length} pending)</button>
      </div>
    </section>
    ${stats([
      ['Citizens', byRole.CITIZEN || 0, 'Registered accounts'],
      ['Volunteers',byRole.VOLUNTEER||0,'Community support'],
      ['Collectors', byRole.COLLECTOR || 0, 'District administrators'],
      ['Mediators', byRole.MEDIATOR || 0, 'Case coordinators'],
      ['Workers', byRole.DEPARTMENT_WORKER || 0, 'Field personnel']
    ])}
    <div class="admin-grid">
      <section class="surface">
        <div class="surface-head">
          <div>
            <small>ISSUE STATUS</small>
            <h3>Platform-wide register</h3>
          </div>
          <a href="#" data-view="analytics">Analytics</a>
        </div>
        ${statusBars(state.issues)}
      </section>
      <section class="surface">
        <div class="surface-head">
          <div>
            <small>LIVE AUDIT</small>
            <h3>Recent case activity</h3>
          </div>
          <a href="#" data-view="audit">Full log</a>
        </div>
        ${recentEvents.length ? `
          <div class="activity-list">
            ${recentEvents.map((ev) => `
              <p>
                <b>${esc(title(ev.status).slice(0, 2).toUpperCase())}</b>
                <span><strong>${esc(title(ev.status))}</strong> — ${esc(ev.issueTitle)} (${esc(ev.changedBy)})</span>
              </p>
            `).join('')}
          </div>
        ` : empty('No activity', 'Case updates will appear here.')}
      </section>
    </div>
  `;
}

function issueFiltersMarkup() {
  return `
    <div class="filters">
      ${districtFilters()}
      <input data-search="issue" placeholder="Search by ID, title or area" aria-label="Search issues">
      <select data-filter="status" aria-label="Filter by status">
        <option value="">All statuses</option>
        ${options(["ACCEPTED","AWAITING_APPROVAL","AWAITING_CONSENT"])}<option value="SUBMITTED">Submitted</option>
        <option value="VOLUNTEER_REVIEW">Volunteer review</option><option value="FORWARDED">Forwarded</option>
        <option value="REOPENED">Reopened</option>
        <option value="UNDER_REVIEW">Under review</option>
        <option value="VERIFIED">Verified</option>
        <option value="ASSIGNED">Assigned</option>
        <option value="INSPECTION">Inspection</option>
        <option value="IN_PROGRESS">In progress</option>
        <option value="NEEDS_INFORMATION">Needs information</option>
        <option value="ON_HOLD">On hold</option>
        <option value="ESCALATED">Escalated</option>
        <option value="RESOLVED">Resolved</option>
        <option value="REJECTED">Rejected</option>
      </select>
    </div>
  `;
}

const reference=i=>i.id.split('-').pop().slice(-6).toUpperCase();

function issueCard(issue) {
  return `
    <button type="button" class="issue-card" data-open-issue="${esc(issue.id)}">
      <span class="issue-code">${esc(reference(issue))}</span>
      <div class="issue-card-body">
        <h4>${esc(issue.title)}</h4>
        <p>${esc(issue.location || issue.constituency)} · ${esc(issue.category || 'General')}</p>
      </div>
      <span class="badge ${esc(issue.status.toLowerCase())}">${title(issue.status)}</span>
    </button>
  `;
}

function postCard(post) {
  return `
    <article class="post-card">
      <span>${esc(post.authorName)}</span>
      <h4>${esc(post.title)}</h4>
      <p>${esc(post.content)}</p>
      <small>${formatDate(post.createdAt)}</small>
    </article>
  `;
}

function issueTable(list) {
  if (!list.length) {
    if(state.view==='myReports'||(state.view==='issues'&&state.user.role==='CITIZEN'))return empty('No reports yet','Your submitted reports will appear here.')+'<button class="primary" data-view="report">Report an issue</button>';
    return empty('No issues in this view', 'Check back later or choose another filter.');
  }
  return `
    <div class="table">
      <p id="no-matches" hidden role="status">No matching issues. Try a different search or status.</p>
      <div class="table-head">
        <span>Issue</span>
        <span>Area</span>
        <span>Priority</span>
        <span>Status</span>
        <span>Action</span>
      </div>
      ${list.map((issue) => `
        <div class="table-row" data-case="${esc(issue.id)}" data-status="${esc(issue.status)}">
          <span>
            <b>${esc(issue.title)}</b>
            <small>#${esc(reference(issue))} / ${esc(issue.category || 'General')} · ${formatDate(issue.createdAt)}</small>
          </span>
          <span>${esc(issue.location || issue.constituency)}<small>${esc(areaName(issue.areaId))}</small></span>
          <span><em class="priority ${esc((issue.priority || 'NORMAL').toLowerCase())}">${esc(issue.priority || 'NORMAL')}</em></span>
          <span><em class="badge ${esc(issue.status.toLowerCase())}">${title(issue.status)}</em></span>
          <span class="table-action">
            <button type="button" class="text-btn" data-open-issue="${esc(issue.id)}">Details</button>
          </span>
        </div>
      `).join('')}
    </div>
  `;
}

function empty(heading, description) {
  return `
    <div class="empty">
      <h4>${esc(heading)}</h4>
      <p>${esc(description)}</p>
    </div>
  `;
}

function report() {
  return `
    <div class="form-layout">
      <form id="issue-form" class="surface form-card">
        <div class="surface-head">
          <div>
            <small>NEW REPORT</small>
            <h3>What needs attention?</h3>
          </div>
        </div>
        <label>
          Issue category
          <select name="category" required>
            <option value="">Select category</option>
            ${options(state.dashboard.categories)}
          </select>
        </label>
        <label>
          Title (optional)
          <input name="title" maxlength="120" placeholder="Brief summary of the concern">
        </label>
        <label>
          Description
          <small>Enter at least 10 characters or include a voice note.</small>
          <textarea name="description" rows="5" placeholder="Describe what happened and what you have observed"></textarea>
        </label>
        <div class="two">
          <label>
            Assigned area<span class="report-area">${esc(areaName(state.user.areaId))}</span>
          </label>
          <label>
            Location / landmark
            <input name="location" maxlength="200" required placeholder="Street, landmark or ward">
          </label>
        </div>
        <label>
          Voice or evidence
          <small>Images, audio, video or PDF. Up to 10 files, 10 MB each and 30 MB total, including recordings.</small>
          <input name="files" type="file" multiple accept="image/*,audio/*,video/*,.pdf">
        </label>
        <div class="voice-tools"><button type="button" class="secondary" id="voice">Record voice</button><span role="status" id="voice-state">Add text or a voice note.</span><audio hidden controls></audio><button id="remove-recording" class="text-btn" type="button" hidden>Remove recording</button></div>
        ${state.user.role==='VOLUNTEER'?'<label>Citizen username (optional)<input name="citizen" placeholder="Leave blank for your own report"><small>Ask the citizen first. They must confirm in My issues before review.</small></label>':''}
        ${state.user.role==='CITIZEN'?`<label>Send report to
          <select name="route">
            <option value="mediator">Mediator directly</option>
            <option value="volunteer">Local Volunteer first</option>
          </select>
          <small>If no Volunteer is available, the report goes directly to the Mediator.</small>
        </label>`:''}
        <div class="privacy-note">This is an independent project. Reports and recordings are stored here and are not sent to government agencies. Local volunteers can see titles and categories. Avoid sensitive information.</div>
        <button class="primary full" type="submit">Submit report</button>
      </form>
      <aside class="surface process-card">
        <small>WHAT HAPPENS NEXT</small>
        <ol>
          <li><b>Received</b><span>Automatic tracking ID</span></li>
          <li><b>Reviewed</b><span>Mediator verifies details</span></li>
          <li><b>Assigned</b><span>Responsible department acts</span></li>
          <li><b>Resolved</b><span>You receive the outcome</span></li>
        </ol>
      </aside>
    </div>
  `;
}

function issuesView() {
  const isWorker = state.user.role === 'DEPARTMENT_WORKER';
  let list = isWorker
    ? state.issues.filter((i) => i.assignedOfficerId === state.user.id)
    : state.issues;

  if(state.view==='myReports')list=list.filter(i=>i.submittedBy===state.user.id);
  const workerFilters = [
    ['ALL', 'All assigned'],
    ['ASSIGNED', 'New'],
    ['ACCEPTED','Accepted'],
    ['AWAITING_APPROVAL','Awaiting verification'],
    ['IN_PROGRESS', 'In progress'],
    ['DELAYED', 'Delayed'],
    ['RESOLVED', 'Completed']
  ];

  if (isWorker && state.issueFilter !== 'ALL') {
    if (state.issueFilter === 'DELAYED') {
      list = list.filter(i=>i.delayed||i.escalated||['ON_HOLD','ESCALATED','NEEDS_INFORMATION'].includes(i.status));
    } else if(state.issueFilter==='ACCEPTED'||state.issueFilter==='ASSIGNED'){
      list=list.filter(i=>i.workStatus===(state.issueFilter==='ASSIGNED'?'PENDING':'ACCEPTED'));
    } else {
      list = list.filter((i) => i.status === state.issueFilter);
    }
  }

  return `
    <section class="surface">
      <div class="surface-head">
        <div>
          <small>${state.view==='myReports'?'SUBMITTED OR ASSISTED':state.user.role === 'CITIZEN' ? 'YOUR REPORTS' : isWorker ? 'ASSIGNED WORKLIST' : 'ISSUE DIRECTORY'}</small>
          <h3 id="issue-count" aria-live="polite">${list.length} ${list.length === 1 ? 'issue' : 'issues'}</h3>
        </div>
        <button type="button" class="secondary" id="refresh-issues">Refresh</button>
      </div>
      ${list.length?issueFiltersMarkup():''}
      ${isWorker ? `
        <div class="chip-bar" role="tablist" aria-label="Filter assigned work">
          ${workerFilters.map(([key, label]) => `
            <button type="button" class="chip ${state.issueFilter === key ? 'active' : ''}" data-issue-filter="${key}">${label}</button>
          `).join('')}
        </div>
      ` : ''}
      ${issueTable(list)}
    </section>
  `;
}

function issueQueue() {
  const queueStatuses = ['FORWARDED','AWAITING_APPROVAL','REOPENED', 'SUBMITTED', 'UNDER_REVIEW', 'NEEDS_INFORMATION', 'ESCALATED', 'ON_HOLD'];
  let list = state.issues.filter((i) => queueStatuses.includes(i.status)||i.escalated||i.delayed);

  if (state.issueFilter === 'ESCALATED') {
    list = list.filter(i=>i.escalated||i.delayed||['ESCALATED','ON_HOLD'].includes(i.status));
  } else if (state.issueFilter === 'UNREVIEWED') {
    list = list.filter((i) => ['FORWARDED','SUBMITTED', 'UNDER_REVIEW', 'REOPENED'].includes(i.status));
  }

  return `
    <section class="surface">
      <div class="surface-head">
        <div>
          <small>MEDIATOR QUEUE</small>
          <h3>${list.length} cases requiring action</h3>
        </div>
        ${list.length ? `<button type="button" class="primary" data-open-work="${esc(list[0].id)}">Review next case</button>` : ''}
      </div>
      <div class="chip-bar" role="tablist" aria-label="Queue filters">
        <button type="button" class="chip ${state.issueFilter === 'ALL' ? 'active' : ''}" data-issue-filter="ALL">All pending</button>
        <button type="button" class="chip ${state.issueFilter === 'UNREVIEWED' ? 'active' : ''}" data-issue-filter="UNREVIEWED">Unreviewed</button>
        <button type="button" class="chip ${state.issueFilter === 'ESCALATED' ? 'active' : ''}" data-issue-filter="ESCALATED">Escalated / On hold</button>
      </div>
      ${issueTable(list)}
    </section>
  `;
}

function assignmentsView(){
  return '<section class="surface"><h3>Accepted cases awaiting assignment</h3>'+issueTable(state.issues.filter(canAssign))+'</section>';
}
function financeView(){
  const groups={PENDING:'Awaiting district review',REFERRED:'Awaiting authority decision',RETURNED:'Returned to Mediator',SANCTION_RECORDED:'Sanction recorded'};
  return '<section class="surface"><p>Track estimates and official references here. Approvals, procurement and payments take place outside Voice2Govt.</p>'+
    Object.entries(groups).map(([key,label])=>{
      const cases=state.issues.filter(i=>i.funding?.status===key);
      return '<h3>'+label+' ('+cases.length+')</h3>'+(cases.length?issueTable(cases):'');
    }).join('')+'</section>';
}

function publishFormCard(eyebrow, heading, formId, buttonText) {
  return `
    <section class="surface form-card narrow">
      <div class="surface-head">
        <div>
          <small>${eyebrow}</small>
          <h3>${heading}</h3>
        </div>
      </div>
      <form id="${formId}" class="form-card">
        <label>
          Headline
          <input name="title" required maxlength="120" placeholder="Enter a clear headline">
        </label>
        <label>
          Message
          <textarea name="content" required minlength="10" rows="6" placeholder="Write the update for your constituency"></textarea>
        </label>
        <button type="submit" class="primary full">${buttonText}</button>
      </form>
    </section>
  `;
}

function noticesView() {
  return publishFormCard('CITIZEN NOTICE', 'Publish a constituency notice', 'notice-form', 'Publish notice');
}

function publishView() {
  if (state.user.role === 'CITIZEN') return publishFormCard('COMMUNITY', 'Create a community post', 'post-form', 'Publish post');
  return publishFormCard('PUBLIC COMMUNICATION', 'Create constituency update', 'post-form', 'Publish update');
}

function activityView() {
  const events = state.issues
    .flatMap((issue) => issue.history.map((historyItem) => ({
      issue,
      status: historyItem.to,
      changedBy: historyItem.changedBy,
      comment: historyItem.comment,
      createdAt: historyItem.createdAt
    })))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 25);

  return `
    <section class="surface">
      <div class="surface-head">
        <div>
          <small>CASE ACTIVITY</small>
          <h3>Recent status changes</h3>
        </div>
      </div>
      ${events.length ? events.map((event) => `
        <div class="activity-record">
          <div>
            <b>${title(event.status)}</b>
            <p>${esc(event.issue.title)}</p>
          </div>
          <small>${esc(event.changedBy)} · ${formatDate(event.createdAt)}${event.comment ? ` · ${esc(event.comment)}` : ''}</small>
        </div>
      `).join('') : empty('No activity', 'Case history is empty.')}
    </section>
  `;
}

function priorityView() {
  const list = state.issues.filter(isPriorityCase);
  return `
    <section class="surface">
      <div class="surface-head">
        <div>
          <small>DISTRICT FOLLOW-UP</small>
          <h3>${list.length} priority concerns</h3>
        </div>
      </div>
      ${issueTable(list)}
    </section>
  `;
}

function departmentsView() {
  return `
    <section class="surface">
      <div class="surface-head">
        <div>
          <small>DEPARTMENT PERFORMANCE</small>
          <h3>Constituency delivery</h3>
        </div>
      </div>
      ${departmentRows(state.issues)}
    </section>
  `;
}

function selectedIssue() {
  return state.issues.find((issue) => issue.id === state.selectedIssueId);
}

function attachmentsMarkup(attachments = []) {
  if (!attachments.length) return '';
  return `
    <h4>Attachments</h4>
    <div class="attachment-grid">
      ${attachments.map((file) => {
        const available = /^data:(?:image\/|audio\/|video\/|application\/pdf;)/i.test(file.data);
        const isImage = available && file.type?.startsWith('image/');
        const isVideo = available && file.type?.startsWith('video/');
        const isAudio = available && file.type?.startsWith('audio/');
        return `
          <div class="attachment-item">
            ${isImage ? `<img src="${esc(file.data)}" alt="${esc(file.name)}">` : ''}
            ${isAudio ? `<audio controls src="${esc(file.data)}"></audio>` : ''}
            ${isVideo ? `<video controls preload="metadata" src="${esc(file.data)}"></video>` : ''}
            ${available ? `<a download="${esc(file.name)}" href="${esc(file.data)}">Download</a>` : ''}
            <div class="attachment-meta">
              <strong>${esc(file.name || 'Attachment')}</strong>
              <small>${esc(file.type || 'file')} · ${formatSize(file.size)}</small>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function issueDetailView() {
  const issue = selectedIssue();
  if (!issue) return empty('Select an issue', 'Choose an issue from the list to see its details.');



  return `
    <div class="review-layout">
      <section class="surface issue-detail">
        <div class="surface-head">
          <div>
            <small>${esc(issue.id)} · ${esc(issue.category || 'General')}</small>
            <h3>${esc(issue.title)}</h3>
          </div>
          <span class="badge ${esc(issue.status.toLowerCase())}">${title(issue.status)}</span>
        </div>
        <p class="description">${esc(issue.description)}</p>
        ${caseRecord(issue)}
        <dl>
          <div><dt>Constituency</dt><dd>${esc(issue.constituency)}</dd></div>
          <div><dt>Location</dt><dd>${esc(issue.location || 'Not provided')}</dd></div>
          <div><dt>Department</dt><dd>${esc(issue.department || 'Not assigned')}</dd></div>
          <div><dt>Submitted</dt><dd>${formatDate(issue.createdAt)}</dd></div>
        </dl>
        ${attachmentsMarkup(issue.attachments)}
        <h4>Progress timeline</h4>
        <div class="timeline">
          ${issue.history.map((event) => `
            <div>
              <i></i>
              <b>${esc(title(event.action))} / ${esc(title(event.to))}</b>
              <span>${esc(event.changedBy)} · ${formatDate(event.createdAt)}</span>
              ${event.comment ? `<p>${esc(event.comment)}</p>` : ''}
            </div>
          `).join('')}
        </div>
        ${issue.updates?.length ? `
          <h4>Updates</h4>
          ${issue.updates.map((update) => `
            <article class="public-update">
              <b>${esc(update.authorName)}</b>
              <p>${esc(update.text)}</p>
              <small>${formatDate(update.createdAt)}</small>
            </article>
          `).join('')}
        ` : ''}
      </section>
      <aside class="surface action-panel">
        ${caseControls(issue)}
        <button type="button" class="text-btn full" data-back data-view="${esc(state.returnView||'issues')}">← Back</button>
      </aside>
    </div>
  `;
}

function community() {
  return `
    <div class="community-head">
      <div>
        <small>CITIZEN &amp; PUBLIC POSTS</small>
        <h3>Community feed</h3>
      </div>
      <button type="button" class="primary" data-post="create">＋ Create post</button>
    </div>
    <div class="post-grid">
      ${state.posts.map((post) => `
        <article class="post-card full">
          <span>${esc(post.authorName)} · ${title(post.authorRole)}</span>
          <h3>${esc(post.title)}</h3>
          <p>${esc(post.content)}</p>
          <small>${formatDate(post.createdAt)} · ${esc(post.constituency || 'All constituencies')}</small>
        </article>
      `).join('') || empty('No posts', 'Community posts will appear here.')}
    </div>
  `;
}

function notificationsView() {
  return `
    <section class="surface">
      <div class="surface-head">
        <div>
          <small>INBOX</small>
          <h3>Notifications</h3>
        </div>
        <span class="badge submitted">${unread()} unread</span>
      </div>
      ${state.notifications.map((note) => `
        <button type="button" class="notification-row ${note.read ? '' : 'unread'}" data-notification="${esc(note.id)}">
          <i></i>
          <div>
            <b>${esc(note.title)}</b>
            <p>${esc(note.message)}</p>
            <small>${new Date(note.createdAt).toLocaleString()}</small>
          </div>
        </button>
      `).join('') || empty('You are caught up', 'No notifications.')}
    </section>
  `;
}

function userAdmin() {
  const users = [...state.users].sort((a,b)=>Number(!!b.pending)-Number(!!a.pending));
  return `
    <section class="surface">
      <div class="surface-head">
        <div>
          <small>ACCOUNT CONTROL</small>
          <h3>${users.length} registered accounts</h3>
        </div>
        <button type="button" class="primary" data-action="toggle-user-form">
          ${state.showUserForm ? 'Close form' : '＋ Create user'}
        </button>
      </div>
      ${state.invitation?invitationCard():''}
      ${state.showUserForm ? `
        <form id="create-user-form" class="inline-panel form-card">
          <div class="two">
            <label>
              Full name
              <input name="name" required minlength="2" maxlength="80" placeholder="Enter full name">
            </label>
            <label>
              Email
              <input name="email" type="email" required maxlength="254" placeholder="name@example.com">
            </label>
          </div>
          <label>Login username<input name="username" required minlength="3" maxlength="30" autocomplete="off" placeholder="Choose the exact sign-in username"></label>
          <div class="two">
            <label>
              Role
              <select name="role" required>
                <option value="CITIZEN">Citizen</option><option value="VOLUNTEER">Volunteer</option>
                <option value="DEPARTMENT_WORKER">Department worker</option>
                <option value="MEDIATOR">Mediator</option>
                <option value="COLLECTOR">Collector</option>
                <option value="ADMIN">Admin</option>
              </select>
            </label>
            <label>
              District and area<select name="areaId">${areaOptions()}</select>
            </label>
          </div>
          <div class="two">
            <label>
              Department (for workers)
              <select name="department"><option value="">Choose department</option>${options(state.dashboard.departments)}</select>
            </label>
            <label id="initial-password">
              Initial password
              <input name="password" type="password" minlength="8" required autocomplete="new-password">
            </label>
          </div>
          <label id="staff-reason" hidden>Appointment or authorization reference<textarea name="reason" rows="2" minlength="10" disabled placeholder="Record the official appointment or approval"></textarea></label>
          <p id="provision-help" class="field-help"></p>
          <label>Confirm your Admin password<input name="adminPassword" type="password" required autocomplete="current-password"></label>
          <div class="form-actions">
            <button type="submit" class="primary" id="provision-submit">Save account</button>
            <button type="button" class="secondary" data-action="toggle-user-form">Cancel</button>
          </div>
        </form>
      ` : ''}
      <div class="table">
        <div class="table-head">
          <span>Account</span>
          <span>Area / Dept</span>
          <span>Role</span>
          <span>Status</span>
          <span>Username</span>
        </div>
        ${users.map((user) => `
          <div class="table-row">
            <span>
              <b>${esc(user.name)}</b>
              <small>${esc(user.email)}</small>
            </span>
            <span>${esc(user.department || user.constituency || 'Platform')}</span>
            <span><em class="priority normal">${title(user.role)}</em></span>
            <span><em class="badge ${user.active ? 'resolved' : 'rejected'}">${user.pendingInvite?'Invitation pending':user.pending?'Pending approval':user.active ? 'Active' : 'Inactive'}</em></span>
            <span><small>@${esc(user.username)}</small>${user.id===state.user.id?"":accountActions(user)}</span>
          </div>
        `).join('')}
      </div>
    </section>
  `;
}

function rolePersonalDetails(user) {
  const role = user.role;
  const myPostsCount = state.posts.filter((p) => p.authorId === user.id || p.authorName === user.name).length;

  if (role === 'CITIZEN') {
    const resolvedCount = state.issues.filter((i) => i.status === 'RESOLVED').length;
    const activeCount = state.issues.filter((i) => !['RESOLVED', 'REJECTED'].includes(i.status)).length;
    return [
      ['Account scope', 'Citizen portal'],
      ['Reports submitted', `${state.issues.length}`],
      ['Active / resolved', `${activeCount} active · ${resolvedCount} resolved`],
      ['Community posts', `${myPostsCount}`]
    ];
  }

  if(role==='VOLUNTEER')return [['Assigned area',areaName(user.areaId)],['Reports assisted or submitted',String(state.issues.filter(i=>i.submittedBy===user.id).length)]];
  if (role === 'MEDIATOR') {
    const pendingCount = state.issues.filter((i) => ['SUBMITTED', 'UNDER_REVIEW', 'NEEDS_INFORMATION'].includes(i.status)).length;
    const escalatedCount = state.issues.filter(i=>i.escalated).length;
    return [
      ['Moderation scope', user.constituency || 'Constituency moderation'],
      ['Pending review', `${pendingCount} ${pendingCount === 1 ? 'case' : 'cases'}`],
      ['Escalated cases', `${escalatedCount} ${escalatedCount === 1 ? 'case' : 'cases'}`]
    ];
  }

  if (role === 'COLLECTOR') {
    const priorityCount = state.issues.filter(isPriorityCase).length;
    return [
      ['Assigned district', user.district || 'Not assigned'],
      ['District complaints', `${state.issues.length}`],
      ['Priority cases', `${priorityCount}`],
      ['Published updates', `${myPostsCount}`]
    ];
  }

  if (role === 'DEPARTMENT_WORKER') {
    const mine = state.issues.filter((i) => i.assignedOfficerId === user.id);
    const completedCount = mine.filter((i) => i.status === 'RESOLVED').length;
    return [
      ['Department', user.department || 'Not assigned'],
      ['Assigned cases', `${mine.length}`],
      ['Completed cases', `${completedCount}`]
    ];
  }

  return [
    ['Access level', 'Platform-wide administration'],
    ['Managed accounts', `${state.users.length}`],
    ['Tracked issues', `${state.issues.length}`]
  ];
}

function profileView() {
  const user = state.user;
  const prefs = getProfilePrefs(user.id);
  const phoneValue = user.phone || prefs.phone || '';
  const unreadCount = unread();
  const isAdmin = user.role === 'ADMIN';
  const roleDetails = rolePersonalDetails(user);
  const roleBadgeClass = isAdmin
    ? 'escalated'
    : user.role === 'DEPARTMENT_WORKER'
      ? 'in_progress'
      : user.role === 'COLLECTOR'
        ? 'submitted'
        : 'resolved';
  const quickWorkspaceAction = user.role === 'ADMIN'
    ? ['users', 'Open user management']
    : user.role === 'DEPARTMENT_WORKER'
      ? ['issues', 'View assigned work']
      : user.role === 'MEDIATOR'
        ? ['issueQueue', 'Open issue queue']
        : user.role === 'COLLECTOR'
          ? ['priority', 'View priority cases']
          : ['issues', 'View my issues'];

  return `
    <div class="profile-page">
      <section class="surface profile-header-card">
        <div class="profile-identity">
          <div class="profile-avatar-lg" aria-hidden="true">
            ${user.avatarUrl ? `<img src="${esc(user.avatarUrl)}" alt="${esc(user.name)}">` : esc(getInitials(user.name))}
          </div>
          <div class="profile-header-meta">
            <div class="profile-badges">
              <span class="badge ${roleBadgeClass}">${title(user.role)}</span>
              <span class="badge ${user.active !== false ? 'resolved' : 'rejected'}">${user.active !== false ? 'Active account' : 'Inactive'}</span>
            </div>
            <h2>${esc(user.name)}</h2>
            <p class="profile-subline">@${esc(user.username)} · ${esc(user.email)}</p>
          </div>
        </div>
        <div class="profile-header-actions">
          <button type="button" class="${state.profilePanel === 'edit' ? 'secondary' : 'primary'}" data-profile-panel="edit">
            ${icon('edit')}
            <span>${state.profilePanel === 'edit' ? 'Close editor' : 'Edit Profile'}</span>
          </button>
        </div>
      </section>

      ${state.profilePanel === 'edit' ? `
        <section class="surface profile-drawer">
          <div class="surface-head">
            <div>
              <small>PROFILE DETAILS</small>
              <h3>Edit contact &amp; display preferences</h3>
            </div>
            <button type="button" class="text-btn" data-profile-panel="edit">Close</button>
          </div>
          <form id="profile-edit-form" class="form-card">
            <div class="two">
              <label>
                Full name (server-managed)
                <input value="${esc(user.name)}" disabled>
              </label>
              <label>
                Email address (server-managed)
                <input value="${esc(user.email)}" disabled>
              </label>
            </div>
            <div class="two">
              <label>
                Constituency / Department
                <input value="${esc(user.department || user.constituency || (isAdmin ? 'Platform administration' : 'Not set'))}" disabled>
              </label>
              <label>
                Phone number (saved in this browser)
                <input name="phone" type="tel" maxlength="20" value="${esc(phoneValue)}" placeholder="Optional contact phone number">
              </label>
            </div>
            <div class="privacy-note">
              Account identity fields (name, email, role, and constituency) are synced from your Voice2Govt account. Browser contact details are stored locally for your convenience.
            </div>
            <div class="form-actions">
              <button type="submit" class="primary">Save phone number</button>
              <button type="button" class="secondary" data-profile-panel="edit">Cancel</button>
            </div>
          </form>
        </section>
      ` : ''}

      <div class="profile-grid">
        <section class="surface profile-card-box">
          <div class="profile-section-head">
            <span class="profile-section-icon">${icon('user')}</span>
            <div>
              <small>ACCOUNT IDENTITY</small>
              <h3>Personal information</h3>
            </div>
          </div>
          <dl class="profile-info-list">
            <div>
              <dt>Full name</dt>
              <dd>${esc(user.name)}</dd>
            </div>
            <div>
              <dt>Username</dt>
              <dd>@${esc(user.username)}</dd>
            </div>
            <div>
              <dt>Role</dt>
              <dd>${title(user.role)}</dd>
            </div>
            <div>
              <dt>Account status</dt>
              <dd>${user.active !== false ? 'Active' : 'Inactive'}</dd>
            </div>
            ${roleDetails.map(([label, value]) => `
              <div>
                <dt>${esc(label)}</dt>
                <dd>${esc(value)}</dd>
              </div>
            `).join('')}
          </dl>
        </section>

        <section class="surface profile-card-box">
          <div class="profile-section-head">
            <span class="profile-section-icon">${icon('mail')}</span>
            <div>
              <small>REACHABILITY</small>
              <h3>Contact information</h3>
            </div>
          </div>
          <div class="profile-contact-list">
            <div class="contact-item">
              <span class="contact-icon">${icon('mail')}</span>
              <div>
                <small>Email address</small>
                <strong>${esc(user.email)}</strong>
              </div>
            </div>
            <div class="contact-item">
              <span class="contact-icon">${icon('phone')}</span>
              <div>
                <small>Phone number</small>
                <strong>${phoneValue ? esc(phoneValue) : '<span class="muted-value">Not provided</span>'}</strong>
              </div>
            </div>
            <div class="contact-item">
              <span class="contact-icon">${icon('pin')}</span>
              <div>
                <small>Constituency</small>
                <strong>${esc(user.constituency || (isAdmin ? 'All constituencies' : 'Not provided'))}</strong>
              </div>
            </div>
            ${(user.department || user.role === 'DEPARTMENT_WORKER') ? `
              <div class="contact-item">
                <span class="contact-icon">${icon('building')}</span>
                <div>
                  <small>Department</small>
                  <strong>${esc(user.department || 'Not assigned')}</strong>
                </div>
              </div>
            ` : ''}
          </div>
        </section>
      </div>

      <section class="surface profile-card-box profile-preferences">
        <div class="profile-section-head">
          <span class="profile-section-icon">${icon('sliders')}</span>
          <div>
            <small>SECURITY &amp; WORKSPACE</small>
            <h3>Account preferences</h3>
          </div>
        </div>

        <div class="pref-list">
          <div class="pref-row">
            <div class="pref-info">
              <span class="contact-icon">${icon('lock')}</span>
              <div>
                <b>Password settings</b>
                <p>Review password security policy and credential update instructions.</p>
              </div>
            </div>
            <button type="button" class="text-btn" data-profile-panel="password">
              ${state.profilePanel === 'password' ? 'Hide' : 'View policy'}
            </button>
          </div>
          ${state.profilePanel === 'password' ? `
            <div class="pref-subpanel">
              <p><strong>Password policy:</strong> Minimum 8 characters including uppercase, lowercase, number, and symbol.</p>
              <p class="pref-note">Self-service password updates are not enabled on the current API. Contact your platform administrator if your password needs to be reset.</p>
            </div>
          ` : ''}

          <div class="pref-row">
            <div class="pref-info">
              <span class="contact-icon">${icon('bell')}</span>
              <div>
                <b>Notification settings</b>
                <p>${unreadCount} unread ${unreadCount === 1 ? 'notification' : 'notifications'} in your inbox.</p>
              </div>
            </div>
            <div class="pref-actions">
              <button type="button" class="text-btn" data-view="notifications">Open inbox</button>
              <button type="button" class="text-btn" data-profile-panel="notifications">
                ${state.profilePanel === 'notifications' ? 'Hide' : 'Preferences'}
              </button>
            </div>
          </div>
          ${state.profilePanel === 'notifications' ? `
            <form id="profile-notify-form" class="pref-subpanel">
              <label class="toggle-row">
                <input type="checkbox" name="notifyStatus" ${prefs.notifyStatus ? 'checked' : ''}>
                <span>Show unread badges in the navigation bar</span>
              </label>
              ${['CITIZEN', 'COLLECTOR'].includes(user.role) ? `<label class="toggle-row">
                <input type="checkbox" name="notifyUpdates" ${prefs.notifyUpdates ? 'checked' : ''}>
                <span>Show community updates on overview</span>
              </label>` : ''}
              <div class="form-actions">
                <button type="submit" class="primary">Save preferences</button>
              </div>
            </form>
          ` : ''}

          <div class="pref-row">
            <div class="pref-info">
              <span class="contact-icon">${icon('shield')}</span>
              <div>
                <b>Account settings</b>
                <p>Account ID: <code>${esc(user.id)}</code> · Workspace: ${title(user.role)}</p>
              </div>
            </div>
            <div class="pref-actions">
              <button type="button" class="text-btn" data-view="${quickWorkspaceAction[0]}">${quickWorkspaceAction[1]}</button>
              <button type="button" class="text-btn" data-profile-panel="account">
                ${state.profilePanel === 'account' ? 'Hide' : 'Details'}
              </button>
            </div>
          </div>
          ${state.profilePanel === 'account' ? `
            <div class="pref-subpanel">
              <p><strong>Session:</strong> Signed in via secure HttpOnly cookie as <code>@${esc(user.username)}</code>.</p>
              <p class="pref-note">Role permissions (${title(user.role)}) and account activation status are managed centrally by platform administrators.</p>
            </div>
          ` : ''}
        </div>

        <div class="pref-footer">
          <span>Signed in as <strong>@${esc(user.username)}</strong></span>
          <button type="button" class="text-btn danger" data-action="logout">
            ${icon('logout')}
            <span>Sign out</span>
          </button>
        </div>
      </section>
    </div>
  `;
}

function moderationView() {
  return `
    <section class="surface">
      <div class="surface-head">
        <div>
          <small>CONTENT CONTROL</small>
          <h3>Community posts</h3>
        </div>
      </div>
      ${state.posts.map((post) => `
        <div class="moderation-row">
          <div>
            <b>${esc(post.title)}</b>
            <p>${esc(post.content)}</p>
            <small>${esc(post.authorName)} · ${formatDate(post.createdAt)}</small>
          </div>
          <button type="button" class="text-btn danger" data-delete-post="${esc(post.id)}">Remove</button>
        </div>
      `).join('') || empty('No posts', 'No content requires review.')}
    </section>
  `;
}

function analyticsView() {
  const total = state.issues.length;
  const resolved = state.issues.filter((i) => i.status === 'RESOLVED').length;
  const rate = total ? `${Math.round((resolved / total) * 100)}%` : '0%';
  const constituencies = [...new Set(state.issues.map((i) => i.constituency).concat(state.users.map((u) => u.constituency)).filter(Boolean))];
  const departments = [...new Set(state.users.map((u) => u.department).concat(state.issues.map((i) => i.department)).filter(Boolean))];

  return `
    <div class="side-column">
      ${stats([
        ['Submitted issues', total, 'Total tracked cases'],
        ['Resolved', resolved, 'Closed issues'],
        ['Resolution rate', rate, 'Of reported issues']
      ], 'three-col')}
      <div class="admin-grid">
        <section class="surface">
          <div class="surface-head">
            <div>
              <small>STATUS DISTRIBUTION</small>
              <h3>Current portfolio</h3>
            </div>
          </div>
          ${statusBars(state.issues)}
        </section>
        <section class="surface">
          <div class="surface-head">
            <div>
              <small>DEPARTMENT WORKLOAD</small>
              <h3>Departments &amp; workers</h3>
            </div>
          </div>
          ${departments.length ? departments.map((name) => {
            const workers = state.users.filter((u) => u.role === 'DEPARTMENT_WORKER' && u.department === name);
            const cases = state.issues.filter((i) => i.department === name).length;
            return `
              <article class="directory-row">
                <div>
                  <b>${esc(name)}</b>
                  <p>${workers.length} assigned ${workers.length === 1 ? 'worker' : 'workers'}</p>
                </div>
                <span>${cases} ${cases === 1 ? 'case' : 'cases'}</span>
              </article>
            `;
          }).join('') : empty('No departments listed', 'Assign departments to workers or issues to populate this breakdown.')}
        </section>
      </div>
      <section class="surface">
        <div class="surface-head">
          <div>
            <small>CONSTITUENCY DIRECTORY</small>
            <h3>${constituencies.length} active constituencies</h3>
          </div>
        </div>
        ${constituencies.length ? `
          <div class="directory-grid">
            ${constituencies.map((name) => {
              const citizens = state.users.filter((u) => u.constituency === name && u.role === 'CITIZEN').length;
              const issues = state.issues.filter((i) => i.constituency === name).length;
              return `<article><b>${esc(name)}</b><p>${citizens} citizens · ${issues} issues</p></article>`;
            }).join('')}
          </div>
        ` : empty('No constituencies', 'Constituency metrics will appear once accounts or issues are recorded.')}
      </section>
    </div>
  `;
}

function feedback() {
  return `
    <section class="surface form-card narrow">
      <div class="surface-head">
        <div>
          <small>FEEDBACK</small>
          <h3>How was your experience?</h3>
        </div>
      </div>
      <form id="feedback-form" class="form-card">
        ${selectedIssue()?"":resolvedSelect()}
        ${selectedIssue() ? `<p>Resolution for <b>${esc(selectedIssue().title)}</b></p><input type="hidden" name="issueId" value="${esc(state.selectedIssueId)}">` : ''}
        <label>
          Rating
          <select name="rating" required>
            <option value="">Choose rating</option>
            <option value="5">5 — Excellent</option>
            <option value="4">4 — Good</option>
            <option value="3">3 — Average</option>
            <option value="2">2 — Poor</option>
            <option value="1">1 — Very poor</option>
          </select>
        </label>
        <label>
          Comments
          <textarea name="comment" rows="5" placeholder="Share details about your experience"></textarea>
        </label>
        <button type="submit" class="primary full">Submit feedback</button>
      </form>
    </section>
  `;
}

function renderAuth(mode='login',message='') {
  stopVoice();
  const register=mode==='register', activate=mode==='activate', setup=register||activate;
  app.innerHTML=`
    <div class="auth-layout auth-${mode}">
      <section class="auth-story">
        <a class="brand light" href="#"><span class="brand-mark">V</span><span>Voice<span>2</span>Govt</span></a>
        <div class="auth-story-copy"><small>COMMUNITY &amp; PUBLIC SERVICES</small>
          <h1>Your voice.<br><em>Visible progress.</em></h1>
          <p>Report local concerns, follow their progress and connect with the team responsible for your area.</p>
        </div>
        <div class="auth-trust"><span>Private account access</span><span>Role-based permissions</span></div>
      </section>
      <main class="auth-panel">
        <div class="auth-mobile-brand"><a class="brand" href="#"><span class="brand-mark">V</span><span>Voice<span>2</span>Govt</span></a></div>
        <nav class="auth-tabs" aria-label="Account access">
          ${[['login','Sign in'],['register','Create account'],['activate','Staff activation']].map(([key,label])=>`<button type="button" data-auth="${key}" class="${key===mode?'active':''}" aria-current="${key===mode?'page':'false'}">${label}</button>`).join('')}
        </nav>
        <h2 id="auth-title">${register?'Create your account':activate?'Activate staff access':'Welcome back'}</h2>
        <p id="auth-subtitle">${register?'Register as a Citizen or Volunteer.':activate?'Use the username and one-time invitation issued by your administrator.':'Sign in with your registered username or email.'}</p>
        ${message?`<div class="auth-success" role="status">${esc(message)}</div>`:''}
        ${state.error?`<div class="auth-error" role="alert">${esc(state.error)}</div>`:''}
        <p class="field-help">Independent student project. Reports stay with this project and are not filed with a government agency.</p>
        <form id="auth-form" data-mode="${mode}">
          ${register?`
          <div id="register-fields">
            <label>Account type<select name="role"><option value="CITIZEN">Citizen</option><option value="VOLUNTEER">Volunteer</option></select></label>
            <p id="role-help" class="field-help">Report and track complaints in your community.</p>
            <label>Full name<input name="name" minlength="2" maxlength="80" required autocomplete="name" placeholder="Your full name"></label>
            <label>Email address<input name="email" type="email" maxlength="254" required autocomplete="email" placeholder="name@example.com"></label>
            <label>District and local area<select name="areaId" required><option value="">Loading locations...</option></select></label>
          </div>`:''}
          <label>${setup?'Username':'Username or email'}<input name="username" required autocomplete="username" ${register?'minlength="3" maxlength="30" pattern="[A-Za-z0-9_.\\-]{3,30}"':''} placeholder="${setup?'Your username':'Username or email address'}"></label>
          ${activate?'<label>Invitation code<input name="code" required autocomplete="off" spellcheck="false" placeholder="Code from your administrator"></label>':''}
          <label>${setup?'Create password':'Password'}<span class="password-field"><input name="password" type="password" required ${setup?'minlength="8" maxlength="128"':''} autocomplete="${setup?'new-password':'current-password'}"><button class="password-toggle" type="button" data-password="password" aria-label="Show password">Show</button></span>
          ${setup?'<small>Use 8 or more characters, including uppercase, lowercase, a number and a symbol.</small>':''}</label>
          ${setup?'<label>Confirm password<span class="password-field"><input name="confirmPassword" type="password" required minlength="8" maxlength="128" autocomplete="new-password"><button class="password-toggle" type="button" data-password="confirmPassword" aria-label="Show confirmation password">Show</button></span></label>':''}
          <div id="recaptcha-container"></div>
          <button class="primary full auth-submit" type="submit">${register?'Create account':activate?'Activate account':'Sign in'}</button>
        </form>
        <aside class="auth-help">
          ${mode==='login'?'<strong>New here?</strong><p>Create a Citizen or Volunteer account. For staff access, activate an invitation from Admin.</p><p>Forgot your credentials? Contact your platform administrator.</p>':register?'<strong>Government and staff accounts</strong><p>Collectors, Mediators, Department Workers and Administrators require an authorized invitation. <button type="button" data-auth="activate" class="text-btn">Activate staff access</button></p>':'<strong>Invitation requirements</strong><p>Admin must verify your appointment, assign your role and area, and issue your code. Codes expire after 24 hours and can be used once.</p>'}
        </aside>
      </main>
    </div>
  `;
  bindAuth();
}

let captchaScript;
async function setupRecaptcha(register) {
  const container = document.querySelector('#recaptcha-container');
  container.replaceChildren();
  delete container.dataset.widget;
  const version = container.dataset.version = String(Number(container.dataset.version || 0) + 1);
  const current = () => container.isConnected && container.dataset.version === version;
  delete container.dataset.pending;
  if (!register) return;
  container.dataset.pending = 'true';
  try {
    const config = await api('/api/config');
    if (!current()) return;
    const select=document.querySelector('#register-fields [name="areaId"]');
    if(select)select.innerHTML=config.areas.length
      ? '<option value="">Select district and area</option>'+areaOptions('',config.areas)
      : '<option value="">No areas yet. Contact the administrator.</option>';
    if (!config.recaptchaEnabled) return;
    if (!captchaScript) {
      captchaScript = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://www.google.com/recaptcha/api.js?render=explicit';
        script.onload = () => window.grecaptcha.ready(resolve);
        script.onerror = () => { captchaScript = null; script.remove(); reject(new Error()); };
        document.head.appendChild(script);
      });
    }
    await captchaScript;
    if (current()) container.dataset.widget = String(window.grecaptcha.render(container, { sitekey: config.recaptchaSiteKey }));
  } catch {
    if(current()){const select=document.querySelector('[name="areaId"]');if(select)select.innerHTML='<option value="">Locations unavailable</option>';}
    if (current()) container.textContent = 'Verification failed to load. Select Create account to retry.';
  } finally {
    if (current()) delete container.dataset.pending;
  }
}

function showError(error, form) {
  if (error.status === 401 && state.user) {
    Object.assign(state, initialState(), { error: 'Session expired. Please sign in again.' });
    renderAuth();
    return;
  }
  const host = form?.isConnected ? form : app.querySelector('main') || app;
  host.querySelector('.inline-error')?.remove();
  const message = document.createElement('div');
  message.className = 'inline-error auth-error';
  message.setAttribute('role', 'alert');
  message.textContent = error.message || 'Something went wrong. Please try again.';
  host.prepend(message);
  message.scrollIntoView({ block: 'nearest' });
}

function guarded(handler) {
  return async (event) => {
    event.preventDefault();
    const host = event.currentTarget;
    if (host.hasAttribute('aria-busy')) return;
    host.setAttribute('aria-busy', 'true');
    const tabs = host.id === 'auth-form' ? app.querySelectorAll('[data-auth]') : [];
    tabs.forEach(tab => { tab.disabled = true; });
    const button = host.matches('button') ? host : host.querySelector('[type="submit"]');
    if (button) button.disabled = true;
    host.querySelector('.inline-error')?.remove();
    try {
      if (host.matches('form')) {
        for (const field of host.querySelectorAll('input:enabled, textarea:enabled')) {
          if (['password', 'file', 'checkbox', 'hidden'].includes(field.type)) continue;
          field.value = field.value.trim();
          if ((field.required && !field.value) || (field.value && field.value.length < field.minLength)) {
            field.focus();
            throw new Error('Complete this field with at least ' + Math.max(1, field.minLength) + ' character(s).');
          }
        }
      }
      await handler(event);
    } catch (error) {
      showError(error, host.matches('form') ? host : null);
    } finally {
      tabs.forEach(tab => { tab.disabled = false; });
      host.removeAttribute('aria-busy');
      if (button) button.disabled = false;
    }
  };
}

function bindAuth(){
  const form=app.querySelector('#auth-form'),mode=form.dataset.mode;
  const setup=mode!=='login',register=mode==='register';
  app.querySelectorAll('[data-auth]').forEach(button=>{
    button.onclick=()=>{state.error='';renderAuth(button.dataset.auth);};
  });
  app.querySelectorAll('[data-password]').forEach(button=>{
    button.onclick=()=>{
      const input=form.elements[button.dataset.password];
      const show=input.type==='password';input.type=show?'text':'password';
      button.textContent=show?'Hide':'Show';
      button.setAttribute('aria-label',(show?'Hide':'Show')+' '+(button.dataset.password==='password'?'password':'confirmation password'));
    };
  });
  if(register)form.elements.role.onchange=()=>{
    app.querySelector('#role-help').textContent=form.elements.role.value==='VOLUNTEER'?'Admin must approve your registration before you can sign in.':'Report and track complaints in your community.';
  };
  form.onsubmit=guarded(async()=>{
    const input=Object.fromEntries(new FormData(form));
    const captcha=form.querySelector('#recaptcha-container'),widget=captcha.dataset.widget;
    if(setup){
      if(input.password!==input.confirmPassword)throw new Error('Passwords do not match.');
      delete input.confirmPassword;
    }
    if(register){
      if(captcha.dataset.pending)throw new Error('Locations and verification are loading. Please wait.');
      if(widget!==undefined){
        input.recaptchaToken=window.grecaptcha.getResponse(Number(widget));
        if(!input.recaptchaToken)throw new Error('Complete the verification.');
      }else if(captcha.textContent)throw new Error(captcha.textContent);
    }
    try{
      const result=await api('/api/auth/'+mode,{method:'POST',body:JSON.stringify(input)});
      if(result.pending){state.error='';renderAuth('login','Registration received. Admin must approve your Volunteer account before you can sign in.');return;}
      Object.assign(state,initialState(),{user:result.user});
    }catch(error){
      if(register&&widget!==undefined)window.grecaptcha.reset(Number(widget));
      throw error;
    }
    await boot();
  });
  setupRecaptcha(register);
}

async function refreshAfterSave() {
  try {
    await refresh();
  } catch (error) {
    if (error.status === 401) throw error;
    state.error = 'Saved, but the latest data could not load. Refresh the page before making another change.';
    state.view = 'dashboard';
    state.notice = '';
    render();
    return false;
  }
  return true;
}

function bind() {
  bindWorkflow();
  bindProvision();
  document.querySelectorAll('[data-action="logout"]').forEach((button) => {
    button.addEventListener('click', guarded(async () => {
      await api('/api/auth/logout', { method: 'POST' });
      Object.assign(state, initialState());
      renderAuth();
    }));
  });

  bindSearch();
  app.querySelector('#refresh-issues')?.addEventListener('click',guarded(async()=>{
    await refresh();render();
  }));

  document.querySelector('#profile-edit-form')?.addEventListener('submit', guarded((event) => {
    event.preventDefault();
    const phone = String(new FormData(event.target).get('phone') || '').trim();
    saveProfilePrefs(state.user.id, { phone });
    state.profilePanel = null;
    state.error = '';
    state.notice = phone ? 'Contact phone number saved in this browser.' : 'Cleared local phone number.';
    render();
  }));

  document.querySelector('#profile-notify-form')?.addEventListener('submit', guarded((event) => {
    event.preventDefault();
    const form = event.target;
    saveProfilePrefs(state.user.id, {
      notifyStatus: Boolean(form.elements.notifyStatus?.checked),
      notifyUpdates: form.elements.notifyUpdates?.checked ?? true
    });
    state.profilePanel = null;
    state.error = '';
    state.notice = 'Notification preferences saved in this browser.';
    render();
  }));

  document.querySelector('#issue-form')?.addEventListener('submit', guarded(submitIssue));
  document.querySelector('#post-form')?.addEventListener('submit', guarded(submitPost));
  document.querySelector('#notice-form')?.addEventListener('submit', guarded(submitNotice));
  document.querySelector('#feedback-form')?.addEventListener('submit', guarded(submitFeedback));
  document.querySelector('#create-user-form')?.addEventListener('submit', guarded(submitCreateUser));
  document.querySelectorAll('[data-notification]').forEach((button) => {
    button.onclick = guarded(async () => {
      const note=state.notifications.find(x=>x.id===button.dataset.notification);
      await api(`/api/notifications/${button.dataset.notification}/read`, { method: 'PATCH' });
      if (!await refreshAfterSave()) return;
      if(note?.issueId&&state.issues.some(i=>i.id===note.issueId)){
        state.returnView='notifications';state.selectedIssueId=note.issueId;state.view='issueDetail';
      }
      render();
    });
  });

  document.querySelectorAll('[data-delete-post]').forEach((button) => {
    button.onclick = guarded(async () => {
      if (!window.confirm('Remove this post from the community feed?')) return;
      await api(`/api/posts/${button.dataset.deletePost}`, { method: 'DELETE' });
      state.notice = 'Post removed.';
      if (!await refreshAfterSave()) return;
      render();
    });
  });

  document.querySelector('[data-post="create"]')?.addEventListener('click', () => {
    state.view = 'publish';
    state.error = '';
    state.notice = '';
    render();
  });

  document.querySelectorAll('[data-action="toggle-user-form"]').forEach((button) => {
    button.addEventListener('click', () => {
      state.showUserForm = !state.showUserForm;
      state.error = '';
      render();
    });
  });
}

function bindSearch() {
  const input = document.querySelector('[data-search="issue"]');
  const filter = document.querySelector('[data-filter="status"]');
  if (!input && !filter) return;

  const extra=[...app.querySelectorAll('[data-extra]')];
  input.value=state.listFilters.query||'';
  filter.value=state.listFilters.status||'';
  for(const el of extra)el.value=state.listFilters[el.dataset.extra]||'';
  const byId=new Map(state.issues.map(i=>[i.id,i]));
  const apply = () => {
    state.listFilters={query:input.value,status:filter.value};
    for(const el of extra)state.listFilters[el.dataset.extra]=el.value;
    const query = (input?.value || '').trim().toLowerCase();
    const status = filter?.value || '';
    let count = 0;
    app.querySelectorAll('[data-case]').forEach((row) => {
      const issue=byId.get(row.dataset.case);
      const matchesText=!query||[issue.title,issue.id,'#'+reference(issue),issue.location,issue.category,areaName(issue.areaId),issue.description].join(' ').toLowerCase().includes(query);
      const matchesStatus=(!status||issue.status===status||(status==='ESCALATED'&&issue.escalated))&&extraMatch(issue);
      if (matchesText && matchesStatus) count++;
      row.classList.toggle('is-hidden', !(matchesText && matchesStatus));
    });
    const heading=app.querySelector('#issue-count');
    if(heading)heading.textContent=count+(count===1?' issue':' issues');
    const message = document.querySelector('#no-matches');
    if (message) message.hidden = count > 0;
  };

  apply();
  input?.addEventListener('input', apply);
  filter?.addEventListener('change', apply);
  app.querySelectorAll('[data-extra]').forEach(el=>el.onchange=apply);
}

async function submitCreateUser(event) {
  event.preventDefault();
  const input = Object.fromEntries(new FormData(event.target));
  try {
    const result=await api('/api/users',{method:'POST',body:JSON.stringify(input)});
    state.invitation=result.invitation?{code:result.invitation,user:result.user}:null;
    state.showUserForm = false;
    state.error = '';
    state.notice = result.invitation?'Staff invitation issued. Account access is pending activation.':'Account created successfully.';
    if (!await refreshAfterSave()) return;
    render();
  } catch (error) {
    showError(error, event.target);
  }
}

async function submitNotice(event) {
  event.preventDefault();
  const input = Object.fromEntries(new FormData(event.target));
  try {
    await api('/api/posts', { method: 'POST', body: JSON.stringify(input) });
    if (!await refreshAfterSave()) return;
    state.view = 'notices';
    state.error = '';
    state.notice = 'Constituency notice published.';
    render();
  } catch (error) {
    showError(error, event.target);
  }
}

async function submitIssue(event) {
  event.preventDefault();
  const formData = new FormData(event.target);
  event.target.dataset.submissionId ||= crypto.randomUUID();
  if(recorder?.state==='recording') throw new Error('Stop recording before submitting.');
  if(app.querySelector('#voice').disabled)throw new Error('Wait for the voice recorder to finish.');
  const files = [...event.target.elements.files.files];
  if(voiceFile) files.push(voiceFile);
  if(formData.get('description').trim().length<10&&!files.some(f=>f.type.startsWith('audio/')))throw new Error('Enter at least 10 characters or attach a voice note.');
  const attachments=await encodeFiles(files);
  try {
    const {issue}=await api('/api/issues', {
      method: 'POST',
      body: JSON.stringify({
        submissionId:event.target.dataset.submissionId,
        title: formData.get('title').trim(),
        description: formData.get('description'),
        category: formData.get('category'),
        citizen:formData.get('citizen'),
        route:formData.get('route'),
        location: formData.get('location'),
        attachments
      })
    });
    if (!await refreshAfterSave()) return;
    state.view=state.user.role==='VOLUNTEER'?'myReports':'issues';
    state.listFilters={};state.issueFilter='ALL';
    state.error='';
    state.notice='Report #'+reference(issue)+(issue.status==='AWAITING_CONSENT'?' saved. Waiting for the citizen to confirm.':issue.status==='VOLUNTEER_REVIEW'?' sent to local Volunteers.':' submitted to the Mediator.');
    render();
  } catch (error) {
    showError(error, event.target);
  }
}

async function submitPost(event) {
  event.preventDefault();
  const input = Object.fromEntries(new FormData(event.target));
  try {
    await api('/api/posts', { method: 'POST', body: JSON.stringify(input) });
    if (!await refreshAfterSave()) return;
    state.view = state.user.role === 'CITIZEN' ? 'community' : 'dashboard';
    state.error = '';
    state.notice = 'Update published.';
    render();
  } catch (error) {
    showError(error, event.target);
  }
}

async function submitFeedback(event) {
  event.preventDefault();
  try {
    await api('/api/feedback', {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(new FormData(event.target)))
    });
    state.error = '';
    event.target.innerHTML = '<div class="success-state"><b>✓</b><h3>Thank you</h3><p>Your feedback has been recorded.</p></div>';
  } catch (error) {
    showError(error, event.target)


  }
}

function options(list,selected){
  return list.map(item=>{
    const [value,label]=Array.isArray(item)?item:[item,item.includes('_')?title(item):item];
    return `<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(label)}</option>`;
  }).join('');
}
function areaLabel(a){return [...new Set([a.state,a.district,a.constituency,a.region,a.locality].filter(Boolean))].join(' / ');}
function areaOptions(selected,areas=state.dashboard.areas){
  return options(areas.filter(a=>a.active).map(a=>[a.id,areaLabel(a)]),selected);
}
function areaName(id){const a=state.dashboard.areas.find(x=>x.id===id);return a?areaLabel(a):state.user.constituency||'';}
function resolvedSelect(){
  const list=state.issues.filter(i=>i.status==='RESOLVED');
  return '<label>Resolved complaint<select name="issueId" required><option value="">Choose a resolution</option>'+options(list.map(i=>[i.id,i.title+' / '+formatDate(i.createdAt)]))+'</select></label>';
}
function districtFilters(){
  if(!['ADMIN','COLLECTOR','MEDIATOR'].includes(state.user.role))return '';
  const fields={category:state.dashboard.categories,areaId:state.dashboard.areas.map(a=>[a.id,areaLabel(a)]),priority:['NORMAL','HIGH','URGENT'],followUp:['Delayed','Escalated']};
  return Object.entries(fields).map(([key,list])=>{
    const label={areaId:'areas',category:'categories',priority:'priorities',followUp:'follow-ups'}[key];
    return `<select data-extra="${key}" aria-label="Filter ${label}"><option value="">All ${label}</option>${options(list)}</select>`;
  }).join('');
}
function extraMatch(i){
  return [...app.querySelectorAll('[data-extra]')].every(el=>!el.value||(el.dataset.extra==='followUp'?i?.[el.value.toLowerCase()]:i?.[el.dataset.extra]===el.value));
}
function summaryPanel(){
  const list=state.issues,role=state.user.role;
  const count=key=>list.filter(i=>i.status===key).length;
  if(role==='MEDIATOR')return stats([['Assigned',count('ASSIGNED'),'Department work'],['In progress',count('IN_PROGRESS'),'Active cases'],['Verify',count('AWAITING_APPROVAL'),'Evidence received'],['Resolved',count('RESOLVED'),'Verified outcomes']]);
  if(role==='COLLECTOR'){
    const ratings=list.flatMap(i=>i.feedback||[]);
    return stats([['Escalated',list.filter(i=>i.escalated).length,'Open referrals'],['Delayed',list.filter(i=>i.delayed).length,'Reported delays'],['Resolution rate',list.length?Math.round(100*count('RESOLVED')/list.length)+'%':'-','All district complaints'],['Satisfaction',ratings.length?(ratings.reduce((n,f)=>n+f.rating,0)/ratings.length).toFixed(1)+'/5':'-',ratings.length+' ratings']]);
  }
  if(role==='DEPARTMENT_WORKER')return stats([['Pending',list.filter(i=>i.workStatus==='PENDING').length,'Awaiting response'],['Accepted',list.filter(i=>i.workStatus==='ACCEPTED').length,'Ready to start'],['Submitted',count('AWAITING_APPROVAL'),'Awaiting verification'],['Declined',state.dashboard.rejected.length,'Reasons in work history']]);
  return '';
}
function volunteerDashboard(){
  const mine=state.issues.filter(i=>i.submittedBy===state.user.id);
  return `<section class="hero-banner dark"><div class="hero-copy"><small>${esc(areaName(state.user.areaId))}</small><h2>Help your community report a problem</h2><p>Citizens confirm assisted reports from their account.</p></div><button class="primary" data-view="report">New report</button></section>
  ${stats([['Local complaints',state.issues.length,'Your area'],['Submitted',mine.length,'Independent and assisted'],['Awaiting consent',mine.filter(i=>i.status==='AWAITING_CONSENT').length,'Citizen review'],['Activities',state.issues.flatMap(i=>i.activities).length,'Your requests']])}
  <section class="surface"><h3>Waiting for Volunteer review</h3>
    ${state.issues.filter(i=>i.status==='VOLUNTEER_REVIEW').map(issueCard).join('')||empty('All caught up','No local reports awaiting forwarding.')}
  </section>
  <section class="surface"><h3>My reports</h3>${issueTable(mine)}</section>`;
}
function activitiesView(){
  return '<section class="surface"><h3>Community activities</h3><p>Open a local complaint to request or review assistance. Only non-technical activities are permitted.</p>'+issueTable(state.issues.filter(i=>i.activities?.length))+'</section>';
}
function workLog(){
  return '<section class="surface"><h3>Declined assignments</h3>'+state.dashboard.rejected.map(a=>`<p>${esc(a.id)} / ${formatDate(a.at)} / ${esc(a.reason)}</p>`).join('')+'<h3>Assignment history</h3>'+issueTable(state.issues)+'</section>';
}
function caseRecord(i){
  const f=i.funding;
  const funding=f?`<h4>Funding review / ${esc(title(f.status))}</h4>
    <p>Estimate INR ${esc(f.amount.toLocaleString('en-IN'))} / ${esc(f.reason)}</p>
    <p>${esc(f.reviewNote)}</p>
    ${f.reference?'<p>Sanction by '+esc(f.authority)+' / '+esc(f.reference)+'</p>':''}
    ${f.order?'<p>Work order or contract / '+esc(f.order)+'</p>':''}`:'';
  if(i.restricted)return '<p>Personal details and attachments are private.</p>';
  const feedback=(i.feedback||[]).map(f=>`<p>Rating ${esc(f.rating)}/5 / ${esc(f.comment)}</p>`).join('');
  const assignments=(i.assignments||[]).map(a=>`<p>${formatDate(a.at)} / ${esc(a.external?.name||a.workerId)} / ${esc(a.external?.contact)} / ${esc(a.instructions)} ${esc(a.reason)}</p>`).join('');
  const reports=[...(i.reports||[])];
  if(i.completion&&!reports.some(c=>c.at===i.completion.at))reports.push(i.completion);
  return `<p>${esc(areaName(i.areaId))}</p><p>Reported by ${esc(i.submitterName||i.citizenName)} / Original category: ${esc(i.original?.category)}</p>
    <p>${i.escalated?'Escalated to Collector. ':''}${i.delayed?'Delay reported. ':''}${esc(i.assignedOfficerName)} ${esc(title(i.workStatus))}</p>${funding}
    ${assignments}${reports.map(c=>`<h4>Completion report / ${formatDate(c.at)}</h4><p>${esc(c.report)}</p>${attachmentsMarkup(c.evidence)}<p>${esc(c.decision?.note)}</p>`).join('')}${feedback}`;
}
const noteField='<label>Details<textarea name="note" required rows="2"></textarea></label>';
function actionForm(action,label,fields=noteField){
  return `<details><summary>${esc(label)}</summary><form class="form-card flow" data-command="${action}">${fields}<button class="primary" type="submit">${esc(label)}</button></form></details>`;
}
function fundingReady(i){
  return !i.funding||i.funding.status==='SANCTION_RECORDED';
}
function canAssign(i){
  return fundingReady(i)&&['ACCEPTED','VERIFIED','ESCALATED'].includes(i.status)&&!i.assignedOfficerId&&!i.external;
}
function workerAssignment(i){
  const workers=state.workers.filter(w=>w.department===i.department&&w.areaId===i.areaId);
  if(!workers.length)return '<p>No active worker matches this department and area.</p>';
  return actionForm('assign','Assign department worker','<label>Worker<select required name="workerId"><option value="">Choose worker</option>'+options(workers.map(w=>[w.id,w.name+' / '+w.department]))+'</select></label>'+noteField);
}
function caseControls(i){
  const role=state.user.role,med=role==='MEDIATOR',vol=role==='VOLUNTEER',collector=role==='COLLECTOR',worker=role==='DEPARTMENT_WORKER';
  const open=!['RESOLVED','REJECTED'].includes(i.status);
  let html='<small>CASE ACTIONS</small>';
  if(i.consent?.approved===false)return 'Assistance declined.';
  if(i.status==='AWAITING_CONSENT')return role==='CITIZEN'?html+actionForm('consent','Review assisted submission','<label>Decision<select required name="approve"><option value="">Choose</option><option value="yes">Confirm submission</option><option value="no">Decline</option></select></label>'):'Waiting for citizen confirmation.';
  if(role==='CITIZEN'&&i.status==='RESOLVED')html+='<button class="secondary" data-view="feedback" data-resolution>Rate resolution</button>'+actionForm('reopen','Report incorrect resolution');
  if(i.status==='VOLUNTEER_REVIEW'){
    if(vol)return html+actionForm('forward','Forward to Mediator','<label>Reason for forwarding<textarea name="note" required rows="3"></textarea></label>');
    if(role==='CITIZEN')return html+actionForm('forward','Send directly to Mediator','');
    return 'Waiting for Volunteer review.';
  }
  if(i.escalated&&['ESCALATED','ACCEPTED'].includes(i.status)&&!i.external&&!i.assignedOfficerId){
    const stage=i.funding?.status;
    if(med&&(!stage||stage==='RETURNED'))html+=actionForm('requestFunding','Send estimate to Collector','<label>Estimate in whole rupees<input type="number" name="amount" min="1" max="999999999999" required></label>'+noteField);
    if(med&&!fundingReady(i))html+='<p>Assignment is on hold until a sanction is recorded.</p>';
    if(collector&&['PENDING','REFERRED'].includes(stage)){
      const review=(key,label,fields='')=>actionForm('financeReview',label,'<input type="hidden" name="decision" value="'+key+'">'+fields+noteField);
      html+=stage==='PENDING'?review('REFERRED','Record referral to competent authority'):
        review('SANCTION_RECORDED','Record existing sanction','<p>Confirm the official sanction covers this estimate. This entry does not approve spending.</p><label>Sanctioning authority<input name="authority" required></label><label>Sanction reference<input name="reference" required></label><label>Work order or contract reference (optional)<input name="order"></label>');
      html+=review('RETURNED','Return estimate to Mediator');
    }
  }
  if(med&&open){
    if(['SUBMITTED','FORWARDED','REOPENED','UNDER_REVIEW','NEEDS_INFORMATION','VERIFIED'].includes(i.status))
      html+=actionForm('review','Review complaint',`<label>Category<select name="category">${options(state.dashboard.categories,i.category)}</select></label>
      <label>Department<select name="department" required><option value="">Choose department</option>${options(state.dashboard.departments,i.department)}</select></label>
      <label>Priority<select name="priority">${options(['NORMAL','HIGH','URGENT'],i.priority)}</select></label>
      <label>Decision<select name="status">${options(['UNDER_REVIEW','ACCEPTED','NEEDS_INFORMATION','REJECTED'].map(x=>[x,title(x)]))}</select></label>${noteField}`);
    if(canAssign(i)){
      html+=workerAssignment(i);
      html+=actionForm('external','Record external assignment','<label>Authorized worker or organization<input name="name" required></label><label>Contact<input name="contact" required></label>'+noteField);
    }
    if((i.assignedOfficerId||i.external)&&i.status!=='AWAITING_APPROVAL')html+=actionForm('recall','Recall assignment');
    if(i.status==='AWAITING_APPROVAL')html+=actionForm('verify','Verify and resolve')+actionForm('return','Request further work');
    if(!i.escalated&&!['SUBMITTED','FORWARDED','REOPENED','UNDER_REVIEW','NEEDS_INFORMATION'].includes(i.status))html+=actionForm('escalate','Escalate to Collector');
    html+=actionForm('message','Send team instructions','<input type="hidden" name="team" value="yes">'+noteField);
  }
  if(collector)html+=actionForm('instruction','Send instructions')+actionForm('requestReport','Request progress report');
  if(worker&&i.workStatus==='PENDING')html+=actionForm('accept','Accept assignment')+actionForm('decline','Decline with reason');
  if(((med&&fundingReady(i)&&!i.assignedOfficerId)||(worker&&['ACCEPTED','IN_PROGRESS'].includes(i.workStatus)))&&['ASSIGNED','ACCEPTED','ESCALATED','IN_PROGRESS','ON_HOLD','INSPECTION'].includes(i.status))
    html+=actionForm('progress','Record progress')+actionForm('delay','Report a delay')+actionForm('complete','Submit completion report',noteField+'<label>Photos or PDF<input type="file" name="evidence" multiple accept="image/*,.pdf" required></label>');
  if(!i.restricted&&!collector&&role!=='ADMIN')html+=actionForm('message',med?'Send public update':'Message Mediator');
  if(vol&&open)html+=actionForm('activity','Request community activity','<label>Non-technical activity<select name="kind">'+options(state.dashboard.activities)+'</select></label>');
  for(const a of i.activities||[]){
    html+=`<h4>${esc(a.kind)}</h4><p>${esc(a.name)} / ${title(a.status)}</p>`;
    if(a.authority)html+='<p>Approval reference: '+esc(a.authority)+'</p>';
    for(const key of ['recommend','authorize','deny','finish','confirm'])if(a[key])html+='<p>'+title(key)+' / '+esc(a[key].note)+'</p>';
    const buttons=med&&a.status==='REQUESTED'?['recommend','deny']:collector&&a.status==='RECOMMENDED'?['authorize','deny']:vol&&a.status==='AUTHORIZED'?['finish']:med&&a.status==='FINISHED'?['confirm']:[];
    for(const cmd of buttons)html+=actionForm(cmd,title(cmd)+' activity','<input type="hidden" name="activityId" value="'+esc(a.id)+'">'+(cmd==='authorize'?'<label>Competent authority and approval reference<input required name="authority"></label><small>Only the listed non-technical activity is permitted.</small>':'')+noteField);
  }
  return html;
}

const isStaffRole=role=>['MEDIATOR','COLLECTOR','DEPARTMENT_WORKER','ADMIN'].includes(role);
function invitationCard(){
  const {code,user}=state.invitation;
  return `<section class="invitation-card" role="status"><h3>Staff activation invitation</h3><p>Username <strong>${esc(user.username)}</strong> / ${esc(title(user.role))}</p><label>One-time code<input readonly value="${esc(code)}" id="invitation-code"></label><p>Share privately with the appointed person. Valid for 24 hours. This code is only shown now.</p><div class="form-actions"><button type="button" class="secondary" id="copy-invite">Copy code</button><button type="button" class="text-btn" id="dismiss-invite">Done</button></div></section>`;
}
function bindProvision(){
  const form=app.querySelector('#create-user-form');
  if(form){
    const update=()=>{
      const staff=isStaffRole(form.elements.role.value);
      const pwd=form.elements.password,reason=form.elements.reason;
      pwd.disabled=staff;pwd.required=!staff;pwd.closest('label').hidden=staff;
      reason.disabled=!staff;reason.required=staff;reason.closest('label').hidden=!staff;
      const area=form.elements.areaId,dept=form.elements.department;
      area.disabled=form.elements.role.value==='ADMIN';area.required=!area.disabled;area.closest('label').hidden=area.disabled;
      dept.disabled=form.elements.role.value!=='DEPARTMENT_WORKER';dept.required=!dept.disabled;dept.closest('label').hidden=dept.disabled;
      app.querySelector('#provision-help').textContent=staff?'Only the appointed person can activate using the one-time code. Their password is created during activation.':'Set the initial password for this account.';
      app.querySelector('#provision-submit').textContent=staff?'Authorize and issue invitation':'Create account';
    };
    form.elements.role.onchange=update;update();
  }
  app.querySelector('#copy-invite')?.addEventListener('click',async()=>{
    const field=app.querySelector('#invitation-code');field.select();
    try{await navigator.clipboard.writeText(field.value);app.querySelector('#copy-invite').textContent='Copied';}catch{field.focus();field.select();}
  });
  app.querySelector('#dismiss-invite')?.addEventListener('click',()=>{state.invitation=null;render();});
}
function accountActions(user){
  const staff=isStaffRole(user.role);
  const password=staff?'<label>Admin password<input type="password" name="adminPassword" required autocomplete="current-password"></label>':'';
  const input='<input type="hidden" name="userId" value="'+esc(user.id)+'">';
  const move=user.role==='ADMIN'?'':'<label>Location<select name="areaId">'+areaOptions(user.areaId)+'</select></label>'+
    (user.role==='DEPARTMENT_WORKER'?'<label>Department<select name="department">'+options(state.dashboard.departments,user.department)+'</select></label>':'');
  const invite=staff&&!user.active?actionForm('invite','Issue new staff invitation',input+'<label>Authorization reference<textarea name="reason" required minlength="10"></textarea></label>'+password):'';
  return invite+actionForm('account',user.pending?'Approve volunteer':user.pendingInvite?'Cancel invitation':user.active?'Manage':'Reactivate',input+move+
    '<label>Action<select name="operation">'+options(user.pendingInvite?[['suspend','Cancel invitation']]:user.active?[['move','Update assignment'],['suspend','Suspend']]:[['activate','Activate']])+'</select></label>'+password);
}
function settingsView(){
  const d=state.dashboard;
  let html=actionForm('area','Add area','<label>Type<select name="kind"><option>Rural</option><option>Urban</option></select></label>'+
    Object.entries({state:'State',district:'District',constituency:'Constituency',region:'Mandal or city',locality:'Village or ward'}).map(([key,label])=>`<label>${label}<input name="${key}" required></label>`).join(''));
  for(const a of d.areas)html+=actionForm('toggleArea',(a.active?'Retire ':'Restore ')+areaLabel(a),'<input type="hidden" name="areaId" value="'+esc(a.id)+'">');
  html+='<h3>Service directory</h3>';
  for(const key of ['categories','departments']){
    html+=actionForm(key,'Add to '+key,'<label>Name<input name="value" required></label>')+
      actionForm(key,'Remove from '+key,'<input type="hidden" name="remove" value="1"><label>Unused entry<select name="value">'+options(d[key])+'</select></label>');
  }
  html+='<h3>Role permissions</h3><p>Disable or restore actions within each role. Location boundaries always apply.</p>';
  for(const [role,perms] of Object.entries(d.permissions)){
    for(const permission of perms){
      const disabled=d.disabled[role]?.includes(permission);
      html+=actionForm('permission',(disabled?'Enable ':'Disable ')+title(role)+' / '+permission,`<input type="hidden" name="role" value="${role}"><input type="hidden" name="permission" value="${permission}"><input type="hidden" name="enabled" value="${disabled?'yes':'no'}">`);
    }
  }
  return '<section class="surface settings"><h3>Location directory</h3>'+html+'</section>';
}

let recorder,voiceFile,voiceURL;
function stopVoice(){
  if(recorder){
    recorder.onstop=null;
    if(recorder.state!=='inactive')recorder.stop();
    recorder.stream.getTracks().forEach(track=>track.stop());
  }
  if(voiceURL)URL.revokeObjectURL(voiceURL);
  voiceURL=voiceFile=recorder=null;
}
async function encodeFiles(files){
  if(files.length>10||files.reduce((n,f)=>n+f.size,0)>30*1024*1024)throw new Error('Choose up to ten files, 30 MB total.');
  if(files.some(f=>!/^(image\/|video\/|audio\/|application\/pdf$)/.test(f.type)))throw new Error('Choose an image, audio file, video or PDF.');
  return Promise.all(files.map(file=>new Promise((resolve,reject)=>{
    if(file.size>10485760||!file.size)return reject(new Error('Use non-empty files up to 10 MB each.'));
    const reader=new FileReader();
    reader.onerror=reader.onabort=()=>reject(new Error('Could not read '+file.name));
    reader.onload=()=>resolve({name:file.name,type:file.type,size:file.size,data:reader.result});
    reader.readAsDataURL(file);
  })));
}
function bindWorkflow(){
  const button=app.querySelector('#voice');
  const remove=app.querySelector('#remove-recording');
  if(remove)remove.onclick=()=>{
    stopVoice();
    const audio=app.querySelector('.voice-tools audio');
    audio.removeAttribute('src');audio.hidden=true;remove.hidden=true;
    button.textContent='Record voice';
    app.querySelector('#voice-state').textContent='Recording removed.';
  };
  if(button)button.onclick=async()=>{
    const label=app.querySelector('#voice-state'),audio=app.querySelector('.voice-tools audio');
    if(recorder?.state==='recording'){button.disabled=true;recorder.stop();return;}
    button.disabled=true;
    let stream;
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!button.isConnected){stream.getTracks().forEach(t=>t.stop());return;}
      stopVoice();
      audio.hidden=true;remove.hidden=true;
      const chunks=[];
      const current=recorder=new MediaRecorder(stream);
      current.ondataavailable=e=>chunks.push(e.data);
      current.onstop=()=>{
        stream.getTracks().forEach(t=>t.stop());
        const type=current.mimeType.split(';')[0]||'audio/webm';
        voiceFile=new File(chunks,'voice.'+type.split('/')[1],{type});
        audio.src=voiceURL=URL.createObjectURL(voiceFile);
        audio.hidden=false;remove.hidden=false;
        button.textContent='Record again';button.disabled=false;
        label.textContent='Voice attached';
      };
      current.start();button.textContent='Stop recording';label.textContent='Recording...';
    }catch{
      stream?.getTracks().forEach(t=>t.stop());
      label.textContent='Microphone unavailable. Upload an audio file instead.';
    }finally{button.disabled=false;}
  };
  app.querySelectorAll('.flow').forEach(form=>form.onsubmit=guarded(async()=>{
    const input=Object.fromEntries(new FormData(form));
    input.action=form.dataset.command;
    for(const key of ['team','enabled','approve'])if(key in input)input[key]=input[key]==='yes';
    if(form.elements.evidence)input.evidence=await encodeFiles([...form.elements.evidence.files]);
    const admin=state.user.role==='ADMIN';
    const invite=admin&&input.action==='invite';
    const result=await api(invite?'/api/users/invite':admin?'/api/manage':'/api/issues/'+encodeURIComponent(state.selectedIssueId)+'/actions',{method:invite?'POST':'PATCH',body:JSON.stringify(input)});
    if(invite)state.invitation={code:result.invitation,user:result.user};
    if(!await refreshAfterSave())return;
    if(!admin&&!result.issue)state.view='issues';
    state.notice='Changes saved.';state.error='';render();
  }));
}
window.addEventListener('pagehide',stopVoice);
