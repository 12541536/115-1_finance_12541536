(() => {
  "use strict";

  const WHITELIST = ["willy117@gmail.com", "hank59468@gmail.com"];
  const CATEGORIES = {
    expense: ["餐飲", "交通", "服飾", "娛樂", "禮物", "居家", "購物", "其他"],
    income: ["薪資", "其他"]
  };
  const COLORS = ["#685bd4", "#42b894", "#f0aa77", "#85a4dd", "#d986a7", "#a9b5c7", "#c5b268", "#8fb9ba"];

  const seed = {
    openingCash: 0,
    currentUser: null,
    transactions: [
      { id: "seed-1", title: "薪資", type: "income", category: "薪資", amount: 65600, date: "2025-12-01" },
      { id: "seed-2", title: "聚餐", type: "expense", category: "餐飲", amount: 1350, date: "2025-12-03" },
      { id: "seed-3", title: "交通", type: "expense", category: "交通", amount: 1080, date: "2025-12-05" },
      { id: "seed-4", title: "晚餐", type: "expense", category: "餐飲", amount: 560, date: "2025-12-06" },
      { id: "seed-5", title: "衣服", type: "expense", category: "服飾", amount: 680, date: "2025-12-08" },
      { id: "seed-6", title: "卡拉OK", type: "expense", category: "娛樂", amount: 5000, date: "2025-12-10" },
      { id: "seed-7", title: "聖誕禮物", type: "expense", category: "禮物", amount: 2960, date: "2025-12-12" },
      { id: "seed-8", title: "房租", type: "expense", category: "居家", amount: 12000, date: "2025-12-15" }
    ],
    stocks: [
      { ticker: "2330", name: "台積電", price: 2150, currency: "TWD", lots: [{ date: "2025-11-26", shares: 10, cost: 2150 }] },
      { ticker: "0050", name: "元大台灣50", price: 91.5151515152, currency: "TWD", lots: [{ date: "2025-11-06", shares: 650, cost: 93 }, { date: "2025-12-15", shares: 175, cost: 86 }] },
      { ticker: "MU", name: "美光", price: 724.1666666667, currency: "USD", lots: [{ date: "2025-07-29", shares: 70, cost: 770 }, { date: "2025-11-05", shares: 50, cost: 660 }] }
    ],
    currencies: [
      { code: "USD", name: "美元", amount: 1850, costRate: 32, rate: 32 },
      { code: "JPY", name: "日圓", amount: 250000, costRate: 0.21, rate: 0.21 },
      { code: "EUR", name: "歐元", amount: 5000, costRate: 34, rate: 34 }
    ]
  };
  let state = structuredClone(seed);
  let toastTimer;
  const currencyNames = { TWD: "新台幣", USD: "美元", JPY: "日圓", EUR: "歐元" };

  function normalizeEmail(email) {
    return String(email).trim().toLowerCase();
  }

  function storageKeyFor(email) {
    return `finance_data_${normalizeEmail(email)}`;
  }

  function loadAccountData(email) {
    const saved = localStorage.getItem(storageKeyFor(email));
    if (saved === null) return { ...structuredClone(seed), currentUser: email };
    const parsed = JSON.parse(saved);
    if (!parsed || !Array.isArray(parsed.transactions) || !Array.isArray(parsed.stocks) || !Array.isArray(parsed.currencies)) {
      throw new Error("此 Email 的本機資料格式不正確");
    }
    return { ...structuredClone(seed), ...parsed, currentUser: email };
  }

  function saveState() {
    const email = normalizeEmail(state.currentUser || "");
    if (!email) return;
    try {
      const accountData = {
        openingCash: state.openingCash,
        transactions: state.transactions,
        stocks: state.stocks,
        currencies: state.currencies
      };
      localStorage.setItem(storageKeyFor(email), JSON.stringify(accountData));
    } catch (error) {
      console.error(`無法儲存 ${email} 的本機金融資料：`, error);
      showToast("無法儲存此帳號資料，請檢查瀏覽器儲存空間設定。");
    }
  }

  function formatMoney(value, digits = 0) {
    return new Intl.NumberFormat("zh-TW", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
  }

  function money(value, currency = "TWD", digits = 0) {
    return `${currency === "TWD" ? "NT$" : currency + " "}${formatMoney(value, digits)}`;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }

  function showToast(message) {
    const toast = document.querySelector("#toast");
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("show"), 2600);
  }

  function showTab(tabId) {
    document.querySelectorAll(".page-section").forEach(section => section.classList.toggle("active", section.id === tabId));
    document.querySelectorAll(".nav-link").forEach(button => button.classList.toggle("active", button.dataset.tab === tabId));
    const activeButton = document.querySelector(`.nav-link[data-tab="${tabId}"]`);
    if (activeButton) document.querySelector("#page-name").textContent = activeButton.textContent.trim();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cashBalance() {
    return state.openingCash + state.transactions.reduce((total, item) => total + (item.type === "income" ? item.amount : -item.amount), 0);
  }

  function isAdmin() {
    return WHITELIST.includes(state.currentUser?.toLowerCase());
  }

  function canWrite() {
    return Boolean(state.currentUser);
  }

  function stockShares(stock) {
    return stock.lots.reduce((total, lot) => total + lot.shares, 0);
  }

  function stockAverageCost(stock) {
    return stock.lots.reduce((total, lot) => total + lot.shares * lot.cost, 0) / stockShares(stock);
  }

  function stockTwd(stock) {
    const exchangeRate = stock.currency === "TWD" ? 1 : (state.currencies.find(currency => currency.code === stock.currency)?.rate || 1);
    return stockShares(stock) * stock.price * exchangeRate;
  }

  function stockCostTwd(stock) {
    const exchangeRate = stock.currency === "TWD" ? 1 : (state.currencies.find(currency => currency.code === stock.currency)?.rate || 1);
    return stock.lots.reduce((total, lot) => total + lot.shares * lot.cost, 0) * exchangeRate;
  }

  function renderOverview() {
    const income = state.transactions.filter(item => item.type === "income").reduce((sum, item) => sum + item.amount, 0);
    const expense = state.transactions.filter(item => item.type === "expense").reduce((sum, item) => sum + item.amount, 0);
    const stockValue = state.stocks.reduce((sum, stock) => sum + stockTwd(stock), 0);
    const stockCost = state.stocks.reduce((sum, stock) => sum + stockCostTwd(stock), 0);
    const fxValue = state.currencies.reduce((sum, currency) => sum + currency.amount * currency.rate, 0);
    const fxCost = state.currencies.reduce((sum, currency) => sum + currency.amount * currency.costRate, 0);
    const total = cashBalance() + stockValue + fxValue;
    document.querySelector("#total-assets").textContent = money(total);
    document.querySelector("#total-income").textContent = money(income);
    document.querySelector("#total-expense").textContent = money(expense);
    const pnl = stockValue - stockCost + fxValue - fxCost;
    const pnlNode = document.querySelector("#investment-pnl");
    pnlNode.textContent = `${pnl >= 0 ? "+" : "−"}${money(Math.abs(pnl))}`;
    pnlNode.classList.toggle("negative", pnl < 0);

    const byCategory = {};
    state.transactions.filter(item => item.type === "expense").forEach(item => {
      byCategory[item.category] = (byCategory[item.category] || 0) + item.amount;
    });
    const categories = Object.entries(byCategory).sort((a, b) => b[1] - a[1]);
    const categoryTotal = categories.reduce((sum, entry) => sum + entry[1], 0);
    document.querySelector("#chart-total").textContent = categoryTotal ? formatMoney(categoryTotal) : "0";
    const segments = categories.map((entry, index) => {
      const start = categories.slice(0, index).reduce((sum, item) => sum + item[1], 0) / (categoryTotal || 1) * 100;
      const end = start + entry[1] / (categoryTotal || 1) * 100;
      return `${COLORS[index % COLORS.length]} ${start}% ${end}%`;
    });
    document.querySelector("#expense-donut").style.background = segments.length ? `conic-gradient(${segments.join(",")})` : "#e8ebf1";
    document.querySelector("#expense-legend").innerHTML = categories.length
      ? categories.slice(0, 5).map(([name, amount], index) => `<div class="legend-item"><span class="legend-name"><i class="legend-dot" style="background:${COLORS[index % COLORS.length]}"></i>${escapeHtml(name)}</span><strong>${Math.round(amount / categoryTotal * 100)}%</strong></div>`).join("")
      : '<div class="legend-item">尚無支出記錄</div>';
    const savings = income ? Math.max(0, Math.min(100, (income - expense) / income * 100)) : 0;
    document.querySelector("#savings-rate").textContent = `${Math.round(savings)}%`;
    document.querySelector("#savings-bar").style.width = `${savings}%`;
    document.querySelector("#recent-transactions").innerHTML = [...state.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map(item => `
      <div class="activity-item"><span class="activity-symbol ${item.type}">${item.type === "income" ? "↗" : "↘"}</span><div class="activity-copy"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.category)} · ${escapeHtml(item.date.slice(5).replace("-", "/"))}</small></div><span class="activity-amount ${item.type === "income" ? "positive" : "negative"}">${item.type === "income" ? "+" : "−"}${money(item.amount)}</span></div>`).join("") || '<div class="empty-row">目前沒有收支記錄</div>';
    const allocation = [
      { name: "現金", value: cashBalance(), color: "#685bd4" },
      { name: "股票", value: stockValue, color: "#42b894" },
      { name: "外幣", value: fxValue, color: "#f0aa77" }
    ];
    document.querySelector("#asset-allocation").innerHTML = allocation.map(item => {
      const percent = total > 0 ? Math.max(0, item.value / total * 100) : 0;
      return `<div class="allocation-row"><span>${item.name}</span><span class="allocation-track"><i style="width:${percent}%;background:${item.color}"></i></span><strong>${money(item.value)}</strong><small>${Math.round(percent)}%</small></div>`;
    }).join("");
    const email = state.currentUser;
    document.querySelector("#greeting-name").textContent = email ? email.split("@")[0] : "朋友";
  }

  function renderTransactions() {
    const filter = document.querySelector("#transaction-filter").value;
    const rows = [...state.transactions].filter(item => filter === "all" || item.type === filter).sort((a, b) => b.date.localeCompare(a.date));
    document.querySelector("#transaction-count").textContent = `共 ${rows.length} 筆記錄`;
    document.querySelector("#transaction-rows").innerHTML = rows.length ? rows.map(item => `
      <tr><td><strong>${escapeHtml(item.title)}</strong></td><td><span class="category-tag">${escapeHtml(item.category)}</span></td><td>${escapeHtml(item.date)}</td><td class="amount-col ${item.type === "income" ? "positive" : ""}">${item.type === "income" ? "+" : "−"}${money(item.amount)}</td><td>${canWrite() ? `<button class="delete-button" type="button" data-delete="${escapeHtml(item.id)}" aria-label="刪除${escapeHtml(item.title)}">×</button>` : ""}</td></tr>`).join("") : '<tr><td class="empty-row" colspan="5">沒有符合條件的記錄</td></tr>';
    const form = document.querySelector("#transaction-form");
    form.querySelectorAll("input, select, button").forEach(control => {
      control.disabled = !canWrite();
    });
    document.querySelector("#transaction-form-hint").textContent = canWrite()
      ? "新增資料會保存在此瀏覽器中。"
      : "登入後即可新增或刪除收支記錄。";
    document.querySelector("#add-transaction-shortcut").classList.toggle("hidden", !canWrite());
  }

  function renderInvestments() {
    const stockValue = state.stocks.reduce((sum, stock) => sum + stockTwd(stock), 0);
    const stockCost = state.stocks.reduce((sum, stock) => sum + stockCostTwd(stock), 0);
    const fxValue = state.currencies.reduce((sum, currency) => sum + currency.amount * currency.rate, 0);
    const fxCost = state.currencies.reduce((sum, currency) => sum + currency.amount * currency.costRate, 0);
    const stockPnl = stockValue - stockCost;
    const fxPnl = fxValue - fxCost;
    document.querySelector("#stock-value").textContent = money(stockValue);
    document.querySelector("#stock-pnl").textContent = `${stockPnl >= 0 ? "+" : "−"}${money(Math.abs(stockPnl))}`;
    document.querySelector("#fx-value").textContent = money(fxValue);
    document.querySelector("#fx-pnl").textContent = `${fxPnl >= 0 ? "+" : "−"}${money(Math.abs(fxPnl))}`;
    document.querySelector("#stock-rows").innerHTML = state.stocks.map(stock => {
      const pnl = stockTwd(stock) - stockCostTwd(stock);
      const rate = stock.currency === "TWD" ? 1 : (state.currencies.find(currency => currency.code === stock.currency)?.rate || 1);
      const lots = stock.lots.map(lot => `${lot.date.slice(5).replace("-", "/")} ${formatMoney(lot.shares)} 股 @ ${money(lot.cost, stock.currency, 2)}`).join("、");
      return `<tr><td><strong>${escapeHtml(stock.ticker)}</strong><br><span class="table-caption">${escapeHtml(stock.name)} · ${lots}</span></td><td>${formatMoney(stockShares(stock))}</td><td>${money(stockAverageCost(stock), stock.currency, 2)}</td><td>${money(stock.price, stock.currency, 2)}</td><td class="amount-col ${pnl < 0 ? "negative" : "positive"}">${pnl >= 0 ? "+" : "−"}${money(Math.abs(pnl))}<br><span class="table-caption">${stock.currency === "TWD" ? "TWD" : `匯率 ${formatMoney(rate, 3)}`}</span></td></tr>`;
    }).join("");
    document.querySelector("#fx-list").innerHTML = state.currencies.map(currency => `
      <div class="fx-row"><span class="currency-badge">${escapeHtml(currency.code)}</span><div class="fx-copy"><strong>${escapeHtml(currency.name)}</strong><small>${formatMoney(currency.amount)} ${escapeHtml(currency.code)}</small></div><div class="fx-amount"><strong>${money(currency.amount * currency.rate)}</strong>${canWrite()
        ? `<label class="rate-editor">匯率<input type="number" min="0.0001" step="0.0001" required value="${currency.rate}" data-rate-code="${escapeHtml(currency.code)}" aria-label="${escapeHtml(currency.code)} 匯率（TWD）"></label>`
        : `<small>匯率 ${formatMoney(currency.rate, 3)} · 損益 ${money(currency.amount * (currency.rate - currency.costRate))}</small>`}</div></div>`).join("");
    const selector = document.querySelector("#convert-currency");
    if (!selector.options.length) {
      selector.innerHTML = state.currencies.map(currency => `<option value="${escapeHtml(currency.code)}">${escapeHtml(currency.code)}</option>`).join("");
    }
    renderConversion();
  }

  function renderConversion() {
    const amount = Number(document.querySelector("#convert-amount").value) || 0;
    const code = document.querySelector("#convert-currency").value;
    const currency = state.currencies.find(item => item.code === code);
    if (!currency) return;
    document.querySelector("#conversion-result").textContent = `${formatMoney(amount)} ${code} ≈ ${money(amount * currency.rate)}（${currencyNames[code]}）`;
  }

  function calculateInstallment(showError = false) {
    const principal = Number(document.querySelector("#principal").value);
    const months = Number(document.querySelector("#months").value);
    const apr = Number(document.querySelector("#apr").value);
    if (!Number.isFinite(principal) || principal <= 0 || !Number.isInteger(months) || months <= 0 || !Number.isFinite(apr) || apr < 0 || apr > 100) {
      if (showError) showToast("請輸入有效金額、期數與 0–100% 年利率。");
      return;
    }
    const rate = apr / 100 / 12;
    const payment = rate === 0 ? principal / months : principal * rate * (1 + rate) ** months / ((1 + rate) ** months - 1);
    const totalPayment = payment * months;
    document.querySelector("#monthly-payment").textContent = money(Math.round(payment));
    document.querySelector("#result-principal").textContent = money(principal);
    document.querySelector("#result-months").textContent = `${months} 期`;
    document.querySelector("#total-interest").textContent = money(Math.round(totalPayment - principal));
    document.querySelector("#total-payment").textContent = money(Math.round(totalPayment));
  }

  function renderAuth() {
    const signedIn = Boolean(state.currentUser);
    const admin = isAdmin();
    document.querySelector("#auth-title").textContent = signedIn ? "已登入個人空間" : "登入個人空間";
    document.querySelector("#login-email").value = signedIn ? state.currentUser : "";
    document.querySelector("#login-email").disabled = signedIn;
    document.querySelector("#login-form button[type=submit]").classList.toggle("hidden", signedIn);
    document.querySelector("#logout-button").classList.toggle("hidden", !signedIn);
    document.querySelector("#sidebar-user").textContent = signedIn ? state.currentUser : "訪客模式";
    document.querySelector("#sidebar-role").textContent = signedIn ? (admin ? "管理者" : "一般使用者（可讀／可寫）") : "尚未登入";
    document.querySelector("#auth-message").textContent = signedIn
      ? (admin
        ? `目前以 ${state.currentUser} 的管理者身分登入，可讀寫收支、調整匯率及重設測試資料。`
        : `目前以 ${state.currentUser} 登入：一般使用者（可讀／可寫），可新增／刪除收支及調整匯率；測試資料重設僅限管理者。`)
      : "輸入任意有效 Email 即可登入；管理者帳號可使用完整管理功能。";
    document.querySelector("#auth-message").className = `auth-message${signedIn ? " success" : ""}`;
    document.querySelector("#admin-tools").classList.toggle("hidden", !admin);
    document.querySelector("#permission-role-label").textContent = admin ? "目前：管理者" : signedIn ? "目前：一般使用者" : "登入後顯示角色";
  }

  function renderAll() {
    renderOverview();
    renderTransactions();
    renderInvestments();
    renderAuth();
  }

  function updateCategories(type) {
    const select = document.querySelector("#tx-category");
    select.innerHTML = CATEGORIES[type].map(category => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join("");
  }

  document.querySelectorAll(".nav-link").forEach(button => button.addEventListener("click", () => showTab(button.dataset.tab)));
  document.querySelectorAll("[data-goto]").forEach(button => button.addEventListener("click", () => showTab(button.dataset.goto)));
  document.querySelector("#transaction-form").addEventListener("submit", event => {
    event.preventDefault();
    if (!canWrite()) {
      showToast("請先登入展示模式，再新增收支記錄。");
      return;
    }
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get("amount"));
    const date = String(form.get("date"));
    if (!Number.isFinite(amount) || amount <= 0 || !date.startsWith("2025-12")) {
      showToast("請輸入正確金額，日期需為 2025 年 12 月。");
      return;
    }
    state.transactions.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: String(form.get("title")).trim(),
      type: String(form.get("type")),
      category: String(form.get("category")),
      amount,
      date
    });
    saveState();
    event.currentTarget.reset();
    document.querySelector("#tx-date").value = "2025-12-29";
    updateCategories("expense");
    renderAll();
    showToast("收支記錄已加入。");
  });
  document.querySelectorAll('input[name="type"]').forEach(input => input.addEventListener("change", event => updateCategories(event.target.value)));
  document.querySelector("#transaction-filter").addEventListener("change", renderTransactions);
  document.querySelector("#transaction-rows").addEventListener("click", event => {
    const button = event.target.closest("[data-delete]");
    if (!button) return;
    if (!canWrite()) {
      showToast("請先登入展示模式，再刪除收支記錄。");
      return;
    }
    state.transactions = state.transactions.filter(item => item.id !== button.dataset.delete);
    saveState();
    renderAll();
    showToast("收支記錄已刪除。");
  });
  document.querySelector("#installment-form").addEventListener("submit", event => {
    event.preventDefault();
    calculateInstallment(true);
  });
  document.querySelectorAll("#principal, #months, #apr").forEach(input => input.addEventListener("input", calculateInstallment));
  document.querySelector("#convert-amount").addEventListener("input", renderConversion);
  document.querySelector("#convert-currency").addEventListener("change", renderConversion);
  document.querySelector("#fx-list").addEventListener("change", event => {
    const input = event.target.closest("[data-rate-code]");
    if (!input) return;
    if (!canWrite()) {
      renderAll();
      showToast("請先登入展示模式，再調整匯率。");
      return;
    }
    const rate = Number(input.value);
    const currency = state.currencies.find(item => item.code === input.dataset.rateCode);
    if (!currency || !Number.isFinite(rate) || rate <= 0) {
      showToast("請輸入大於 0 的有效匯率。");
      renderAll();
      return;
    }
    currency.rate = rate;
    saveState();
    renderAll();
    showToast(`${currency.code} 匯率已更新。`);
  });
  document.querySelector("#login-form").addEventListener("submit", event => {
    event.preventDefault();
    const emailInput = document.querySelector("#login-email");
    if (!emailInput.checkValidity()) {
      emailInput.reportValidity();
      return;
    }
    const email = normalizeEmail(emailInput.value);
    try {
      const hasAccountData = localStorage.getItem(storageKeyFor(email)) !== null;
      state = loadAccountData(email);
      if (!hasAccountData) saveState();
    } catch (error) {
      console.error(`無法載入 ${email} 的本機金融資料：`, error);
      document.querySelector("#auth-message").textContent = "無法載入此 Email 的本機資料，請檢查瀏覽器儲存設定或資料格式。";
      document.querySelector("#auth-message").className = "auth-message error";
      return;
    }
    renderAll();
    showToast(isAdmin() ? "已進入管理者模式。" : "已進入一般使用者可讀／可寫模式。");
  });
  document.querySelector("#logout-button").addEventListener("click", () => {
    state = structuredClone(seed);
    renderAll();
    showToast("已登出展示模式。");
  });
  document.querySelector("#reset-data-button").addEventListener("click", () => {
    if (!isAdmin()) {
      showToast("只有管理者可以重設測試資料。");
      return;
    }
    if (!window.confirm("確定要清除目前修改，並重設為期末報告測試資料嗎？")) return;
    const currentUser = state.currentUser;
    state = structuredClone(seed);
    state.currentUser = currentUser;
    saveState();
    renderAll();
    showToast("已重設為期末報告測試資料。");
  });

  updateCategories("expense");
  renderAll();
  calculateInstallment();
})();
