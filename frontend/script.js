const API_BASE = `http://${window.location.hostname}:5000/api`;

/* ===== Dark / Light theme toggle ===== */
function applyTheme(theme) {
  const btn = document.getElementById("themeToggle");
  if (theme === "light") {
    document.body.classList.add("light-theme");
    if (btn) btn.textContent = "☀️";
  } else {
    document.body.classList.remove("light-theme");
    if (btn) btn.textContent = "🌙";
  }
}

function toggleTheme() {
  const isLight = document.body.classList.contains("light-theme");
  const next = isLight ? "dark" : "light";
  applyTheme(next);
  try { localStorage.setItem("vehicleRegistryTheme", next); } catch (e) {}
}

(function initTheme() {
  let saved = "dark";
  try { saved = localStorage.getItem("vehicleRegistryTheme") || "dark"; } catch (e) {}
  applyTheme(saved);
})();

/* ===== Tab switching ===== */
document.getElementById("tabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;

  document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
  document.querySelectorAll(".pane").forEach(p => p.classList.remove("active"));

  btn.classList.add("active");
  document.getElementById(`pane-${btn.dataset.tab}`).classList.add("active");

  if (btn.dataset.tab === "dashboard") loadDashboardStats();
});

/* ===== Address format validation ===== */
function isValidAddress(addr) {
  return /^0x[a-fA-F0-9]{40}$/.test(addr);
}

/* ===== Generic form submit handler ===== */
async function submitForm(event, endpoint) {
  event.preventDefault();
  const form = event.target;
  const resultDiv = document.getElementById(`result-${endpoint.replace("/", "-")}`);
  const button = form.querySelector("button[type='submit']");

  const data = Object.fromEntries(new FormData(form).entries());
  if (data.year) data.year = Number(data.year);

  // Validate any address-looking field before sending
  if (data.newOwner && !isValidAddress(data.newOwner)) {
    resultDiv.innerHTML = `<div class="notice err">That doesn't look like a valid wallet address (should start with 0x and be 42 characters long).</div>`;
    return false;
  }

  // Confirm before an irreversible ownership change
  if (endpoint === "transfer-ownership") {
    const proceed = confirm(`Transfer ${data.vehicleId} to ${data.newOwner}? This cannot be undone.`);
    if (!proceed) return false;
  }

  const originalText = button.textContent;
  button.textContent = "Submitting to chain...";
  button.disabled = true;
  resultDiv.innerHTML = "";

  try {
    const res = await fetch(`${API_BASE}/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    const json = await res.json();

    if (!res.ok) {
      resultDiv.innerHTML = `<div class="notice err">${json.error || "Something went wrong."}</div>`;
    } else {
      resultDiv.innerHTML = `<div class="notice ok">${json.message}</div>`;
      form.reset();
      if (endpoint === "vehicle") loadVehicleCount();
    }
  } catch (err) {
    resultDiv.innerHTML = `<div class="notice err">Could not reach the server. Is the backend running on localhost:5000?</div>`;
  } finally {
    button.textContent = originalText;
    button.disabled = false;
  }

  return false;
}

/* ===== Admin: add dealer/mechanic (blockchain authorize + save name/contact to DB) ===== */
async function submitDealerOrMechanic(event, role) {
  event.preventDefault();
  const form = event.target;
  const resultDiv = document.getElementById(`result-admin-${role}`);
  const button = form.querySelector("button[type='submit']");

  const data = Object.fromEntries(new FormData(form).entries());

  if (!isValidAddress(data.address)) {
    resultDiv.innerHTML = `<div class="notice err">That doesn't look like a valid wallet address (should start with 0x and be 42 characters long).</div>`;
    return false;
  }

  if (data.contact && data.contact.trim()) {
    const contact = data.contact.trim();
    const isEmail = contact.includes("@");
    if (!isEmail && !/^\d{10}$/.test(contact)) {
      resultDiv.innerHTML = `<div class="notice err">Phone number must be exactly 10 digits (or enter a valid email instead).</div>`;
      return false;
    }
  }

  const originalText = button.textContent;
  button.textContent = "Checking details...";
  button.disabled = true;
  resultDiv.innerHTML = "";

  try {
    // Save/check name+contact in the database FIRST — catches duplicate contact
    // numbers before we spend an irreversible blockchain transaction.
    // If MySQL isn't set up at all (server error), we skip this check quietly
    // and still let the blockchain authorization go through.
    let dbBlocked = false;
    try {
      const dbRes = await fetch(`${API_BASE}/admin/user`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          walletAddress: data.address,
          name: data.name,
          contact: data.contact,
          roleLabel: role
        })
      });
      if (dbRes.status === 400) {
        const dbJson = await dbRes.json();
        resultDiv.innerHTML = `<div class="notice err">${dbJson.error || "Could not save details."}</div>`;
        dbBlocked = true;
      }
    } catch (dbErr) { /* MySQL not reachable — skip quietly, blockchain part still proceeds */ }

    if (dbBlocked) return false;

    button.textContent = "Submitting to chain...";

    const chainRes = await fetch(`${API_BASE}/admin/${role}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: data.address })
    });
    const chainJson = await chainRes.json();

    if (!chainRes.ok) {
      resultDiv.innerHTML = `<div class="notice err">${chainJson.error || "Something went wrong."}</div>`;
      return false;
    }

    resultDiv.innerHTML = `<div class="notice ok">${chainJson.message}</div>`;
    form.reset();
  } catch (err) {
    resultDiv.innerHTML = `<div class="notice err">Could not reach the server. Is the backend running on localhost:5000?</div>`;
  } finally {
    button.textContent = originalText;
    button.disabled = false;
  }

  return false;
}

/* ===== Admin: remove dealer/mechanic (revoke access) ===== */
async function removeDealerOrMechanic(event, role) {
  event.preventDefault();
  const form = event.target;
  const resultDiv = document.getElementById(`result-remove-${role}`);
  const button = form.querySelector("button[type='submit']");

  const data = Object.fromEntries(new FormData(form).entries());

  if (!isValidAddress(data.address)) {
    resultDiv.innerHTML = `<div class="notice err">That doesn't look like a valid wallet address (should start with 0x and be 42 characters long).</div>`;
    return false;
  }

  const proceed = confirm(`Revoke ${role} access for ${data.address}? They will no longer be able to ${role === "dealer" ? "register vehicles" : "add service/accident records"}.`);
  if (!proceed) return false;

  const originalText = button.textContent;
  button.textContent = "Submitting to chain...";
  button.disabled = true;
  resultDiv.innerHTML = "";

  try {
    const res = await fetch(`${API_BASE}/admin/${role}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: data.address })
    });
    const json = await res.json();

    if (!res.ok) {
      resultDiv.innerHTML = `<div class="notice err">${json.error || "Something went wrong."}</div>`;
    } else {
      // Also remove their entry from the "Registered Users" list (DB) — best-effort,
      // doesn't matter if MySQL isn't set up, the on-chain revoke already succeeded.
      try {
        await fetch(`${API_BASE}/admin/user`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ walletAddress: data.address })
        });
      } catch (dbErr) {}

      resultDiv.innerHTML = `<div class="notice ok">${json.message}</div>`;
      form.reset();
      loadUsersList();
    }
  } catch (err) {
    resultDiv.innerHTML = `<div class="notice err">Could not reach the server. Is the backend running on localhost:5000?</div>`;
  } finally {
    button.textContent = originalText;
    button.disabled = false;
  }

  return false;
}

/* ===== Admin: load registered users list from database ===== */
async function loadUsersList() {
  const listDiv = document.getElementById("usersList");
  listDiv.innerHTML = `<p class="empty-line">Loading...</p>`;

  try {
    const res = await fetch(`${API_BASE}/admin/users`);
    const users = await res.json();

    if (!res.ok) {
      listDiv.innerHTML = `<div class="notice err">${users.error || "Could not load users. Is MySQL set up?"}</div>`;
      return;
    }

    if (!users.length) {
      listDiv.innerHTML = `<p class="empty-line">No users saved in the database yet.</p>`;
      return;
    }

    listDiv.innerHTML = users.map(u => `
      <div class="entry">
        <div class="desc"><strong>${u.name || "(no name)"}</strong> — ${u.role_label || "unknown role"}</div>
        <div class="meta mono">${u.wallet_address}</div>
        ${u.contact ? `<div class="meta">${u.contact}</div>` : ""}
      </div>
    `).join("");
  } catch (err) {
    listDiv.innerHTML = `<div class="notice err">Could not reach the server.</div>`;
  }
}

/* ===== Statistics Dashboard ===== */
async function loadDashboardStats() {
  const unavailable = document.getElementById("statsUnavailable");
  const grid = document.getElementById("statsGrid");

  try {
    const res = await fetch(`${API_BASE}/stats`);
    const data = await res.json();

    if (data.totalVehicles === null || data.totalVehicles === undefined) {
      grid.style.display = "none";
      unavailable.style.display = "block";
      return;
    }

    grid.style.display = "grid";
    unavailable.style.display = "none";

    document.getElementById("stat-vehicles").textContent = data.totalVehicles;
    document.getElementById("stat-dealers").textContent = data.totalDealers;
    document.getElementById("stat-mechanics").textContent = data.totalMechanics;
    document.getElementById("stat-service").textContent = data.totalServiceRecords;
    document.getElementById("stat-accidents").textContent = data.totalAccidentRecords;
    document.getElementById("stat-transfers").textContent = data.totalTransfers;
  } catch (err) {
    grid.style.display = "none";
    unavailable.style.display = "block";
    unavailable.textContent = "Could not reach the server. Is the backend running on localhost:5000?";
  }
}

/* ===== Admin: role check ===== */
async function checkRole(event) {
  event.preventDefault();
  const address = document.getElementById("checkAddress").value.trim();
  const resultDiv = document.getElementById("result-role-check");

  if (!address) return false;
  resultDiv.innerHTML = `<p class="empty-line">Checking...</p>`;

  try {
    const res = await fetch(`${API_BASE}/admin/role/${encodeURIComponent(address)}`);
    const data = await res.json();

    if (!res.ok) {
      resultDiv.innerHTML = `<div class="notice err">${data.error || "Could not check role."}</div>`;
      return false;
    }

    const roles = [];
    if (data.isAdmin) roles.push("Admin");
    if (data.isDealer) roles.push("Dealer");
    if (data.isMechanic) roles.push("Mechanic");

    resultDiv.innerHTML = `<div class="notice ok">${roles.length ? roles.join(", ") : "No roles — this wallet is a regular buyer/owner only."}</div>`;
  } catch (err) {
    resultDiv.innerHTML = `<div class="notice err">Could not reach the server.</div>`;
  }
  return false;
}

/* ===== Search suggestions ===== */
function loadSearchHistory() {
  try { return JSON.parse(localStorage.getItem("vehicleRegistrySearchHistory") || "[]"); }
  catch (e) { return []; }
}

function saveSearchHistory(vehicleId) {
  try {
    let history = loadSearchHistory();
    history = history.filter(id => id.toLowerCase() !== vehicleId.toLowerCase());
    history.unshift(vehicleId);
    history = history.slice(0, 10);
    localStorage.setItem("vehicleRegistrySearchHistory", JSON.stringify(history));
    renderSearchDatalist();
    renderRecentlyViewed();
  } catch (e) {}
}

function renderSearchDatalist() {
  const datalist = document.getElementById("searchHistoryList");
  if (!datalist) return;
  const history = loadSearchHistory();
  datalist.innerHTML = history.map(id => `<option value="${id}"></option>`).join("");
}
renderSearchDatalist();

/* ===== Recently Viewed Vehicles (quick-access chips) ===== */
function renderRecentlyViewed() {
  const container = document.getElementById("recentlyViewed");
  if (!container) return;

  const history = loadSearchHistory().slice(0, 5);
  if (!history.length) {
    container.innerHTML = "";
    return;
  }

  container.innerHTML = `
    <p class="pane-kicker" style="margin-bottom:10px;">Recently Viewed</p>
    <div style="display:flex; flex-wrap:wrap; gap:8px;">
      ${history.map(id => `
        <button type="button" class="btn btn-brass" style="padding:8px 14px; font-size:12.5px;" onclick="quickView('${id.replace(/'/g, "\\'")}')">${id}</button>
      `).join("")}
    </div>
  `;
}

function quickView(vehicleId) {
  document.getElementById("searchId").value = vehicleId;
  fetchHistory();
}

renderRecentlyViewed();

/* ===== Search / lookup ===== */
async function fetchHistory() {
  const vehicleId = document.getElementById("searchId").value.trim();
  const resultDiv = document.getElementById("result");

  if (!vehicleId) {
    resultDiv.innerHTML = `<div class="notice err">Enter a vehicle ID first.</div>`;
    return;
  }

  resultDiv.innerHTML = `<p class="empty-line">Reading the chain...</p>`;

  try {
    const res = await fetch(`${API_BASE}/vehicle/${encodeURIComponent(vehicleId)}/history`);
    const data = await res.json();

    if (!res.ok) {
      resultDiv.innerHTML = `<div class="notice err">${data.error || "Vehicle not found."}</div>`;
      return;
    }

    saveSearchHistory(vehicleId);
    renderHistory(data);
  } catch (err) {
    resultDiv.innerHTML = `<div class="notice err">Could not reach the server. Is the backend running on localhost:5000?</div>`;
  }
}

function renderHistory(data) {
  const { vehicle, meta, serviceRecords, accidentRecords, ownershipHistory, transferRecords } = data;

  // Build a combined, chronologically-sorted timeline from all event types
  const timelineEvents = [
    ...serviceRecords.map(r => ({ type: "service", date: r.date, label: `Service — ${r.description}`, sub: r.garageName })),
    ...accidentRecords.map(r => ({ type: "accident", date: r.date, label: `Accident — ${r.description}`, sub: r.severity })),
    ...(transferRecords || []).map(r => ({ type: "transfer", date: r.date, label: "Ownership transferred", sub: `${r.from} → ${r.to}` }))
  ].sort((a, b) => new Date(a.date) - new Date(b.date));

  const html = `
    <div class="record-card">
      <h3>Vehicle <span class="seal-badge">Verified on-chain</span></h3>
      <div class="info-row"><strong>ID</strong> ${vehicle.vehicleId}</div>
      <div class="info-row"><strong>Make / Model</strong> ${vehicle.make} ${vehicle.model} (${vehicle.year})</div>
      <div class="info-row"><strong>Current Owner</strong> <span class="mono">${vehicle.currentOwner}</span></div>
      ${meta && meta.color ? `<div class="info-row"><strong>Color</strong> ${meta.color}</div>` : ""}
      ${meta && meta.notes ? `<div class="info-row"><strong>Notes</strong> ${meta.notes}</div>` : ""}
    </div>
    ${meta && meta.photo_url ? `<div class="record-card"><h3>Photo</h3><img src="${meta.photo_url}" alt="Vehicle photo" style="max-width:100%;border-radius:8px;"></div>` : ""}

    ${timelineEvents.length ? `
    <div class="record-card">
      <h3>Timeline (${timelineEvents.length} events)</h3>
      ${timelineEvents.map(e => `
        <div class="entry ${e.type === 'accident' && e.sub === 'severe' ? 'severe-accident' : ''}">
          <div class="desc">${e.label}${e.sub ? ` — <em>${e.sub}</em>` : ""}</div>
          <div class="meta">${new Date(e.date).toLocaleString()}</div>
        </div>
      `).join("")}
    </div>` : ""}

    <div class="record-card">
      <h3>Service Records (${serviceRecords.length})</h3>
      ${serviceRecords.length ? serviceRecords.map(r => `
        <div class="entry">
          <div class="desc">${r.description} — <em>${r.garageName}</em></div>
          <div class="meta">${new Date(r.date).toLocaleString()} · added by <span class="mono">${r.addedBy}</span></div>
        </div>
      `).join("") : `<p class="empty-line">No service records logged yet.</p>`}
    </div>

    <div class="record-card">
      <h3>Accident Records (${accidentRecords.length})</h3>
      ${accidentRecords.length ? accidentRecords.map(r => `
        <div class="entry ${r.severity === 'severe' ? 'severe-accident' : ''}">
          <div class="desc">${r.description} — <em>${r.severity}</em></div>
          <div class="meta">${new Date(r.date).toLocaleString()} · added by <span class="mono">${r.addedBy}</span></div>
        </div>
      `).join("") : `<p class="empty-line">No accidents on record. Clean history.</p>`}
    </div>

    <div class="record-card">
      <h3>Ownership Chain (${ownershipHistory.length})</h3>
      ${ownershipHistory.map((addr, i) => `
        <div class="owner-chain-item">${i + 1}. ${addr}${i === ownershipHistory.length - 1 ? "  ← current" : ""}</div>
      `).join("")}
    </div>
  `;

  document.getElementById("result").innerHTML = html;
}

/* ===== Backend status badge ===== */
async function checkBackend() {
  const badge = document.getElementById("networkBadge");
  try {
    const res = await fetch(`http://${window.location.hostname}:5000/`);
    if (res.ok) return;
  } catch (err) {
    badge.innerHTML = `<span class="dot" style="background:#8c3a2b;box-shadow:0 0 6px #8c3a2b;"></span> Backend offline`;
  }
}
checkBackend();

/* ===== Total registered vehicles badge ===== */
async function loadVehicleCount() {
  const badge = document.getElementById("vehicleCountBadge");
  try {
    const res = await fetch(`${API_BASE}/stats`);
    const data = await res.json();
    if (data.totalVehicles === null || data.totalVehicles === undefined) {
      badge.style.display = "none";
      return;
    }
    badge.textContent = `📋 ${data.totalVehicles} vehicle${data.totalVehicles === 1 ? "" : "s"} registered`;
    badge.style.display = "flex";
  } catch (err) {
    badge.style.display = "none";
  }
}
loadVehicleCount();
