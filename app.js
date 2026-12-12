const DATA_URL = "./data/history.json";

let rawHistory = [];

function normalizeNum(val) {
  const clean = String(val ?? "").trim().replace(/\D/g, "");
  if (!clean) return null;
  return clean.slice(-2).padStart(2, "0");
}

function parseDateMs(dateStr) {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  return Number.isNaN(ms) ? null : ms;
}

function filterByDays(entries, latestMs, days) {
  const dayMs = 24 * 60 * 60 * 1000;
  const cutoffMs = latestMs - (days - 1) * dayMs;
  return entries.filter((item) => item.ms >= cutoffMs && item.ms <= latestMs);
}

function countOccurrences(entries) {
  const map = {};
  for (let i = 0; i < 100; i++) {
    map[String(i).padStart(2, "0")] = 0;
  }
  for (const entry of entries) {
    for (const num of entry.numbers) {
      if (map[num] !== undefined) {
        map[num] += 1;
      }
    }
  }
  return map;
}

function computeZScores(countMap) {
  const values = Object.values(countMap);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance =
    values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / values.length;
  const std = Math.sqrt(variance);

  const zMap = {};
  for (const [k, v] of Object.entries(countMap)) {
    zMap[k] = std > 0 ? (v - mean) / std : 0;
  }
  return zMap;
}

function computeGanDays(entriesSortedDesc, latestMs) {
  const dayMs = 24 * 60 * 60 * 1000;
  const ganMap = {};

  for (let i = 0; i < 100; i++) {
    const key = String(i).padStart(2, "0");
    let foundMs = null;

    for (const entry of entriesSortedDesc) {
      if (entry.numbers.includes(key)) {
        foundMs = entry.ms;
        break;
      }
    }

    if (foundMs !== null) {
      ganMap[key] = Math.max(0, Math.round((latestMs - foundMs) / dayMs));
    } else {
      ganMap[key] = entriesSortedDesc.length;
    }
  }
  return ganMap;
}

function renderTable() {
  const tbody = document.getElementById("resultBody");
  const metaEl = document.getElementById("metaInfo");

  if (!rawHistory.length) {
    metaEl.textContent = "Chưa có dữ liệu trong data/history.json.";
    tbody.innerHTML = "";
    return;
  }

  const wYear = Math.max(0, Number(document.getElementById("wYear").value) || 0);
  const wQuarter = Math.max(0, Number(document.getElementById("wQuarter").value) || 0);
  const wWeek = Math.max(0, Number(document.getElementById("wWeek").value) || 0);
  const wDay = Math.max(0, Number(document.getElementById("wDay").value) || 0);
  const weightSum = wYear + wQuarter + wWeek + wDay || 1;

  const normW = {
    year: wYear / weightSum,
    quarter: wQuarter / weightSum,
    week: wWeek / weightSum,
    day: wDay / weightSum
  };

  const sortedDesc = [...rawHistory].sort((a, b) => b.ms - a.ms);
  const latestEntry = sortedDesc[0];
  const latestMs = latestEntry.ms;

  const yearEntries = filterByDays(sortedDesc, latestMs, 365);
  const quarterEntries = filterByDays(sortedDesc, latestMs, 90);
  const weekEntries = filterByDays(sortedDesc, latestMs, 7);
  const dayEntries = sortedDesc.slice(0, 1);

  const yearCounts = countOccurrences(yearEntries);
  const quarterCounts = countOccurrences(quarterEntries);
  const weekCounts = countOccurrences(weekEntries);
  const dayCounts = countOccurrences(dayEntries);

  const yearZ = computeZScores(yearCounts);
  const quarterZ = computeZScores(quarterCounts);
  const weekZ = computeZScores(weekCounts);
  const dayZ = computeZScores(dayCounts);
  const ganMap = computeGanDays(sortedDesc, latestMs);

  let rows = [];
  for (let i = 0; i < 100; i++) {
    const num = String(i).padStart(2, "0");
    const score =
      normW.year * yearZ[num] +
      normW.quarter * quarterZ[num] +
      normW.week * weekZ[num] +
      normW.day * dayZ[num];

    rows.push({
      num,
      head: num[0],
      tail: num[1],
      yearCount: yearCounts[num],
      quarterCount: quarterCounts[num],
      weekCount: weekCounts[num],
      dayCount: dayCounts[num],
      ganDays: ganMap[num],
      score
    });
  }

  const headFilter = document.getElementById("filterHead").value;
  const tailFilter = document.getElementById("filterTail").value;
  const sortBy = document.getElementById("sortBy").value;

  if (headFilter !== "all") {
    rows = rows.filter((r) => r.head === headFilter);
  }
  if (tailFilter !== "all") {
    rows = rows.filter((r) => r.tail === tailFilter);
  }

  rows.sort((a, b) => {
    if (sortBy === "score") return b.score - a.score || b.weekCount - a.weekCount;
    return b[sortBy] - a[sortBy] || b.score - a.score;
  });

  metaEl.textContent =
    `Kỳ mới nhất: ${latestEntry.date} | Tổng bản ghi lịch sử: ${sortedDesc.length} ngày ` +
    `(365d: ${yearEntries.length} kỳ, 90d: ${quarterEntries.length} kỳ, 7d: ${weekEntries.length} kỳ) | ` +
    `Trọng số chuẩn hóa: Năm ${normW.year.toFixed(2)}, Quý ${normW.quarter.toFixed(2)}, Tuần ${normW.week.toFixed(2)}, Ngày ${normW.day.toFixed(2)}.`;

  tbody.innerHTML = rows
    .map((r, idx) => {
      const dayMark = r.dayCount > 0 ? `Có (${r.dayCount})` : "—";
      const scoreClass = r.score >= 0.8 ? "score-high" : "";
      return `
        <tr>
          <td>${idx + 1}</td>
          <td><span class="num-badge">${r.num}</span></td>
          <td>${r.yearCount}</td>
          <td>${r.quarterCount}</td>
          <td>${r.weekCount}</td>
          <td>${dayMark}</td>
          <td>${r.ganDays}</td>
          <td class="${scoreClass}">${r.score.toFixed(3)}</td>
        </tr>
      `;
    })
    .join("");
}

async function init() {
  try {
    const res = await fetch(`${DATA_URL}?t=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();

    rawHistory = (Array.isArray(json) ? json : [])
      .map((item) => {
        const ms = parseDateMs(item.date);
        const nums = Array.isArray(item.numbers)
          ? item.numbers.map(normalizeNum).filter(Boolean)
          : [];
        return ms !== null ? { date: item.date, ms, numbers: nums } : null;
      })
      .filter(Boolean);

    renderTable();
  } catch (err) {
    document.getElementById("metaInfo").textContent =
      `Lỗi tải dữ liệu: ${err.message}. Hãy kiểm tra file data/history.json có đúng định dạng JSON không.`;
  }
}

document.getElementById("btnApply").addEventListener("click", renderTable);
document.getElementById("btnReset").addEventListener("click", () => {
  document.getElementById("wYear").value = "0.2";
  document.getElementById("wQuarter").value = "0.3";
  document.getElementById("wWeek").value = "0.3";
  document.getElementById("wDay").value = "0.2";
  document.getElementById("filterHead").value = "all";
  document.getElementById("filterTail").value = "all";
  document.getElementById("sortBy").value = "score";
  renderTable();
});

["filterHead", "filterTail", "sortBy"].forEach((id) => {
  document.getElementById(id).addEventListener("change", renderTable);
});

init();
