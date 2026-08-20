/**
 * auth.js — powers both login.html and register.html
 */
document.addEventListener('DOMContentLoaded', () => {
  if (Session.isLoggedIn()) {
    window.location.href = Session.isAdmin() ? '/pages/admin.html' : '/pages/dashboard.html';
    return;
  }

  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');

  if (loginForm) loginForm.addEventListener('submit', handleLogin);
  if (registerForm) registerForm.addEventListener('submit', handleRegister);
});

function showMsg(text, tone) {
  const box = document.getElementById('formMsg');
  if (!box) return;
  box.textContent = text;
  box.className = `form-msg show ${tone}`;
}

function setLoading(btn, loading, label) {
  btn.disabled = loading;
  btn.textContent = loading ? 'Please wait…' : label;
}

async function handleLogin(e) {
  e.preventDefault();
  const btn = document.getElementById('submitBtn');
  setLoading(btn, true, 'Log In →');

  try {
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const { token, user } = await Api.login({ email, password });
    Session.save(token, user);
    showMsg(`Welcome back, ${user.name.split(' ')[0]}. Redirecting…`, 'success');
    setTimeout(() => {
      window.location.href = user.role === 'admin' || user.role === 'responder' ? '/pages/admin.html' : '/pages/dashboard.html';
    }, 500);
  } catch (err) {
    showMsg(err.message, 'error');
    setLoading(btn, false, 'Log In →');
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const btn = document.getElementById('submitBtn');
  setLoading(btn, true, 'Create Account →');

  try {
    const payload = {
      name: document.getElementById('name').value.trim(),
      email: document.getElementById('email').value.trim(),
      phone: document.getElementById('phone').value.trim(),
      password: document.getElementById('password').value,
    };
    const { token, user } = await Api.register(payload);
    Session.save(token, user);
    showMsg('Account created. Redirecting to your dashboard…', 'success');
    setTimeout(() => { window.location.href = '/pages/dashboard.html'; }, 500);
  } catch (err) {
    showMsg(err.message, 'error');
    setLoading(btn, false, 'Create Account →');
  }
}
