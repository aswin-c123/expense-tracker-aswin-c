/* =========================================================
   Expense Tracker - script.js
   Steps 3-7: add, edit, delete, filters, validation, Local Storage,
   monthly summary and category chart
   ========================================================= */

/* ---------- 1. Constants ---------- */
const STORAGE_KEY = "expense-tracker-transactions";

const CATEGORIES = {
  income: ["Salary", "Freelance", "Gift", "Other Income"],
  expense: ["Food", "Travel", "Bills", "Shopping", "Health", "Entertainment", "Other"]
};

// Slice colours for the category chart (one per category, in order)
const CHART_COLORS = [
  "#264c38", "#d98364", "#c9a64f", "#758f7c", "#9d84a7",
  "#7da6a4", "#b77d49", "#6c8d59", "#c26f72", "#647b91"
];

/* ---------- 2. Grab the HTML elements we need ---------- */
const form = document.getElementById("transaction-form");
const typeInput = document.getElementById("type");
const amountInput = document.getElementById("amount");
const categoryInput = document.getElementById("category");
const dateInput = document.getElementById("date");
const descriptionInput = document.getElementById("description");

const list = document.getElementById("transaction-list");
const emptyState = document.getElementById("empty-state");
const message = document.getElementById("message");

const formTitle = document.getElementById("form-title");
const submitBtn = document.getElementById("submit-btn");
const cancelBtn = document.getElementById("cancel-btn");

const filterType = document.getElementById("filter-type");
const filterCategory = document.getElementById("filter-category");
const searchInput = document.getElementById("search-transactions");
const transactionCountEl = document.getElementById("transaction-count");

const monthlySummaryEl = document.getElementById("monthly-summary");
const chartCanvas = document.getElementById("category-chart");
const breakdownList = document.getElementById("category-breakdown");

const totalIncomeEl = document.getElementById("total-income");
const totalExpenseEl = document.getElementById("total-expense");
const balanceEl = document.getElementById("balance");

/* ---------- 3. App state (the single source of truth) ---------- */
let transactions = loadTransactions();
let editingId = null; // null = adding a new transaction, otherwise the id being edited
let categoryChart = null; // holds the Chart.js chart so we can destroy it before redrawing

/* ---------- 4. Local Storage ---------- */
function loadTransactions() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(data) ? data : [];
  } catch (error) {
    // Corrupted or unavailable storage: start with an empty list
    return [];
  }
}

function saveTransactions() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
  } catch (error) {
    console.error("Could not save to Local Storage:", error);
  }
}

/* ---------- 5. Helper functions ---------- */
function formatCurrency(amount) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR"
  }).format(amount);
}

function formatDate(dateString) {
  // Adding T00:00:00 stops the date shifting by a day because of time zones
  return new Date(dateString + "T00:00:00").toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function todayString() {
  // Today's date in the user's local time, formatted as YYYY-MM-DD
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

function escapeHTML(text) {
  // Stops user text from being treated as HTML (protects against injection)
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function showMessage(text) {
  message.textContent = text;
  setTimeout(() => {
    message.textContent = "";
  }, 2500);
}

/* ---------- 6. Category dropdown depends on the chosen type ---------- */
function populateCategories(type) {
  categoryInput.innerHTML = '<option value="">Select category</option>';

  const options = CATEGORIES[type] || [];
  options.forEach((name) => {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    categoryInput.appendChild(option);
  });
}

typeInput.addEventListener("change", () => {
  populateCategories(typeInput.value);
});

/* ---------- 6b. Validation ---------- */
const fields = {
  type: typeInput,
  amount: amountInput,
  category: categoryInput,
  date: dateInput,
  description: descriptionInput
};

// Checks every field and returns an object like { amount: "message", date: "message" }.
// An empty object means the form is valid.
function validateForm() {
  const errors = {};

  if (!typeInput.value) {
    errors.type = "Please select income or expense.";
  }

  const amountText = amountInput.value.trim();
  const amount = parseFloat(amountText);
  if (amountText === "") {
    errors.amount = "Please enter an amount.";
  } else if (isNaN(amount) || amount <= 0) {
    errors.amount = "Enter an amount greater than 0.";
  } else if (amount > 1000000000) {
    errors.amount = "That amount is too large.";
  } else if (!/^(\d+|\d*\.\d{1,2})$/.test(amountText)) {
    errors.amount = "Use a plain number with up to 2 decimal places.";
  }

  if (!categoryInput.value) {
    errors.category = "Please choose a category.";
  }

  if (!dateInput.value) {
    errors.date = "Please select a date.";
  } else if (isNaN(new Date(dateInput.value + "T00:00:00"))) {
    errors.date = "Enter a valid date.";
  }

  const description = descriptionInput.value.trim();
  if (!description) {
    errors.description = "Please add a short description.";
  } else if (description.length > 60) {
    errors.description = "Description must be 60 characters or fewer.";
  }

  return errors;
}

// Writes each message under its field and adds the red "invalid" style.
// Passing an empty object clears every error.
function showErrors(errors) {
  Object.keys(fields).forEach((key) => {
    const text = errors[key] || "";
    document.getElementById(key + "-error").textContent = text;
    fields[key].closest(".field").classList.toggle("invalid", Boolean(text));
    fields[key].setAttribute("aria-invalid", Boolean(text));
  });

  // Move the cursor to the first field that has a problem
  const firstInvalid = Object.keys(fields).find((key) => errors[key]);
  if (firstInvalid) fields[firstInvalid].focus();
}

// An error disappears as soon as the user starts fixing that field
Object.keys(fields).forEach((key) => {
  const clearError = () => {
    document.getElementById(key + "-error").textContent = "";
    fields[key].closest(".field").classList.remove("invalid");
    fields[key].setAttribute("aria-invalid", "false");
  };
  fields[key].addEventListener("input", clearError);
  fields[key].addEventListener("change", clearError);
});

/* ---------- 7. Add a transaction ---------- */
form.addEventListener("submit", (event) => {
  event.preventDefault(); // stop the page from reloading

  // Stop here and show messages if anything is wrong
  const errors = validateForm();
  if (Object.keys(errors).length > 0) {
    showErrors(errors);
    return;
  }

  const transaction = {
    id: Date.now(),
    type: typeInput.value,
    amount: parseFloat(amountInput.value),
    category: categoryInput.value,
    date: dateInput.value,
    description: descriptionInput.value.trim()
  };

  if (editingId !== null) {
    // Update: replace the matching transaction, keeping its original id
    transactions = transactions.map((t) =>
      t.id === editingId ? { ...transaction, id: editingId } : t
    );
    showMessage("Transaction updated.");
  } else {
    // Add: put the new transaction in the array
    transactions.push(transaction);
    showMessage("Transaction added.");
  }

  saveTransactions();
  render();
  resetForm();
});

/* ---------- 7b. Reset the form back to "add" mode ---------- */
function resetForm() {
  editingId = null;
  form.reset();
  populateCategories("");
  dateInput.value = todayString();

  formTitle.textContent = "Add Transaction";
  submitBtn.innerHTML = '<i class="fa-solid fa-plus"></i> Add Transaction';
  cancelBtn.hidden = true;
  showErrors({});
}

cancelBtn.addEventListener("click", resetForm);

/* ---------- 7c. Edit a transaction ---------- */
function startEdit(id) {
  const t = transactions.find((item) => item.id === id);
  if (!t) return;

  editingId = id;

  // Fill the form with the existing values.
  // The type must be set first so the right categories exist before we pick one.
  typeInput.value = t.type;
  populateCategories(t.type);
  categoryInput.value = t.category;
  amountInput.value = t.amount;
  dateInput.value = t.date;
  descriptionInput.value = t.description;
  showErrors({});

  formTitle.textContent = "Edit Transaction";
  submitBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Changes';
  cancelBtn.hidden = false;

  form.scrollIntoView({ behavior: "smooth", block: "start" });
  amountInput.focus();
}

/* ---------- 7d. Delete a transaction ---------- */
function deleteTransaction(id) {
  if (!confirm("Delete this transaction?")) return;

  transactions = transactions.filter((t) => t.id !== id);

  // If the deleted item was being edited, leave edit mode
  if (editingId === id) resetForm();

  saveTransactions();
  render();
  showMessage("Transaction deleted.");
}

/* ---------- 7e. One click listener for all Edit/Delete buttons ---------- */
list.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;

  const item = button.closest(".transaction");
  const id = Number(item.dataset.id);

  if (button.classList.contains("btn-edit")) {
    startEdit(id);
  } else if (button.classList.contains("btn-delete")) {
    deleteTransaction(id);
  }
});

/* ---------- 8. Rendering ---------- */
function renderSummary(items) {
  const totalIncome = items
    .filter((t) => t.type === "income")
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpense = items
    .filter((t) => t.type === "expense")
    .reduce((sum, t) => sum + t.amount, 0);

  totalIncomeEl.textContent = formatCurrency(totalIncome);
  totalExpenseEl.textContent = formatCurrency(totalExpense);
  balanceEl.textContent = formatCurrency(totalIncome - totalExpense);
}

function renderList(items) {
  const sorted = [...items].sort(
    (a, b) => b.date.localeCompare(a.date) || b.id - a.id
  );

  list.innerHTML = sorted
    .map(
      (t) => `
      <li class="transaction ${t.type}" data-id="${t.id}">
        <span class="transaction-icon" aria-hidden="true"><i class="fa-solid ${t.type === "income" ? "fa-arrow-down" : "fa-bag-shopping"}"></i></span>
        <div class="transaction-copy">
          <p class="t-desc">${escapeHTML(t.description)}</p>
          <p class="t-meta"><span class="t-category">${escapeHTML(t.category)}</span><span aria-hidden="true">·</span><time datetime="${t.date}">${formatDate(t.date)}</time></p>
        </div>
        <div class="t-amount">${t.type === "income" ? "+" : "−"}${formatCurrency(t.amount)}</div>
        <div class="t-actions">
          <button type="button" class="btn-edit" aria-label="Edit transaction"><i class="fa-solid fa-pen" aria-hidden="true"></i></button>
          <button type="button" class="btn-delete" aria-label="Delete transaction"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>
        </div>
      </li>`
    )
    .join("");

  transactionCountEl.textContent = `${items.length} ${items.length === 1 ? "transaction" : "transactions"}`;
  emptyState.textContent = transactions.length === 0
    ? "No transactions yet. Add one to get started."
    : "No transactions match your filters.";
  emptyState.hidden = items.length > 0;
}

function render() {
  const filtered = getFilteredTransactions();
  renderSummary(filtered);
  renderList(filtered);
  renderCategoryChart(filtered); // follows the filters
  renderMonthlySummary();        // always uses all transactions
}

/* ---------- 8a. Monthly summary ---------- */
function formatMonth(key) {
  // key looks like "2026-10"
  return new Date(key + "-01T00:00:00").toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric"
  });
}

function renderMonthlySummary() {
  if (transactions.length === 0) {
    monthlySummaryEl.innerHTML = '<p class="empty-note">No data yet.</p>';
    return;
  }

  // Group the totals by month: { "2026-10": { income: 0, expense: 0 }, ... }
  const months = {};
  transactions.forEach((t) => {
    const key = t.date.slice(0, 7); // "YYYY-MM"
    if (!months[key]) months[key] = { income: 0, expense: 0 };
    months[key][t.type] += t.amount;
  });

  // Newest month first
  monthlySummaryEl.innerHTML = Object.keys(months)
    .sort()
    .reverse()
    .map((key) => {
      const m = months[key];
      return `
        <div class="month-row">
          <strong>${formatMonth(key)}</strong>
          <span class="m-income">Income: ${formatCurrency(m.income)}</span>
          <span class="m-expense">Expenses: ${formatCurrency(m.expense)}</span>
          <span class="m-balance">Balance: ${formatCurrency(m.income - m.expense)}</span>
        </div>`;
    })
    .join("");
}

/* ---------- 8b. Category chart ---------- */
function renderCategoryChart(items) {
  // Add up expenses per category: { Food: 500, Travel: 1200, ... }
  const totals = {};
  items
    .filter((t) => t.type === "expense")
    .forEach((t) => {
      totals[t.category] = (totals[t.category] || 0) + t.amount;
    });

  // Biggest category first
  const labels = Object.keys(totals).sort((a, b) => totals[b] - totals[a]);
  const values = labels.map((label) => totals[label]);
  const grandTotal = values.reduce((sum, v) => sum + v, 0);

  // Always destroy the old chart before drawing a new one
  if (categoryChart) {
    categoryChart.destroy();
    categoryChart = null;
  }

  if (labels.length === 0) {
    chartCanvas.parentElement.hidden = true;
    breakdownList.innerHTML = '<li class="chart-empty">Add an expense to see your category mix here.</li>';
    return;
  }

  // Text breakdown (also works if the chart library fails to load)
  breakdownList.innerHTML = labels
    .map(
      (label, i) => `
      <li>
        <span>${escapeHTML(label)}</span>
        <span>${formatCurrency(values[i])} (${((values[i] / grandTotal) * 100).toFixed(1)}%)</span>
      </li>`
    )
    .join("");

  // Chart.js comes from a CDN, so check it actually loaded
  if (typeof Chart === "undefined") {
    chartCanvas.parentElement.hidden = true;
    return;
  }

  chartCanvas.parentElement.hidden = false;
  chartCanvas.hidden = false;
  categoryChart = new Chart(chartCanvas, {
    type: "doughnut",
    data: {
      labels: labels,
      datasets: [
        {
          data: values,
          backgroundColor: labels.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]),
          borderWidth: 2,
          borderColor: "#ffffff"
        }
      ]
    },
    options: {
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (context) => ` ${context.label}: ${formatCurrency(context.parsed)}`
          }
        }
      }
    }
  });
}

/* ---------- 8b. Filters ---------- */
function getFilteredTransactions() {
  const query = searchInput.value.trim().toLocaleLowerCase();

  return transactions.filter((t) => {
    const matchesQuery = !query || `${t.description} ${t.category} ${t.type}`.toLocaleLowerCase().includes(query);
    return matchesQuery &&
      (filterType.value === "all" || t.type === filterType.value) &&
      (filterCategory.value === "all" || t.category === filterCategory.value);
  });
}

function populateFilterCategories() {
  // "All types" shows every category; income or expense shows only its own
  const names =
    filterType.value === "all"
      ? [...CATEGORIES.income, ...CATEGORIES.expense]
      : CATEGORIES[filterType.value];

  filterCategory.innerHTML = '<option value="all">All categories</option>';
  names.forEach((name) => {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    filterCategory.appendChild(option);
  });
}

filterType.addEventListener("change", () => {
  populateFilterCategories(); // also resets the category filter to "All"
  render();
});

filterCategory.addEventListener("change", render);
searchInput.addEventListener("input", render);

document.querySelectorAll(".nav-link").forEach((link) => {
  link.addEventListener("click", () => {
    document.querySelectorAll(".nav-link").forEach((item) => {
      item.classList.remove("active");
      item.removeAttribute("aria-current");
    });
    link.classList.add("active");
    link.setAttribute("aria-current", "page");
  });
});

const todayLabel = document.getElementById("today-label");
todayLabel.textContent = new Intl.DateTimeFormat("en-IN", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric"
}).format(new Date());

/* ---------- 9. Start the app ---------- */
dateInput.value = todayString();
populateCategories("");
populateFilterCategories();
render();
