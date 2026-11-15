(() => {
    'use strict';

    const STORAGE_KEY = 'moneysplit-data-v1';
    const allocationKeys = ['growth', 'stability', 'essentials', 'rewards'];
    const accountPurposes = {
        growth: 'Crecimiento e inversión',
        stability: 'Estabilidad',
        essentials: 'Gastos esenciales',
        rewards: 'Recompensas',
        free: 'Saldo libre'
    };
    const accountTypes = ['Cuenta líquida', 'Cajita de ahorro', 'Inversión', 'Otra'];
    const defaultAccounts = [
        { id: 'mp-stability', institution: 'Mercado Pago', name: 'Saldo para estabilidad', type: 'Cuenta líquida', purpose: 'stability', allocation: 25, annualRate: 0, openingBalance: 0 },
        { id: 'mp-rewards', institution: 'Mercado Pago', name: 'Recompensas', type: 'Cuenta líquida', purpose: 'rewards', allocation: 10, annualRate: 0, openingBalance: 0 },
        { id: 'nu-investment', institution: 'Nu', name: 'Cajita · Inversiones', type: 'Cajita de ahorro', purpose: 'growth', allocation: 40, annualRate: 13, openingBalance: 0 },
        { id: 'nu-free', institution: 'Nu', name: 'Saldo libre', type: 'Cuenta líquida', purpose: 'free', allocation: 25, annualRate: 0, openingBalance: 0 }
    ];
    const defaultSingleAccount = {
        id: 'single-account',
        institution: 'Mi cuenta',
        name: 'Cuenta principal',
        type: 'Cuenta líquida',
        purpose: 'free',
        allocation: 100,
        annualRate: 0,
        openingBalance: 0
    };
    const categoryInfo = {
        growth: { label: 'Crecimiento', color: 'green', description: 'Inversión y aprendizaje' },
        stability: { label: 'Estabilidad', color: 'blue', description: 'Fondo de emergencia' },
        essentials: { label: 'Esenciales', color: 'orange', description: 'Lo que necesitas' },
        rewards: { label: 'Recompensas', color: 'purple', description: 'Disfruta sin culpa' }
    };
    const builtInMethods = [
        {
            id: 'one-percent',
            name: 'Regla del 1%',
            subtitle: 'Un balance entre presente y futuro',
            description: 'Distribuye tus ingresos entre crecimiento, fondo de emergencia, gastos esenciales y recompensas.',
            allocations: { growth: 25, stability: 15, essentials: 50, rewards: 10 },
            featured: true,
            tag: 'RECOMENDADO'
        },
        {
            id: '503020',
            name: 'Regla 50/30/20',
            subtitle: 'Un punto de partida sencillo',
            description: 'Destina 50% a necesidades, 30% a deseos y 20% a ahorro o metas financieras.',
            allocations: { essentials: 50, rewards: 30, growth: 20 }
        },
        {
            id: 'pay-yourself-first',
            name: 'Págate primero',
            subtitle: 'Ahorra antes de gastar',
            description: 'Aparta una parte para tus metas al recibir ingresos y organiza tus gastos con lo restante.',
            allocations: { growth: 20, stability: 10, essentials: 60, rewards: 10 }
        },
        {
            id: 'zero-based',
            name: 'Presupuesto base cero',
            subtitle: 'Asigna una tarea a cada peso',
            description: 'Planea cada peso de tus ingresos hasta que ingresos menos gastos planificados sea igual a cero.',
            allocations: { growth: 20, stability: 20, essentials: 50, rewards: 10 }
        }
    ];
    const initialData = {
        income: '',
        currency: 'MXN',
        theme: 'dark',
        activeMethod: 'one-percent',
        customMethods: [],
        history: [],
        accountMode: 'multiple',
        accounts: defaultAccounts.map(account => ({ ...account })),
        singleAccount: { ...defaultSingleAccount },
        updatedAt: 0
    };
    let data = loadData();
    let toastTimer;

    const incomeInput = document.getElementById('income-input');
    const currencySelect = document.getElementById('currency-select');
    const allocationList = document.getElementById('allocation-list');
    const accountGrid = document.getElementById('account-grid');
    const methodGrid = document.getElementById('method-grid');
    const drawer = document.getElementById('side-drawer');
    const drawerToggle = document.getElementById('menu-toggle');
    const backdrop = document.getElementById('drawer-backdrop');
    const toast = document.getElementById('toast');

    function loadData() {
        try {
            const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
            return normalizeData(parsed);
        } catch (error) {
            console.error('No se pudieron leer los datos guardados de MoneySplit.', error);
            return normalizeData({});
        }
    }

    function normalizeData(parsed) {
        try {
            const saved = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
            const customMethods = Array.isArray(saved.customMethods) ? saved.customMethods.filter(isValidCustomMethod) : [];
            const availableMethods = [...builtInMethods, ...customMethods];
            const history = Array.isArray(saved.history)
                ? saved.history.map(entry => normalizeHistoryEntry(entry, availableMethods)).filter(Boolean).slice(0, 50)
                : [];
            const allowedMethods = new Set([...builtInMethods, ...customMethods].map(method => method.id));
            const savedIncome = Number(saved.income);
            const hasSavedIncome = typeof saved.income === 'string' || typeof saved.income === 'number';
            const accounts = Array.isArray(saved.accounts) ? saved.accounts.filter(isValidAccount) : defaultAccounts.map(account => ({ ...account }));
            const singleAccount = isValidAccount(saved.singleAccount) ? { ...saved.singleAccount } : { ...defaultSingleAccount };
            return {
                ...initialData,
                income: hasSavedIncome && saved.income !== '' && Number.isFinite(savedIncome) && savedIncome >= 0 ? String(savedIncome) : '',
                currency: ['MXN', 'USD', 'EUR'].includes(saved.currency) ? saved.currency : initialData.currency,
                theme: saved.theme === 'light' ? 'light' : 'dark',
                activeMethod: allowedMethods.has(saved.activeMethod) ? saved.activeMethod : initialData.activeMethod,
                accountMode: saved.accountMode === 'single' ? 'single' : 'multiple',
                accounts: accounts.length ? accounts.map(account => ({ ...account })) : defaultAccounts.map(account => ({ ...account })),
                singleAccount,
                updatedAt: Number.isFinite(saved.updatedAt) && saved.updatedAt >= 0 ? saved.updatedAt : 0,
                customMethods,
                history
            };
        } catch (error) {
            console.error('No se pudieron validar los datos de MoneySplit.', error);
            return { ...initialData, accounts: defaultAccounts.map(account => ({ ...account })), singleAccount: { ...defaultSingleAccount } };
        }
    }

    function isValidAccount(account) {
        return Boolean(account && typeof account === 'object' && typeof account.id === 'string'
            && typeof account.institution === 'string' && account.institution.length <= 48
            && typeof account.name === 'string' && account.name.length <= 48
            && accountTypes.includes(account.type) && Object.hasOwn(accountPurposes, account.purpose)
            && Number.isFinite(account.allocation) && account.allocation >= 0 && account.allocation <= 100
            && Number.isFinite(account.annualRate) && account.annualRate >= 0 && account.annualRate <= 100
            && Number.isFinite(account.openingBalance) && account.openingBalance >= 0);
    }

    function isValidCustomMethod(method) {
        return Boolean(method && typeof method.id === 'string' && typeof method.name === 'string'
            && isValidAllocations(method.allocations)
            && allocationTotal(method.allocations) === 100);
    }

    function isValidHistoryEntry(entry) {
        return Boolean(entry && Number.isFinite(entry.income) && entry.income >= 0
            && typeof entry.date === 'string' && typeof entry.methodName === 'string'
            && ['MXN', 'USD', 'EUR'].includes(entry.currency)
            && isValidAllocations(entry.allocations)
            && allocationTotal(entry.allocations) === 100);
    }

    function normalizeHistoryEntry(entry, methods) {
        if (!entry || !Number.isFinite(entry.income) || entry.income < 0
            || typeof entry.date !== 'string' || typeof entry.methodName !== 'string') return null;
        if (isValidHistoryEntry(entry)) return entry;
        const method = methods.find(item => item.id === entry.methodId) || builtInMethods[0];
        return {
            ...entry,
            currency: ['MXN', 'USD', 'EUR'].includes(entry.currency) ? entry.currency : 'MXN',
            allocations: isValidAllocations(entry.allocations) ? entry.allocations : { ...method.allocations }
        };
    }

    function isValidAllocations(allocations) {
        return Boolean(allocations && typeof allocations === 'object' && !Array.isArray(allocations)
            && Object.keys(allocations).length === allocationKeys.length
            && allocationKeys.every(key => Number.isInteger(allocations[key]) && allocations[key] >= 0 && allocations[key] <= 100));
    }

    function allocationTotal(allocations) {
        return Object.values(allocations).reduce((sum, value) => sum + (Number(value) || 0), 0);
    }

    function escapeHTML(value) {
        return String(value).replace(/[&<>"']/g, character => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[character]);
    }

    function saveData(notifyCloud = true) {
        try {
            if (notifyCloud) data.updatedAt = Date.now();
            localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
            if (notifyCloud) {
                window.dispatchEvent(new CustomEvent('moneysplit:data-changed', { detail: { ...data } }));
            }
            return true;
        } catch (error) {
            console.error('No se pudieron guardar los datos de MoneySplit.', error);
            showToast('No se pudieron guardar los cambios. Revisa el almacenamiento de tu navegador.');
            return false;
        }
    }

    function getMethods() {
        return [...builtInMethods, ...data.customMethods];
    }

    function activeMethod() {
        return getMethods().find(method => method.id === data.activeMethod) || builtInMethods[0];
    }

    function formatMoney(amount, currency = data.currency) {
        return new Intl.NumberFormat('es-MX', {
            style: 'currency',
            currency,
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(Number.isFinite(amount) ? amount : 0);
    }

    function showToast(message) {
        toast.textContent = message;
        toast.classList.add('visible');
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 3200);
    }

    function renderAllocations() {
        const method = activeMethod();
        const income = Math.max(0, Number(data.income) || 0);
        document.getElementById('active-method-label').textContent = method.name;
        allocationList.replaceChildren();

        Object.entries(method.allocations).forEach(([key, percentage]) => {
            const info = categoryInfo[key];
            if (!info) return;
            const row = document.createElement('div');
            row.className = 'allocation-row';
            const amount = income * percentage / 100;
            row.innerHTML = `<span class="allocation-dot ${info.color}"></span>
                <span class="allocation-name"><strong>${info.label}</strong><small>${info.description}</small></span>
                <span class="allocation-percent">${percentage}%</span>
                <strong class="allocation-amount">${formatMoney(amount)}</strong>`;
            allocationList.append(row);
        });

        document.getElementById('distribution-total').textContent = income ? formatMoney(income) : '—';
        renderTransfers(income);
    }

    function renderTransfers(income) {
        const accounts = data.accountMode === 'single'
            ? [{ ...data.singleAccount, allocation: 100 }]
            : data.accounts;
        const assignedPercentage = accounts.reduce((total, account) => total + account.allocation, 0);
        const unassignedPercentage = 100 - assignedPercentage;
        const allocationStatus = document.getElementById('account-allocation-status');
        const statusText = data.accountMode === 'single'
            ? 'Cuenta única · 100% del ingreso'
            : Math.abs(unassignedPercentage) < 0.001
                ? '100% del ingreso asignado'
                : unassignedPercentage > 0
                    ? `${unassignedPercentage.toFixed(1)}% del ingreso aún sin asignar`
                    : `Asignación excedida por ${Math.abs(unassignedPercentage).toFixed(1)}%`;
        allocationStatus.textContent = statusText;
        allocationStatus.classList.toggle('is-balanced', Math.abs(unassignedPercentage) < 0.001);
        allocationStatus.classList.toggle('is-unbalanced', Math.abs(unassignedPercentage) >= 0.001);

        const groups = new Map();
        accounts.forEach(account => {
            if (!groups.has(account.institution)) groups.set(account.institution, []);
            groups.get(account.institution).push(account);
        });
        accountGrid.replaceChildren();
        groups.forEach((items, institution) => {
            const institutionTotal = items.reduce((total, account) => total + account.allocation, 0);
            const card = document.createElement('article');
            card.className = 'account-card';
            const details = items.map(account => {
                const share = institutionTotal ? (account.allocation / institutionTotal * 100).toFixed(1) : '0.0';
                const transfer = income * account.allocation / 100;
                const principal = transfer + account.openingBalance;
                const projectedBalance = principal * (1 + account.annualRate / 100);
                const estimatedYield = projectedBalance - principal;
                return `<div class="transfer-row"><span class="transfer-account-label"><strong>${escapeHTML(account.name)}</strong><small>${escapeHTML(account.type)} · ${escapeHTML(accountPurposes[account.purpose])} · ${share}% de ${escapeHTML(institution)}</small></span><span class="transfer-value"><small>${account.allocation}%</small><strong>${formatMoney(transfer)}</strong></span><span class="account-yield"><small>${account.annualRate.toFixed(2)}% anual</small><strong>${formatMoney(projectedBalance)}</strong><small>Proyección 12 meses · +${formatMoney(estimatedYield)}</small></span></div>`;
            }).join('');
            card.innerHTML = `<div class="account-header"><span class="account-logo">${escapeHTML(institution.slice(0, 2).toUpperCase())}</span><div><h3>${escapeHTML(institution)}</h3><span>${institutionTotal.toFixed(1)}% del ingreso</span></div><strong class="account-total">${formatMoney(income * institutionTotal / 100)}</strong></div><div class="transfer-rows">${details}</div>`;
            accountGrid.append(card);
        });
    }

    function renderAccountSettings() {
        const singleMode = data.accountMode === 'single';
        document.querySelectorAll('.mode-option').forEach(button => {
            const selected = button.dataset.accountMode === data.accountMode;
            button.classList.toggle('active', selected);
            button.setAttribute('aria-pressed', String(selected));
        });
        const accountsList = document.getElementById('accounts-list');
        const accounts = singleMode ? [data.singleAccount] : data.accounts;
        accountsList.replaceChildren();
        accounts.forEach((account, index) => {
            const editor = document.createElement('article');
            editor.className = 'account-editor';
            editor.dataset.accountIndex = String(index);
            editor.dataset.accountKind = singleMode ? 'single' : 'multiple';
            const numberField = (field, label, value, options = {}) => `<label>${label}<input type="number" min="${options.min ?? 0}" max="${options.max ?? 1000000000}" step="${options.step ?? '0.01'}" value="${value}" data-account-field="${field}"></label>`;
            const selectField = (field, label, selected, values) => `<label>${label}<select data-account-field="${field}">${values.map(([value, name]) => `<option value="${value}" ${selected === value ? 'selected' : ''}>${escapeHTML(name)}</option>`).join('')}</select></label>`;
            const types = accountTypes.map(type => [type, type]);
            const purposes = Object.entries(accountPurposes);
            editor.innerHTML = `<div class="account-editor-title"><span class="account-editor-icon">${singleMode ? '◉' : String(index + 1).padStart(2, '0')}</span><div><strong>${singleMode ? 'Tu cuenta principal' : 'Destino de transferencia'}</strong><small>${singleMode ? 'Todo tu ingreso se administra aquí.' : 'Configura dónde y cómo se conserva este porcentaje.'}</small></div>${!singleMode && data.accounts.length > 1 ? '<button class="remove-account" type="button" aria-label="Eliminar cuenta">×</button>' : ''}</div>
                <div class="account-editor-fields">
                    <label>Institución<input type="text" maxlength="48" value="${escapeHTML(account.institution)}" data-account-field="institution" required></label>
                    <label>Cuenta o cajita<input type="text" maxlength="48" value="${escapeHTML(account.name)}" data-account-field="name" required></label>
                    ${selectField('type', 'Tipo', account.type, types)}
                    ${selectField('purpose', 'Objetivo', account.purpose, purposes)}
                    ${singleMode ? '<label>Porcentaje asignado<strong class="fixed-allocation">100%</strong></label>' : numberField('allocation', 'Del ingreso (%)', account.allocation, { max: 100, step: '0.1' })}
                    ${numberField('annualRate', 'Tasa anual estimada (%)', account.annualRate, { max: 100, step: '0.01' })}
                    ${numberField('openingBalance', 'Saldo inicial', account.openingBalance, { max: 1000000000000, step: '0.01' })}
                </div>`;
            accountsList.append(editor);
        });
        document.getElementById('add-account').hidden = singleMode;
    }

    function renderMethods() {
        methodGrid.replaceChildren();
        getMethods().forEach(method => {
            const selected = method.id === data.activeMethod;
            const card = document.createElement('article');
            card.className = `method-card${method.featured ? ' featured' : ''}${selected ? ' selected' : ''}`;
            const allocationText = Object.entries(method.allocations).map(([key, percentage]) => `${percentage}% ${categoryInfo[key]?.label || key}`).join(' · ');
            card.innerHTML = `<div class="method-card-top">${method.featured ? '<span class="method-tag">RECOMENDADO</span>' : '<span class="method-tag muted-tag">MÉTODO</span>'}${selected ? '<span class="selected-label">✓ Activo</span>' : ''}</div>
                <p class="eyebrow">${escapeHTML(method.subtitle)}</p><h2>${escapeHTML(method.name)}</h2><p class="method-description">${escapeHTML(method.description)}</p>
                <p class="method-percentages">${allocationText}</p>
                <button class="button ${selected ? 'button-outline' : 'button-dark'} method-select" type="button" data-method-id="${escapeHTML(method.id)}" ${selected ? 'aria-pressed="true"' : 'aria-pressed="false"'}>${selected ? 'Método activo' : 'Usar este método'}${selected ? '' : ' <span>↗</span>'}</button>`;
            methodGrid.append(card);
        });
    }

    function renderHistory() {
        const historyList = document.getElementById('history-list');
        historyList.replaceChildren();
        if (!data.history.length) {
            historyList.innerHTML = '<p class="empty-history">Aquí aparecerán las distribuciones que guardes.</p>';
            return;
        }
        data.history.slice(0, 5).forEach(entry => {
            const row = document.createElement('div');
            row.className = 'history-row';
            const date = new Date(entry.date);
            const dateLabel = Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' }).format(date);
            const methodLabel = document.createElement('span');
            methodLabel.className = 'history-method';
            methodLabel.textContent = entry.methodName;
            const breakdown = document.createElement('span');
            breakdown.className = 'history-breakdown';
            breakdown.textContent = Object.entries(entry.allocations)
                .map(([key, percentage]) => `${categoryInfo[key].label} ${formatMoney(entry.income * percentage / 100, entry.currency)}`)
                .join(' · ');
            const details = document.createElement('div');
            details.className = 'history-details';
            details.append(methodLabel, breakdown);
            row.append(details);
            const dateSpan = document.createElement('span');
            dateSpan.className = 'history-date';
            dateSpan.textContent = dateLabel;
            row.append(dateSpan);
            const total = document.createElement('strong');
            total.textContent = formatMoney(entry.income, entry.currency || data.currency);
            row.append(total);
            historyList.append(row);
        });
    }

    function setPage(pageName) {
        const page = document.querySelector(`[data-view="${pageName}"]`);
        if (!page) return;
        document.querySelectorAll('.page').forEach(item => item.classList.toggle('active', item === page));
        document.querySelectorAll('.nav-link').forEach(link => {
            const active = link.dataset.page === pageName;
            link.classList.toggle('active', active);
            if (active) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        });
        if (pageName === 'library') renderMethods();
        document.title = `${pageName === 'calculator' ? 'Calculadora' : pageName === 'library' ? 'Biblioteca' : 'Configuración'} — MoneySplit`;
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function setDrawerOpen(open) {
        drawer.classList.toggle('open', open);
        drawer.setAttribute('aria-hidden', String(!open));
        drawer.inert = !open;
        drawerToggle.setAttribute('aria-expanded', String(open));
        drawerToggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
        backdrop.hidden = !open;
        document.body.classList.toggle('drawer-open', open);
    }

    function setCurrency(currency) {
        data.currency = currency;
        currencySelect.value = currency;
        document.getElementById('settings-currency').value = currency;
        document.getElementById('currency-symbol').textContent = new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 0 }).formatToParts(0).find(part => part.type === 'currency')?.value || '$';
        saveData();
        renderAllocations();
        renderHistory();
    }

    function applyTheme(theme) {
        data.theme = theme;
        document.body.classList.toggle('dark-theme', theme === 'dark');
        document.getElementById('theme-toggle').setAttribute('aria-label', theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro');
        document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#080d17' : '#f5f7f2';
    }

    function updateCloudStatus(detail = {}) {
        const status = document.getElementById('sync-status');
        const description = document.getElementById('auth-description');
        const message = document.getElementById('sync-message');
        const signInButton = document.getElementById('auth-button');
        const signOutButton = document.getElementById('sign-out-button');
        const pill = document.getElementById('open-settings-sync');
        const signedIn = Boolean(detail.signedIn);
        const labels = {
            'signed-out': 'Solo dispositivo',
            'signed-in': 'Conectado',
            syncing: 'Sincronizando',
            synced: 'En la nube',
            offline: 'Sin conexión',
            error: 'Error de sincronización'
        };
        const label = detail.state === 'signed-in' && !navigator.onLine
            ? 'Sin conexión'
            : labels[detail.state] || 'Solo dispositivo';
        status.textContent = label;
        pill.dataset.syncState = detail.state || 'signed-out';
        signInButton.hidden = signedIn;
        signOutButton.hidden = !signedIn;
        if (detail.user) {
            description.textContent = `Sesión iniciada como ${detail.user}.`;
            signOutButton.textContent = 'Cerrar sesión';
        } else if (signedIn) {
            description.textContent = 'Tu información se sincroniza de forma privada entre tus dispositivos.';
        } else {
            description.textContent = 'Conecta Google para acceder a tus datos desde otros dispositivos.';
        }
        if (detail.message) message.textContent = detail.message;
        else if (detail.state === 'synced') message.textContent = 'Tus cuentas, preferencias, método e historial están sincronizados.';
        else if (detail.state === 'offline') message.textContent = 'Sin conexión. Tus cambios quedan guardados en este dispositivo y se sincronizarán al reconectarte.';
        else if (detail.state === 'signed-out') message.textContent = 'Los datos siguen disponibles localmente mientras no haya sesión.';
        pill.classList.toggle('sync-error', detail.state === 'error');
        message.classList.toggle('error', detail.state === 'error');
    }

    incomeInput.value = data.income;
    currencySelect.value = data.currency;
    document.getElementById('settings-currency').value = data.currency;
    applyTheme(data.theme === 'dark' ? 'dark' : 'light');
    renderAllocations();
    renderHistory();
    renderMethods();
    renderAccountSettings();
    setPage('calculator');

    incomeInput.addEventListener('input', () => {
        const value = Number(incomeInput.value);
        data.income = incomeInput.value === '' || !Number.isFinite(value) || value < 0 ? '' : incomeInput.value;
        saveData();
        renderAllocations();
    });

    currencySelect.addEventListener('change', () => setCurrency(currencySelect.value));
    document.getElementById('settings-currency').addEventListener('change', event => setCurrency(event.target.value));
    document.getElementById('theme-toggle').addEventListener('click', () => {
        applyTheme(data.theme === 'dark' ? 'light' : 'dark');
        saveData();
    });
    document.getElementById('open-settings-sync').addEventListener('click', () => setPage('settings'));
    document.querySelectorAll('.mode-option').forEach(button => button.addEventListener('click', () => {
        if (data.accountMode === button.dataset.accountMode) return;
        data.accountMode = button.dataset.accountMode;
        saveData();
        renderAccountSettings();
        renderAllocations();
    }));
    document.getElementById('add-account').addEventListener('click', () => {
        const id = globalThis.crypto?.randomUUID?.() || `account-${Date.now()}`;
        data.accounts.push({
            id,
            institution: 'Otra institución',
            name: 'Nueva cuenta',
            type: 'Cuenta líquida',
            purpose: 'free',
            allocation: 0,
            annualRate: 0,
            openingBalance: 0
        });
        saveData();
        renderAccountSettings();
        renderAllocations();
    });
    const accountsList = document.getElementById('accounts-list');
    accountsList.addEventListener('input', event => {
        const field = event.target.closest('[data-account-field]');
        const editor = field?.closest('.account-editor');
        if (!field || !editor) return;
        const account = editor.dataset.accountKind === 'single' ? data.singleAccount : data.accounts[Number(editor.dataset.accountIndex)];
        if (!account) return;
        const property = field.dataset.accountField;
        let value = field.value;
        if (property === 'allocation' || property === 'annualRate' || property === 'openingBalance') {
            value = Number(value);
            if (!Number.isFinite(value) || value < 0
                || (property !== 'openingBalance' && value > 100)) return;
        } else if (typeof value !== 'string' || value.trim() === '') {
            return;
        }
        account[property] = value;
        saveData();
        renderAllocations();
    });
    accountsList.addEventListener('change', event => {
        const field = event.target.closest('[data-account-field]');
        const editor = field?.closest('.account-editor');
        if (!field || !editor) return;
        const account = editor.dataset.accountKind === 'single' ? data.singleAccount : data.accounts[Number(editor.dataset.accountIndex)];
        if (account && field.value === '' && (field.dataset.accountField === 'institution' || field.dataset.accountField === 'name')) {
            field.value = account[field.dataset.accountField];
        }
        renderAccountSettings();
    });
    accountsList.addEventListener('click', event => {
        const removeButton = event.target.closest('.remove-account');
        const editor = removeButton?.closest('.account-editor');
        if (!editor || data.accounts.length <= 1) return;
        data.accounts.splice(Number(editor.dataset.accountIndex), 1);
        saveData();
        renderAccountSettings();
        renderAllocations();
    });
    document.getElementById('auth-button').addEventListener('click', () => {
        window.dispatchEvent(new CustomEvent('moneysplit:sign-in'));
    });
    document.getElementById('sign-out-button').addEventListener('click', () => {
        window.dispatchEvent(new CustomEvent('moneysplit:sign-out'));
    });

    drawerToggle.addEventListener('click', () => setDrawerOpen(drawerToggle.getAttribute('aria-expanded') !== 'true'));
    backdrop.addEventListener('click', () => setDrawerOpen(false));
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && drawerToggle.getAttribute('aria-expanded') === 'true') {
            setDrawerOpen(false);
            drawerToggle.focus();
        }
    });
    document.querySelectorAll('.nav-link').forEach(link => link.addEventListener('click', event => {
        event.preventDefault();
        setPage(link.dataset.page);
        setDrawerOpen(false);
        drawerToggle.focus();
    }));
    document.getElementById('brand-home').addEventListener('click', event => {
        event.preventDefault();
        setPage('calculator');
        setDrawerOpen(false);
    });

    methodGrid.addEventListener('click', event => {
        const button = event.target.closest('.method-select');
        if (!button) return;
        data.activeMethod = button.dataset.methodId;
        saveData();
        renderMethods();
        renderAllocations();
        showToast(`${activeMethod().name} es ahora tu método activo.`);
        setPage('calculator');
        setDrawerOpen(false);
    });

    document.getElementById('save-distribution').addEventListener('click', () => {
        const income = Number(data.income);
        if (!Number.isFinite(income) || income <= 0) {
            showToast('Ingresa un monto mayor a cero antes de guardar.');
            incomeInput.focus();
            return;
        }
        data.history.unshift({
            income,
            currency: data.currency,
            methodId: activeMethod().id,
            methodName: activeMethod().name,
            allocations: { ...activeMethod().allocations },
            date: new Date().toISOString()
        });
        data.history = data.history.slice(0, 50);
        if (saveData()) {
            renderHistory();
            showToast('Distribución guardada en tu historial.');
        }
    });

    document.getElementById('clear-history').addEventListener('click', () => {
        if (!data.history.length) {
            showToast('Tu historial ya está vacío.');
            return;
        }
        data.history = [];
        if (saveData()) {
            renderHistory();
            showToast('Historial eliminado.');
        }
    });

    document.getElementById('custom-method-form').addEventListener('submit', event => {
        event.preventDefault();
        const message = document.getElementById('custom-form-message');
        const allocations = {
            growth: Number(document.getElementById('custom-growth').value),
            stability: Number(document.getElementById('custom-stability').value),
            essentials: Number(document.getElementById('custom-essentials').value),
            rewards: Number(document.getElementById('custom-rewards').value)
        };
        if (Object.values(allocations).some(value => !Number.isFinite(value) || value < 0 || value > 100)) {
            message.textContent = 'Cada porcentaje debe estar entre 0 y 100.';
            message.classList.add('error');
            return;
        }
        if (allocationTotal(allocations) !== 100) {
            message.textContent = `Los porcentajes suman ${allocationTotal(allocations)}%. Deben sumar exactamente 100%.`;
            message.classList.add('error');
            return;
        }
        const name = document.getElementById('custom-name').value.trim();
        if (!name) return;
        const method = { id: `custom-${Date.now()}`, name, subtitle: 'Tu método personalizado', description: 'Un reparto diseñado por ti para tus necesidades y prioridades.', allocations };
        const previousMethod = data.activeMethod;
        data.customMethods.push(method);
        data.activeMethod = method.id;
        if (saveData()) {
            message.textContent = 'Método guardado. Ya está activo en tu calculadora.';
            message.classList.remove('error');
            renderMethods();
            renderAllocations();
            showToast('Tu método personalizado está listo.');
        } else {
            data.customMethods = data.customMethods.filter(item => item.id !== method.id);
            data.activeMethod = previousMethod;
        }
    });

    function updateConnectionStatus() {
        const status = document.getElementById('connection-status');
        status.classList.toggle('offline', !navigator.onLine);
        status.lastChild.textContent = navigator.onLine ? ' En línea' : ' Sin conexión';
    }
    window.addEventListener('online', updateConnectionStatus);
    window.addEventListener('offline', updateConnectionStatus);
    updateConnectionStatus();
    updateCloudStatus();
    window.addEventListener('moneysplit:cloud-status', event => updateCloudStatus(event.detail));

    window.MoneySplitSync = {
        getState() {
            return JSON.parse(JSON.stringify(data));
        },
        applyRemote(remoteData) {
            data = normalizeData(remoteData);
            incomeInput.value = data.income;
            currencySelect.value = data.currency;
            document.getElementById('settings-currency').value = data.currency;
            applyTheme(data.theme);
            saveData(false);
            renderAllocations();
            renderHistory();
            renderMethods();
            renderAccountSettings();
        }
    };

    let firebaseImport;
    function loadFirebaseIntegration() {
        if (!navigator.onLine || firebaseImport) return;
        firebaseImport = import('./firebase-sync.js').catch(error => {
            firebaseImport = null;
            console.error('No se pudo cargar la integración de Firebase. La app local sigue disponible.', error);
            window.dispatchEvent(new CustomEvent('moneysplit:cloud-status', {
                detail: { state: 'error', message: 'Firebase no está disponible. Conéctate a internet e inténtalo de nuevo.' }
            }));
        });
    }
    loadFirebaseIntegration();
    window.addEventListener('online', loadFirebaseIntegration);
    window.addEventListener('offline', () => {
        window.dispatchEvent(new CustomEvent('moneysplit:cloud-status', {
            detail: { state: 'offline', signedIn: Boolean(window.MoneySplitSyncUser) }
        }));
    });

    if ('serviceWorker' in navigator && window.isSecureContext) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('./sw.js').catch(error => {
                console.error('No se pudo registrar el Service Worker.', error);
            });
        });
    }
})();
