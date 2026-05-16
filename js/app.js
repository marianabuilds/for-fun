/* ── State ── */
const state = {
  currentView: "trainer",
  selectedWorkout: null,
  sessionActive: false,
  sessionStart: null,
  sessionTimer: null,
  restTimer: null,
  completedExercises: new Set(),
  completedSets: {},
  workoutLog: JSON.parse(localStorage.getItem("workoutLog") || "[]"),
  setData: {},
};

/* ── DOM helpers ── */
const $ = (id) => document.getElementById(id);
const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};

/* ── Navigation ── */
function showView(view) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.querySelectorAll(".nav-tab").forEach((t) => t.classList.remove("active"));
  const viewEl = $(view + "-view");
  if (viewEl) viewEl.classList.add("active");
  const tabEl = document.querySelector(`[data-view="${view}"]`);
  if (tabEl) tabEl.classList.add("active");
  state.currentView = view;

  if (view === "schedule") renderSchedule();
  if (view === "insights") renderInsightsView();
}

/* ── Trainer View ── */
function initTrainerView() {
  const day = new Date().toLocaleDateString("en-US", { weekday: "long" });
  const scheduledId = WEEKLY_SCHEDULE[day];
  const scheduled = scheduledId !== "rest" ? WORKOUT_LIBRARY[scheduledId] : null;

  const greet = TRAINER_PROMPTS.greeting[Math.floor(Math.random() * TRAINER_PROMPTS.greeting.length)];
  $("trainer-message").textContent = greet;

  const grid = $("workout-picker");
  grid.innerHTML = "";

  Object.values(WORKOUT_LIBRARY).forEach((w) => {
    const card = el("div", "workout-card");
    const isToday = w.id === scheduledId;
    card.innerHTML = `
      <div class="emoji">${w.emoji}</div>
      <div class="wc-name">${w.name}${isToday ? " ⭐" : ""}</div>
      <div class="wc-focus">${w.focus}</div>
      <div class="wc-meta">
        <span class="badge badge-time">${w.duration}m</span>
        <span class="badge badge-diff">${w.difficulty}</span>
      </div>
    `;
    card.addEventListener("click", () => selectWorkout(w.id, card));
    grid.appendChild(card);
  });

  if (scheduled) {
    const todayBubble = $("today-suggestion");
    todayBubble.textContent = `Psst — today's your scheduled ${scheduled.name} day! Tap it or choose another. 👆`;
    todayBubble.classList.remove("hidden");
  }
}

function selectWorkout(id, cardEl) {
  state.selectedWorkout = id;
  document.querySelectorAll(".workout-card").forEach((c) => c.classList.remove("selected"));
  cardEl.classList.add("selected");
  $("start-btn").disabled = false;

  const w = WORKOUT_LIBRARY[id];
  const preKey = "pre" + id.charAt(0).toUpperCase() + id.slice(1);
  const tips = TRAINER_PROMPTS[preKey] || [];
  const tip = tips[Math.floor(Math.random() * tips.length)] || "";

  const pre = $("pre-insight");
  pre.innerHTML = `
    <h3>💡 Trainer Pre-Workout Tip</h3>
    <p style="font-size:0.9rem;line-height:1.6;">${tip}</p>
    <div class="divider"></div>
    <ul class="tip-list">
      <li><span>💧</span><span>Drink 500ml water before starting</span></li>
      <li><span>🔥</span><span>5-10 min dynamic warm-up</span></li>
      <li><span>📋</span><span>${w.exercises.length} exercises · ${w.duration} min est.</span></li>
      <li><span>🎯</span><span>Focus: ${w.focus}</span></li>
    </ul>
  `;
  pre.classList.remove("hidden");
}

function startWorkout() {
  if (!state.selectedWorkout) return;
  state.sessionActive = true;
  state.sessionStart = Date.now();
  state.completedExercises = new Set();
  state.completedSets = {};
  state.setData = {};

  const banner = $("session-banner");
  banner.classList.add("visible");

  state.sessionTimer = setInterval(() => {
    const elapsed = Math.floor((Date.now() - state.sessionStart) / 1000);
    const m = Math.floor(elapsed / 60).toString().padStart(2, "0");
    const s = (elapsed % 60).toString().padStart(2, "0");
    $("session-time").textContent = `${m}:${s}`;
  }, 1000);

  renderWorkoutDetail(state.selectedWorkout);
  showView("workout");
}

/* ── Workout Detail View ── */
function renderWorkoutDetail(id) {
  const w = WORKOUT_LIBRARY[id];
  const container = $("workout-detail-container");

  container.innerHTML = `
    <div class="workout-detail-header">
      <div class="big-emoji">${w.emoji}</div>
      <div>
        <h1>${w.name}</h1>
        <p>${w.focus}</p>
        <div class="meta-row">
          <span class="badge badge-time">⏱ ${w.duration} min</span>
          <span class="badge badge-diff">⚡ ${w.difficulty}</span>
        </div>
      </div>
    </div>
    <div class="exercise-list" id="exercise-list"></div>
    <div class="flex gap-sm">
      <button class="btn btn-green w-full" onclick="finishWorkout()">🏆 Finish Workout</button>
      <button class="btn btn-danger" onclick="cancelWorkout()">✕ Cancel</button>
    </div>
  `;

  const list = $("exercise-list");
  w.exercises.forEach((ex, idx) => {
    list.appendChild(buildExerciseCard(ex, idx + 1, w.exercises.length));
  });
}

function buildExerciseCard(ex, num, total) {
  const card = el("div", "exercise-card");
  card.id = `ex-${ex.id}`;

  const setsRows = Array.from({ length: ex.sets }, (_, i) => `
    <div class="set-row" id="set-${ex.id}-${i}">
      <span class="set-label">Set ${i + 1}</span>
      <input class="set-input" type="number" placeholder="lbs" min="0"
        id="weight-${ex.id}-${i}" onchange="saveSetData('${ex.id}',${i})">
      <span class="set-sep">×</span>
      <input class="set-input" type="number" placeholder="reps" min="0"
        id="reps-${ex.id}-${i}" onchange="saveSetData('${ex.id}',${i})">
      <button class="check-btn" id="chk-${ex.id}-${i}"
        onclick="completeSet('${ex.id}',${i},${ex.restSeconds},'${ex.name}')">✓</button>
    </div>
  `).join("");

  card.innerHTML = `
    <div class="exercise-top" onclick="toggleExercise('${ex.id}')">
      <div class="ex-left">
        <div class="ex-num" id="num-${ex.id}">${num}</div>
        <div>
          <div class="ex-name">${ex.name}</div>
          <div class="ex-muscle">${ex.muscle}</div>
        </div>
      </div>
      <div class="ex-right">
        <div class="ex-sets-info">
          <div class="sets-val">${ex.sets} × ${ex.reps}</div>
          <div class="rest-val">Rest ${ex.restSeconds}s</div>
        </div>
        <span id="chevron-${ex.id}">▼</span>
      </div>
    </div>
    <div class="exercise-body" id="body-${ex.id}">
      <div class="video-container">
        <iframe src="https://www.youtube.com/embed/${ex.videoId}?rel=0&modestbranding=1"
          title="${ex.name}" allowfullscreen loading="lazy"></iframe>
      </div>
      <div class="cue-box">🎯 ${ex.cues}</div>
      <div class="sets-tracker">${setsRows}</div>
    </div>
  `;

  return card;
}

function toggleExercise(id) {
  const body = $(`body-${id}`);
  const chevron = $(`chevron-${id}`);
  body.classList.toggle("open");
  chevron.textContent = body.classList.contains("open") ? "▲" : "▼";
}

function saveSetData(exId, setIdx) {
  if (!state.setData[exId]) state.setData[exId] = {};
  state.setData[exId][setIdx] = {
    weight: $(`weight-${exId}-${setIdx}`).value,
    reps: $(`reps-${exId}-${setIdx}`).value,
  };
}

function completeSet(exId, setIdx, restSecs, exName) {
  const btn = $(`chk-${exId}-${setIdx}`);
  btn.classList.toggle("done");

  if (!state.completedSets[exId]) state.completedSets[exId] = new Set();
  const w = WORKOUT_LIBRARY[state.selectedWorkout];
  const ex = w.exercises.find((e) => e.id === exId);

  if (btn.classList.contains("done")) {
    state.completedSets[exId].add(setIdx);
    if (state.completedSets[exId].size >= ex.sets) {
      markExerciseDone(exId);
    }
    startRestTimer(restSecs, exName);
  } else {
    state.completedSets[exId].delete(setIdx);
    const card = $(`ex-${exId}`);
    card.classList.remove("completed");
    state.completedExercises.delete(exId);
    $(`num-${exId}`).textContent = Array.from(
      document.querySelectorAll(".exercise-card")
    ).indexOf(card) + 1;
  }
}

function markExerciseDone(exId) {
  state.completedExercises.add(exId);
  const card = $(`ex-${exId}`);
  card.classList.add("completed");
  $(`num-${exId}`).textContent = "✓";
}

/* ── Rest Timer ── */
function startRestTimer(seconds, exName) {
  const overlay = $("rest-overlay");
  overlay.classList.add("visible");
  $("rest-ex-name").textContent = `Rest after ${exName}`;

  let remaining = seconds;
  updateRestUI(remaining, seconds);

  clearInterval(state.restTimer);
  state.restTimer = setInterval(() => {
    remaining--;
    updateRestUI(remaining, seconds);
    if (remaining <= 0) {
      clearInterval(state.restTimer);
      dismissRest();
    }
  }, 1000);
}

function updateRestUI(remaining, total) {
  $("rest-seconds").textContent = remaining;
  const pct = ((total - remaining) / total) * 100;
  $("rest-circle").style.setProperty("--progress", pct + "%");
}

function dismissRest() {
  clearInterval(state.restTimer);
  $("rest-overlay").classList.remove("visible");
}

/* ── Finish / Cancel ── */
function finishWorkout() {
  const w = WORKOUT_LIBRARY[state.selectedWorkout];
  const elapsed = Math.floor((Date.now() - state.sessionStart) / 1000);
  clearInterval(state.sessionTimer);
  clearInterval(state.restTimer);
  dismissRest();

  const entry = {
    id: state.selectedWorkout,
    name: w.name,
    emoji: w.emoji,
    date: new Date().toISOString(),
    durationSec: elapsed,
    completed: state.completedExercises.size,
    total: w.exercises.length,
    setData: state.setData,
  };

  state.workoutLog.unshift(entry);
  localStorage.setItem("workoutLog", JSON.stringify(state.workoutLog));

  state.sessionActive = false;
  $("session-banner").classList.remove("visible");

  renderPostWorkout(entry);
  showView("insights");
}

function cancelWorkout() {
  if (!confirm("Cancel this workout session?")) return;
  clearInterval(state.sessionTimer);
  clearInterval(state.restTimer);
  dismissRest();
  state.sessionActive = false;
  $("session-banner").classList.remove("visible");
  showView("trainer");
}

/* ── Post-Workout Insights ── */
function renderPostWorkout(entry) {
  const mins = Math.floor(entry.durationSec / 60);
  const secs = entry.durationSec % 60;
  const quote = TRAINER_PROMPTS.postWorkout[Math.floor(Math.random() * TRAINER_PROMPTS.postWorkout.length)];

  $("insights-view").innerHTML = `
    <div class="post-hero">
      <div class="trophy">🏆</div>
      <h2>Workout Complete!</h2>
      <p>${entry.emoji} ${entry.name} — Great work today!</p>
    </div>

    <div class="trainer-hero mb">
      <div class="trainer-avatar">🏋️</div>
      <div class="trainer-bubble">
        <div class="trainer-name">Coach Alex</div>
        ${quote}
      </div>
    </div>

    <div class="insight-card mb">
      <h3>📊 Session Stats</h3>
      <div class="insight-grid">
        <div class="stat-box">
          <div class="stat-val">${mins}:${secs.toString().padStart(2,"0")}</div>
          <div class="stat-label">Duration</div>
        </div>
        <div class="stat-box">
          <div class="stat-val">${entry.completed}/${entry.total}</div>
          <div class="stat-label">Exercises Done</div>
        </div>
        <div class="stat-box">
          <div class="stat-val">${countTotalSets()}</div>
          <div class="stat-label">Sets Completed</div>
        </div>
      </div>
    </div>

    <div class="insight-card mb">
      <h3>📝 Post-Workout Notes</h3>
      <textarea class="notes-area" id="post-notes" placeholder="How did it feel? Any PRs? What to improve next time..."></textarea>
      <button class="btn btn-primary" onclick="saveNotes()">Save Notes</button>
    </div>

    <div class="insight-card mb">
      <h3>🥗 Recovery Tips</h3>
      <ul class="tip-list">
        <li><span>💧</span><span>Rehydrate — aim for 500-750ml water in the next hour</span></li>
        <li><span>🍗</span><span>Protein within 30 min: aim for 30-40g (chicken, whey, eggs)</span></li>
        <li><span>🧘</span><span>10 min static stretching while muscles are warm</span></li>
        <li><span>😴</span><span>Sleep 7-9 hours — muscle repair happens during rest</span></li>
        <li><span>📅</span><span>Next session: check your schedule tab</span></li>
      </ul>
    </div>

    <div class="flex gap-sm">
      <button class="btn btn-primary" onclick="showView('schedule')">📅 View Schedule</button>
      <button class="btn btn-secondary" onclick="goBackToTrainer()">🏠 Home</button>
    </div>
  `;
}

function countTotalSets() {
  return Object.values(state.completedSets).reduce((a, s) => a + s.size, 0);
}

function saveNotes() {
  const notes = $("post-notes").value;
  if (state.workoutLog[0]) {
    state.workoutLog[0].notes = notes;
    localStorage.setItem("workoutLog", JSON.stringify(state.workoutLog));
  }
  const btn = document.querySelector('[onclick="saveNotes()"]');
  btn.textContent = "✓ Saved!";
  btn.classList.add("btn-green");
  setTimeout(() => { btn.textContent = "Save Notes"; btn.classList.remove("btn-green"); }, 2000);
}

function goBackToTrainer() {
  state.selectedWorkout = null;
  showView("trainer");
  initTrainerView();
}

/* ── Insights View (history) ── */
function renderInsightsView() {
  if (state.workoutLog.length === 0) {
    $("insights-view").innerHTML = `
      <div class="trainer-hero">
        <div class="trainer-avatar">🏋️</div>
        <div class="trainer-bubble">
          <div class="trainer-name">Coach Alex</div>
          No workouts logged yet! Head to Home, pick a workout, and crush it. Your stats will show up here after your first session.
        </div>
      </div>
    `;
  }
}

/* ── Schedule View ── */
function renderSchedule() {
  const weekDays = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
  const today = new Date().toLocaleDateString("en-US", { weekday: "long" });

  const weekGrid = $("week-grid");
  weekGrid.innerHTML = "";

  weekDays.forEach((day) => {
    const wId = WEEKLY_SCHEDULE[day];
    const isRest = wId === "rest";
    const w = isRest ? null : WORKOUT_LIBRARY[wId];
    const isToday = day === today;

    const cell = el("div", `day-cell${isRest ? " rest-day" : ""}${isToday ? " today" : ""}`);
    cell.innerHTML = `
      <div class="day-name">${day.slice(0,3)}</div>
      <div class="day-emoji">${isRest ? "😴" : w.emoji}</div>
      <div class="day-workout">${isRest ? "Rest" : w.name}</div>
    `;
    if (!isRest) {
      cell.addEventListener("click", () => {
        state.selectedWorkout = wId;
        renderWorkoutDetail(wId);
        showView("workout");
      });
    }
    weekGrid.appendChild(cell);
  });

  const historyList = $("history-list");
  historyList.innerHTML = "";

  if (state.workoutLog.length === 0) {
    historyList.innerHTML = `<div class="history-item"><span class="text-muted">No workouts logged yet.</span></div>`;
    return;
  }

  state.workoutLog.slice(0, 10).forEach((entry) => {
    const date = new Date(entry.date);
    const dateStr = date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    const mins = Math.floor(entry.durationSec / 60);
    const item = el("div", "history-item");
    item.innerHTML = `
      <div class="hi-left">
        <span class="hi-emoji">${entry.emoji}</span>
        <div>
          <div class="hi-name">${entry.name}</div>
          <div class="hi-date">${dateStr} · ${mins} min · ${entry.completed}/${entry.total} exercises</div>
        </div>
      </div>
      <span class="tag ${entry.completed > 0 ? "tag-done" : "tag-skipped"}">
        ${entry.completed === entry.total ? "Complete" : entry.completed > 0 ? "Partial" : "Logged"}
      </span>
    `;
    historyList.appendChild(item);
  });
}

/* ── Init ── */
document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".nav-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      if (tab.dataset.view === "workout" && !state.sessionActive) return;
      showView(tab.dataset.view);
    });
  });

  initTrainerView();
  showView("trainer");
});
