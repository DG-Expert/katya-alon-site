(() => {
  const login = document.getElementById('login-view');
  const dashboard = document.getElementById('dashboard-view');
  const secret = document.getElementById('secret');
  const logout = document.getElementById('logout');
  const originalFetch = window.fetch.bind(window);
  const showLogin = () => {
    dashboard.hidden = true;
    dashboard.style.setProperty('display', 'none', 'important');
    login.hidden = false;
    login.style.removeProperty('display');
    secret.focus();
  };
  const normalizeDashboard = () => {
    if (login.hidden && !dashboard.hidden) {
      login.style.setProperty('display', 'none', 'important');
      dashboard.style.removeProperty('display');
      secret.value = '';
    }
  };
  window.fetch = async (...args) => {
    const response = await originalFetch(...args);
    const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
    if (response.status === 401 && !url.endsWith('/api/login')) showLogin();
    return response;
  };
  logout.addEventListener('click', showLogin, true);
  new MutationObserver(normalizeDashboard).observe(login, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(normalizeDashboard).observe(dashboard, { attributes: true, attributeFilter: ['hidden'] });
  showLogin();
})();
