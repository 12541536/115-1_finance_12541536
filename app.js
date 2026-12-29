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
    displayCurrency: "TWD",
    savingsGoal: { name: "緊急預備金", target: 100000 },
    installmentSettings: { principal: 60000, months: 12, apr: 3.5 },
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
  let editingTransactionId = null;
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
    if (!email) return false;
    try {
      const accountData = {
        openingCash: state.openingCash,
        displayCurrency: state.displayCurrency,
        savingsGoal: state.savingsGoal,
        installmentSettings: state.installmentSettings,
        transactions: state.transactions,
        stocks: state.stocks,
        currencies: state.currencies
      };
      localStorage.setItem(storageKeyFor(email), JSON.stringify(accountData));
      return true;
    } catch (error) {
      console.error(`無法儲存 ${email} 的本機金融資料：`, error);
      showToast("無法儲存此帳號資料，請檢查瀏覽器儲存空間設定。");
      return false;
    }
  }

  function isRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function isValidIsoDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  }

  function validateBackupPayload(payload, currentEmail) {
    const fail = message => { throw new Error(message); };
    if (!isRecord(payload) || payload.schemaVersion !== 1 || typeof payload.exportedAt !== "string" || !Number.isFinite(Date.parse(payload.exportedAt))) {
      fail("備份檔格式或版本不正確。");
    }
    if (typeof payload.accountEmail !== "string" || normalizeEmail(payload.accountEmail) !== normalizeEmail(currentEmail)) {
      fail("備份 Email 與目前登入帳號不一致，資料未匯入。");
    }
    if (!isRecord(payload.data)) fail("備份檔缺少帳號資料。");

    const data = payload.data;
    if (!Number.isFinite(data.openingCash) || !["TWD", "JPY", "USD"].includes(data.displayCurrency)) {
      fail("備份中的現金或顯示幣別欄位不正確。");
    }
    if (!Array.isArray(data.transactions) || !Array.isArray(data.stocks) || !Array.isArray(data.currencies)) {
      fail("備份中的收支、持股或外幣資料格式不正確。");
    }
    if (!isRecord(data.savingsGoal) || typeof data.savingsGoal.name !== "string" || !data.savingsGoal.name.trim() || data.savingsGoal.name.length > 24 || !Number.isFinite(data.savingsGoal.target) || data.savingsGoal.target <= 0) {
      fail("備份中的存錢目標欄位不正確。");
    }
    const settings = data.installmentSettings;
    if (!isRecord(settings) || !Number.isFinite(settings.principal) || settings.principal <= 0 || ![3, 6, 12, 18, 24, 36].includes(settings.months) || !Number.isFinite(settings.apr) || settings.apr < 0 || settings.apr > 100) {
      fail("備份中的分期設定欄位不正確。");
    }

    const transactionIds = new Set();
    for (const transaction of data.transactions) {
      if (!isRecord(transaction) || typeof transaction.id !== "string" || !transaction.id || transactionIds.has(transaction.id)
        || typeof transaction.title !== "string" || !transaction.title.trim() || transaction.title.length > 40
        || !Object.prototype.hasOwnProperty.call(CATEGORIES, transaction.type) || !CATEGORIES[transaction.type].includes(transaction.category)
        || !Number.isFinite(transaction.amount) || transaction.amount <= 0
        || !isValidIsoDate(transaction.date) || !transaction.date.startsWith("2025-12-")) {
        fail("備份中有無效或重複的收支記錄。");
      }
      transactionIds.add(transaction.id);
    }

    for (const stock of data.stocks) {
      if (!isRecord(stock) || typeof stock.ticker !== "string" || !stock.ticker.trim()
        || typeof stock.name !== "string" || !stock.name.trim()
        || !["TWD", "USD"].includes(stock.currency) || !Number.isFinite(stock.price) || stock.price < 0
        || !Array.isArray(stock.lots) || !stock.lots.length) {
        fail("備份中有無效的股票部位。");
      }
      for (const lot of stock.lots) {
        if (!isRecord(lot) || !isValidIsoDate(lot.date) || !Number.isFinite(lot.shares) || lot.shares <= 0 || !Number.isFinite(lot.cost) || lot.cost <= 0) {
          fail("備份中有無效的股票交易批次。");
        }
      }
    }

    const currencyCodes = new Set();
    for (const currency of data.currencies) {
      if (!isRecord(currency) || !["USD", "JPY", "EUR"].includes(currency.code) || currencyCodes.has(currency.code)
        || typeof currency.name !== "string" || !currency.name.trim() || !Number.isFinite(currency.amount) || currency.amount < 0
        || !Number.isFinite(currency.costRate) || currency.costRate <= 0 || !Number.isFinite(currency.rate) || currency.rate <= 0) {
        fail("備份中有無效或重複的外幣匯率資料。");
      }
      currencyCodes.add(currency.code);
    }
    if (!["USD", "JPY", "EUR"].every(code => currencyCodes.has(code))) {
      fail("備份缺少必要的外幣資料。");
    }

    return {
      openingCash: data.openingCash,
      displayCurrency: data.displayCurrency,
      savingsGoal: { name: data.savingsGoal.name.trim(), target: data.savingsGoal.target },
      installmentSettings: { principal: settings.principal, months: settings.months, apr: settings.apr },
      transactions: data.transactions.map(item => ({
        id: item.id,
        title: item.title.trim(),
        type: item.type,
        category: item.category,
        amount: item.amount,
        date: item.date
      })),
      stocks: data.stocks.map(stock => ({
        ticker: stock.ticker,
        name: stock.name,
        price: stock.price,
        currency: stock.currency,
        lots: stock.lots.map(lot => ({ date: lot.date, shares: lot.shares, cost: lot.cost }))
      })),
      currencies: data.currencies.map(currency => ({
        code: currency.code,
        name: currency.name,
        amount: currency.amount,
        costRate: currency.costRate,
        rate: currency.rate
      }))
    };
  }

  function backupPayload() {
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      accountEmail: normalizeEmail(state.currentUser),
      data: {
        openingCash: state.openingCash,
        displayCurrency: state.displayCurrency,
        transactions: state.transactions,
        stocks: state.stocks,
        currencies: state.currencies,
        installmentSettings: state.installmentSettings,
        savingsGoal: state.savingsGoal
      }
    };
  }

  function setBackupStatus(message, isError = false) {
    const status = document.querySelector("#backup-status");
    status.textContent = message;
    status.classList.toggle("error", isError);
  }

  function renderBackupControls() {
    const enabled = canWrite();
    document.querySelector("#export-json-button").disabled = !enabled;
    document.querySelector("#import-json-button").disabled = !enabled;
    document.querySelector("#import-json-file").disabled = !enabled;
    document.querySelector("#backup-hint").textContent = enabled
      ? "只處理目前登入帳號的隔離資料；匯入時會核對備份 Email。"
      : "登入後才能匯出或匯入目前帳號的本機資料。";
    setBackupStatus("");
  }

  function exportAccountBackup() {
    if (!canWrite()) {
      setBackupStatus("請先登入，再匯出個人資料。", true);
      showToast("請先登入展示模式，再匯出 JSON。");
      return;
    }
    try {
      const backup = backupPayload();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const now = new Date();
      const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      link.href = url;
      link.download = `shicai-backup-${date}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      setBackupStatus("目前登入帳號的 JSON 備份已匯出。");
    } catch (error) {
      console.error("無法匯出目前登入帳號的 JSON 備份：", error);
      setBackupStatus("匯出失敗，請檢查瀏覽器下載權限。", true);
      showToast("匯出 JSON 失敗，請檢查瀏覽器下載權限。");
    }
  }

  async function importAccountBackup(file) {
    if (!canWrite()) {
      setBackupStatus("請先登入，再匯入個人資料。", true);
      showToast("請先登入展示模式，再匯入 JSON。");
      return;
    }
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error("備份檔超過 2 MB，未匯入。");
      let payload;
      try {
        payload = JSON.parse(await file.text());
      } catch {
        throw new Error("檔案不是有效的 JSON，原資料未變更。");
      }
      const importedData = validateBackupPayload(payload, state.currentUser);
      const previousState = state;
      const currentUser = normalizeEmail(state.currentUser);
      state = { ...structuredClone(seed), ...importedData, currentUser };
      if (!saveState()) {
        state = previousState;
        renderAll();
        return;
      }
      resetTransactionForm();
      renderAll();
      setBackupStatus("匯入完成，已更新目前登入帳號的本機資料。");
      showToast("個人資料 JSON 匯入完成。");
    } catch (error) {
      const message = error instanceof Error ? error.message : "未知錯誤";
      console.error("無法匯入個人資料 JSON：", error);
      setBackupStatus(`匯入失敗：${message}`, true);
      showToast(`匯入失敗：${message}`);
    }
  }

  function formatMoney(value, digits = 0) {
    return new Intl.NumberFormat("zh-TW", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
  }

  function money(value, currency = "TWD", digits = 0) {
    return `${currency === "TWD" ? "NT$" : currency + " "}${formatMoney(value, digits)}`;
  }

  function activeDisplayCurrency() {
    return ["TWD", "JPY", "USD"].includes(state.displayCurrency) ? state.displayCurrency : "TWD";
  }

  function displayMoney(amountTwd, digits = 0) {
    const currency = activeDisplayCurrency();
    const rate = currency === "TWD" ? 1 : state.currencies.find(item => item.code === currency)?.rate;
    if (!rate || rate <= 0) throw new Error(`缺少 ${currency} 的有效展示匯率`);
    return money(amountTwd / rate, currency, digits);
  }

  function simulateRepayment(principal, term, apr, extraPayment = 0) {
    const monthlyRate = apr / 100 / 12;
    const scheduledPayment = monthlyRate === 0
      ? principal / term
      : principal * monthlyRate * (1 + monthlyRate) ** term / ((1 + monthlyRate) ** term - 1);
    const epsilon = Math.max(1, principal) * 1e-10;
    let remainingPrincipal = principal;
    let interestPaid = 0;
    let monthsPaid = 0;

    for (let month = 1; month <= term; month += 1) {
      const interest = remainingPrincipal * monthlyRate;
      const amountDue = remainingPrincipal + interest;
      const payment = Math.min(scheduledPayment + extraPayment, amountDue);
      if (payment <= interest) return null;
      remainingPrincipal = amountDue - payment;
      interestPaid += interest;
      monthsPaid = month;
      if (remainingPrincipal <= epsilon) {
        remainingPrincipal = 0;
        break;
      }
    }

    return remainingPrincipal > 0 ? null : { months: monthsPaid, interest: interestPaid };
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
    document.querySelector("#total-assets").textContent = displayMoney(total);
    document.querySelector("#total-income").textContent = displayMoney(income);
    document.querySelector("#total-expense").textContent = displayMoney(expense);
    document.querySelector("#overview-currency-label").textContent = activeDisplayCurrency();
    const pnl = stockValue - stockCost + fxValue - fxCost;
    const pnlNode = document.querySelector("#investment-pnl");
    pnlNode.textContent = `${pnl >= 0 ? "+" : "−"}${displayMoney(Math.abs(pnl))}`;
    pnlNode.classList.toggle("negative", pnl < 0);

    const byCategory = {};
    state.transactions.filter(item => item.type === "expense").forEach(item => {
      byCategory[item.category] = (byCategory[item.category] || 0) + item.amount;
    });
    const categories = Object.entries(byCategory).sort((a, b) => b[1] - a[1]);
    const categoryTotal = categories.reduce((sum, entry) => sum + entry[1], 0);
    document.querySelector("#chart-total").textContent = categoryTotal ? displayMoney(categoryTotal) : displayMoney(0);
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
    const balance = cashBalance();
    const status = balance < 0 || savings < 10 ? "red" : savings < 20 ? "yellow" : "green";
    const healthIndicator = document.querySelector("#health-indicator");
    healthIndicator.className = `health-indicator health-${status}`;
    document.querySelector("#health-status").textContent = status === "green" ? "狀態良好" : status === "yellow" ? "留意支出" : "需要調整";
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const remainingDays = Math.max(1, daysInMonth - now.getDate() + 1);
    document.querySelector("#budget-days").textContent = `本月剩餘 ${remainingDays} 天`;
    document.querySelector("#daily-available").textContent = `每日可用 ${displayMoney(balance / remainingDays)}`;
    document.querySelector("#recent-transactions").innerHTML = [...state.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map(item => `
      <div class="activity-item"><span class="activity-symbol ${item.type}">${item.type === "income" ? "↗" : "↘"}</span><div class="activity-copy"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.category)} · ${escapeHtml(item.date.slice(5).replace("-", "/"))}</small></div><span class="activity-amount ${item.type === "income" ? "positive" : "negative"}">${item.type === "income" ? "+" : "−"}${displayMoney(item.amount)}</span></div>`).join("") || '<div class="empty-row">目前沒有收支記錄</div>';
    const allocation = [
      { name: "現金", value: cashBalance(), color: "#685bd4" },
      { name: "股票", value: stockValue, color: "#42b894" },
      { name: "外幣", value: fxValue, color: "#f0aa77" }
    ];
    const assetDonut = document.querySelector("#asset-donut");
    const assetDonutWrap = document.querySelector("#asset-donut-wrap");
    const positiveTotal = allocation.reduce((sum, item) => sum + Math.max(0, item.value), 0);
    let startAngle = -90;
    assetDonut.innerHTML = allocation.map(item => {
      const percent = total > 0 ? Math.max(0, item.value / total * 100) : 0;
      const visualPercent = positiveTotal > 0 ? Math.max(0, item.value) / positiveTotal * 100 : 0;
      const title = `${item.name} · ${displayMoney(item.value)} · ${Math.round(percent)}%`;
      if (!visualPercent) return "";
      const endAngle = startAngle + visualPercent * 3.6;
      const startRadians = startAngle * Math.PI / 180;
      const endRadians = endAngle * Math.PI / 180;
      const startX = 70 + 56 * Math.cos(startRadians);
      const startY = 70 + 56 * Math.sin(startRadians);
      const endX = 70 + 56 * Math.cos(endRadians);
      const endY = 70 + 56 * Math.sin(endRadians);
      const segment = visualPercent >= 100
        ? `<circle cx="70" cy="70" r="56" fill="${item.color}"><title>${escapeHtml(title)}</title></circle>`
        : `<path d="M70 70 L${startX} ${startY} A56 56 0 ${visualPercent > 50 ? 1 : 0} 1 ${endX} ${endY} Z" fill="${item.color}"><title>${escapeHtml(title)}</title></path>`;
      startAngle = endAngle;
      return segment;
    }).join("") + (positiveTotal > 0 ? '<circle cx="70" cy="70" r="39" fill="#fff"></circle>' : '<circle cx="70" cy="70" r="56" fill="#e8ebf1"></circle><circle cx="70" cy="70" r="39" fill="#fff"></circle>');
    assetDonutWrap.setAttribute("aria-label", `總資產 ${displayMoney(total)}；${allocation.map(item => {
      const percent = total > 0 ? Math.max(0, item.value / total * 100) : 0;
      return `${item.name} ${displayMoney(item.value)}，${Math.round(percent)}%`;
    }).join("；")}`);
    document.querySelector("#asset-total").textContent = displayMoney(total);
    document.querySelector("#asset-allocation").innerHTML = allocation.map(item => {
      const percent = total > 0 ? Math.max(0, item.value / total * 100) : 0;
      return `<div class="allocation-row"><span>${item.name}</span><span class="allocation-track"><i style="width:${percent}%;background:${item.color}"></i></span><strong>${displayMoney(item.value)}</strong><small>${Math.round(percent)}%</small></div>`;
    }).join("");
    const email = state.currentUser;
    document.querySelector("#greeting-name").textContent = email ? email.split("@")[0] : "朋友";
    renderSavingsGoal(income, expense, balance);
    renderSavingsSimulation();
    renderRunwaySimulator(income, expense, balance);
  }

  function renderSavingsGoal(income, expense, balance) {
    const goal = state.savingsGoal || structuredClone(seed.savingsGoal);
    const target = Number(goal.target);
    const validTarget = Number.isFinite(target) && target > 0;
    const progress = validTarget ? Math.max(0, Math.min(100, balance / target * 100)) : 0;
    const name = String(goal.name || "存錢目標");
    document.querySelector("#goal-name").textContent = name;
    document.querySelector("#goal-current").textContent = `目前現金 ${displayMoney(balance)}`;
    document.querySelector("#goal-target").textContent = `目標金額 ${validTarget ? displayMoney(target) : "尚未設定"}`;
    document.querySelector("#goal-percent").textContent = `${Math.round(progress)}%`;
    document.querySelector("#goal-ring").style.background = `conic-gradient(#42b894 0 ${progress}%, #e9edf2 ${progress}% 100%)`;
    document.querySelector("#goal-ring").setAttribute("aria-label", `${name}，已達成 ${Math.round(progress)}%`);
    const monthlySurplus = income - expense;
    const remaining = validTarget ? target - balance : 0;
    const estimate = remaining <= 0
      ? "目標已達成，繼續維持儲蓄習慣。"
      : monthlySurplus > 0
        ? `依本月結餘估算，還需約 ${Math.ceil(remaining / monthlySurplus)} 個月。`
        : "目前沒有正向月結餘，暫無法估算達標月份。";
    document.querySelector("#goal-eta").textContent = estimate;
    document.querySelector("#goal-name-input").value = name;
    document.querySelector("#goal-target-input").value = validTarget ? target : "";
    document.querySelectorAll("#goal-form input, #goal-form button").forEach(control => {
      control.disabled = !canWrite();
    });
    document.querySelector("#goal-hint").textContent = canWrite()
      ? "目標設定會保存在目前登入 Email 的本機資料中。"
      : "登入後即可設定並保存個人存錢目標。";
  }

  function renderSavingsSimulation() {
    const monthlySaving = Number(document.querySelector("#monthly-saving-slider").value);
    const principal = Number(document.querySelector("#principal").value);
    const term = Number(document.querySelector("#months").value);
    const apr = Number(document.querySelector("#apr").value);
    document.querySelector("#monthly-saving-value").textContent = `${displayMoney(monthlySaving)} / 月`;
    document.querySelector("#saved-six-months").textContent = displayMoney(monthlySaving * 6);
    document.querySelector("#saved-twelve-months").textContent = displayMoney(monthlySaving * 12);
    if (!Number.isFinite(principal) || principal <= 0 || !Number.isInteger(term) || term <= 0 || !Number.isFinite(apr) || apr < 0 || apr > 100) {
      document.querySelector("#payoff-shortening").textContent = "請先設定有效分期條件。";
      return;
    }
    if (monthlySaving <= 0) {
      document.querySelector("#payoff-shortening").textContent = `維持原分期期數 ${term} 期。`;
      return;
    }
    const repayment = simulateRepayment(principal, term, apr, monthlySaving);
    if (!repayment) {
      document.querySelector("#payoff-shortening").textContent = "依此金額仍無法提早還清。";
      return;
    }
    const shortened = term - repayment.months;
    document.querySelector("#payoff-shortening").textContent = shortened > 0
      ? `約 ${repayment.months} 期還清，提早 ${shortened} 期。`
      : `仍約需 ${term} 期還清。`;
  }

  function renderRunwaySimulator(income, expense, balance) {
    const incomeLoss = Number(document.querySelector("#runway-income-loss").value);
    const expenseChange = Number(document.querySelector("#runway-expense-change").value);
    const extraSaving = Number(document.querySelector("#runway-extra-saving").value);
    const adjustedIncome = income * (1 - incomeLoss / 100);
    const adjustedExpense = expense * (1 + expenseChange / 100);
    const netCashFlow = adjustedIncome - adjustedExpense;
    const gapFor = months => Math.max(0, adjustedExpense * months - balance);
    const timeToFill = gap => gap <= 0
      ? "已達標"
      : extraSaving > 0
        ? `每月另撥 ${displayMoney(extraSaving)}，約 ${(gap / extraSaving).toFixed(1)} 個月補足`
        : "設定額外儲蓄後可估算補足時間";

    document.querySelector("#runway-cash").textContent = displayMoney(balance);
    document.querySelector("#runway-expense").textContent = displayMoney(expense);
    document.querySelector("#runway-income").textContent = displayMoney(income);
    document.querySelector("#runway-income-loss-value").textContent = `${incomeLoss}%`;
    document.querySelector("#runway-expense-change-value").textContent = `${expenseChange > 0 ? "+" : ""}${expenseChange}%`;
    document.querySelector("#runway-extra-saving-value").textContent = displayMoney(extraSaving);
    document.querySelector("#runway-saving-min").textContent = displayMoney(0);
    document.querySelector("#runway-saving-max").textContent = displayMoney(30000);

    document.querySelector("#runway-months").textContent = netCashFlow > 0
      ? "正向累積"
      : netCashFlow === 0
        ? "現金流平衡"
        : `${Math.max(0, balance / -netCashFlow).toFixed(1)} 個月`;
    const monthlyFlowText = netCashFlow > 0
      ? `每月淨流入 ${displayMoney(netCashFlow)}`
      : netCashFlow < 0
        ? `每月淨流出 ${displayMoney(Math.abs(netCashFlow))}`
        : `每月淨現金流 ${displayMoney(0)}`;
    document.querySelector("#runway-monthly-flow").textContent = `${monthlyFlowText}；壓力後必要月支出 ${displayMoney(adjustedExpense)}`;

    const gap3 = gapFor(3);
    const gap6 = gapFor(6);
    document.querySelector("#runway-gap-3").textContent = gap3 ? displayMoney(gap3) : "已達標";
    document.querySelector("#runway-gap-6").textContent = gap6 ? displayMoney(gap6) : "已達標";
    document.querySelector("#runway-time-3").textContent = timeToFill(gap3);
    document.querySelector("#runway-time-6").textContent = timeToFill(gap6);

    const runwaySummary = netCashFlow < 0
      ? `依此情境，現金約可支撐 ${Math.max(0, balance / -netCashFlow).toFixed(1)} 個月。`
      : netCashFlow > 0
        ? `依此情境每月淨流入 ${displayMoney(netCashFlow)}，現金呈正向累積。`
        : "依此情境每月收入與支出相抵，現金部位持平。";
    document.querySelector("#runway-summary").textContent = `${runwaySummary}3 個月預備金缺口 ${gap3 ? displayMoney(gap3) : "已達標"}；${timeToFill(gap3)}。`;
  }

  function renderEarlyRepayment() {
    const extraPayment = Number(document.querySelector("#extra-repayment-slider").value);
    const principal = Number(document.querySelector("#principal").value);
    const term = Number(document.querySelector("#months").value);
    const apr = Number(document.querySelector("#apr").value);
    const resultIds = ["#baseline-interest", "#accelerated-interest", "#interest-saved", "#repayment-term"];
    document.querySelector("#extra-repayment-value").textContent = `${displayMoney(extraPayment)} / 月`;
    if (!Number.isFinite(principal) || principal <= 0 || !Number.isInteger(term) || term <= 0 || !Number.isFinite(apr) || apr < 0 || apr > 100) {
      resultIds.forEach(selector => { document.querySelector(selector).textContent = "請先設定有效條件"; });
      return;
    }

    const baseline = simulateRepayment(principal, term, apr);
    const accelerated = simulateRepayment(principal, term, apr, extraPayment);
    if (!baseline || !accelerated) {
      resultIds.forEach(selector => { document.querySelector(selector).textContent = "無法完成試算"; });
      return;
    }
    const interestSaved = Math.max(0, Math.round(baseline.interest) - Math.round(accelerated.interest));
    const shortened = Math.max(0, baseline.months - accelerated.months);
    document.querySelector("#baseline-interest").textContent = displayMoney(Math.round(baseline.interest));
    document.querySelector("#accelerated-interest").textContent = displayMoney(Math.round(accelerated.interest));
    document.querySelector("#interest-saved").textContent = displayMoney(interestSaved);
    document.querySelector("#repayment-term").textContent = shortened > 0
      ? `${accelerated.months} 期（縮短 ${shortened} 期）`
      : `${accelerated.months} 期（無縮短）`;
  }

  function renderHealthReport() {
    const income = state.transactions.filter(item => item.type === "income").reduce((sum, item) => sum + item.amount, 0);
    const expenses = state.transactions.filter(item => item.type === "expense");
    const totalExpense = expenses.reduce((sum, item) => sum + item.amount, 0);
    const savingsRate = income > 0 ? Math.max(0, (income - totalExpense) / income * 100) : 0;
    const categoryTotals = {};
    expenses.forEach(item => {
      categoryTotals[item.category] = (categoryTotals[item.category] || 0) + item.amount;
    });
    const [largestCategory, largestAmount] = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1])[0] || ["無支出", 0];
    const largestShare = totalExpense > 0 ? largestAmount / totalExpense * 100 : 0;
    const balance = cashBalance();
    const cashBuffer = totalExpense > 0 ? balance / totalExpense : Number.POSITIVE_INFINITY;
    let grade = "C";
    if (balance >= 0 && savingsRate >= 30 && largestShare <= 35 && cashBuffer >= 3) grade = "S";
    else if (balance >= 0 && savingsRate >= 20 && largestShare <= 45 && cashBuffer >= 2) grade = "A";
    else if (balance >= 0 && savingsRate >= 10 && largestShare <= 60 && cashBuffer >= 1) grade = "B";
    const comments = {
      S: "收支結餘、支出分散度與現金預備都很均衡，繼續保持。",
      A: "財務狀況穩健，可持續累積預備金並留意大額支出。",
      B: "目前收支尚可，建議增加現金緩衝並分散主要支出。",
      C: "現金流或支出結構偏緊，建議先檢視必要支出並建立預備金。"
    };
    const gradeNode = document.querySelector("#report-grade");
    gradeNode.textContent = grade;
    gradeNode.className = `grade-badge grade-${grade.toLowerCase()}`;
    document.querySelector("#report-comment").textContent = comments[grade];
    document.querySelector("#report-savings-rate").textContent = `${Math.round(savingsRate)}%`;
    document.querySelector("#report-expense-share").textContent = `${largestCategory} ${Math.round(largestShare)}%`;
    document.querySelector("#report-cash-buffer").textContent = balance < 0
      ? "負現金"
      : Number.isFinite(cashBuffer)
        ? `${cashBuffer.toFixed(1)} 個月`
        : "無支出基準";
  }

  function renderTransactions() {
    const filter = document.querySelector("#transaction-filter").value;
    const search = document.querySelector("#transaction-search").value.trim().toLowerCase();
    const sort = document.querySelector("#transaction-sort").value;
    const rows = [...state.transactions]
      .filter(item => (filter === "all" || item.type === filter)
        && (!search || [item.title, item.category, item.date].some(value => String(value).toLowerCase().includes(search))))
      .sort((a, b) => {
        if (sort === "amount-desc") return b.amount - a.amount;
        if (sort === "amount-asc") return a.amount - b.amount;
        return b.date.localeCompare(a.date);
      });
    document.querySelector("#transaction-count").textContent = `共 ${rows.length} 筆記錄`;
    document.querySelector("#transaction-rows").innerHTML = rows.length ? rows.map(item => `
      <tr><td><strong>${escapeHtml(item.title)}</strong></td><td><span class="category-tag">${escapeHtml(item.category)}</span></td><td>${escapeHtml(item.date)}</td><td class="amount-col ${item.type === "income" ? "positive" : ""}">${item.type === "income" ? "+" : "−"}${displayMoney(item.amount)}</td><td>${canWrite() ? `<button class="edit-button" type="button" data-edit="${escapeHtml(item.id)}" aria-label="編輯${escapeHtml(item.title)}">編輯</button><button class="delete-button" type="button" data-delete="${escapeHtml(item.id)}" aria-label="刪除${escapeHtml(item.title)}">×</button>` : ""}</td></tr>`).join("") : '<tr><td class="empty-row" colspan="5">沒有符合條件的記錄</td></tr>';
    const form = document.querySelector("#transaction-form");
    form.querySelectorAll("input, select, button").forEach(control => {
      control.disabled = !canWrite();
    });
    document.querySelector("#transaction-form-hint").textContent = canWrite()
      ? "新增資料會保存在此瀏覽器中。"
      : "登入後即可新增、編輯或刪除收支記錄。";
    document.querySelector("#add-transaction-shortcut").classList.toggle("hidden", !canWrite());
  }

  function renderInvestments() {
    const stockValue = state.stocks.reduce((sum, stock) => sum + stockTwd(stock), 0);
    const stockCost = state.stocks.reduce((sum, stock) => sum + stockCostTwd(stock), 0);
    const fxValue = state.currencies.reduce((sum, currency) => sum + currency.amount * currency.rate, 0);
    const fxCost = state.currencies.reduce((sum, currency) => sum + currency.amount * currency.costRate, 0);
    const stockPnl = stockValue - stockCost;
    const fxPnl = fxValue - fxCost;
    document.querySelector("#stock-value").textContent = displayMoney(stockValue);
    document.querySelector("#stock-pnl").textContent = `${stockPnl >= 0 ? "+" : "−"}${displayMoney(Math.abs(stockPnl))}`;
    document.querySelector("#fx-value").textContent = displayMoney(fxValue);
    document.querySelector("#fx-pnl").textContent = `${fxPnl >= 0 ? "+" : "−"}${displayMoney(Math.abs(fxPnl))}`;
    document.querySelector("#stock-rows").innerHTML = state.stocks.map(stock => {
      const pnl = stockTwd(stock) - stockCostTwd(stock);
      const rate = stock.currency === "TWD" ? 1 : (state.currencies.find(currency => currency.code === stock.currency)?.rate || 1);
      const lots = stock.lots.map(lot => `${lot.date.slice(5).replace("-", "/")} ${formatMoney(lot.shares)} 股 @ ${money(lot.cost, stock.currency, 2)}`).join("、");
      return `<tr><td><strong>${escapeHtml(stock.ticker)}</strong><br><span class="table-caption">${escapeHtml(stock.name)} · ${lots}</span></td><td>${formatMoney(stockShares(stock))}</td><td>${money(stockAverageCost(stock), stock.currency, 2)}</td><td>${money(stock.price, stock.currency, 2)}</td><td class="amount-col ${pnl < 0 ? "negative" : "positive"}">${pnl >= 0 ? "+" : "−"}${displayMoney(Math.abs(pnl))}<br><span class="table-caption">${stock.currency === "TWD" ? "TWD" : `匯率 ${formatMoney(rate, 3)}`}</span></td></tr>`;
    }).join("");
    document.querySelector("#fx-list").innerHTML = state.currencies.map(currency => `
      <div class="fx-row"><span class="currency-badge">${escapeHtml(currency.code)}</span><div class="fx-copy"><strong>${escapeHtml(currency.name)}</strong><small>${formatMoney(currency.amount)} ${escapeHtml(currency.code)}</small></div><div class="fx-amount"><strong>${displayMoney(currency.amount * currency.rate)}</strong>${canWrite()
        ? `<label class="rate-editor">匯率<input type="number" min="0.0001" step="0.0001" required value="${currency.rate}" data-rate-code="${escapeHtml(currency.code)}" aria-label="${escapeHtml(currency.code)} 匯率（TWD）"></label>`
        : `<small>匯率 ${formatMoney(currency.rate, 3)} · 損益 ${displayMoney(currency.amount * (currency.rate - currency.costRate))}</small>`}</div></div>`).join("");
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
    document.querySelector("#conversion-result").textContent = `${formatMoney(amount)} ${code} ≈ ${displayMoney(amount * currency.rate)}（${currencyNames[code]}換算）`;
  }

  function calculateInstallment(showError = false) {
    const principal = Number(document.querySelector("#principal").value);
    const months = Number(document.querySelector("#months").value);
    const apr = Number(document.querySelector("#apr").value);
    document.querySelector("#installment-unit").textContent = `${activeDisplayCurrency()} / 月`;
    if (!Number.isFinite(principal) || principal <= 0 || !Number.isInteger(months) || months <= 0 || !Number.isFinite(apr) || apr < 0 || apr > 100) {
      if (showError) showToast("請輸入有效金額、期數與 0–100% 年利率。");
      return;
    }
    const rate = apr / 100 / 12;
    const payment = rate === 0 ? principal / months : principal * rate * (1 + rate) ** months / ((1 + rate) ** months - 1);
    const totalPayment = payment * months;
    document.querySelector("#monthly-payment").textContent = displayMoney(Math.round(payment));
    document.querySelector("#result-principal").textContent = displayMoney(principal);
    document.querySelector("#result-months").textContent = `${months} 期`;
    document.querySelector("#total-interest").textContent = displayMoney(Math.round(totalPayment - principal));
    document.querySelector("#total-payment").textContent = displayMoney(Math.round(totalPayment));
    document.querySelector("#installment-unit").textContent = `${activeDisplayCurrency()} / 月`;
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
    document.querySelector("#display-currency").value = activeDisplayCurrency();
    renderBackupControls();
  }

  function renderInstallmentSettings() {
    const settings = state.installmentSettings || seed.installmentSettings;
    document.querySelector("#principal").value = settings.principal;
    document.querySelector("#months").value = String(settings.months);
    document.querySelector("#apr").value = settings.apr;
  }

  function saveInstallmentSettingsFromForm() {
    const settings = {
      principal: Number(document.querySelector("#principal").value),
      months: Number(document.querySelector("#months").value),
      apr: Number(document.querySelector("#apr").value)
    };
    if (!Number.isFinite(settings.principal) || settings.principal <= 0
      || ![3, 6, 12, 18, 24, 36].includes(settings.months)
      || !Number.isFinite(settings.apr) || settings.apr < 0 || settings.apr > 100) return;
    state.installmentSettings = settings;
    saveState();
  }

  function renderAll() {
    renderOverview();
    renderTransactions();
    renderInvestments();
    renderAuth();
    renderInstallmentSettings();
    calculateInstallment();
    renderEarlyRepayment();
    renderHealthReport();
  }

  function updateCategories(type) {
    const select = document.querySelector("#tx-category");
    select.innerHTML = CATEGORIES[type].map(category => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join("");
  }

  function resetTransactionForm() {
    const form = document.querySelector("#transaction-form");
    form.reset();
    document.querySelector("#tx-date").value = "2025-12-29";
    updateCategories("expense");
    editingTransactionId = null;
    document.querySelector("#transaction-form-title").textContent = "新增記錄";
    document.querySelector("#transaction-submit-button").textContent = "＋　加入收支記錄";
    document.querySelector("#cancel-transaction-edit").classList.add("hidden");
  }

  function startTransactionEdit(transaction) {
    if (!CATEGORIES[transaction.type]) {
      showToast("此記錄的類型資料無效，無法編輯。");
      return;
    }
    editingTransactionId = transaction.id;
    document.querySelectorAll('#transaction-form input[name="type"]').forEach(input => {
      input.checked = input.value === transaction.type;
    });
    updateCategories(transaction.type);
    document.querySelector("#tx-title").value = transaction.title;
    document.querySelector("#tx-amount").value = transaction.amount;
    document.querySelector("#tx-category").value = transaction.category;
    document.querySelector("#tx-date").value = transaction.date;
    document.querySelector("#transaction-form-title").textContent = "編輯收支記錄";
    document.querySelector("#transaction-submit-button").textContent = "儲存修改";
    document.querySelector("#cancel-transaction-edit").classList.remove("hidden");
    document.querySelector("#tx-title").focus();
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
    const title = String(form.get("title")).trim();
    const amount = Number(form.get("amount"));
    const type = String(form.get("type"));
    const category = String(form.get("category"));
    const date = String(form.get("date"));
    if (!title || !CATEGORIES[type] || !CATEGORIES[type].includes(category) || !Number.isFinite(amount) || amount <= 0 || !date.startsWith("2025-12")) {
      showToast("請輸入正確金額，日期需為 2025 年 12 月。");
      return;
    }
    const wasEditing = Boolean(editingTransactionId);
    let previousTransaction = null;
    let addedTransactionId = null;
    if (editingTransactionId) {
      const transaction = state.transactions.find(item => item.id === editingTransactionId);
      if (!transaction) {
        resetTransactionForm();
        renderAll();
        showToast("找不到要編輯的收支記錄，請重新選取。");
        return;
      }
      previousTransaction = { ...transaction };
      Object.assign(transaction, { title, type, category, amount, date });
    } else {
      addedTransactionId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      state.transactions.push({
        id: addedTransactionId,
        title,
        type,
        category,
        amount,
        date
      });
    }
    if (!saveState()) {
      if (previousTransaction) {
        const transaction = state.transactions.find(item => item.id === previousTransaction.id);
        if (transaction) Object.assign(transaction, previousTransaction);
      } else if (addedTransactionId) {
        state.transactions = state.transactions.filter(item => item.id !== addedTransactionId);
      }
      renderAll();
      return;
    }
    resetTransactionForm();
    renderAll();
    showToast(wasEditing ? "收支記錄已更新。" : "收支記錄已加入。");
  });
  document.querySelectorAll('input[name="type"]').forEach(input => input.addEventListener("change", event => updateCategories(event.target.value)));
  document.querySelector("#transaction-filter").addEventListener("change", renderTransactions);
  document.querySelector("#transaction-search").addEventListener("input", renderTransactions);
  document.querySelector("#transaction-sort").addEventListener("change", renderTransactions);
  document.querySelector("#transaction-rows").addEventListener("click", event => {
    const editButton = event.target.closest("[data-edit]");
    const button = event.target.closest("[data-delete]");
    if (editButton) {
      if (!canWrite()) {
        showToast("請先登入展示模式，再編輯收支記錄。");
        return;
      }
      const transaction = state.transactions.find(item => item.id === editButton.dataset.edit);
      if (!transaction) {
        showToast("找不到此收支記錄，請重新整理明細。");
        return;
      }
      startTransactionEdit(transaction);
      return;
    }
    if (!button) return;
    if (!canWrite()) {
      showToast("請先登入展示模式，再刪除收支記錄。");
      return;
    }
    if (editingTransactionId === button.dataset.delete) resetTransactionForm();
    state.transactions = state.transactions.filter(item => item.id !== button.dataset.delete);
    saveState();
    renderAll();
    showToast("收支記錄已刪除。");
  });
  document.querySelector("#cancel-transaction-edit").addEventListener("click", () => {
    resetTransactionForm();
    showToast("已取消編輯。");
  });
  document.querySelector("#installment-form").addEventListener("submit", event => {
    event.preventDefault();
    calculateInstallment(true);
    saveInstallmentSettingsFromForm();
    renderSavingsSimulation();
    renderEarlyRepayment();
  });
  document.querySelectorAll("#principal, #months, #apr").forEach(input => input.addEventListener("input", () => {
    calculateInstallment();
    saveInstallmentSettingsFromForm();
    renderSavingsSimulation();
    renderEarlyRepayment();
  }));
  document.querySelector("#months").addEventListener("change", saveInstallmentSettingsFromForm);
  document.querySelector("#monthly-saving-slider").addEventListener("input", event => {
    document.querySelector("#runway-extra-saving").value = event.target.value;
    renderOverview();
  });
  document.querySelector("#runway-extra-saving").addEventListener("input", event => {
    document.querySelector("#monthly-saving-slider").value = event.target.value;
    renderOverview();
  });
  document.querySelectorAll("#runway-income-loss, #runway-expense-change").forEach(input => {
    input.addEventListener("input", () => renderOverview());
  });
  document.querySelector("#extra-repayment-slider").addEventListener("input", renderEarlyRepayment);
  document.querySelector("#display-currency").addEventListener("change", event => {
    state.displayCurrency = event.target.value;
    saveState();
    renderAll();
  });
  document.querySelector("#goal-form").addEventListener("submit", event => {
    event.preventDefault();
    if (!canWrite()) {
      showToast("請先登入展示模式，再設定存錢目標。");
      return;
    }
    const name = document.querySelector("#goal-name-input").value.trim();
    const target = Number(document.querySelector("#goal-target-input").value);
    if (!name || !Number.isFinite(target) || target <= 0) {
      showToast("請輸入目標名稱及大於 0 的目標金額。");
      return;
    }
    state.savingsGoal = { name, target };
    saveState();
    renderAll();
    showToast("存錢目標已更新。");
  });
  document.querySelector("#health-report-open").addEventListener("click", () => {
    renderHealthReport();
    document.querySelector("#health-report-dialog").showModal();
  });
  document.querySelector("#health-report-close").addEventListener("click", () => {
    document.querySelector("#health-report-dialog").close();
  });
  document.querySelector("#export-json-button").addEventListener("click", exportAccountBackup);
  document.querySelector("#import-json-button").addEventListener("click", () => {
    if (!canWrite()) {
      showToast("請先登入展示模式，再匯入 JSON。");
      return;
    }
    document.querySelector("#import-json-file").click();
  });
  document.querySelector("#import-json-file").addEventListener("change", async event => {
    const input = event.currentTarget;
    const file = input.files[0];
    if (!file) return;
    await importAccountBackup(file);
    input.value = "";
  });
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
    resetTransactionForm();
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
    resetTransactionForm();
    state = structuredClone(seed);
    state.currentUser = currentUser;
    saveState();
    renderAll();
    showToast("已重設為期末報告測試資料。");
  });

  updateCategories("expense");
  renderAll();
})();
