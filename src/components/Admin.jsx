import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { CRM_URL, BACKEND_URL } from '../config';
import { Lock, LogOut, RefreshCw, Search, Filter, Trash2, Edit3, Save, X, TrendingUp, Users, Calendar, Mail, MessageSquare, Send, KeyRound, Building2, Inbox, Eye, EyeOff } from 'lucide-react';
import AdminB2B from './AdminB2B';

const STATUSES = ['Новая', 'В работе', 'Ожидает оплаты', 'Оплачено', 'Закрыто', 'Отказ'];
const STATUS_COLORS = {
  'Новая': 'bg-brand-yellow text-brand-dark',
  'В работе': 'bg-brand-accent text-white',
  'Ожидает оплаты': 'bg-orange-400 text-white',
  'Оплачено': 'bg-brand-green text-brand-dark',
  'Закрыто': 'bg-gray-400 text-white',
  'Отказ': 'bg-red-400 text-white'
};

const STORAGE_KEY = 'sa_admin_password';

// Сайт пишет в начало заметок, откуда пришёл человек: «Из: Поиск Google, вход /gallup-test | …»
// (src/attribution.js). В списке заявок показываем это отдельной строкой.
const CAME_RE = /(?:^|\| )Из: ([^|]+?)\s*(?:\||$)/;
const cameOf = (notes) => (String(notes || '').match(CAME_RE) || [])[1] || '';
const restOf = (notes) => String(notes || '').replace(/(^|\| )Из: [^|]+?\s*(\| |$)/, '$1').replace(/\s*\|\s*$/, '').trim();

// Все запросы к CRM идут через POST: пароль в теле запроса, а не в адресной строке
function api(action, params = {}) {
  return apiPost({ type: action, ...params });
}

function apiPost(body) {
  return fetch(CRM_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
    redirect: 'follow'
  }).then(r => r.json());
}

export default function Admin() {
  const [password, setPassword] = useState(localStorage.getItem(STORAGE_KEY) || '');
  const [loggedIn, setLoggedIn] = useState(false);
  const [view, setView] = useState('leads'); // leads | b2b
  const [loginError, setLoginError] = useState('');
  const [loading, setLoading] = useState(false);

  const [leads, setLeads] = useState([]);
  const [stats, setStats] = useState(null);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [selected, setSelected] = useState(null);
  const [editingField, setEditingField] = useState(null);
  const [editValue, setEditValue] = useState('');

  // Отправка кодов Gallup из карточки заявки
  const [codesOpen, setCodesOpen] = useState(false);
  const [codesEmail, setCodesEmail] = useState('');
  const [codesName, setCodesName] = useState('');
  const [codesText, setCodesText] = useState('');
  const [codesStatus, setCodesStatus] = useState('idle'); // idle | sending | sent | error
  const [codesError, setCodesError] = useState('');

  const [passwordOpen, setPasswordOpen] = useState(false);

  // После смены пароля все следующие запросы идут уже с новым
  const onPasswordChanged = (pw) => {
    setPassword(pw);
    localStorage.setItem(STORAGE_KEY, pw);
  };

  const openCodesPanel = (lead) => {
    // Контакт бывает "email / телефон" — вытаскиваем email
    const emailMatch = String(lead.Контакт || '').match(/[^\s@\/]+@[^\s@\/]+\.[^\s@\/]+/);
    setCodesEmail(emailMatch ? emailMatch[0] : '');
    setCodesName(lead.Имя && lead.Имя !== '—' ? lead.Имя : '');
    setCodesText('');
    setCodesStatus('idle');
    setCodesError('');
    setCodesOpen(true);
  };

  const sendCodes = async () => {
    setCodesStatus('sending');
    setCodesError('');
    try {
      const resp = await fetch(`${BACKEND_URL}/send-codes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, email: codesEmail.trim(), name: codesName.trim(), codes: codesText })
      });
      const data = await resp.json();
      if (!data.ok) {
        setCodesStatus('error');
        setCodesError(data.error || 'Не удалось отправить');
        return;
      }
      setCodesStatus('sent');
      // Фиксируем факт отправки в заметках заявки
      const stamp = new Date().toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      const note = `${selected.Заметки ? selected.Заметки + ' | ' : ''}Коды отправлены ${stamp} → ${codesEmail.trim()}`;
      await apiPost({ type: 'admin_edit', password, row: selected._row, field: 'Заметки', value: note });
      setSelected({ ...selected, Заметки: note });
      loadLeads();
    } catch {
      setCodesStatus('error');
      setCodesError('Ошибка сети');
    }
  };

  useEffect(() => {
    if (password && !loggedIn) tryLogin(password, true);
  }, []);

  const tryLogin = async (pw, silent) => {
    setLoading(true);
    setLoginError('');
    const r = await api('admin_verify', { password: pw }).catch(() => ({ error: 'сеть' }));
    setLoading(false);
    if (r.success) {
      setLoggedIn(true);
      localStorage.setItem(STORAGE_KEY, pw);
      loadLeads(pw);
      loadStats(pw);
    } else if (!silent) {
      setLoginError(r.error || 'Ошибка входа');
      localStorage.removeItem(STORAGE_KEY);
    }
  };

  const logout = () => {
    setLoggedIn(false);
    setPassword('');
    localStorage.removeItem(STORAGE_KEY);
  };

  const loadLeads = async (pw = password) => {
    setLoading(true);
    const r = await api('admin_leads', { password: pw }).catch(() => ({ error: 'сеть' }));
    setLoading(false);
    if (r.success) setLeads(r.rows || []);
  };

  const loadStats = async (pw = password) => {
    const r = await api('admin_stats', { password: pw }).catch(() => null);
    if (r?.success) setStats(r.stats);
  };

  const updateField = async (row, field, value) => {
    setLoading(true);
    await apiPost({ type: 'admin_edit', password, row, field, value });
    setLoading(false);
    setEditingField(null);
    loadLeads();
  };

  const deleteLead = async (row) => {
    if (!confirm('Удалить эту заявку?')) return;
    setLoading(true);
    await apiPost({ type: 'admin_delete', password, row });
    setLoading(false);
    setSelected(null);
    loadLeads();
    loadStats();
  };

  const filtered = useMemo(() => {
    return leads.filter(l => {
      if (filterStatus !== 'all' && l.Статус !== filterStatus) return false;
      if (filterType !== 'all' && l.Тип !== filterType) return false;
      if (search) {
        const s = search.toLowerCase();
        return String(l.Имя || '').toLowerCase().includes(s)
          || String(l.Контакт || '').toLowerCase().includes(s)
          || String(l.Источник || '').toLowerCase().includes(s)
          || String(l.Заметки || '').toLowerCase().includes(s);
      }
      return true;
    });
  }, [leads, filterStatus, filterType, search]);

  const uniqueTypes = useMemo(() => {
    const set = new Set(leads.map(l => l.Тип).filter(Boolean));
    return Array.from(set);
  }, [leads]);

  if (!loggedIn) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-dark px-6">
        {/* Без анимации появления: framer-motion замирает на середине, если вкладка
            не в фокусе при загрузке, и форма входа остаётся полупрозрачной или невидимой. */}
        <form
          onSubmit={(e) => { e.preventDefault(); tryLogin(password); }}
          className="w-full max-w-md bg-white rounded-[2rem] p-8 md:p-10 shadow-2xl"
        >
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 bg-brand-yellow rounded-xl flex items-center justify-center text-brand-dark font-black italic">SA</div>
            <div>
              <div className="text-[10px] font-black uppercase tracking-[0.3em] text-brand-accent">Admin</div>
              <div className="text-xl font-black uppercase italic tracking-tighter text-brand-dark">Панель заявок</div>
            </div>
          </div>
          <label className="block text-xs font-black uppercase tracking-widest text-brand-dark/60 mb-2">Пароль</label>
          <div className="relative">
            <Lock size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="password"
              autoFocus
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Введите пароль администратора"
              className="w-full bg-brand-light border-2 border-transparent focus:border-brand-yellow rounded-2xl pl-12 pr-4 py-4 text-brand-dark placeholder:text-gray-400 focus:outline-none transition-colors"
            />
          </div>
          {loginError && <p className="text-red-500 text-sm mt-3">{loginError}</p>}
          <button
            type="submit"
            disabled={loading || !password}
            className="w-full mt-6 py-4 bg-brand-dark text-white rounded-2xl font-black uppercase tracking-widest hover:bg-brand-accent transition-colors shadow-xl disabled:opacity-60"
          >
            {loading ? 'Проверяю...' : 'Войти'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-brand-light">
      {/* Top bar */}
      <div className="bg-brand-dark text-white sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 shrink-0 bg-brand-yellow rounded-lg flex items-center justify-center text-brand-dark font-black italic">SA</div>
            <div className="hidden sm:block">
              <div className="text-[10px] font-black uppercase tracking-[0.3em] text-brand-yellow">Admin</div>
              <div className="text-sm font-black uppercase italic">CRM · Заявки</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex p-1 bg-white/10 rounded-xl mr-1">
              <button
                onClick={() => setView('leads')}
                className={`flex items-center gap-1.5 px-3 md:px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors ${view === 'leads' ? 'bg-brand-yellow text-brand-dark' : 'text-white/70 hover:text-white'}`}
              >
                <Inbox size={13} className="hidden sm:block" /> Заявки
              </button>
              <button
                onClick={() => setView('b2b')}
                className={`flex items-center gap-1.5 px-3 md:px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors ${view === 'b2b' ? 'bg-brand-yellow text-brand-dark' : 'text-white/70 hover:text-white'}`}
              >
                <Building2 size={13} className="hidden sm:block" /> B2B
              </button>
            </div>
            {view === 'leads' && (
              <button onClick={() => { loadLeads(); loadStats(); }} title="Обновить" aria-label="Обновить" className="p-2.5 bg-white/10 hover:bg-white/20 rounded-xl transition-colors">
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </button>
            )}
            <button
              onClick={() => setPasswordOpen(true)}
              title="Сменить пароль"
              aria-label="Сменить пароль"
              className="p-2.5 bg-white/10 hover:bg-white/20 rounded-xl transition-colors"
            >
              <KeyRound size={16} />
            </button>
            <button onClick={logout} title="Выйти" className="flex items-center gap-2 px-3 sm:px-4 py-2.5 bg-white/10 hover:bg-white/20 rounded-xl text-xs font-black uppercase tracking-widest transition-colors">
              <LogOut size={14} /> <span className="hidden sm:inline">Выйти</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 md:px-8 py-6 md:py-10">
        {view === 'b2b' ? (
          <AdminB2B password={password} />
        ) : (
        <>
        {/* Stats */}
        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-6 md:mb-8">
            <StatCard icon={<TrendingUp size={16} />} label="Всего" value={stats.total} color="bg-brand-dark text-white" />
            <StatCard icon={<Calendar size={16} />} label="За 7 дней" value={stats.last7days} color="bg-brand-accent text-white" />
            <StatCard icon={<Calendar size={16} />} label="За 30 дней" value={stats.last30days} color="bg-brand-green text-brand-dark" />
            <StatCard icon={<Users size={16} />} label="Новых" value={stats.byStatus?.['Новая'] || 0} color="bg-brand-yellow text-brand-dark" />
          </div>
        )}

        {/* Filters */}
        <div className="bg-white rounded-2xl p-4 mb-4 flex flex-col md:flex-row gap-3">
          <div className="flex-grow relative">
            <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Поиск по имени, контакту, источнику…"
              className="w-full bg-brand-light border-2 border-transparent focus:border-brand-yellow rounded-xl pl-11 pr-4 py-3 text-brand-dark placeholder:text-gray-400 focus:outline-none transition-colors text-sm"
            />
          </div>
          <select
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value)}
            className="bg-brand-light border-2 border-transparent focus:border-brand-yellow rounded-xl px-4 py-3 text-sm font-bold text-brand-dark focus:outline-none"
          >
            <option value="all">Все статусы</option>
            {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select
            value={filterType}
            onChange={e => setFilterType(e.target.value)}
            className="bg-brand-light border-2 border-transparent focus:border-brand-yellow rounded-xl px-4 py-3 text-sm font-bold text-brand-dark focus:outline-none"
          >
            <option value="all">Все типы</option>
            {uniqueTypes.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>

        {/* Leads list */}
        <div className="space-y-2">
          {filtered.length === 0 && (
            <div className="bg-white rounded-2xl p-12 text-center text-gray-400 font-medium">
              {leads.length === 0 ? 'Пока нет заявок' : 'Ничего не найдено под фильтры'}
            </div>
          )}
          {filtered.map(l => (
            <div
              key={l._row}
              className="bg-white rounded-2xl p-4 md:p-5 hover:shadow-md transition-shadow cursor-pointer"
              onClick={() => { setSelected(l); setCodesOpen(false); }}
            >
              <div className="flex flex-col md:flex-row md:items-center gap-3">
                <div className="flex-grow min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${STATUS_COLORS[l.Статус] || 'bg-gray-200 text-gray-600'}`}>
                      {l.Статус || '—'}
                    </span>
                    <span className="text-[10px] font-black uppercase tracking-widest text-brand-dark/50">{l.Тип || '—'}</span>
                    <span className="text-[10px] text-gray-400">{l.Дата || ''}</span>
                  </div>
                  <div className="font-black text-brand-dark truncate">{l.Имя || '—'}</div>
                  <div className="text-sm text-gray-500 truncate flex items-center gap-2">
                    {String(l.Контакт ?? '').includes('@') ? <Mail size={12} /> : <MessageSquare size={12} />}
                    {l.Контакт || '—'}
                  </div>
                </div>
                <div className="text-xs text-gray-400 md:text-right">
                  {l.Источник && <div className="italic truncate">{l.Источник}</div>}
                  {cameOf(l.Заметки) && <div className="font-bold text-brand-dark/70 truncate max-w-xs" title="Откуда человек пришёл на сайт">↪ {cameOf(l.Заметки)}</div>}
                  {restOf(l.Заметки) && <div className="italic text-gray-500 truncate max-w-xs">💬 {restOf(l.Заметки).substring(0, 40)}{restOf(l.Заметки).length > 40 ? '…' : ''}</div>}
                </div>
              </div>
            </div>
          ))}
        </div>
        </>
        )}
      </div>

      {passwordOpen && (
        <ChangePassword onClose={() => setPasswordOpen(false)} onChanged={onPasswordChanged} />
      )}

      {/* Details modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-6">
          <div className="absolute inset-0 bg-brand-dark/70 backdrop-blur-sm" onClick={() => { setSelected(null); setEditingField(null); }} />
          {/* Без анимации выезда: если она не доигрывает, панель остаётся за краем экрана
              и пользователь видит пустоту вместо карточки заявки. */}
          <div
            className="relative w-full md:max-w-2xl md:max-h-[85vh] bg-white rounded-t-[2rem] md:rounded-[2rem] shadow-2xl overflow-y-auto"
          >
            <div className="sticky top-0 bg-white border-b border-brand-light p-4 md:p-6 flex items-center justify-between z-10">
              <div>
                <div className="text-[10px] font-black uppercase tracking-[0.3em] text-brand-accent">Заявка</div>
                <div className="text-lg font-black uppercase italic tracking-tighter text-brand-dark">{selected.Имя || '—'}</div>
              </div>
              <button onClick={() => { setSelected(null); setEditingField(null); }} className="p-2 bg-brand-light hover:bg-gray-200 rounded-full">
                <X size={20} />
              </button>
            </div>
            <div className="p-4 md:p-6 space-y-4">
              <FieldRow label="Дата" value={selected.Дата} />
              <FieldRow label="Тип" value={selected.Тип} />
              <FieldRow label="Контакт" value={selected.Контакт} />
              <FieldRow label="Источник" value={selected.Источник} />

              {/* Status dropdown */}
              <div>
                <div className="text-[10px] font-black uppercase tracking-widest text-brand-dark/50 mb-2">Статус</div>
                <select
                  value={selected.Статус || 'Новая'}
                  onChange={e => {
                    updateField(selected._row, 'Статус', e.target.value);
                    setSelected({ ...selected, Статус: e.target.value });
                  }}
                  className="w-full bg-brand-light border-2 border-transparent focus:border-brand-yellow rounded-xl px-4 py-3 text-brand-dark font-bold focus:outline-none"
                >
                  {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              {/* Responsible */}
              <EditableField
                label="Ответственный"
                value={selected.Ответственный}
                onSave={(v) => { updateField(selected._row, 'Ответственный', v); setSelected({ ...selected, Ответственный: v }); }}
                editing={editingField === 'Ответственный'}
                setEditing={() => setEditingField('Ответственный')}
                editValue={editValue}
                setEditValue={setEditValue}
                cancel={() => setEditingField(null)}
              />

              {/* Notes */}
              <EditableField
                label="Заметки"
                value={selected.Заметки}
                onSave={(v) => { updateField(selected._row, 'Заметки', v); setSelected({ ...selected, Заметки: v }); }}
                editing={editingField === 'Заметки'}
                setEditing={() => setEditingField('Заметки')}
                editValue={editValue}
                setEditValue={setEditValue}
                cancel={() => setEditingField(null)}
                multiline
              />

              {selected['Метапрограммы (JSON)'] && (
                <div>
                  <div className="text-[10px] font-black uppercase tracking-widest text-brand-dark/50 mb-2">Метапрограммы</div>
                  <div className="bg-brand-light rounded-xl p-3 text-xs font-mono whitespace-pre-wrap overflow-x-auto">
                    {(() => {
                      try {
                        return JSON.stringify(JSON.parse(selected['Метапрограммы (JSON)']), null, 2);
                      } catch {
                        return selected['Метапрограммы (JSON)'];
                      }
                    })()}
                  </div>
                </div>
              )}

              {/* Отправка кодов Gallup */}
              <div className="pt-4 border-t border-brand-light">
                {!codesOpen ? (
                  <button
                    onClick={() => openCodesPanel(selected)}
                    className="w-full flex items-center justify-center gap-2 py-3.5 bg-brand-dark hover:bg-brand-accent text-white rounded-xl font-black uppercase tracking-widest text-xs transition-colors"
                  >
                    <KeyRound size={14} /> Отправить коды Gallup
                  </button>
                ) : (
                  <div className="bg-brand-light rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-[10px] font-black uppercase tracking-widest text-brand-dark/60">Отправка кодов Gallup</div>
                      <button onClick={() => setCodesOpen(false)} className="p-1 text-gray-400 hover:text-brand-dark"><X size={16} /></button>
                    </div>
                    {codesStatus === 'sent' ? (
                      <div className="py-4 text-center">
                        <div className="text-brand-green font-black uppercase tracking-widest text-sm mb-1">✓ Отправлено</div>
                        <div className="text-xs text-gray-500">Письмо с кодами ушло на {codesEmail}</div>
                      </div>
                    ) : (
                      <>
                        <input
                          type="email"
                          value={codesEmail}
                          onChange={e => setCodesEmail(e.target.value)}
                          placeholder="Email клиента *"
                          className="w-full bg-white border-2 border-transparent focus:border-brand-yellow rounded-xl px-4 py-3 text-sm text-brand-dark focus:outline-none"
                        />
                        <input
                          value={codesName}
                          onChange={e => setCodesName(e.target.value)}
                          placeholder="Имя клиента (для обращения в письме)"
                          className="w-full bg-white border-2 border-transparent focus:border-brand-yellow rounded-xl px-4 py-3 text-sm text-brand-dark focus:outline-none"
                        />
                        <textarea
                          value={codesText}
                          onChange={e => setCodesText(e.target.value)}
                          rows={3}
                          placeholder={'Коды доступа — по одному в строке\nНапример:\nABCD-EFGH-IJKL'}
                          className="w-full bg-white border-2 border-transparent focus:border-brand-yellow rounded-xl px-4 py-3 text-sm font-mono text-brand-dark focus:outline-none"
                        />
                        {codesError && <div className="text-xs font-bold text-red-500">{codesError}</div>}
                        <button
                          onClick={sendCodes}
                          disabled={codesStatus === 'sending' || !codesEmail.trim() || !codesText.trim()}
                          className="w-full flex items-center justify-center gap-2 py-3 bg-brand-accent hover:bg-brand-dark text-white rounded-xl font-black uppercase tracking-widest text-xs transition-colors disabled:opacity-50"
                        >
                          <Send size={14} /> {codesStatus === 'sending' ? 'Отправляю…' : 'Отправить письмо с кодами'}
                        </button>
                        <div className="text-[10px] text-gray-400 leading-relaxed">
                          Клиент получит брендовое письмо с {'кодом(ами)'} и инструкцией по активации на gallup.com/access. Факт отправки запишется в заметки заявки.
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-brand-light flex gap-3">
                <button
                  onClick={() => deleteLead(selected._row)}
                  className="flex-1 flex items-center justify-center gap-2 py-3 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl font-black uppercase tracking-widest text-xs"
                >
                  <Trash2 size={14} /> Удалить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Правила нового пароля. Знак из списка обязателен не только ради стойкости: пароль лежит
// в ячейке таблицы, и строку вроде «12345678» или «12-nov-2026» таблица превратила бы
// в число или дату, после чего вход перестал бы работать. Знаки < > { } сервер вырезает.
function passwordProblem(pw) {
  if (pw.length < 8) return 'Пароль должен быть не короче 8 символов';
  if (pw.length > 100) return 'Пароль должен быть не длиннее 100 символов';
  if (/\s/.test(pw)) return 'В пароле не должно быть пробелов';
  if (/[<>{}]/.test(pw)) return 'В пароле не должно быть знаков < > { }';
  if (pw.startsWith("'")) return 'Пароль не должен начинаться с апострофа';
  if (!/[A-Za-zА-Яа-яЁё]/.test(pw)) return 'Добавьте в пароль хотя бы одну букву';
  if (!/\d/.test(pw)) return 'Добавьте в пароль хотя бы одну цифру';
  if (!/[!?_*#&~^]/.test(pw)) return 'Добавьте в пароль хотя бы один из знаков ! ? _ * # & ~ ^';
  return '';
}

function ChangePassword({ onClose, onChanged }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const problem = passwordProblem(next)
      || (next !== again ? 'Новый пароль и его повтор не совпадают' : '')
      || (next === current ? 'Новый пароль совпадает с текущим' : '');
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError('');
    const r = await apiPost({ type: 'admin_change_password', oldPassword: current, newPassword: next })
      .catch(() => ({ error: 'Нет связи с сервером. Пароль, скорее всего, не изменён: попробуйте ещё раз.' }));
    if (!r.success) {
      setBusy(false);
      setError(r.error === 'Старый пароль неверный' ? 'Текущий пароль введён неверно' : (r.error || 'Не удалось сменить пароль'));
      return;
    }
    onChanged(next);
    // Контрольный вход: убеждаемся, что в таблицу записалось ровно то, что введено
    const check = await apiPost({ type: 'admin_verify', password: next }).catch(() => null);
    setBusy(false);
    if (check && !check.success) {
      setError('Пароль записан, но проверочный вход с ним не прошёл. Откройте таблицу CRM, лист «_Настройки», и впишите пароль в ячейку B2 вручную.');
      return;
    }
    setDone(true);
  };

  const field = 'w-full bg-brand-light border-2 border-transparent focus:border-brand-yellow rounded-xl px-4 py-3 text-sm text-brand-dark placeholder:text-gray-400 focus:outline-none transition-colors';
  const label = 'block text-[10px] font-black uppercase tracking-widest text-brand-dark/60 mb-1.5';
  const type = show ? 'text' : 'password';

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-6">
      <div className="absolute inset-0 bg-brand-dark/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full md:max-w-md max-h-[90vh] bg-white rounded-t-[2rem] md:rounded-[2rem] shadow-2xl overflow-y-auto">
        <div className="border-b border-brand-light p-4 md:p-6 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-black uppercase tracking-[0.3em] text-brand-accent">Админка</div>
            <div className="text-lg font-black uppercase italic tracking-tighter text-brand-dark">Смена пароля</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="p-2 bg-brand-light hover:bg-gray-200 rounded-full">
            <X size={20} />
          </button>
        </div>

        {done ? (
          <div className="p-4 md:p-6">
            <div className="text-brand-green font-black uppercase tracking-widest text-sm mb-2">✓ Пароль изменён</div>
            <p className="text-sm text-gray-600 leading-relaxed">
              Здесь вы остаётесь в админке. На других устройствах и у коллег она попросит войти заново, уже с новым паролем.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full mt-5 py-3.5 bg-brand-dark hover:bg-brand-accent text-white rounded-xl font-black uppercase tracking-widest text-xs transition-colors"
            >
              Готово
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="p-4 md:p-6 space-y-4">
            <div>
              <label htmlFor="pw-current" className={label}>Текущий пароль</label>
              <input id="pw-current" type={type} autoFocus autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)} className={field} />
            </div>
            <div>
              <label htmlFor="pw-next" className={label}>Новый пароль</label>
              <input id="pw-next" type={type} autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} className={field} />
              <div className="text-[11px] text-gray-500 leading-relaxed mt-1.5">
                От 8 символов, без пробелов: буквы, хотя бы одна цифра и один из знаков ! ? _ * # & ~ ^
              </div>
            </div>
            <div>
              <label htmlFor="pw-again" className={label}>Новый пароль ещё раз</label>
              <input id="pw-again" type={type} autoComplete="new-password" value={again} onChange={e => setAgain(e.target.value)} className={field} />
            </div>
            <button
              type="button"
              onClick={() => setShow(!show)}
              className="flex items-center gap-2 text-xs font-bold text-brand-dark/60 hover:text-brand-dark"
            >
              {show ? <EyeOff size={14} /> : <Eye size={14} />} {show ? 'Скрыть пароли' : 'Показать пароли'}
            </button>
            {error && <div role="alert" className="text-sm font-bold text-red-500 leading-snug">{error}</div>}
            <button
              type="submit"
              disabled={busy || !current || !next || !again}
              className="w-full py-3.5 bg-brand-dark hover:bg-brand-accent text-white rounded-xl font-black uppercase tracking-widest text-xs transition-colors disabled:opacity-50"
            >
              {busy ? 'Меняю…' : 'Сменить пароль'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

function StatCard({ icon, label, value, color }) {
  return (
    <div className={`rounded-2xl p-4 ${color}`}>
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] font-black uppercase tracking-widest opacity-70">{label}</span>
        {icon}
      </div>
      <div className="text-3xl font-black italic tracking-tight">{value}</div>
    </div>
  );
}

function FieldRow({ label, value }) {
  return (
    <div>
      <div className="text-[10px] font-black uppercase tracking-widest text-brand-dark/50 mb-1">{label}</div>
      <div className="text-sm text-brand-dark font-medium break-all">{value || '—'}</div>
    </div>
  );
}

function EditableField({ label, value, onSave, editing, setEditing, editValue, setEditValue, cancel, multiline }) {
  return (
    <div>
      <div className="text-[10px] font-black uppercase tracking-widest text-brand-dark/50 mb-2 flex items-center justify-between">
        {label}
        {!editing && (
          <button onClick={() => { setEditValue(value || ''); setEditing(); }} className="text-brand-accent hover:text-brand-dark">
            <Edit3 size={12} />
          </button>
        )}
      </div>
      {editing ? (
        <div className="flex gap-2">
          {multiline ? (
            <textarea
              value={editValue}
              onChange={e => setEditValue(e.target.value)}
              rows={3}
              className="flex-grow bg-brand-light border-2 border-brand-yellow rounded-xl px-3 py-2 text-sm text-brand-dark focus:outline-none"
            />
          ) : (
            <input
              value={editValue}
              onChange={e => setEditValue(e.target.value)}
              className="flex-grow bg-brand-light border-2 border-brand-yellow rounded-xl px-3 py-2 text-sm text-brand-dark focus:outline-none"
            />
          )}
          <button onClick={() => onSave(editValue)} className="px-3 bg-brand-dark text-white rounded-xl">
            <Save size={14} />
          </button>
          <button onClick={cancel} className="px-3 bg-brand-light text-brand-dark rounded-xl">
            <X size={14} />
          </button>
        </div>
      ) : (
        <div className="text-sm text-brand-dark font-medium bg-brand-light rounded-xl p-3 min-h-[44px]">
          {value || <span className="text-gray-400 italic">—</span>}
        </div>
      )}
    </div>
  );
}
