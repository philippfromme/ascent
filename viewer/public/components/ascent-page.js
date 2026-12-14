import { LitElement, html } from "lit";
import "./custom-select.js";
import "./summit-view.js";
import { cardPattern } from "./card-pattern.js";

const today = () => new Date().toISOString().slice(0, 10);
const formatDate = (date) => new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const MILESTONES = [
  { days: 3, label: "Base camp" },
  { days: 7, label: "1 week" },
  { days: 14, label: "2 weeks" },
  { days: 30, label: "1 month" },
  { days: 60, label: "2 months" },
  { days: 90, label: "3 months" },
  { days: 180, label: "Half year" },
  { days: 365, label: "1 year" },
];

class AscentPage extends LitElement {
  static properties = { counters: { state: true }, error: { state: true }, creating: { state: true }, newCounterKind: { state: true }, editingId: { state: true }, editingName: { state: true }, editingStartDate: { state: true }, pendingAction: { state: true }, selectedCounter: { state: true }, dashboardView: { state: true }, editingDay: { state: true } };
  constructor() { super(); this.counters = []; this.error = ""; this.creating = false; this.newCounterKind = "streak"; this.editingId = null; this.editingName = ""; this.editingStartDate = ""; this.pendingAction = null; this.selectedCounter = null; this.editingDay = null; this.dashboardView = ["timeline", "summits"].includes(localStorage.getItem("ascent-dashboard-view")) ? localStorage.getItem("ascent-dashboard-view") : "cards"; }
  createRenderRoot() { return this; }
  connectedCallback() { super.connectedCallback(); this.openCounterForm = () => { this.creating = true; }; this.changeDashboardView = (event) => { this.dashboardView = event.detail.view; if (this.selectedCounter) { window.history.pushState({}, "", "/"); this.selectedCounter = null; } }; this.syncRoute = () => { const match = window.location.pathname.match(/^\/counter\/([^/]+)$/); this.selectedCounter = match ? this.counters.find((counter) => counter.id === match[1]) || null : null; }; document.addEventListener("add-counter", this.openCounterForm); document.addEventListener("dashboard-view-change", this.changeDashboardView); window.addEventListener("popstate", this.syncRoute); this.load(); }
  disconnectedCallback() { document.removeEventListener("add-counter", this.openCounterForm); document.removeEventListener("dashboard-view-change", this.changeDashboardView); window.removeEventListener("popstate", this.syncRoute); super.disconnectedCallback(); }
  async request(url, options) { const response = await fetch(url, options); if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "Something went wrong."); return response.status === 204 ? null : response.json(); }
  async load() { try { this.counters = (await this.request("/api/counters")).counters; this.syncRoute(); this.error = ""; } catch (error) { this.error = error.message; } }
  async create(event) { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); try { await this.request("/api/counters", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: data.get("name"), kind: this.newCounterKind, startedAt: data.get("startedAt") || undefined }) }); form.reset(); this.newCounterKind = "streak"; this.creating = false; this.load(); } catch (error) { this.error = error.message; } }
  async recordToday(counter) { try { await this.request(`/api/counters/${counter.id}/record`, { method: "POST" }); this.load(); } catch (error) { this.error = error.message; } }
  async toggleDay(counter, day) {
    if (this.editingDay || !day.editable) return;
    this.editingDay = day.key;
    try {
      const { counter: updated } = await this.request(`/api/counters/${counter.id}/days/${day.key}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: !day.active }),
      });
      this.counters = this.counters.map((item) => item.id === updated.id ? updated : item);
      if (this.selectedCounter?.id === updated.id) this.selectedCounter = updated;
      this.error = "";
    } catch (error) { this.error = error.message; }
    finally { this.editingDay = null; }
  }
  requestToggleDay(counter, day) { if (!this.editingDay && day.editable) this.pendingAction = { type: "day", counter, day }; }
  requestRecord(counter) { this.pendingAction = { type: "record", counter }; }
  async saveOrder(ids) { try { this.counters = (await this.request("/api/counters/reorder", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) })).counters; this.error = ""; } catch (error) { this.error = error.message; this.load(); } }
  moveCounter(index, direction) { const destination = index + direction; if (destination < 0 || destination >= this.counters.length) return; const counters = [...this.counters]; [counters[index], counters[destination]] = [counters[destination], counters[index]]; this.saveOrder(counters.map((counter) => counter.id)); }
  requestDelete(counter) { this.pendingAction = { type: "delete", counter }; }
  async remove(counter) { try { await this.request(`/api/counters/${counter.id}`, { method: "DELETE" }); this.load(); } catch (error) { this.error = error.message; } }
  async confirmAction() { const action = this.pendingAction; if (!action) return; this.pendingAction = null; if (action.type === "record") await this.recordToday(action.counter); else if (action.type === "day") await this.toggleDay(action.counter, action.day); else await this.remove(action.counter); }
  startEdit(counter) { this.editingId = counter.id; this.editingName = counter.name; this.editingStartDate = counter.startedAt || ""; }
  async saveEdit(event, counter) { event.preventDefault(); const name = this.editingName.trim(); if (!name) return; try { await this.request(`/api/counters/${counter.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, ...(counter.kind === "since" ? { startedAt: this.editingStartDate } : {}) }) }); this.editingId = null; this.editingName = ""; this.editingStartDate = ""; this.load(); } catch (error) { this.error = error.message; } }
  viewHistory(counter) { window.history.pushState({}, "", `/counter/${counter.id}`); this.selectedCounter = counter; }
  openHistory(event, counter) { if (event.target.closest("button, input, select, label, form")) return; this.viewHistory(counter); }
  history(counter) { return counter.history || []; }
  checkInDates(counter) { return new Set(this.history(counter).filter((event) => event.type === "check-in").map((event) => event.date)); }
  resets(counter) { return this.history(counter).filter((event) => event.type === "reset" || event.type === "start-date-changed"); }
  periods(counter) { return counter.periods || []; }
  bestStreak(counter) { return Math.max(0, ...this.periods(counter).map((period) => period.days)); }
  milestoneAt(days) { return MILESTONES.find((milestone) => milestone.days === days); }
  highestMilestone(days) { return MILESTONES.filter((milestone) => milestone.days <= days).at(-1); }
  nextMilestone(days) { return MILESTONES.find((milestone) => milestone.days > days); }
  renderCardMilestone(counter) { const reached = this.milestoneAt(counter.value); const next = this.nextMilestone(counter.value); return html`${reached ? html`<div class="milestone-reached"><span class="milestone-emblem"><strong>${reached.days}</strong></span><span><b>Milestone reached</b>${reached.label}</span></div>` : ""}${next ? html`<div class="milestone-progress"><div><span>Next milestone · ${next.label}</span><span>${next.days - counter.value} to go</span></div><div class="milestone-progress-track"><i style=${`width:${Math.min(100, counter.value / next.days * 100)}%`}></i></div></div>` : html`<div class="milestone-complete">Highest summit reached</div>`}`; }
  maxStreak(counter) { const dates = [...this.checkInDates(counter)].sort(); let max = 0, run = 0, previous = null; for (const date of dates) { run = previous && Date.parse(`${date}T00:00:00Z`) - Date.parse(`${previous}T00:00:00Z`) === 86400000 ? run + 1 : 1; max = Math.max(max, run); previous = date; } return max; }
  calendarDays(counter) { const checks = this.checkInDates(counter); const missedDays = new Set(this.history(counter).filter((event) => event.type === "reset").map((event) => event.date)); const firstDay = [this.history(counter).find((event) => event.type === "created")?.date, ...this.history(counter).filter((event) => event.type === "start-date-changed").map((event) => event.to)].filter(Boolean).sort()[0] || counter.startedAt; const createdAt = new Date(counter.createdAt); const createdDate = Number.isNaN(createdAt.getTime()) ? null : createdAt.toISOString().slice(0, 10); return Array.from({ length: 365 }, (_, index) => { const date = new Date(); date.setUTCHours(0, 0, 0, 0); date.setUTCDate(date.getUTCDate() - (364 - index)); const key = date.toISOString().slice(0, 10); const editable = counter.kind === "streak" || key >= firstDay; return { key, editable, active: counter.kind === "since" ? editable && !missedDays.has(key) : checks.has(key), beforeCreation: createdDate !== null && key < createdDate, created: key === createdDate }; }); }
  renderCounter(counter, index) {
    const isStreak = counter.kind === "streak";
    const editing = this.editingId === counter.id;
    if (editing) return html`<article class="counter-card edit-card"><span class="counter-kind">Edit ${isStreak ? "check in" : "reset"}</span><form class="rename-form" @submit=${(event) => this.saveEdit(event, counter)}><label>Name<input aria-label="Counter name" .value=${this.editingName} @input=${(event) => this.editingName = event.target.value} maxlength="80" required autofocus></label>${!isStreak ? html`<label>Start date<input aria-label="Start date" type="date" max=${today()} .value=${this.editingStartDate} @input=${(event) => this.editingStartDate = event.target.value} required></label>` : ""}<div class="form-actions"><button class="primary-button" type="submit">Save</button><button class="text-button" type="button" @click=${() => { this.editingId = null; this.editingStartDate = ""; }}>Cancel</button></div></form></article>`;
    return html`<article class="counter-card" style=${`--card-pattern:${cardPattern(this.calendarDays(counter))}`} @click=${(event) => this.openHistory(event, counter)} tabindex="0" @keydown=${(event) => { if (event.key === "Enter") this.viewHistory(counter); }}><div class="counter-heading"><div><span class="counter-kind">${isStreak ? "Check in" : "Reset"}</span><h2>${counter.name}</h2></div><div class="counter-tools"><button class="icon-button" @click=${() => this.startEdit(counter)} aria-label="Edit ${counter.name}"><span class="material-symbols-outlined">edit</span></button><button class="icon-button danger" @click=${() => this.requestDelete(counter)} aria-label="Delete ${counter.name}"><span class="material-symbols-outlined">delete</span></button></div></div><div class="counter-progress"><div class="counter-value">${counter.value}</div><div class="counter-unit">${counter.unit}</div>${this.renderCardMilestone(counter)}</div><div class="counter-actions">${isStreak ? html`<button class="primary-button" ?disabled=${counter.checkedInToday} @click=${() => this.requestRecord(counter)}>${counter.checkedInToday ? "Checked in" : "Check in"}</button>` : html`<button class="primary-button" ?disabled=${counter.startedAt === today()} @click=${() => this.requestRecord(counter)}>${counter.startedAt === today() ? "Reset today" : "Reset"}</button>`}<div class="order-controls"><button class="icon-button" ?disabled=${index === 0} @click=${() => this.moveCounter(index, -1)} aria-label="Move ${counter.name} up"><span class="material-symbols-outlined">keyboard_arrow_up</span></button><button class="icon-button" ?disabled=${index === this.counters.length - 1} @click=${() => this.moveCounter(index, 1)} aria-label="Move ${counter.name} down"><span class="material-symbols-outlined">keyboard_arrow_down</span></button></div></div></article>`;
  }
  renderTimeline() {
    if (!this.counters.length) return html`<div class="empty-state"><span class="material-symbols-outlined">terrain</span><h2>Start your ascent.</h2><p>Add a counter and record the days that matter.</p></div>`;
    const visibleDays = 90;
    return html`<section class="timeline-overview" aria-labelledby="timeline-title"><div class="timeline-heading"><h2 id="timeline-title">Last ${visibleDays} days</h2><div class="timeline-key"><span><i class="legend active"></i>Active day</span><span><i class="legend"></i>No activity</span><span><i class="legend before-creation"></i>Before creation</span><span><i class="legend created"></i>Created</span></div></div><div class="timeline-table">${this.counters.map((counter) => { const isStreak = counter.kind === "streak"; return html`<article class="timeline-row" @click=${() => this.viewHistory(counter)} tabindex="0" @keydown=${(event) => { if (event.key === "Enter") this.viewHistory(counter); }}><div class="timeline-label"><h3 title=${counter.name}>${counter.name}</h3><span>${counter.value} ${counter.value === 1 ? "day" : "days"}</span></div><div class="timeline-days">${this.calendarDays(counter).slice(-visibleDays).map((day) => { const activity = day.active ? (isStreak ? "Checked in" : "On track") : "No activity"; const status = day.beforeCreation ? `Before creation · ${activity}` : day.created ? `Created · ${activity}` : activity; return html`<span class="timeline-day ${day.active ? "active" : ""} ${day.beforeCreation ? "before-creation" : ""} ${day.created ? "created" : ""}" title=${`${day.key} · ${status}`}></span>`; })}</div></article>`; })}</div></section>`;
  }
  renderConfirmation() {
    const action = this.pendingAction;
    if (!action) return "";
    const deleting = action.type === "delete";
    const editingDay = action.type === "day";
    const checkingIn = action.counter.recordsSuccess;
    const label = deleting ? "Delete counter" : editingDay
      ? checkingIn ? (action.day.active ? "Remove check-in" : "Add check-in") : (action.day.active ? "Add reset" : "Remove reset")
      : checkingIn ? "Check in" : "Reset";
    const title = deleting ? `Delete ${action.counter.name}?` : editingDay ? `${label} on ${formatDate(action.day.key)}?` : `${label} ${action.counter.name}?`;
    const message = deleting ? "This permanently removes the counter and its history." : editingDay
      ? `This updates the history and streak for ${action.counter.name}.`
      : checkingIn ? "This records today as part of this streak." : "This records today as a reset and starts a new streak.";
    return html`<div class="dialog-backdrop" @click=${() => this.pendingAction = null}><section class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dialog-title" @click=${(event) => event.stopPropagation()}><p class="eyebrow">${label}</p><h2 id="dialog-title">${title}</h2><p>${message}</p><div class="dialog-actions"><button class="${deleting ? "danger-button" : "primary-button"}" @click=${this.confirmAction}>${label}</button><button class="text-button" @click=${() => this.pendingAction = null}>Cancel</button></div></section></div>`;
  }
  renderCalendar(counter) {
    const isStreak = counter.kind === "streak";
    return html`<div class="history-calendar" aria-label="Last 365 days">${this.calendarDays(counter).map((day) => {
      const action = isStreak ? (day.active ? "Remove check-in" : "Add check-in") : (day.active ? "Mark reset" : "Remove reset");
      const label = `${formatDate(day.key)}: ${day.editable ? action : "Before start date"}`;
      return html`<button type="button" class="history-day ${day.active ? "active" : ""}" title=${label} aria-label=${label} aria-pressed=${day.active} ?disabled=${!day.editable || !!this.editingDay} @click=${() => this.requestToggleDay(counter, day)}></button>`;
    })}</div>`;
  }
  renderHistoryPage() { const counter = this.selectedCounter; if (!counter) return ""; const isStreak = counter.kind === "streak"; const resets = this.resets(counter); const periods = this.periods(counter).slice().reverse(); const best = this.bestStreak(counter); const unlocked = MILESTONES.filter((milestone) => milestone.days <= best); const next = this.nextMilestone(counter.value); return html`<main class="history-page"><div class="history-header"><div><p class="eyebrow">${isStreak ? "Check-in history" : "Reset history"}</p><h1 id="history-title">${counter.name}</h1></div></div>${this.error ? html`<p class="error" role="alert">${this.error}</p>` : ""}<div class="history-stats"><div><span>${isStreak ? "Longest streak" : "Current streak"}</span><strong>${isStreak ? this.maxStreak(counter) : counter.value} days</strong></div><div><span>${isStreak ? "Check-ins" : "Resets"}</span><strong>${isStreak ? this.checkInDates(counter).size : resets.filter((event) => event.type === "reset").length}</strong></div><div><span>Milestones</span><strong>${unlocked.length} reached</strong></div></div><div class="history-section milestone-section"><div class="history-section-heading"><h2>Milestone trail</h2><span>${next ? `Next · ${next.label}` : "All summits reached"}</span></div><ol class="milestone-trail" aria-label="Streak milestones">${MILESTONES.map((milestone) => html`<li class="${counter.value >= milestone.days ? "current-run" : best >= milestone.days ? "previously-reached" : ""}"><span class="milestone-marker"><b>${milestone.days}</b></span><span>${milestone.label}</span></li>`)}</ol></div><div class="history-section"><div class="history-section-heading"><h2>Every streak</h2><span>${periods.length} recorded</span></div>${periods.length ? html`<ol class="period-list">${periods.map((period) => { const milestone = this.highestMilestone(period.days); return html`<li class=${period.current ? "current-period" : ""}><div><strong>${period.days} ${period.days === 1 ? "day" : "days"}</strong>${milestone ? html`<span class="period-milestone">${milestone.days}</span>` : ""}<span class="period-status">${period.current ? "Current" : "Completed"}</span></div><time>${formatDate(period.start)} — ${formatDate(period.end)}</time></li>`; })}</ol>` : html`<p class="history-empty">Your completed streaks will appear here.</p>`}</div><div class="history-section"><div class="history-section-heading"><div><h2>Last 365 days</h2><p class="calendar-hint">Click a day to ${isStreak ? "add or remove a check-in" : "add or remove a reset"}.</p></div><span><i class="legend active"></i>${isStreak ? "Checked in" : "On track"}</span></div>${this.renderCalendar(counter)}</div></main>`; }
  render() { if (this.selectedCounter) return html`${this.renderHistoryPage()}${this.renderConfirmation()}`; return html`<main class="ascent-page">${this.creating ? html`<form class="new-counter" @submit=${this.create}><label>Name<input name="name" maxlength="80" placeholder="e.g. Morning training" required autofocus></label><label>Type<custom-select .value=${this.newCounterKind} .items=${[{ value: "streak", label: "Check in" }, { value: "since", label: "Reset" }]} @change=${(event) => this.newCounterKind = event.target.value}></custom-select></label>${this.newCounterKind === "since" ? html`<label>Start date<input name="startedAt" type="date" max=${today()} required></label>` : ""}<div class="form-actions"><button class="primary-button" type="submit">Create counter</button><button class="text-button" type="button" @click=${() => this.creating = false}>Cancel</button></div></form>` : ""}${this.error ? html`<p class="error">${this.error}</p>` : ""}${this.dashboardView === "summits" ? html`<summit-view .counters=${this.counters} .milestones=${MILESTONES} @summit-open=${(event) => this.viewHistory(event.detail)}></summit-view>` : this.dashboardView === "timeline" ? this.renderTimeline() : html`<section class="counter-grid">${this.counters.length ? this.counters.map((counter, index) => this.renderCounter(counter, index)) : html`<div class="empty-state"><span class="material-symbols-outlined">terrain</span><h2>Start your ascent.</h2><p>Add a counter and record the days that matter.</p></div>`}</section>`}</main>${this.renderConfirmation()}`; }
}

customElements.define("ascent-page", AscentPage);
