(() => {
    "use strict";

    const STORAGE_KEY = "moneysplit-data-v1";
    const DEVICE_KEY = "moneysplit-device-id-v1";
    const SNAPSHOT_KEY = "moneysplit-sync-snapshots-v1";
    const LAST_SYNC_KEY = "moneysplit-last-sync-v1";
    const EXPENSES_KEY = "moneysplit-expenses-v1";
    const allocationKeys = ["growth", "stability", "essentials", "rewards"];
    const sectionNames = ["income", "preferences", "history", "accounts", "customMethods", "theme", "onboarding"];

    function getOrCreateDeviceId() {
        let deviceId = localStorage.getItem(DEVICE_KEY);
        if (!deviceId) {
            deviceId =
                globalThis.crypto?.randomUUID?.() || `device-${Date.now()}-${Math.random().toString(36).slice(2)}`;
            localStorage.setItem(DEVICE_KEY, deviceId);
        }
        return deviceId;
    }
    const deviceId = getOrCreateDeviceId();
    const accountPurposes = {
        growth: "Crecimiento e inversión",
        stability: "Estabilidad",
        essentials: "Gastos esenciales",
        rewards: "Recompensas",
        free: "Saldo libre",
    };
    const accountTypes = ["Cuenta líquida", "Cajita de ahorro", "Inversión", "Otra"];
    const defaultAccounts = [
        {
            id: "mp-stability",
            institution: "Mercado Pago",
            name: "Saldo para estabilidad",
            type: "Cuenta líquida",
            purpose: "stability",
            allocation: 25,
            annualRate: 0,
            openingBalance: 0,
        },
        {
            id: "mp-rewards",
            institution: "Mercado Pago",
            name: "Recompensas",
            type: "Cuenta líquida",
            purpose: "rewards",
            allocation: 10,
            annualRate: 0,
            openingBalance: 0,
        },
        {
            id: "nu-investment",
            institution: "Nu",
            name: "Cajita · Inversiones",
            type: "Cajita de ahorro",
            purpose: "growth",
            allocation: 40,
            annualRate: 13,
            openingBalance: 0,
        },
        {
            id: "nu-free",
            institution: "Nu",
            name: "Saldo libre",
            type: "Cuenta líquida",
            purpose: "free",
            allocation: 25,
            annualRate: 0,
            openingBalance: 0,
        },
    ];
    const defaultSingleAccount = {
        id: "single-account",
        institution: "Mi cuenta",
        name: "Cuenta principal",
        type: "Cuenta líquida",
        purpose: "free",
        allocation: 100,
        annualRate: 0,
        openingBalance: 0,
    };
    const categoryInfo = {
        growth: { label: "Crecimiento", color: "green", description: "Inversión y aprendizaje" },
        stability: { label: "Estabilidad", color: "blue", description: "Fondo de emergencia" },
        essentials: { label: "Esenciales", color: "orange", description: "Lo que necesitas" },
        rewards: { label: "Recompensas", color: "purple", description: "Disfruta sin culpa" },
    };
    const builtInMethods = [
        {
            id: "one-percent",
            name: "Regla del 1%",
            subtitle: "Un balance entre presente y futuro",
            description:
                "Distribuye tus ingresos entre crecimiento, fondo de emergencia, gastos esenciales y recompensas.",
            allocations: { growth: 25, stability: 15, essentials: 50, rewards: 10 },
            featured: true,
            tag: "RECOMENDADO",
        },
        {
            id: "503020",
            name: "Regla 50/30/20",
            subtitle: "Un punto de partida sencillo",
            description: "Destina 50% a necesidades, 30% a deseos y 20% a ahorro o metas financieras.",
            allocations: { essentials: 50, rewards: 30, growth: 20 },
        },
        {
            id: "pay-yourself-first",
            name: "Págate primero",
            subtitle: "Ahorra antes de gastar",
            description: "Aparta una parte para tus metas al recibir ingresos y organiza tus gastos con lo restante.",
            allocations: { growth: 20, stability: 10, essentials: 60, rewards: 10 },
        },
        {
            id: "zero-based",
            name: "Presupuesto base cero",
            subtitle: "Asigna una tarea a cada peso",
            description:
                "Planea cada peso de tus ingresos hasta que ingresos menos gastos planificados sea igual a cero.",
            allocations: { growth: 20, stability: 20, essentials: 50, rewards: 10 },
        },
    ];
    const initialData = {
        income: "",
        currency: "MXN",
        theme: "dark",
        activeMethod: "one-percent",
        customMethods: [],
        history: [],
        accountMode: "multiple",
        accounts: defaultAccounts.map(account => ({ ...account })),
        singleAccount: { ...defaultSingleAccount },
        onboardingComplete: false,
        revision: 0,
        updatedByDeviceId: deviceId,
        sectionUpdatedAt: {},
        updatedAt: 0,
    };
    let data = loadData();
    let expenses = loadExpenses();
    let activeSummaryPeriod = "day";
    let syncWatchdogTimer = null;
    let toastTimer;

    const incomeInput = document.getElementById("income-input");
    const currencySelect = document.getElementById("currency-select");
    const allocationList = document.getElementById("allocation-list");
    const accountGrid = document.getElementById("account-grid");
    const methodGrid = document.getElementById("method-grid");
    const drawer = document.getElementById("side-drawer");
    const drawerToggle = document.getElementById("menu-toggle");
    const backdrop = document.getElementById("drawer-backdrop");
    const toast = document.getElementById("toast");

    function loadExpenses() {
        try {
            const parsed = JSON.parse(localStorage.getItem(EXPENSES_KEY) || "[]");
            if (!Array.isArray(parsed)) return [];
            return parsed
                .filter(
                    expense =>
                        expense &&
                        typeof expense.id === "string" &&
                        Number.isFinite(expense.amount) &&
                        expense.amount > 0 &&
                        typeof expense.category === "string" &&
                        typeof expense.date === "string",
                )
                .slice(0, 500);
        } catch (error) {
            console.error("No se pudieron cargar los gastos locales.", error);
            return [];
        }
    }

    function saveExpenses() {
        try {
            localStorage.setItem(EXPENSES_KEY, JSON.stringify(expenses));
            window.dispatchEvent(new CustomEvent("moneysplit:data-changed", { detail: { ...data } }));
            return true;
        } catch (error) {
            console.error("No se pudieron guardar los gastos.", error);
            showToast("No se pudo guardar el gasto. Revisa el almacenamiento.");
            return false;
        }
    }

    function loadData() {
        try {
            const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
            return normalizeData(parsed);
        } catch (error) {
            console.error("No se pudieron leer los datos guardados de MoneySplit.", error);
            return normalizeData({});
        }
    }

    function normalizeData(parsed) {
        try {
            const saved = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
            const customMethods = Array.isArray(saved.customMethods)
                ? saved.customMethods.filter(isValidCustomMethod)
                : [];
            const availableMethods = [...builtInMethods, ...customMethods];
            const history = Array.isArray(saved.history)
                ? saved.history
                      .map(entry => normalizeHistoryEntry(entry, availableMethods))
                      .filter(Boolean)
                      .slice(0, 50)
                : [];
            const allowedMethods = new Set([...builtInMethods, ...customMethods].map(method => method.id));
            const savedIncome = Number(saved.income);
            const hasSavedIncome = typeof saved.income === "string" || typeof saved.income === "number";
            const accounts = Array.isArray(saved.accounts)
                ? saved.accounts.filter(isValidAccount)
                : defaultAccounts.map(account => ({ ...account }));
            const singleAccount = isValidAccount(saved.singleAccount)
                ? { ...saved.singleAccount }
                : { ...defaultSingleAccount };
            return {
                ...initialData,
                income:
                    hasSavedIncome && saved.income !== "" && Number.isFinite(savedIncome) && savedIncome >= 0
                        ? String(savedIncome)
                        : "",
                currency: ["MXN", "USD", "EUR"].includes(saved.currency) ? saved.currency : initialData.currency,
                theme: saved.theme === "light" ? "light" : "dark",
                activeMethod: allowedMethods.has(saved.activeMethod) ? saved.activeMethod : initialData.activeMethod,
                accountMode: saved.accountMode === "single" ? "single" : "multiple",
                accounts: accounts.length
                    ? accounts.map(account => ({ ...account }))
                    : defaultAccounts.map(account => ({ ...account })),
                singleAccount,
                onboardingComplete: Boolean(saved.onboardingComplete),
                revision: Number.isInteger(saved.revision) && saved.revision >= 0 ? saved.revision : 0,
                updatedByDeviceId: typeof saved.updatedByDeviceId === "string" ? saved.updatedByDeviceId : "legacy",
                sectionUpdatedAt:
                    saved.sectionUpdatedAt && typeof saved.sectionUpdatedAt === "object"
                        ? { ...saved.sectionUpdatedAt }
                        : {},
                updatedAt: Number.isFinite(saved.updatedAt) && saved.updatedAt >= 0 ? saved.updatedAt : 0,
                customMethods,
                history,
            };
        } catch (error) {
            console.error("No se pudieron validar los datos de MoneySplit.", error);
            return {
                ...initialData,
                accounts: defaultAccounts.map(account => ({ ...account })),
                singleAccount: { ...defaultSingleAccount },
            };
        }
    }

    function isValidAccount(account) {
        return Boolean(
            account &&
            typeof account === "object" &&
            typeof account.id === "string" &&
            typeof account.institution === "string" &&
            account.institution.length <= 48 &&
            typeof account.name === "string" &&
            account.name.length <= 48 &&
            accountTypes.includes(account.type) &&
            Object.hasOwn(accountPurposes, account.purpose) &&
            Number.isFinite(account.allocation) &&
            account.allocation >= 0 &&
            account.allocation <= 100 &&
            Number.isFinite(account.annualRate) &&
            account.annualRate >= 0 &&
            account.annualRate <= 100 &&
            Number.isFinite(account.openingBalance) &&
            account.openingBalance >= 0,
        );
    }

    function isValidCustomMethod(method) {
        return Boolean(
            method &&
            typeof method.id === "string" &&
            typeof method.name === "string" &&
            (!method.categoryNames || typeof method.categoryNames === "object") &&
            isValidAllocations(method.allocations) &&
            allocationTotal(method.allocations) === 100,
        );
    }

    function isValidHistoryEntry(entry) {
        return Boolean(
            entry &&
            Number.isFinite(entry.income) &&
            entry.income >= 0 &&
            typeof entry.date === "string" &&
            typeof entry.methodName === "string" &&
            ["MXN", "USD", "EUR"].includes(entry.currency) &&
            isValidAllocations(entry.allocations) &&
            allocationTotal(entry.allocations) === 100,
        );
    }

    function normalizeHistoryEntry(entry, methods) {
        if (
            !entry ||
            !Number.isFinite(entry.income) ||
            entry.income < 0 ||
            typeof entry.date !== "string" ||
            typeof entry.methodName !== "string"
        )
            return null;
        if (isValidHistoryEntry(entry)) return entry;
        const method = methods.find(item => item.id === entry.methodId) || builtInMethods[0];
        return {
            ...entry,
            currency: ["MXN", "USD", "EUR"].includes(entry.currency) ? entry.currency : "MXN",
            allocations: isValidAllocations(entry.allocations) ? entry.allocations : { ...method.allocations },
        };
    }

    function isValidAllocations(allocations) {
        return Boolean(
            allocations &&
            typeof allocations === "object" &&
            !Array.isArray(allocations) &&
            Object.keys(allocations).length === allocationKeys.length &&
            allocationKeys.every(
                key => Number.isInteger(allocations[key]) && allocations[key] >= 0 && allocations[key] <= 100,
            ),
        );
    }

    function allocationTotal(allocations) {
        return Object.values(allocations).reduce((sum, value) => sum + (Number(value) || 0), 0);
    }

    function escapeHTML(value) {
        return String(value).replace(
            /[&<>"']/g,
            character =>
                ({
                    "&": "&amp;",
                    "<": "&lt;",
                    ">": "&gt;",
                    '"': "&quot;",
                    "'": "&#39;",
                })[character],
        );
    }

    function saveData(notifyCloud = true, sections = sectionNames) {
        try {
            if (notifyCloud) {
                const now = Date.now();
                data.updatedAt = now;
                data.updatedByDeviceId = deviceId;
                data.revision = (Number.isInteger(data.revision) ? data.revision : 0) + 1;
                data.sectionUpdatedAt =
                    data.sectionUpdatedAt && typeof data.sectionUpdatedAt === "object"
                        ? { ...data.sectionUpdatedAt }
                        : {};
                sections.forEach(section => {
                    data.sectionUpdatedAt[section] = now;
                });
                data.lastLocalChangeAt = now;
            }
            localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
            if (notifyCloud) {
                window.dispatchEvent(new CustomEvent("moneysplit:data-changed", { detail: { ...data } }));
            }
            return true;
        } catch (error) {
            console.error("No se pudieron guardar los datos de MoneySplit.", error);
            showToast("No se pudieron guardar los cambios. Revisa el almacenamiento de tu navegador.");
            return false;
        }
    }

    function getMethods() {
        return [...builtInMethods, ...data.customMethods];
    }

    function activeMethod() {
        return getMethods().find(method => method.id === data.activeMethod) || builtInMethods[0];
    }

    function formatCompactMoney(amount, currency = data.currency) {
        if (!Number.isFinite(amount)) return formatMoney(0, currency);
        const absolute = Math.abs(amount);
        if (absolute < 100000) return formatMoney(amount, currency);

        const symbol =
            new Intl.NumberFormat("es-MX", {
                style: "currency",
                currency,
                maximumFractionDigits: 0,
            })
                .formatToParts(0)
                .find(part => part.type === "currency")?.value || "$";
        const sign = amount < 0 ? "-" : "";
        const scales = [
            { value: 1000000000000, suffix: "T" },
            { value: 1000000000, suffix: "MM" },
            { value: 1000000, suffix: "M" },
            { value: 1000, suffix: "K" },
        ];
        const scale = scales.find(item => absolute >= item.value);
        if (!scale) {
            return `${sign}${symbol}${new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 }).format(absolute)}`;
        }
        const scaled = absolute / scale.value;
        const rounded = new Intl.NumberFormat("en-US", {
            maximumFractionDigits: scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2,
        }).format(scaled);
        return `${sign}${symbol}${rounded} ${scale.suffix}`;
    }

    function formatMoney(amount, currency = data.currency) {
        return new Intl.NumberFormat("es-MX", {
            style: "currency",
            currency,
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        }).format(Number.isFinite(amount) ? amount : 0);
    }

    function showToast(message) {
        toast.textContent = message;
        toast.classList.add("visible");
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 3200);
    }

    function renderAllocations() {
        const method = activeMethod();
        const income = Math.max(0, Number(data.income) || 0);
        document.getElementById("active-method-label").textContent = method.name;
        allocationList.replaceChildren();

        Object.entries(method.allocations).forEach(([key, percentage]) => {
            const info = categoryInfo[key];
            if (!info) return;
            const row = document.createElement("div");
            row.className = "allocation-row";
            const amount = (income * percentage) / 100;
            const customLabel = method.categoryNames?.[key]?.trim();
            const label = customLabel || info.label;
            row.innerHTML = `<span class="allocation-dot ${info.color}"></span>
                <span class="allocation-name"><strong>${escapeHTML(label)}</strong><small>${escapeHTML(info.description)}</small></span>
                <span class="allocation-percent">${percentage}%</span>
                <strong class="allocation-amount" title="${formatMoney(amount)}">${formatCompactMoney(amount)}</strong>`;
            allocationList.append(row);
        });

        document.getElementById("distribution-total").textContent = income ? formatCompactMoney(income) : "—";
        renderTransfers(income);
    }

    function renderTransfers(income) {
        const accounts = data.accountMode === "single" ? [{ ...data.singleAccount, allocation: 100 }] : data.accounts;
        const assignedPercentage = accounts.reduce((total, account) => total + account.allocation, 0);
        const unassignedPercentage = 100 - assignedPercentage;
        const allocationStatus = document.getElementById("account-allocation-status");
        const statusText =
            data.accountMode === "single"
                ? "Cuenta única · 100% del ingreso"
                : Math.abs(unassignedPercentage) < 0.001
                  ? "100% del ingreso asignado"
                  : unassignedPercentage > 0
                    ? `${unassignedPercentage.toFixed(1)}% del ingreso aún sin asignar`
                    : `Asignación excedida por ${Math.abs(unassignedPercentage).toFixed(1)}%`;
        allocationStatus.textContent = statusText;
        allocationStatus.classList.toggle("is-balanced", Math.abs(unassignedPercentage) < 0.001);
        allocationStatus.classList.toggle("is-unbalanced", Math.abs(unassignedPercentage) >= 0.001);

        const groups = new Map();
        accounts.forEach(account => {
            if (!groups.has(account.institution)) groups.set(account.institution, []);
            groups.get(account.institution).push(account);
        });
        accountGrid.replaceChildren();
        groups.forEach((items, institution) => {
            const institutionTotal = items.reduce((total, account) => total + account.allocation, 0);
            const card = document.createElement("article");
            card.className = "account-card";
            const details = items
                .map(account => {
                    const share = institutionTotal ? ((account.allocation / institutionTotal) * 100).toFixed(1) : "0.0";
                    const transfer = (income * account.allocation) / 100;
                    const principal = transfer + account.openingBalance;
                    const projectedBalance = principal * (1 + account.annualRate / 100);
                    const estimatedYield = projectedBalance - principal;
                    return `<div class="transfer-row"><span class="transfer-account-label"><strong>${escapeHTML(account.name)}</strong><small>${escapeHTML(account.type)} · ${escapeHTML(accountPurposes[account.purpose])} · ${share}% de ${escapeHTML(institution)}</small></span><span class="transfer-value"><small>${account.allocation}%</small><strong title="${formatMoney(transfer)}">${formatCompactMoney(transfer)}</strong></span><span class="account-yield"><small>${account.annualRate.toFixed(2)}% anual</small><strong title="${formatMoney(projectedBalance)}">${formatCompactMoney(projectedBalance)}</strong><small>Proyección 12 meses · +${formatCompactMoney(estimatedYield)}</small></span></div>`;
                })
                .join("");
            card.innerHTML = `<div class="account-header"><span class="account-logo">${escapeHTML(institution.slice(0, 2).toUpperCase())}</span><div><h3>${escapeHTML(institution)}</h3><span>${institutionTotal.toFixed(1)}% del ingreso</span></div><strong class="account-total" title="${formatMoney((income * institutionTotal) / 100)}">${formatCompactMoney((income * institutionTotal) / 100)}</strong></div><div class="transfer-rows">${details}</div>`;
            accountGrid.append(card);
        });
    }

    function renderAccountSettings() {
        const singleMode = data.accountMode === "single";
        document.querySelectorAll(".mode-option").forEach(button => {
            const selected = button.dataset.accountMode === data.accountMode;
            button.classList.toggle("active", selected);
            button.setAttribute("aria-pressed", String(selected));
        });
        const accountsList = document.getElementById("accounts-list");
        const accounts = singleMode ? [data.singleAccount] : data.accounts;
        accountsList.replaceChildren();
        accounts.forEach((account, index) => {
            const editor = document.createElement("article");
            editor.className = "account-editor";
            editor.dataset.accountIndex = String(index);
            editor.dataset.accountKind = singleMode ? "single" : "multiple";
            const numberField = (field, label, value, options = {}) =>
                `<label>${label}<input type="number" min="${options.min ?? 0}" max="${options.max ?? 1000000000}" step="${options.step ?? "0.01"}" value="${value}" data-account-field="${field}"></label>`;
            const selectField = (field, label, selected, values) =>
                `<label>${label}<select data-account-field="${field}">${values.map(([value, name]) => `<option value="${value}" ${selected === value ? "selected" : ""}>${escapeHTML(name)}</option>`).join("")}</select></label>`;
            const types = accountTypes.map(type => [type, type]);
            const purposes = Object.entries(accountPurposes);
            editor.innerHTML = `<div class="account-editor-title"><span class="account-editor-icon">${singleMode ? "◉" : String(index + 1).padStart(2, "0")}</span><div><strong>${singleMode ? "Tu cuenta principal" : "Destino de transferencia"}</strong><small>${singleMode ? "Todo tu ingreso se administra aquí." : "Configura dónde y cómo se conserva este porcentaje."}</small></div>${!singleMode && data.accounts.length > 1 ? '<button class="remove-account" type="button" aria-label="Eliminar cuenta">×</button>' : ""}</div>
                <div class="account-editor-fields">
                    <label>Institución<input type="text" maxlength="48" value="${escapeHTML(account.institution)}" data-account-field="institution" required></label>
                    <label>Cuenta o cajita<input type="text" maxlength="48" value="${escapeHTML(account.name)}" data-account-field="name" required></label>
                    ${selectField("type", "Tipo", account.type, types)}
                    ${selectField("purpose", "Objetivo", account.purpose, purposes)}
                    ${singleMode ? '<label>Porcentaje asignado<strong class="fixed-allocation">100%</strong></label>' : numberField("allocation", "Del ingreso (%)", account.allocation, { max: 100, step: "0.1" })}
                    ${numberField("annualRate", "Tasa anual estimada (%)", account.annualRate, { max: 100, step: "0.01" })}
                    ${numberField("openingBalance", "Saldo inicial", account.openingBalance, { max: 1000000000000, step: "0.01" })}
                </div>`;
            accountsList.append(editor);
        });
        const addAccountButton = document.getElementById("add-account");
        addAccountButton.hidden = singleMode;
        addAccountButton.disabled = singleMode;
    }

    function renderMethods() {
        methodGrid.replaceChildren();
        getMethods().forEach(method => {
            const selected = method.id === data.activeMethod;
            const card = document.createElement("article");
            card.className = `method-card${method.featured ? " featured" : ""}${selected ? " selected" : ""}`;
            const allocationText = Object.entries(method.allocations)
                .map(
                    ([key, percentage]) =>
                        `${percentage}% ${escapeHTML(method.categoryNames?.[key]?.trim() || categoryInfo[key]?.label || key)}`,
                )
                .join(" · ");
            const isCustom = data.customMethods.some(custom => custom.id === method.id);
            card.innerHTML = `<div class="method-card-top">${isCustom ? '<span class="method-tag custom-tag">PERSONALIZADO</span>' : method.featured ? '<span class="method-tag">RECOMENDADO</span>' : '<span class="method-tag muted-tag">MÉTODO</span>'}${selected ? '<span class="selected-label">✓ Activo</span>' : ""}</div>
                <p class="eyebrow">${escapeHTML(method.subtitle)}</p><h2>${escapeHTML(method.name)}</h2><p class="method-description">${escapeHTML(method.description)}</p>
                <p class="method-percentages">${allocationText}</p>
                <button class="button ${selected ? "button-outline" : "button-dark"} method-select" type="button" data-method-id="${escapeHTML(method.id)}" ${selected ? 'aria-pressed="true"' : 'aria-pressed="false"'}>${selected ? "Método activo" : "Usar este método"}${selected ? "" : " <span>↗</span>"}</button>`;
            methodGrid.append(card);
        });
    }

    function renderHistory() {
        const historyList = document.getElementById("history-list");
        historyList.replaceChildren();
        if (!data.history.length) {
            historyList.innerHTML = '<p class="empty-history">Aquí aparecerán las distribuciones que guardes.</p>';
            return;
        }
        data.history.slice(0, 5).forEach(entry => {
            const row = document.createElement("div");
            row.className = "history-row";
            const date = new Date(entry.date);
            const dateLabel = Number.isNaN(date.getTime())
                ? ""
                : new Intl.DateTimeFormat("es-MX", { dateStyle: "medium" }).format(date);
            const methodLabel = document.createElement("span");
            methodLabel.className = "history-method";
            methodLabel.textContent = entry.methodName;
            const breakdown = document.createElement("span");
            breakdown.className = "history-breakdown";
            breakdown.textContent = Object.entries(entry.allocations)
                .map(
                    ([key, percentage]) =>
                        `${entry.categoryNames?.[key]?.trim() || categoryInfo[key].label} ${formatCompactMoney((entry.income * percentage) / 100, entry.currency)}`,
                )
                .join(" · ");
            const details = document.createElement("div");
            details.className = "history-details";
            details.append(methodLabel, breakdown);
            row.append(details);
            const dateSpan = document.createElement("span");
            dateSpan.className = "history-date";
            dateSpan.textContent = dateLabel;
            row.append(dateSpan);
            const total = document.createElement("strong");
            total.textContent = formatCompactMoney(entry.income, entry.currency || data.currency);
            total.title = formatMoney(entry.income, entry.currency || data.currency);
            row.append(total);
            historyList.append(row);
        });
    }

    function getOpeningBalanceTotal() {
        if (data.accountMode === "single") return Number(data.singleAccount?.openingBalance) || 0;
        return data.accounts.reduce((total, account) => total + (Number(account.openingBalance) || 0), 0);
    }

    function getSavedIncomeTotal() {
        return data.history.reduce((total, entry) => total + (Number(entry.income) || 0), 0);
    }

    function getExpenseTotal(items = expenses) {
        return items.reduce((total, expense) => total + (Number(expense.amount) || 0), 0);
    }

    function getPeriodBounds(period) {
        const now = new Date();
        const start = new Date(now);
        const end = new Date(now);
        start.setHours(0, 0, 0, 0);
        end.setHours(23, 59, 59, 999);

        if (period === "week") {
            const day = (start.getDay() + 6) % 7;
            start.setDate(start.getDate() - day);
            end.setTime(start.getTime());
            end.setDate(end.getDate() + 6);
            end.setHours(23, 59, 59, 999);
        } else if (period === "month") {
            start.setDate(1);
            end.setMonth(end.getMonth() + 1, 0);
            end.setHours(23, 59, 59, 999);
        } else if (period === "year") {
            start.setMonth(0, 1);
            end.setMonth(11, 31);
            end.setHours(23, 59, 59, 999);
        }
        return { start, end };
    }

    function dateInPeriod(dateValue, period) {
        const date = new Date(dateValue.length === 10 ? `${dateValue}T12:00:00` : dateValue);
        if (Number.isNaN(date.getTime())) return false;
        const { start, end } = getPeriodBounds(period);
        return date >= start && date <= end;
    }

    function renderExpenseAccounts() {
        const select = document.getElementById("expense-account");
        if (!select) return;
        select.replaceChildren();
        select.add(new Option("Sin cuenta específica", ""));
        const accounts =
            data.accountMode === "single" ? [{ ...data.singleAccount, id: data.singleAccount.id }] : data.accounts;
        accounts.forEach(account => {
            select.add(new Option(account.name || account.institution, account.id));
        });
    }

    function renderExpenses() {
        const list = document.getElementById("expense-list");
        if (!list) return;
        list.replaceChildren();
        if (!expenses.length) {
            list.innerHTML = '<p class="empty-history">Todavía no has registrado gastos.</p>';
            return;
        }
        [...expenses]
            .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
            .forEach(expense => {
                const row = document.createElement("article");
                row.className = "expense-row";
                const date = new Date(`${expense.date}T12:00:00`);
                const dateLabel = Number.isNaN(date.getTime())
                    ? expense.date
                    : new Intl.DateTimeFormat("es-MX", { dateStyle: "medium" }).format(date);
                row.innerHTML = `<div class="expense-row-main"><span class="expense-category-icon">−</span><div><strong>${escapeHTML(expense.category)}</strong><small>${escapeHTML(expense.note || expense.accountName || "Sin nota")}</small></div></div><div class="expense-row-meta"><span>${dateLabel}</span><strong title="${formatMoney(expense.amount, expense.currency || data.currency)}">${formatCompactMoney(expense.amount, expense.currency || data.currency)}</strong><button class="remove-expense" type="button" data-expense-id="${escapeHTML(expense.id)}" aria-label="Eliminar gasto">×</button></div>`;
                list.append(row);
            });
    }

    function renderBalance() {
        const opening = getOpeningBalanceTotal();
        const savedIncome = getSavedIncomeTotal();
        const totalExpenses = getExpenseTotal();
        const available = opening + savedIncome - totalExpenses;
        document.getElementById("available-balance").textContent = formatCompactMoney(available);
        document.getElementById("balance-income").textContent = formatCompactMoney(opening + savedIncome);
        document.getElementById("balance-expenses").textContent = formatCompactMoney(totalExpenses);

        const periodEntries = data.history.filter(entry => dateInPeriod(entry.date, activeSummaryPeriod));
        const periodExpenses = expenses.filter(expense => dateInPeriod(expense.date, activeSummaryPeriod));
        const periodIncome = periodEntries.reduce((total, entry) => total + (Number(entry.income) || 0), 0);
        const periodExpense = getExpenseTotal(periodExpenses);
        document.getElementById("period-income").textContent = formatCompactMoney(periodIncome);
        document.getElementById("period-expenses").textContent = formatCompactMoney(periodExpense);
        document.getElementById("period-balance").textContent = formatCompactMoney(periodIncome - periodExpense);

        const periodLabels = {
            day: "Resumen diario",
            week: "Resumen semanal",
            month: "Resumen mensual",
            year: "Resumen anual",
        };
        document.getElementById("period-title").textContent = periodLabels[activeSummaryPeriod];

        const breakdown = document.getElementById("period-category-breakdown");
        breakdown.replaceChildren();
        const categories = new Map();
        periodExpenses.forEach(expense =>
            categories.set(expense.category, (categories.get(expense.category) || 0) + expense.amount),
        );
        if (!categories.size) {
            breakdown.innerHTML = '<p class="empty-history">No hay gastos en este periodo.</p>';
            return;
        }
        [...categories.entries()]
            .sort((a, b) => b[1] - a[1])
            .forEach(([category, amount]) => {
                const row = document.createElement("div");
                row.className = "category-breakdown-row";
                row.innerHTML = `<span>${escapeHTML(category)}</span><strong title="${formatMoney(amount)}">${formatCompactMoney(amount)}</strong>`;
                breakdown.append(row);
            });
    }

    function setPage(pageName) {
        const page = document.querySelector(`[data-view="${pageName}"]`);
        if (!page) return;
        document.querySelectorAll(".page").forEach(item => item.classList.toggle("active", item === page));
        document.querySelectorAll(".nav-link").forEach(link => {
            const active = link.dataset.page === pageName;
            link.classList.toggle("active", active);
            if (active) link.setAttribute("aria-current", "page");
            else link.removeAttribute("aria-current");
        });
        if (pageName === "library") renderMethods();
        if (pageName === "expenses") {
            renderExpenseAccounts();
            renderExpenses();
        }
        if (pageName === "balance") renderBalance();
        const pageTitles = {
            calculator: "Entradas",
            expenses: "Gastos",
            balance: "Balance y resúmenes",
            library: "Biblioteca",
            settings: "Configuración",
        };
        document.title = `${pageTitles[pageName] || "MoneySplit"} — MoneySplit`;
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    function setDrawerOpen(open) {
        drawer.classList.toggle("open", open);
        drawer.setAttribute("aria-hidden", String(!open));
        drawer.inert = !open;
        drawerToggle.setAttribute("aria-expanded", String(open));
        drawerToggle.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
        backdrop.hidden = !open;
        document.body.classList.toggle("drawer-open", open);
    }

    function setCurrency(currency) {
        data.currency = currency;
        currencySelect.value = currency;
        document.getElementById("settings-currency").value = currency;
        const currencySymbol =
            new Intl.NumberFormat("es-MX", { style: "currency", currency, maximumFractionDigits: 0 })
                .formatToParts(0)
                .find(part => part.type === "currency")?.value || "$";
        document.getElementById("currency-symbol").textContent = currencySymbol;
        document.getElementById("expense-currency-symbol").textContent = currencySymbol;
        saveData();
        renderAllocations();
        renderHistory();
        renderExpenses();
        renderBalance();
    }

    function applyTheme(theme) {
        data.theme = theme;
        document.body.classList.toggle("dark-theme", theme === "dark");
        document
            .getElementById("theme-toggle")
            .setAttribute("aria-label", theme === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro");
        document.querySelector('meta[name="theme-color"]').content = theme === "dark" ? "#080d17" : "#f5f7f2";
    }

    function clearSyncWatchdog() {
        if (syncWatchdogTimer) {
            window.clearTimeout(syncWatchdogTimer);
            syncWatchdogTimer = null;
        }
    }

    function updateCloudStatus(detail = {}) {
        if (["synced", "error", "offline", "signed-out"].includes(detail.state)) {
            clearSyncWatchdog();
        }
        if (detail.state === "signed-in" || detail.state === "syncing") {
            if (!syncWatchdogTimer) {
                syncWatchdogTimer = window.setTimeout(() => {
                    syncWatchdogTimer = null;
                    const pill = document.getElementById("open-settings-sync");
                    const status = document.getElementById("sync-status");
                    const syncMessage = document.getElementById("sync-message");
                    if (pill) pill.dataset.syncState = "error";
                    if (status) status.textContent = "Error de sincronización";
                    if (syncMessage) {
                        syncMessage.textContent =
                            "Firestore no respondió después de iniciar sesión. Comprueba tu conexión, que la base exista y las reglas de seguridad.";
                        syncMessage.classList.add("error");
                    }
                }, 15000);
            }
        }
        const status = document.getElementById("sync-status");
        const description = document.getElementById("auth-description");
        const message = document.getElementById("sync-message");
        const signInButton = document.getElementById("auth-button");
        const signOutButton = document.getElementById("sign-out-button");
        const topbarSignOut = document.getElementById("topbar-sign-out");
        const pill = document.getElementById("open-settings-sync");
        const signedIn = Boolean(detail.signedIn);
        const labels = {
            "signed-out": "Solo dispositivo",
            "signed-in": "Conectado",
            syncing: "Sincronizando",
            synced: "En la nube",
            offline: "Sin conexión",
            error: "Error de sincronización",
        };
        const label =
            detail.state === "signed-in" && !navigator.onLine
                ? "Sin conexión"
                : labels[detail.state] || "Solo dispositivo";
        status.textContent = label;
        signInButton.hidden = signedIn;
        signOutButton.hidden = !signedIn;
        topbarSignOut.hidden = !signedIn;
        signInButton.disabled = detail.state === "syncing";
        if (detail.user) {
            description.textContent = `Sesión iniciada como ${detail.user}.`;
            signOutButton.textContent = "Cerrar sesión";
        } else if (signedIn) {
            description.textContent = "Tu información se sincroniza de forma privada entre tus dispositivos.";
        } else {
            description.textContent = "Conecta Google para acceder a tus datos desde otros dispositivos.";
        }
        if (detail.message) message.textContent = detail.message;
        else if (detail.state === "synced")
            message.textContent = "Tus cuentas, preferencias, método e historial están sincronizados.";
        else if (detail.state === "offline")
            message.textContent =
                "Sin conexión. Tus cambios quedan guardados en este dispositivo y se sincronizarán al reconectarte.";
        else if (detail.state === "error")
            message.textContent = detail.message || "No se pudo completar la sincronización.";
        else if (detail.state === "signed-out")
            message.textContent = "Los datos siguen disponibles localmente mientras no haya sesión.";
        pill.dataset.syncState =
            detail.state === "signed-in" && navigator.onLine
                ? "signed-in"
                : navigator.onLine
                  ? detail.state || "signed-out"
                  : "offline";
        if (["error", "signed-out", "signed-in", "synced", "offline"].includes(detail.state)) {
            signInButton.disabled = false;
            signInButton.innerHTML = "Conectar con Google <span>↗</span>";
        }
        pill.classList.toggle("sync-error", detail.state === "error");
        message.classList.toggle("error", detail.state === "error");

        const deviceLabel = document.getElementById("sync-device-id");
        const pendingLabel = document.getElementById("pending-sync-state");
        const lastSyncLabel = document.getElementById("last-sync-time");
        const conflictLabel = document.getElementById("sync-conflict");
        if (deviceLabel) deviceLabel.textContent = deviceId.slice(0, 8);
        if (pendingLabel) pendingLabel.textContent = detail.pending ? "Sí, esperando conexión" : "Sin cambios";
        if (lastSyncLabel) {
            const lastSync = detail.lastSync ? new Date(detail.lastSync) : null;
            lastSyncLabel.textContent =
                lastSync && !Number.isNaN(lastSync.getTime())
                    ? new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" }).format(lastSync)
                    : "Aún no realizada";
        }
        if (conflictLabel) {
            const conflictText = document.getElementById("sync-conflict-text");
            const reviewButton = document.getElementById("sync-conflict-review");
            if (detail.conflict) {
                conflictLabel.hidden = false;
                if (conflictText) conflictText.textContent = detail.conflict;
                if (reviewButton) reviewButton.hidden = false;
            } else {
                conflictLabel.hidden = true;
                if (conflictText) conflictText.textContent = "";
                if (reviewButton) reviewButton.hidden = true;
            }
        }
    }

    incomeInput.value = data.income;
    currencySelect.value = data.currency;
    document.getElementById("settings-currency").value = data.currency;
    applyTheme(data.theme === "dark" ? "dark" : "light");
    renderAllocations();
    renderHistory();
    renderMethods();
    renderAccountSettings();
    setPage("calculator");

    let onboardingStep = 1;
    let onboardingMode = data.accountMode;

    function renderOnboarding() {
        document.querySelectorAll("[data-onboarding-step]").forEach(step => {
            step.classList.toggle("active", Number(step.dataset.onboardingStep) === onboardingStep);
        });
        document.querySelectorAll(".onboarding-progress span").forEach((marker, index) => {
            marker.classList.toggle("active", index < onboardingStep);
        });
        document.getElementById("onboarding-back").hidden = onboardingStep === 1;
        document.getElementById("onboarding-next").innerHTML =
            onboardingStep === 3 ? "Comenzar <span>→</span>" : "Siguiente <span>→</span>";
        document.querySelectorAll("[data-onboarding-mode]").forEach(button => {
            const active = button.dataset.onboardingMode === onboardingMode;
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
        });
        const selection = document.getElementById("onboarding-selection");
        if (selection) {
            selection.textContent =
                onboardingMode === "single"
                    ? "✓ Seleccionado: todo el ingreso irá a una sola cuenta principal."
                    : "✓ Seleccionado: el ingreso se distribuirá entre varias cuentas y cajitas.";
        }
    }

    document.querySelectorAll("[data-onboarding-mode]").forEach(button => {
        button.addEventListener("click", () => {
            onboardingMode = button.dataset.onboardingMode;
            renderOnboarding();
        });
    });
    document.getElementById("onboarding-back").addEventListener("click", () => {
        onboardingStep = Math.max(1, onboardingStep - 1);
        renderOnboarding();
    });
    document.getElementById("onboarding-next").addEventListener("click", () => {
        if (onboardingStep < 3) {
            onboardingStep += 1;
            renderOnboarding();
            return;
        }
        data.accountMode = onboardingMode;
        data.onboardingComplete = true;
        saveData();
        renderAccountSettings();
        renderAllocations();
        document.getElementById("onboarding-dialog").close();
    });

    const resetDialog = document.getElementById("confirm-reset-dialog");
    const resetConfirmation = document.getElementById("reset-confirmation");
    const confirmResetButton = document.getElementById("confirm-reset-data");

    document.getElementById("open-reset-data").addEventListener("click", () => {
        resetConfirmation.value = "";
        confirmResetButton.disabled = true;
        document.getElementById("reset-confirmation-error").textContent = "";
        resetDialog.showModal();
        resetConfirmation.focus();
    });
    document.getElementById("cancel-reset-data").addEventListener("click", () => resetDialog.close());
    resetConfirmation.addEventListener("input", () => {
        const confirmed = resetConfirmation.value.trim() === "ELIMINAR";
        confirmResetButton.disabled = !confirmed;
        document.getElementById("reset-confirmation-error").textContent =
            resetConfirmation.value && !confirmed ? "La palabra de confirmación no coincide." : "";
    });
    confirmResetButton.addEventListener("click", () => {
        if (resetConfirmation.value.trim() !== "ELIMINAR") return;

        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(EXPENSES_KEY);
        localStorage.removeItem("theme-dark");
        expenses = [];
        data = normalizeData({});
        window.dispatchEvent(new CustomEvent("moneysplit:local-reset"));

        incomeInput.value = "";
        currencySelect.value = data.currency;
        document.getElementById("settings-currency").value = data.currency;
        applyTheme(data.theme);
        renderAllocations();
        renderHistory();
        renderMethods();
        renderAccountSettings();
        renderExpenseAccounts();
        renderExpenses();
        renderBalance();

        resetDialog.close();
        setPage("calculator");
        onboardingStep = 1;
        onboardingMode = data.accountMode;
        renderOnboarding();
        document.getElementById("onboarding-dialog").showModal();
        showToast("Datos locales eliminados. Comienza de nuevo.");
    });

    const hasStoredData = Boolean(localStorage.getItem(STORAGE_KEY));
    const onboardingComplete = data.onboardingComplete || hasStoredData;
    if (!onboardingComplete) {
        renderOnboarding();
        const onboardingDialog = document.getElementById("onboarding-dialog");
        if (typeof onboardingDialog.showModal === "function") onboardingDialog.showModal();
    }

    incomeInput.addEventListener("input", () => {
        const value = Number(incomeInput.value);
        if (Number.isFinite(value) && value > 1000000000) {
            incomeInput.value = "1000000000";
        }
        data.income =
            incomeInput.value === "" || !Number.isFinite(value) || value < 0 ? "" : String(Math.min(value, 1000000000));
        saveData();
        renderAllocations();
    });

    currencySelect.addEventListener("change", () => setCurrency(currencySelect.value));
    document.getElementById("settings-currency").addEventListener("change", event => setCurrency(event.target.value));
    document.getElementById("theme-toggle").addEventListener("click", () => {
        applyTheme(data.theme === "dark" ? "light" : "dark");
        saveData();
    });
    document.getElementById("open-settings-sync").addEventListener("click", () => setPage("settings"));
    document.querySelectorAll(".mode-option").forEach(button =>
        button.addEventListener("click", () => {
            if (data.accountMode === button.dataset.accountMode) return;
            data.accountMode = button.dataset.accountMode;
            saveData();
            renderAccountSettings();
            renderAllocations();
            renderExpenseAccounts();
            renderBalance();
        }),
    );
    document.getElementById("add-account").addEventListener("click", () => {
        if (data.accountMode === "single") {
            showToast("Cambia a múltiples cuentas para agregar nuevos destinos.");
            return;
        }
        const id = globalThis.crypto?.randomUUID?.() || `account-${Date.now()}`;
        data.accounts.push({
            id,
            institution: "Otra institución",
            name: "Nueva cuenta",
            type: "Cuenta líquida",
            purpose: "free",
            allocation: 0,
            annualRate: 0,
            openingBalance: 0,
        });
        saveData();
        renderAccountSettings();
        renderAllocations();
        renderExpenseAccounts();
        renderBalance();
    });
    const accountsList = document.getElementById("accounts-list");
    accountsList.addEventListener("input", event => {
        const field = event.target.closest("[data-account-field]");
        const editor = field?.closest(".account-editor");
        if (!field || !editor) return;
        const account =
            editor.dataset.accountKind === "single"
                ? data.singleAccount
                : data.accounts[Number(editor.dataset.accountIndex)];
        if (!account) return;
        const property = field.dataset.accountField;
        let value = field.value;
        if (property === "allocation" || property === "annualRate" || property === "openingBalance") {
            value = Number(value);
            if (!Number.isFinite(value) || value < 0 || (property !== "openingBalance" && value > 100)) return;
        } else if (typeof value !== "string" || value.trim() === "") {
            return;
        }
        account[property] = value;
        saveData();
        renderAllocations();
        renderExpenseAccounts();
        renderBalance();
    });
    accountsList.addEventListener("change", event => {
        const field = event.target.closest("[data-account-field]");
        const editor = field?.closest(".account-editor");
        if (!field || !editor) return;
        const account =
            editor.dataset.accountKind === "single"
                ? data.singleAccount
                : data.accounts[Number(editor.dataset.accountIndex)];
        if (
            account &&
            field.value === "" &&
            (field.dataset.accountField === "institution" || field.dataset.accountField === "name")
        ) {
            field.value = account[field.dataset.accountField];
        }
        renderAccountSettings();
    });
    accountsList.addEventListener("click", event => {
        const removeButton = event.target.closest(".remove-account");
        const editor = removeButton?.closest(".account-editor");
        if (!editor || data.accounts.length <= 1) return;
        data.accounts.splice(Number(editor.dataset.accountIndex), 1);
        saveData();
        renderAccountSettings();
        renderAllocations();
    });
    document.getElementById("auth-button").addEventListener("click", event => {
        if (event.currentTarget.disabled) return;
        event.currentTarget.disabled = true;
        event.currentTarget.textContent = "Conectando…";
        window.dispatchEvent(new CustomEvent("moneysplit:sign-in"));
    });
    const signOutConfirmDialog = document.getElementById("sign-out-confirm-dialog");
    const openSignOutConfirmation = () => signOutConfirmDialog.showModal();

    document.getElementById("sign-out-button").addEventListener("click", openSignOutConfirmation);
    document.getElementById("topbar-sign-out").addEventListener("click", openSignOutConfirmation);
    document.getElementById("cancel-sign-out").addEventListener("click", () => signOutConfirmDialog.close());
    document.getElementById("confirm-sign-out").addEventListener("click", () => {
        signOutConfirmDialog.close();
        window.dispatchEvent(new CustomEvent("moneysplit:sign-out"));
    });

    drawerToggle.addEventListener("click", () => setDrawerOpen(drawerToggle.getAttribute("aria-expanded") !== "true"));
    backdrop.addEventListener("click", () => setDrawerOpen(false));
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && drawerToggle.getAttribute("aria-expanded") === "true") {
            setDrawerOpen(false);
            drawerToggle.focus();
        }
    });
    document.querySelectorAll(".nav-link").forEach(link =>
        link.addEventListener("click", event => {
            event.preventDefault();
            setPage(link.dataset.page);
            setDrawerOpen(false);
            drawerToggle.focus();
        }),
    );
    document.getElementById("brand-home").addEventListener("click", event => {
        event.preventDefault();
        setPage("calculator");
        setDrawerOpen(false);
    });

    methodGrid.addEventListener("click", event => {
        const button = event.target.closest(".method-select");
        if (!button) return;
        data.activeMethod = button.dataset.methodId;
        saveData();
        renderMethods();
        renderAllocations();
        showToast(`${activeMethod().name} es ahora tu método activo.`);
        setPage("calculator");
        setDrawerOpen(false);
    });

    document.getElementById("save-distribution").addEventListener("click", () => {
        const income = Number(data.income);
        if (!Number.isFinite(income) || income <= 0) {
            showToast("Ingresa un monto mayor a cero antes de guardar.");
            incomeInput.focus();
            return;
        }
        data.history.unshift({
            income,
            currency: data.currency,
            methodId: activeMethod().id,
            methodName: activeMethod().name,
            allocations: { ...activeMethod().allocations },
            categoryNames: activeMethod().categoryNames ? { ...activeMethod().categoryNames } : null,
            date: new Date().toISOString(),
        });
        data.history = data.history.slice(0, 50);
        if (saveData()) {
            renderHistory();
            renderBalance();
            showToast("Distribución guardada en tu historial.");
        }
    });

    const expenseAmount = document.getElementById("expense-amount");
    document.querySelectorAll("[data-expense-key]").forEach(button => {
        button.addEventListener("click", () => {
            const key = button.dataset.expenseKey;
            let value = expenseAmount.value || "";
            if (key === "back") value = value.slice(0, -1);
            else if (key === ".") {
                if (!value.includes(".")) value = value ? `${value}.` : "0.";
            } else if (key === "0" && value === "0") value = "0";
            else value = value === "0" ? key : `${value}${key}`;
            expenseAmount.value = value;
        });
    });

    document.getElementById("expense-form").addEventListener("submit", event => {
        event.preventDefault();
        const amount = Number(expenseAmount.value);
        if (!Number.isFinite(amount) || amount <= 0) {
            showToast("Ingresa un monto mayor a cero.");
            expenseAmount.focus();
            return;
        }
        const date = document.getElementById("expense-date").value;
        if (!date) {
            showToast("Selecciona la fecha del gasto.");
            return;
        }
        const accountSelect = document.getElementById("expense-account");
        const accountId = accountSelect.value;
        const accountName = accountId ? accountSelect.options[accountSelect.selectedIndex]?.text || "" : "";
        expenses.unshift({
            id: globalThis.crypto?.randomUUID?.() || `expense-${Date.now()}`,
            amount,
            category: document.getElementById("expense-category").value,
            date,
            note: document.getElementById("expense-note").value.trim(),
            accountId,
            accountName,
            currency: data.currency,
            createdAt: Date.now(),
        });
        expenses = expenses.slice(0, 500);
        if (saveExpenses()) {
            expenseAmount.value = "";
            document.getElementById("expense-note").value = "";
            renderExpenses();
            renderBalance();
            showToast("Gasto registrado.");
        }
    });

    const expenseConfirmDialog = document.getElementById("expense-confirm-dialog");
    let pendingExpenseDelete = null;

    function openExpenseConfirmation(type, expenseId = null) {
        pendingExpenseDelete = { type, expenseId };
        const title = document.getElementById("expense-confirm-title");
        const copy = document.getElementById("expense-confirm-copy");
        if (type === "all") {
            title.textContent = "¿Eliminar todos los gastos?";
            copy.textContent = `Se eliminarán los ${expenses.length} gastos registrados. Esta acción no se puede deshacer.`;
        } else {
            title.textContent = "¿Eliminar este gasto?";
            copy.textContent = "Esta acción eliminará el movimiento seleccionado.";
        }
        expenseConfirmDialog.showModal();
    }

    document.getElementById("expense-list").addEventListener("click", event => {
        const button = event.target.closest("[data-expense-id]");
        if (!button) return;
        openExpenseConfirmation("one", button.dataset.expenseId);
    });

    document.getElementById("clear-expenses").addEventListener("click", () => {
        if (!expenses.length) {
            showToast("No hay gastos para borrar.");
            return;
        }
        openExpenseConfirmation("all");
    });

    document.getElementById("cancel-expense-delete").addEventListener("click", () => {
        pendingExpenseDelete = null;
        expenseConfirmDialog.close();
    });

    document.getElementById("confirm-expense-delete").addEventListener("click", () => {
        if (!pendingExpenseDelete) return;
        const deleteType = pendingExpenseDelete.type;
        if (deleteType === "all") {
            expenses = [];
        } else {
            expenses = expenses.filter(expense => expense.id !== pendingExpenseDelete.expenseId);
        }
        pendingExpenseDelete = null;
        expenseConfirmDialog.close();
        if (saveExpenses()) {
            renderExpenses();
            renderBalance();
            showToast(deleteType === "all" ? "Gastos eliminados." : "Gasto eliminado.");
        }
    });

    document.querySelectorAll("[data-period]").forEach(button => {
        button.addEventListener("click", () => {
            activeSummaryPeriod = button.dataset.period;
            document
                .querySelectorAll("[data-period]")
                .forEach(item => item.classList.toggle("active", item === button));
            renderBalance();
        });
    });

    document.getElementById("clear-history").addEventListener("click", () => {
        if (!data.history.length) {
            showToast("Tu historial ya está vacío.");
            return;
        }
        data.history = [];
        if (saveData()) {
            renderHistory();
            renderBalance();
            showToast("Historial eliminado.");
        }
    });

    const customMethodDialog = document.getElementById("custom-method-dialog");
    document.getElementById("open-custom-method").addEventListener("click", () => {
        document.getElementById("custom-form-message").textContent = "";
        document.getElementById("custom-form-message").classList.remove("error");
        customMethodDialog.showModal();
        document.getElementById("custom-name").focus();
    });
    document.getElementById("cancel-custom-method").addEventListener("click", () => customMethodDialog.close());

    document.getElementById("custom-method-form").addEventListener("submit", event => {
        event.preventDefault();
        const message = document.getElementById("custom-form-message");
        const allocations = {
            growth: Number(document.getElementById("custom-growth").value),
            stability: Number(document.getElementById("custom-stability").value),
            essentials: Number(document.getElementById("custom-essentials").value),
            rewards: Number(document.getElementById("custom-rewards").value),
        };
        if (Object.values(allocations).some(value => !Number.isFinite(value) || value < 0 || value > 100)) {
            message.textContent = "Cada porcentaje debe estar entre 0 y 100.";
            message.classList.add("error");
            return;
        }
        if (allocationTotal(allocations) !== 100) {
            message.textContent = `Los porcentajes suman ${allocationTotal(allocations)}%. Deben sumar exactamente 100%.`;
            message.classList.add("error");
            return;
        }
        const name = document.getElementById("custom-name").value.trim();
        const categoryNames = {
            growth: document.getElementById("custom-growth-name").value.trim(),
            stability: document.getElementById("custom-stability-name").value.trim(),
            essentials: document.getElementById("custom-essentials-name").value.trim(),
            rewards: document.getElementById("custom-rewards-name").value.trim(),
        };
        if (!name || Object.values(categoryNames).some(categoryName => !categoryName)) {
            message.textContent = "Escribe un nombre para el método y cada categoría.";
            message.classList.add("error");
            return;
        }
        const method = {
            id: `custom-${Date.now()}`,
            name,
            subtitle: "Tu método personalizado",
            description: "Un reparto diseñado por ti para tus necesidades y prioridades.",
            allocations,
            categoryNames,
        };
        const previousMethod = data.activeMethod;
        data.customMethods.push(method);
        data.activeMethod = method.id;
        if (saveData()) {
            message.textContent = "Método guardado. Ya está activo en tu calculadora.";
            message.classList.remove("error");
            renderMethods();
            renderAllocations();
            customMethodDialog.close();
            showToast(`${name} está listo y activo.`);
        } else {
            data.customMethods = data.customMethods.filter(item => item.id !== method.id);
            data.activeMethod = previousMethod;
        }
    });

    function updateConnectionStatus() {
        const status = document.getElementById("connection-status");
        status.classList.toggle("offline", !navigator.onLine);
        status.lastChild.textContent = navigator.onLine ? " En línea" : " Sin conexión";
    }
    window.addEventListener("online", updateConnectionStatus);
    window.addEventListener("offline", updateConnectionStatus);
    updateConnectionStatus();
    updateCloudStatus();
    window.addEventListener("moneysplit:cloud-status", event => updateCloudStatus(event.detail));

    document.getElementById("sync-conflict-review")?.addEventListener("click", () => {
        let snapshots = [];
        try {
            snapshots = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) || "[]");
        } catch (error) {
            snapshots = [];
        }
        if (!snapshots.length) {
            showToast("No hay una copia remota recuperable disponible.");
            return;
        }
        if (
            !window.confirm(
                "¿Restaurar la última copia remota disponible en este dispositivo? Tus datos locales actuales serán reemplazados por esa copia.",
            )
        )
            return;
        data = normalizeData(snapshots[0].appData);
        incomeInput.value = data.income;
        currencySelect.value = data.currency;
        document.getElementById("settings-currency").value = data.currency;
        applyTheme(data.theme);
        saveData(true);
        renderAllocations();
        renderHistory();
        renderMethods();
        renderAccountSettings();
        document.getElementById("sync-conflict").hidden = true;
        showToast("Snapshot remoto restaurado en este dispositivo.");
    });

    function uniqueById(items, getId) {
        const merged = new Map();
        items.forEach(item => merged.set(getId(item), item));
        return [...merged.values()];
    }

    function mergeRemoteData(remoteData) {
        const remote = normalizeData(remoteData);
        const local = normalizeData(data);
        let baseline = {};
        try {
            baseline = JSON.parse(localStorage.getItem(LAST_SYNC_KEY) || "{}");
        } catch (error) {
            baseline = {};
        }

        const snapshots = (() => {
            try {
                return JSON.parse(localStorage.getItem(SNAPSHOT_KEY) || "[]");
            } catch (error) {
                return [];
            }
        })();
        snapshots.unshift({
            savedAt: Date.now(),
            fromDeviceId: remote.updatedByDeviceId || "desconocido",
            appData: remote,
        });
        localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshots.slice(0, 10)));

        const conflictSections = [];
        const sectionStamp = (state, section) =>
            Number(state.sectionUpdatedAt?.[section]) || Number(state.updatedAt) || 0;
        const baselineStamp = section =>
            Number(baseline.sectionUpdatedAt?.[section]) || Number(baseline.updatedAt) || 0;

        const hasSyncBaseline = Object.keys(baseline).length > 0;
        sectionNames.forEach(section => {
            const localStamp = sectionStamp(local, section);
            const remoteStamp = sectionStamp(remote, section);
            const baseStamp = baselineStamp(section);

            if (!hasSyncBaseline) {
                if (remoteStamp > localStamp) {
                    applyRemoteSection(section);
                }
                return;
            }

            const localChanged = localStamp > baseStamp;
            const remoteChanged = remoteStamp > baseStamp;

            const safeUnionSection = section === "history" || section === "customMethods";
            if (localChanged && remoteChanged && !safeUnionSection) {
                conflictSections.push(section);
                local.sectionUpdatedAt = {
                    ...(local.sectionUpdatedAt || {}),
                    [section]: Math.max(localStamp, remoteStamp),
                };
                return;
            }

            if (!remoteChanged) return;

            applyRemoteSection(section);
        });

        function applyRemoteSection(section) {
            const remoteSectionStamp = Number(remote.sectionUpdatedAt?.[section]) || Number(remote.updatedAt) || 0;
            if (section === "history") {
                local.history = uniqueById(
                    [...(local.history || []), ...(remote.history || [])],
                    entry => entry.id || `${entry.date}-${entry.income}-${entry.methodName}-${entry.currency}`,
                ).slice(0, 50);
                local.sectionUpdatedAt.history = remoteSectionStamp;
            } else if (section === "customMethods") {
                local.customMethods = uniqueById(
                    [...(local.customMethods || []), ...(remote.customMethods || [])],
                    method => method.id,
                );
                local.sectionUpdatedAt.customMethods = remoteSectionStamp;
            } else if (section === "accounts") {
                local.accounts = uniqueById(
                    [...(local.accounts || []), ...(remote.accounts || [])],
                    account => account.id,
                );
                local.singleAccount = remote.singleAccount;
                local.accountMode = remote.accountMode;
                local.sectionUpdatedAt.accounts = remoteSectionStamp;
            } else if (section === "income") {
                local.income = remote.income;
                local.sectionUpdatedAt.income = remoteSectionStamp;
            } else if (section === "preferences") {
                local.currency = remote.currency;
                local.activeMethod = remote.activeMethod;
                local.sectionUpdatedAt.preferences = remoteSectionStamp;
            } else if (section === "theme") {
                local.theme = remote.theme;
                local.sectionUpdatedAt.theme = remoteSectionStamp;
            } else if (section === "onboarding") {
                local.onboardingComplete = remote.onboardingComplete;
                local.sectionUpdatedAt.onboarding = remoteSectionStamp;
            }
        }

        data = normalizeData(local);
        data.updatedAt = Math.max(Number(local.updatedAt) || 0, Number(remote.updatedAt) || 0);
        data.updatedByDeviceId = remote.updatedByDeviceId || local.updatedByDeviceId;
        incomeInput.value = data.income;
        currencySelect.value = data.currency;
        document.getElementById("settings-currency").value = data.currency;
        applyTheme(data.theme);
        saveData(false);
        renderAllocations();
        renderHistory();
        renderMethods();
        renderAccountSettings();

        localStorage.setItem(
            LAST_SYNC_KEY,
            JSON.stringify({
                updatedAt: remote.updatedAt,
                updatedByDeviceId: remote.updatedByDeviceId,
                sectionUpdatedAt: remote.sectionUpdatedAt,
            }),
        );

        return {
            merged: true,
            conflictSections,
            remoteDeviceId: remote.updatedByDeviceId || "desconocido",
            remoteUpdatedAt: remote.updatedAt,
        };
    }

    window.MoneySplitSync = {
        getDeviceId() {
            return deviceId;
        },
        getState() {
            return JSON.parse(JSON.stringify(data));
        },
        mergeRemote(remoteData) {
            return mergeRemoteData(remoteData);
        },
        applyRemote(remoteData) {
            mergeRemoteData(remoteData);
        },
        markSynced() {
            localStorage.setItem(
                LAST_SYNC_KEY,
                JSON.stringify({
                    updatedAt: data.updatedAt,
                    updatedByDeviceId: deviceId,
                    sectionUpdatedAt: data.sectionUpdatedAt,
                }),
            );
        },
    };

    document.getElementById("expense-date").value = new Date().toISOString().slice(0, 10);
    document.getElementById("expense-currency-symbol").textContent =
        new Intl.NumberFormat("es-MX", { style: "currency", currency: data.currency, maximumFractionDigits: 0 })
            .formatToParts(0)
            .find(part => part.type === "currency")?.value || "$";
    renderExpenseAccounts();
    renderExpenses();
    renderBalance();

    let firebaseImport;
    function loadFirebaseIntegration() {
        if (!navigator.onLine || firebaseImport) return;
        firebaseImport = import("./firebase-sync.js").catch(error => {
            firebaseImport = null;
            console.error("No se pudo cargar la integración de Firebase. La app local sigue disponible.", error);
            window.dispatchEvent(
                new CustomEvent("moneysplit:cloud-status", {
                    detail: {
                        state: "error",
                        message: "Firebase no está disponible. Conéctate a internet e inténtalo de nuevo.",
                    },
                }),
            );
        });
    }
    loadFirebaseIntegration();
    window.addEventListener("online", loadFirebaseIntegration);
    window.addEventListener("offline", () => {
        window.dispatchEvent(
            new CustomEvent("moneysplit:cloud-status", {
                detail: { state: "offline", signedIn: Boolean(window.MoneySplitSyncUser) },
            }),
        );
    });

    if ("serviceWorker" in navigator && window.isSecureContext) {
        window.addEventListener("load", () => {
            navigator.serviceWorker.register("./sw.js").catch(error => {
                console.error("No se pudo registrar el Service Worker.", error);
            });
        });
    }
})();
